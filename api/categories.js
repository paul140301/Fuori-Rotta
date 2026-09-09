// GET /api/categories
// Autenticazione: stesso token da agente di /api/places (Authorization: Bearer frk_...)
// Elenca le categorie attuali dell'utente, utile a un agente prima di
// creare/aggiornare un luogo con una categoria coerente con quelle esistenti
// (non obbligatorio: /api/places accetta comunque qualunque stringa).

const { supabaseAdmin } = require("../lib/supabase");
const { resolveUserFromToken } = require("../lib/apiToken");

module.exports = async (req, res) => {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Metodo non consentito" });
  }

  const auth = await resolveUserFromToken(req);
  if (!auth) return res.status(401).json({ error: "Token mancante o non valido" });

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("categories")
    .select("key, label, color, minutes")
    .eq("user_id", auth.userId)
    .order("created_at", { ascending: true });
  if (error) return res.status(500).json({ error: error.message });

  res.status(200).json({ categories: data || [] });
};
