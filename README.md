# Fuori Rotta — Urbex Companion

PWA (Progressive Web App) per pianificare uscite di esplorazione urbana: radar di prossimità, schedario dei luoghi con note/visite/accessibilità, pianificatore di itinerari, e accesso via API/MCP per un agente IA.

## ⚠️ Cose da sapere prima di iniziare

**1. Nessuna delle due fonti dati (Google Maps, Urbexology) ha un'API pubblica.** La lista "Urbex" di Google Maps si importa manualmente tramite Google Takeout (istruzioni nell'app, sotto Impostazioni). I luoghi di Urbexology si aggiungono uno alla volta copiando le coordinate dal loro sito — niente scraping, per rispetto dei loro termini d'uso.

**2. I dati vivono su Supabase**, sincronizzati tra PC, iPad e iPhone con lo stesso login email+password. Prima di usare l'app la prima volta:
1. Segui `DEPLOY.md` per creare il progetto Supabase ed eseguire `schema.sql`.
2. Compila `js/supabase-config.js` con l'URL e l'anon key del tuo progetto.
3. In Supabase → Authentication → Providers → Email, disattiva "Confirm email".

**3. Le notifiche di prossimità funzionano solo ad app aperta.** iOS non permette il monitoraggio GPS in background senza un server push dedicato, e con l'uso su più device non installati ovunque in standalone non ne valeva la pena costruirne uno — è un limite di scelta, non tecnico.

**4. La mappa usa OpenStreetMap** (gratuita, nessuna chiave API richiesta).

## Come si installa (serve un server, non basta aprire il file)

I service worker non funzionano da `file://`. Per provarla in locale:
```bash
python3 -m http.server 8080
```
poi apri `http://localhost:8080`. Per un uso vero, deploy su Vercel — vedi `DEPLOY.md`.

## Funzionalità

- **Radar** — vista SVG con anelli di distanza e i luoghi salvati posizionati per rotta/distanza reale dal GPS. Raggio d'allarme configurabile (default 10 km), notifiche opzionali quando entri nel raggio.
- **Mappa** — tutti i luoghi su mappa OpenStreetMap, con la tua posizione live. Tieni premuto un punto vuoto (o clic destro da desktop) per aggiungere un luogo lì, coordinate già compilate.
- **Luoghi** — schedario con ricerca, filtro per categoria/stato, note, contatore delle visite (+/−), accessibilità. Ogni luogo ha un bottone "Apri in Maps".
- **Itinerario** — scegli le tappe (o "Suggerisci vicini"), imposta la velocità media, ottieni un ordine di visita ottimizzato con tempi stimati e un link per navigare in Google Maps.
- **Categorie** — personalizzabili in Impostazioni (aggiungi, rinomina, elimina), sincronizzate su Supabase; seminate di default con 10 categorie base, ciascuna con un tempo di visita usato dal pianificatore.
- **News** — cerca notizie locali su chiusure/sgomberi/edifici dismessi, le fa classificare da un modello IA a tua scelta (OpenAI, OpenRouter, Mistral, Groq, un endpoint locale…), e le propone come candidati da confermare a mano prima di aggiungerli allo schedario.
- **Account** — login email+password, dati sincronizzati su Supabase con Row Level Security.
- **Accesso per agenti IA** — genera un token in Impostazioni e collega un agente (GPT, Mistral, Hermes, un server MCP…) che può leggere e gestire i tuoi luoghi per conto tuo. Vedi `openapi.json` e `mcp-server/`.
- **Desktop** — sopra gli 880px la navigazione diventa una sidebar laterale, i moduli si aprono come finestre centrate, lo schedario passa a griglia, l'itinerario (oltre 1200px) mostra tappe ed esito fianco a fianco. Sotto 880px resta l'interfaccia telefono.

## Note tecniche

Nessuna build necessaria per il frontend: HTML/CSS/JS vanilla + Leaflet (mappa) e Supabase JS via CDN.

```
index.html, manifest.json, service-worker.js
css/style.css
js/
  db.js          storage su Supabase (con cache in memoria) + backup JSON
  auth.js        login email+password
  supabase-config.js   URL/anon key del tuo progetto (da compilare)
  geo.js          haversine, bearing, watch GPS, notifiche
  categories.js    default di seed + stato runtime delle categorie
  categoriesStore.js   CRUD categorie su Supabase (aggiungi/rinomina/elimina)
  importer.js      parsing Google Takeout GeoJSON, CSV generico, link Maps
  itinerary.js     pianificatore percorso (nearest-neighbor) + stime tempo
  map.js           wrapper Leaflet/OpenStreetMap + long-press per aggiungere
  radar.js         vista radar SVG
  news.js          tab News: candidati, conferma, geocoding on-demand
  app.js           wiring UI e stato applicazione
icons/
api/               function serverless Vercel
  resolve-url.js, import-takeout.js     import da Google Takeout
  news-search.js, geocode.js            tab News (RSS + IA a scelta, geocoding)
  categories.js    elenco categorie per agenti IA (sola lettura)
  places/          REST CRUD per agenti IA (token frk_...)
  tokens/          gestione token (dall'app, sessione normale)
lib/               helper condivisi dalle function
mcp-server/        server MCP standalone (gira in locale, non su Vercel)
supabase/schema.sql
openapi.json       spec REST per agenti/tool-calling
```
