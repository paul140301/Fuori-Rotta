// Tab News: mostra i candidati trovati da /api/news-search (RSS + IA a
// scelta dell'utente), permette di ignorarli o di aggiungerli allo
// schedario con un click (geocoding on-demand se l'IA non ha già dato
// coordinate, cosa che di norma non fa: suggerisce solo un indirizzo).

let pendingNewsItemId = null;

async function loadNewsItems() {
  const { data, error } = await sb.from("news_items").select("*").order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  return data || [];
}

let newsFilter = "new";
let newsCache = [];

const NEWS_EMPTY = {
  new: 'Nessuna novità da vedere. Premi "Cerca novità ora" per controllare.',
  seen: "Nessuna notizia segnata come vista.",
  irrelevant: "Nessuna notizia scartata dall'IA."
};

function renderNewsList(items) {
  if (items) newsCache = items;
  items = newsCache;
  const list = document.getElementById("newsList");

  document.querySelectorAll("#newsFilters .chip-btn").forEach((b) => b.classList.toggle("on", b.dataset.filter === newsFilter));
  document.querySelectorAll("#newsFilters .news-count").forEach((el) => {
    const n = items.filter((x) => x.status === el.dataset.count).length;
    el.textContent = n ? `(${n})` : "";
  });

  const shown = items.filter((n) => n.status === newsFilter);
  if (!shown.length) {
    list.innerHTML = `<li class="empty-hint">${NEWS_EMPTY[newsFilter]}</li>`;
    return;
  }

  list.innerHTML = shown
    .map(
      (n) => `<li class="news-card" data-id="${n.id}">
        <div class="news-card-top">
          <strong>${escapeHTML(n.suggested_name || n.title)}</strong>
          <span class="news-date">${n.published_at ? timeAgo(new Date(n.published_at).getTime()) : ""}</span>
        </div>
        ${n.summary ? `<p class="place-notes">${escapeHTML(n.summary)}</p>` : n.suggested_name ? `<p class="place-notes">${escapeHTML(n.title)}</p>` : ""}
        ${n.source_url ? `<a class="news-source" href="${escapeHTML(n.source_url)}" target="_blank" rel="noopener">${escapeHTML(n.source_name || "Fonte")}</a>` : ""}
        <div class="news-card-actions">
          <button class="chip-btn news-dismiss" data-id="${n.id}">Ignora</button>
          ${n.status === "new" ? `<button class="chip-btn news-seen" data-id="${n.id}">✓ Vista</button>` : ""}
          <button class="btn-primary news-add" data-id="${n.id}">Aggiungi alla mappa</button>
        </div>
      </li>`
    )
    .join("");

  list.querySelectorAll(".news-dismiss").forEach((btn) => btn.addEventListener("click", () => dismissNewsItem(btn.dataset.id)));
  list.querySelectorAll(".news-seen").forEach((btn) => btn.addEventListener("click", () => acknowledgeNewsItem(btn.dataset.id)));
  list.querySelectorAll(".news-add").forEach((btn) => btn.addEventListener("click", () => addNewsItemToMap(btn.dataset.id, items)));
}

function setNewsFilter(f) {
  newsFilter = f;
  renderNewsList();
}

async function acknowledgeNewsItem(id) {
  const { error } = await sb.from("news_items").update({ status: "seen" }).eq("id", id);
  if (error) return toast(`Errore: ${error.message}`);
  loadNewsItems().then(renderNewsList).catch(() => {});
}

async function dismissNewsItem(id) {
  const { error } = await sb.from("news_items").update({ status: "dismissed" }).eq("id", id);
  if (error) return toast(`Errore: ${error.message}`);
  loadNewsItems().then(renderNewsList).catch(() => {});
}

async function addNewsItemToMap(id, items) {
  const item = items.find((n) => n.id === id);
  if (!item) return;
  pendingNewsItemId = id;

  let lat = item.suggested_lat;
  let lng = item.suggested_lng;
  if ((lat == null || lng == null) && item.suggested_address) {
    try {
      const geoRes = await fetch(`/api/geocode?q=${encodeURIComponent(item.suggested_address)}`);
      const geo = await safeParseResponse(geoRes);
      if (geo.lat != null) {
        lat = geo.lat;
        lng = geo.lng;
      }
    } catch (e) {
      // silenzioso: l'utente compila le coordinate a mano se il geocoding fallisce
    }
  }

  openPlaceModal(null, lat != null && lng != null ? { lat, lng } : undefined);
  document.getElementById("fName").value = item.suggested_name || item.title;
  if (item.suggested_category && CATEGORIES[item.suggested_category]) {
    document.getElementById("fCategory").value = item.suggested_category;
  }
  document.getElementById("fNotes").value = item.summary || "";
}

async function markPendingNewsItemAdded() {
  if (!pendingNewsItemId) return;
  await sb.from("news_items").update({ status: "added" }).eq("id", pendingNewsItemId);
  pendingNewsItemId = null;
}

async function refreshNewsFromServer() {
  const status = document.getElementById("newsStatus");
  const btn = document.getElementById("btnNewsRefresh");
  btn.disabled = true;

  // Ogni chiamata esamina poche notizie (limite di tempo di Vercel): le
  // ripetiamo finché non ce ne sono più da esaminare.
  const MAX_ROUNDS = 20;
  let totalSaved = 0;
  let totalIrrelevant = 0;
  let totalExamined = 0;
  let scanned = 0;
  let note = "";
  let failedRounds = 0;
  let rateWaits = 0;
  try {
    for (let round = 1; round <= MAX_ROUNDS; round++) {
      status.textContent = `Cerco novità… (giro ${round}, esaminate ${totalExamined}, nuove ${totalSaved})`;
      const { data } = await sb.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) throw new Error("Sessione scaduta, ricarica la pagina.");

      let body;
      try {
        const res = await fetch("/api/news-search", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
        body = await safeParseResponse(res);
        if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      } catch (e) {
        // un giro lento/in timeout non deve fermare tutto: i risultati già
        // salvati restano, ritenta fino a 2 volte di fila
        if (++failedRounds > 2) throw e;
        continue;
      }
      failedRounds = 0;

      scanned = body.scanned;
      totalSaved += body.saved;
      totalIrrelevant += body.irrelevant || 0;
      totalExamined += body.examined ?? body.candidates;
      if (body.note) note = body.note;
      loadNewsItems().then(renderNewsList).catch(() => {});

      // limite del provider (429): aspetta e riprova invece di fermarti
      if (body.rateLimited && body.saved + (body.irrelevant || 0) === 0) {
        if (++rateWaits > 5) break;
        for (let t = 25; t > 0; t--) {
          status.textContent = `Limite del provider IA raggiunto, riprovo tra ${t}s… (esaminate ${totalExamined}, nuove ${totalSaved})`;
          await new Promise((r) => setTimeout(r, 1000));
        }
        continue;
      }
      rateWaits = 0;
      await new Promise((r) => setTimeout(r, 1500)); // pausa fra i giri per non saturare i limiti al minuto

      // niente da esaminare, oppure nessuna notizia salvata (errori del provider): fermati
      if (body.candidates === 0 || body.saved + (body.irrelevant || 0) === 0) break;
    }
    status.textContent = `Esaminate ${totalExamined} notizie su ${scanned}: ${totalSaved} nuove, ${totalIrrelevant} scartate dall'IA.${note ? " " + note : ""}`;
  } catch (e) {
    status.textContent = `Errore: ${e.message}${totalExamined ? ` (prima dell'errore: ${totalExamined} esaminate, ${totalSaved} nuove)` : ""}`;
  } finally {
    btn.disabled = false;
  }
}
