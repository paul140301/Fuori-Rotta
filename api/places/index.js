// GET  /api/places            — elenco (con filtri opzionali)
// POST /api/places             — crea un luogo
// Autenticazione: header "Authorization: Bearer <token>" generato
// dall'app in Impostazioni → "Accesso per agenti IA".
//
// Filtri per GET (tutti opzionali, combinabili):
//   category=industrial            filtra per categoria
//   visited=true|false             filtra per stato visita
//   near_lat=45.67&near_lng=11.9&radius_km=10   solo entro un raggio (km)
//   q=testo                        ricerca in nome/note
//   limit=50                       default 100, max 200

const { supabaseAdmin } = require("../../lib/supabase");
const { resolveUserFromToken } = require("../../lib/apiToken");
const { fromRow, rowFromBody } = require("../../lib/places");
const { haversineKm } = require("../../lib/geo");

module.exports = async (req, res) => {
  const auth = await resolveUserFromToken(req);
  if (!auth) return res.status(401).json({ error: "Token mancante o non valido" });
  const admin = supabaseAdmin();

  if (req.method === "GET") {
    let query = admin.from("places").select("*").eq("user_id", auth.userId);

    const { category, visited, q } = req.query;
    if (category) query = query.eq("category", category);
    if (visited === "true") query = query.eq("visited", true);
    if (visited === "false") query = query.eq("visited", false);
    if (q) query = query.or(`name.ilike.%${q}%,notes.ilike.%${q}%`);

    const limit = Math.min(parseInt(req.query.limit, 10) || 100, 200);
    query = query.order("created_at", { ascending: false }).limit(limit);

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    let places = (data || []).map(fromRow);

    const nearLat = parseFloat(req.query.near_lat);
    const nearLng = parseFloat(req.query.near_lng);
    if (!Number.isNaN(nearLat) && !Number.isNaN(nearLng)) {
      const radiusKm = parseFloat(req.query.radius_km) || 10;
      places = places
        .map((p) => ({ ...p, distanceKm: haversineKm(nearLat, nearLng, p.lat, p.lng) }))
        .filter((p) => p.distanceKm <= radiusKm)
        .sort((a, b) => a.distanceKm - b.distanceKm);
    }

    return res.status(200).json({ places, count: places.length });
  }

  if (req.method === "POST") {
    let row;
    try {
      row = rowFromBody(req.body || {});
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }
    row.user_id = auth.userId;

    const { data, error } = await admin.from("places").insert(row).select().single();
    if (error) return res.status(500).json({ error: error.message });

    return res.status(201).json({ place: fromRow(data) });
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Metodo non consentito" });
};
