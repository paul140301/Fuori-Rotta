# Fuori Rotta — backend cloud (Supabase + Vercel)

Cosa risolve questo pacchetto:
1. **Il problema di Google Takeout** — i CSV delle liste personalizzate contengono URL senza coordinate leggibili; risolverli richiede di seguire un redirect lato server (il browser lo blocca per CORS).
2. **Sync multi-device** — schedario, note, visite, categorie e impostazioni condivisi tra PC/iPad/iPhone invece che isolati nel localStorage di ciascuno.
3. **Accesso da agente IA** — un'API REST (+ un server MCP) perché un modello a tua scelta (GPT, Mistral, Hermes, ecc.) possa leggere, creare e modificare i tuoi luoghi per conto tuo.
4. **Scoperta assistita (tab News)** — cerca notizie locali su chiusure/sgomberi/edifici dismessi e le fa classificare da un modello IA a tua scelta (OpenAI, OpenRouter, Mistral, Groq, un endpoint locale — qualunque cosa parli l'API "chat completions" di OpenAI).

Niente notifiche push in background: dato l'uso su PC/iPad/iPhone non tutti installati in standalone, il push su iOS sarebbe stato comunque inaffidabile — il radar di prossimità resta quello della PWA, attivo quando l'app è aperta.

## 1. Supabase

1. Crea un progetto su [supabase.com](https://supabase.com) (piano Free va bene).
2. **SQL Editor → New query** → incolla tutto `supabase/schema.sql` → Run. Crea `places`, `user_settings`, `api_tokens`, `categories` e `news_items`, tutte con Row Level Security attiva. Lo script è scritto per essere **sicuro da rieseguire** su un progetto già esistente (usa `if not exists`/`add column if not exists` ovunque) — se avevi già una versione precedente dello schema, esegui di nuovo l'intero file: aggiunge solo quello che manca.
3. **Authentication → Providers → Email**: attiva il provider e disattiva **"Confirm email"** (l'app usa login email+password, non magic link — con la conferma attiva la registrazione richiederebbe comunque un'email con un link, con gli stessi rischi di redirect rotti).
4. **Project Settings → API**: copia `Project URL`, `anon public key` e **`service_role key`** (quest'ultima è segreta, mai nel frontend — serve alle function che verificano i token da agente).

## 2. Vercel

1. Questa cartella è il progetto: contiene sia i file statici della PWA sia le function serverless (`api/`, `lib/`). `mcp-server/` fa eccezione — non va deployato, gira in locale (vedi punto 4).
2. New Project → importa il repo. Framework Preset: **Other**. Build Command e Output Directory: vuoti.
3. **Settings → Environment Variables**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` da `.env.example`.
4. Deploy.
5. Compila anche `js/supabase-config.js` (frontend statico, non legge le env di Vercel) con `SUPABASE_URL`/`SUPABASE_ANON_KEY` — stessi valori del punto 3, ridistribuisci dopo averlo modificato.

## 3. Test rapido con curl

Risolvere un URL Google Maps (nessuna autenticazione, non tocca il database):
```bash
curl -X POST https://<tuo-dominio>.vercel.app/api/resolve-url \
  -H "Content-Type: application/json" \
  -d '{"urls":["https://maps.google.com/@45.671,11.918,15z"]}'
```

`/api/import-takeout` richiede una sessione utente vera (token Supabase preso da `supabase.auth.getSession()`), quindi ha senso solo dal frontend.

## 4. API per agenti IA

Vedi `openapi.json` per la spec completa, e `mcp-server/README.md` per il server MCP standalone. In breve:

1. Nell'app → Impostazioni → **"Accesso per agenti IA"** → genera un token (`frk_...`).
2. Un agente lo usa nell'header `Authorization: Bearer frk_...` su `/api/places` (GET/POST) e `/api/places/{id}` (GET/PATCH/DELETE) — funziona con qualunque framework di tool-calling in grado di leggere una spec OpenAPI o chiamare una REST API semplice.
3. Per client che parlano MCP nativamente (es. Claude Desktop), usa invece `mcp-server/` — stesso token, stessa API sotto il cofano.

Un token dà pieno accesso in lettura/scrittura/cancellazione ai luoghi dell'account a cui appartiene: revocalo dall'app se sospetti sia stato esposto.

## 5. Categorie dei luoghi

Non sono più un elenco fisso: si gestiscono in Impostazioni → "Categorie dei luoghi" (aggiungi, rinomina, elimina). Al primo accesso di ogni account vengono seminate automaticamente le 10 di default. Eliminare una categoria riassegna ad "Altro" i luoghi che la usavano — non li elimina. `GET /api/categories` le espone anche a un agente, con lo stesso token da agente (utile prima di categorizzare qualcosa in modo coerente, ma non obbligatorio: `/api/places` accetta comunque qualunque stringa come categoria).

## 6. Tab News

Cerca su Google News (RSS pubblico, nessuna chiave richiesta) notizie locali su chiusure/sgomberi/edifici dismessi, le fa classificare da un modello IA a tua scelta, e salva i candidati rilevanti da confermare a mano. Per usarla:

1. In Impostazioni → **"IA per la tab News"**, inserisci una chiave API di un qualunque provider compatibile con l'API "chat completions" di OpenAI: OpenAI stesso, [OpenRouter](https://openrouter.ai) (Base URL `https://openrouter.ai/api/v1`, un id modello tipo `mistralai/mistral-small`), Mistral, Groq, un endpoint locale (Ollama/LM Studio esposto pubblicamente), ecc.
2. Nella tab News, premi **"Cerca novità ora"**. Non c'è un cron automatico — lo lanci quando vuoi.
3. Per ogni candidato: "Aggiungi alla mappa" apre il form di un nuovo luogo pre-compilato (nome, categoria, note); se l'IA ha suggerito un indirizzo ma non coordinate, `/api/geocode` (proxy verso Nominatim/OpenStreetMap, senza chiave) le risolve al volo quando premi il bottone.

La chiave IA vive in chiaro nella colonna `ai_api_key` di `user_settings`, protetta solo dalla Row Level Security di Supabase (nessuna cifratura applicativa aggiuntiva) — accettabile per un progetto personale a singolo utente, da tenere a mente se mai aprissi l'app ad altri account.

## 7. Limiti onesti

- **Risoluzione URL non garantita al 100%.** Se un link Google Maps carica le coordinate via JavaScript invece che nel redirect HTTP, `lat`/`lng` tornano `null` e il luogo va aggiunto a mano.
- **Import a blocchi.** Il piano Hobby di Vercel taglia le function a 10 secondi: `/api/import-takeout` accetta max 150 righe a chiamata.
- **Nessun limite di scrittura per i token agente.** Un token può creare/modificare/eliminare qualunque luogo dell'account — non c'è una modalità "sola lettura" out-of-the-box (vedi `mcp-server/README.md` per come restringerla se serve).
- **La tab News dipende dalla tua chiave IA.** Ogni ricerca classifica fino a 15 notizie nuove, una chiamata al modello ciascuna: il costo (se il provider lo prevede) è a tuo carico, e la qualità dei suggerimenti dipende dal modello scelto.

## 8. Fase successiva — se vuoi collegare anche tu il frontend

Il frontend (`js/db.js`) parla già con Supabase per l'app normale. Se in futuro vuoi che l'app stessa mostri/gestisca i token in modo diverso, o aggiungere altri endpoint per l'agente, la struttura in `api/` e `lib/` è pensata per essere estesa senza toccare il resto.
