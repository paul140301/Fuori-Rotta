// POST /api/news-search
// Header: Authorization: Bearer <token di sessione Supabase dell'utente>
//
// Cerca su Google News (RSS pubblico, nessuna chiave richiesta) notizie
// locali su chiusure/sgomberi/edifici dismessi, le fa classificare da un
// modello IA — qualunque provider compatibile con l'API "chat completions"
// di OpenAI (OpenAI, OpenRouter, Mistral, Groq, un endpoint locale...),
// configurato dall'utente in Impostazioni — e salva i candidati rilevanti
// in Supabase. Richiamato dal bottone "Cerca novità ora" della tab News.
// Nessun cron automatico: lo lanci tu quando vuoi (aggiungerne uno è
// identico a come funzionava /api/push-check in una versione precedente
// del progetto, se mai ti servisse).

const { XMLParser } = require("fast-xml-parser");
const { supabaseForRequest } = require("../lib/supabase");

const CATEGORY_IDS = [
  "industrial", "hospital", "military", "villa", "religious",
  "rural", "infrastructure", "underground", "leisure", "other"
];

// Budget di tempo: sui piani Hobby di Vercel la function ha ~10s. Teniamo
// tutto sotto i 9s e le notizie che non fanno in tempo restano da esaminare
// al giro successivo (non vengono salvate).
const BUDGET_MS = 8500;

