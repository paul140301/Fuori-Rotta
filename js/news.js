// Tab News: mostra i candidati trovati da /api/news-search (RSS + IA a
// scelta dell'utente), permette di ignorarli o di aggiungerli allo
// schedario con un click (geocoding on-demand se l'IA non ha già dato
// coordinate, cosa che di norma non fa: suggerisce solo un indirizzo).

let pendingNewsItemId = null;

async function loadNewsItems() {
  const { data, error } = await sb.from("news_items").select("*").order("created_at", { ascending: false }).limit(50);
  if (error) throw error;
  return data || [];
}

function renderNewsList(items) {
  const list = document.getElementById("newsList");
  const pending = items.filter((n) => n.status === "new");

  if (!pending.length) {
    list.innerHTML = `<li class="empty-hint">Nessuna novità in sospeso. Premi "Cerca novità ora" per controllare.</li>`;
    return;
  }

  list.innerHTML = pending
    .map(
      (n) => `<li class="news-card" data-id="${n.id}">
        <div class="news-card-top">
          <strong>${escapeHTML(n.suggested_name || n.title)}</strong>
          <span class="news-date">${n.published_at ? timeAgo(new Date(n.published_at).getTime()) : ""}</span>
        </div>
        <p class="place-notes">${escapeHTML(n.summary || "")}</p>
        ${n.source_url ? `<a class="news-source" href="${n.source_url}" target="_blank" rel="noopener">${escapeHTML(n.source_name || "Fonte")}</a>` : ""}
        <div class="news-card-actions">
          <button class="chip-btn news-dismiss" data-id="${n.id}">Ignora</button>
          <button class="btn-primary news-add" data-id="${n.id}">Aggiungi alla mappa</button>
        </div>
      </li>`
    )
    .join("");

  list.querySelectorAll(".news-dismiss").forEach((btn) => btn.addEventListener("click", () => dismissNewsItem(btn.dataset.id)));
  list.querySelectorAll(".news-add").forEach((btn) => btn.addEventListener("click", () => addNewsItemToMap(btn.dataset.id, items)));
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
  status.textContent = "Cerco novità…";
  try {
    const { data } = await sb.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw new Error("Sessione scaduta, ricarica la pagina.");

    const res = await fetch("/api/news-search", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    const body = await safeParseResponse(res);
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);

    status.textContent = `Trovate ${body.saved} novità nuove su ${body.scanned} notizie esaminate.${body.note ? " " + body.note : ""}`;
    loadNewsItems().then(renderNewsList).catch(() => {});
  } catch (e) {
    status.textContent = `Errore: ${e.message}`;
  } finally {
    btn.disabled = false;
  }
}
