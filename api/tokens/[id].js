// DELETE /api/tokens/:id — revoca un token (l'agente che lo usava smette di funzionare da subito)

const { supabaseForRequest } = require("../../lib/supabase");

module.exports = async (req, res) => {
  const supabase = supabaseForRequest(req);
  if (!supabase) return res.status(401).json({ error: "Manca l'header Authorization" });

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData?.user) return res.status(401).json({ error: "Sessione non valida" });

  if (req.method !== "DELETE") {
    res.setHeader("Allow", "DELETE");
    return res.status(405).json({ error: "Metodo non consentito" });
  }

  const { id } = req.query;
  const { error, count } = await supabase.from("api_tokens").delete({ count: "exact" }).eq("id", id);
  if (error) return res.status(500).json({ error: error.message });
  if (!count) return res.status(404).json({ error: "Token non trovato" });
  return res.status(204).end();
};
