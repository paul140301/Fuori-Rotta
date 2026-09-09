// Stessa forma dati usata dal frontend (js/db.js), esposta qui in un posto
// solo così l'API REST per agenti e l'app restano coerenti.

// Categorie: da quando sono modificabili dall'utente (tabella "categories"
// su Supabase), non esiste più un elenco fisso valido per tutti gli utenti
// — qui si accetta qualunque stringa ragionevole, la coerenza con le
// categorie effettivamente esistenti la garantisce l'app quando le
// visualizza (una categoria sconosciuta ricade su "Altro" nell'interfaccia).
const ACCESS_IDS = ["unknown", "easy", "medium", "hard", "sealed"];

function fromRow(row) {
  return {
    id: row.id,
    name: row.name,
    lat: row.lat,
    lng: row.lng,
    category: row.category || "other",
    accessibility: row.accessibility || "unknown",
    source: row.source || "manual",
    notes: row.notes || "",
    tags: row.tags || [],
    visited: !!row.visited,
    visitCount: row.visit_count || 0,
    lastVisited: row.last_visited,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

// Costruisce la riga da inserire/aggiornare a partire dal body della
// richiesta, validando i campi. Lancia un Error con .status per le risposte
// di errore HTTP.
function rowFromBody(body, { partial } = {}) {
  const row = {};

  if (!partial || body.name !== undefined) {
    if (!body.name || typeof body.name !== "string") {
      const e = new Error("'name' è obbligatorio (stringa)");
      e.status = 400;
      throw e;
    }
    row.name = body.name.trim();
  }
  if (!partial || body.lat !== undefined) {
    if (typeof body.lat !== "number" || Number.isNaN(body.lat)) {
      const e = new Error("'lat' è obbligatorio (numero)");
      e.status = 400;
      throw e;
    }
    row.lat = body.lat;
  }
  if (!partial || body.lng !== undefined) {
    if (typeof body.lng !== "number" || Number.isNaN(body.lng)) {
      const e = new Error("'lng' è obbligatorio (numero)");
      e.status = 400;
      throw e;
    }
    row.lng = body.lng;
  }
  if (body.category !== undefined) {
    if (typeof body.category !== "string" || !body.category.trim() || body.category.length > 50) {
      const e = new Error("'category' deve essere una stringa non vuota (max 50 caratteri)");
      e.status = 400;
      throw e;
    }
    row.category = body.category.trim();
  }
  if (body.accessibility !== undefined) {
    if (!ACCESS_IDS.includes(body.accessibility)) {
      const e = new Error(`'accessibility' deve essere una di: ${ACCESS_IDS.join(", ")}`);
      e.status = 400;
      throw e;
    }
    row.accessibility = body.accessibility;
  }
  if (body.notes !== undefined) row.notes = String(body.notes).slice(0, 5000);
  if (body.tags !== undefined) {
    if (!Array.isArray(body.tags)) {
      const e = new Error("'tags' deve essere un array di stringhe");
      e.status = 400;
      throw e;
    }
    row.tags = body.tags.map(String);
  }
  if (body.visited !== undefined) row.visited = !!body.visited;
  if (body.visitCount !== undefined) {
    if (typeof body.visitCount !== "number" || body.visitCount < 0) {
      const e = new Error("'visitCount' deve essere un numero >= 0");
      e.status = 400;
      throw e;
    }
    row.visit_count = Math.round(body.visitCount);
  }
  if (body.source !== undefined) row.source = String(body.source).slice(0, 50);

  return row;
}

module.exports = { fromRow, rowFromBody, ACCESS_IDS };