async function handler(req, res) {
  const deadline = Date.now() + BUDGET_MS;
  if (req.method !== "POST") return res.status(405).json({ error: "Metodo non consentito" });

  const supabase = supabaseForRequest(req);
  if (!supabase) return res.status(401).json({ error: "Manca l'header Authorization" });
  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData?.user) return res.status(401).json({ error: "Sessione non valida" });
  const userId = userData.user.id;

  const { data: settings, error: settingsErr } = await supabase
    .from("user_settings")
    .select("ai_base_url, ai_api_key, ai_model, news_region_query")
    .eq("user_id", userId)
    .maybeSingle();
  if (settingsErr) return res.status(500).json({ error: settingsErr.message });
  if (!settings?.ai_api_key) {
    return res.status(400).json({ error: 'Configura prima una chiave IA in Impostazioni → "IA per la tab News".' });
  }

  const baseUrl = (settings.ai_base_url || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = settings.ai_model || "gpt-4o-mini";
  const regionQuery = settings.news_region_query || '"Treviso" OR "Veneto"';

  const searchTerms = '("chiude" OR "abbandonato" OR "sgombero" OR "dismesso" OR "in disuso")';
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
    `${searchTerms} ${regionQuery}`
  )}&hl=it&gl=IT&ceid=IT:it`;

  let items;
  try {
    const rssRes = await fetch(rssUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; FuoriRottaBot/1.0)" },
      signal: AbortSignal.timeout(3500)
    });
    if (!rssRes.ok) throw new Error(`HTTP ${rssRes.status}`);
    const xml = await rssRes.text();
    const parsed = new XMLParser().parse(xml);
    items = parsed?.rss?.channel?.item || [];
    if (!Array.isArray(items)) items = [items];
  } catch (e) {
    return res.status(502).json({ error: "Impossibile leggere il feed di Google News in questo momento." });
  }

  const { data: existing, error: existingErr } = await supabase.from("news_items").select("source_url").eq("user_id", userId);
  if (existingErr) return res.status(500).json({ error: existingErr.message });
  const existingUrls = new Set((existing || []).map((r) => r.source_url));
  // Poche per volta e in parallelo: chiamarle una alla volta in sequenza
  // superava facilmente i 10s del piano Hobby di Vercel (che a quel punto
  // restituisce una pagina di errore testuale, non JSON — da qui l'errore
  // "Unexpected token" nel frontend). In parallelo il tempo totale è quello
  // della chiamata più lenta, non la somma di tutte.
  const candidates = items.filter((it) => it.link && !existingUrls.has(it.link)).slice(0, 5);

  const results = await Promise.all(
    candidates.map(async (item) => {
      const title = String(item.title || "").trim();
      const link = String(item.link);
      const rawSource = item.source && typeof item.source === "object" ? item.source["#text"] : item.source;
      const sourceName = rawSource ? String(rawSource) : null;
      const parsedDate = item.pubDate ? new Date(String(item.pubDate)) : null;
      const pubDate = parsedDate && !isNaN(parsedDate) ? parsedDate.toISOString() : null;

      const remaining = deadline - Date.now() - 1200; // margine per il salvataggio
      if (remaining < 1500) return { ok: true, skipped: true };

      let classification;
      try {
        classification = await classifyWithAI({
          baseUrl,
          apiKey: settings.ai_api_key,
          model,
          title,
          description: String(item.description || ""),
          timeoutMs: Math.min(7000, remaining)
        });
      } catch (e) {
        return { ok: false, error: e.message };
      }
      if (!classification?.relevant) {
        // Salvata comunque (status "irrelevant"): così non viene riclassificata
        // a ogni ricerca e l'utente può comunque rivederla nella lista.
        return {
          ok: true,
          relevant: false,
          row: { user_id: userId, title, summary: "", source_url: link, source_name: sourceName, published_at: pubDate, status: "irrelevant" }
        };
      }

      const category = CATEGORY_IDS.includes(classification.category) ? classification.category : null;
      return {
        ok: true,
        relevant: true,
        row: {
          user_id: userId,
          title,
          summary: classification.summary || "",
          source_url: link,
          source_name: sourceName,
          published_at: pubDate,
          suggested_name: classification.name || null,
          suggested_category: category,
          suggested_address: classification.address || null,
          status: "new"
        }
      };
    })
  );

  const failures = results.filter((r) => !r.ok).map((r) => r.error);
  const skipped = results.filter((r) => r.skipped).length;
  const rowsToInsert = results.filter((r) => r.ok && !r.skipped).map((r) => r.row);
  const relevantCount = results.filter((r) => r.ok && r.relevant).length;

  let saved = 0;
  if (rowsToInsert.length) {
    const { data: inserted, error } = await supabase.from("news_items").insert(rowsToInsert).select("id");
    if (error) return res.status(500).json({ error: error.message });
    saved = relevantCount;
  }

  res.status(200).json({
    scanned: items.length,
    candidates: candidates.length,
    examined: candidates.length - skipped,
    saved,
    irrelevant: rowsToInsert.length - relevantCount,
    rateLimited: failures.some((f) => /HTTP 429/.test(f)),
    ...(failures.length ? { note: `${failures.length} notizie non classificate. Primo errore: ${failures[0]}` } : {})
  });
}

// Qualunque eccezione non gestita (env mancanti, errori Supabase, ecc.) deve
// diventare una risposta JSON: altrimenti Vercel risponde con una pagina di
// testo e il frontend mostra solo "risposta inattesa".
module.exports = async (req, res) => {
  try {
    await handler(req, res);
  } catch (e) {
    console.error("news-search", e);
    if (!res.headersSent) res.status(500).json({ error: `Errore interno: ${e.message}` });
  }
};

// Prova con response_format json_object (più affidabile quando supportato);
// se il provider lo rifiuta (non tutti lo accettano), ritenta in modo
// semplice ed estrae il JSON dalla risposta con una regex.
async function callChatCompletion(baseUrl, apiKey, model, prompt, useJsonMode, timeoutMs = 7000) {
  const body = { model, messages: [{ role: "user", content: prompt }], temperature: 0 };
  if (useJsonMode) body.response_format = { type: "json_object" };
  // I modelli Gemini ragionano a lungo di default (decine di secondi): per una
  // classificazione semplice basta il livello minimo ("low" è valido per tutte
  // le generazioni; su Gemini 3+ il ragionamento non si può spegnere del tutto).
  if (/generativelanguage\.googleapis\.com/.test(baseUrl)) body.reasoning_effort = "low";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch (e) {
    if (useJsonMode && e.name !== "AbortError") return callChatCompletion(baseUrl, apiKey, model, prompt, false, timeoutMs);
    throw new Error(e.name === "AbortError" ? "Provider IA: timeout" : `Provider IA: ${e.message}`);
  } finally {
    clearTimeout(timeout);
  }
  if (!res.ok) {
    if (useJsonMode && res.status < 500 && res.status !== 401 && res.status !== 429) return callChatCompletion(baseUrl, apiKey, model, prompt, false, timeoutMs);
    let detail = "";
    try {
      detail = (await res.text()).replace(/\s+/g, " ").slice(0, 160);
    } catch (e) {}
    throw new Error(`Provider IA: HTTP ${res.status}${detail ? ` — ${detail}` : ""}`);
  }
  return res.json();
}

async function classifyWithAI({ baseUrl, apiKey, model, title, description, timeoutMs }) {
  const cleanDescription = description.replace(/<[^>]+>/g, "").slice(0, 500);
  const prompt = `Sei un filtro per un'app di esplorazione urbana (urbex). Data una notizia, dimmi se riguarda un luogo abbandonato, in via di dismissione, o oggetto di sgombero/chiusura definitiva — non semplici lavori, eventi o cronaca generica.
Rispondi SOLO con JSON valido, nessun altro testo, in questo formato esatto:
{"relevant": true o false, "name": "nome del luogo se individuabile, altrimenti null", "category": "una tra ${CATEGORY_IDS.join("|")}, oppure null", "address": "indirizzo o zona se menzionati, altrimenti null", "summary": "riassunto di massimo 2 frasi, scritto con parole tue"}

Titolo: ${title}
Descrizione: ${cleanDescription}`;

  const data = await callChatCompletion(baseUrl, apiKey, model, prompt, true, timeoutMs);
  const text = data.choices?.[0]?.message?.content || "{}";
  try {
    return JSON.parse(text);
  } catch (e) {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error("Risposta del modello non interpretabile come JSON");
  }
}
