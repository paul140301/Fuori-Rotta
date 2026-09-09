// GET    /api/places/:id  — dettaglio
// PATCH  /api/places/:id  — aggiorna (solo i campi passati)
// DELETE /api/places/:id  — elimina
// Stessa autenticazione a token di /api/places.

const { supabaseAdmin } = require("../../lib/supabase");
const { resolveUserFromToken } = require("../../lib/apiToken");
const { fromRow, rowFromBody } = require("../../lib/places");

module.exports = async (req, res) => {
  const auth = await resolveUserFromToken(req);
  if (!auth) return res.status(401).json({ error: "Token mancante o non valido" });

  const { id } = req.query;
  const admin = supabaseAdmin();

  if (req.method === "GET") {
    const { data, error } = await admin.from("places").select("*").eq("id", id).eq("user_id", auth.userId).maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "Luogo non trovato" });
    return res.status(200).json({ place: fromRow(data) });
  }

  if (req.method === "PATCH") {
    let row;
    try {
      row = rowFromBody(req.body || {}, { partial: true });
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }
    if (row.visited === true) {
      row.last_visited = new Date().toISOString();
      if (req.body.visitCount === undefined) {
        const { data: current } = await admin.from("places").select("visit_count").eq("id", id).eq("user_id", auth.userId).maybeSingle();
        row.visit_count = (current?.visit_count || 0) + 1;
      }
    }

    const { data, error } = await admin
      .from("places")
      .update(row)
      .eq("id", id)
      .eq("user_id", auth.userId)
      .select()
      .maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    if (!data) return res.status(404).json({ error: "Luogo non trovato" });
    return res.status(200).json({ place: fromRow(data) });
  }

  if (req.method === "DELETE") {
    const { error, count } = await admin
      .from("places")
      .delete({ count: "exact" })
      .eq("id", id)
      .eq("user_id", auth.userId);
    if (error) return res.status(500).json({ error: error.message });
    if (!count) return res.status(404).json({ error: "Luogo non trovato" });
    return res.status(204).end();
  }

  res.setHeader("Allow", "GET, PATCH, DELETE");
  return res.status(405).json({ error: "Metodo non consentito" });
};
