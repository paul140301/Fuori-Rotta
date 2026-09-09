// GET  /api/tokens   — elenco dei propri token (senza l'hash)
// POST /api/tokens    — genera un nuovo token; il valore in chiaro torna
//                        SOLO in questa risposta, non è più recuperabile dopo.
// Autenticazione: sessione Supabase normale dell'app (Authorization: Bearer
// <access_token>), non il token da agente — sono due cose diverse: uno
// gestisce l'altro.

const { supabaseForRequest } = require("../../lib/supabase");
const { generateToken, hashToken } = require("../../lib/apiToken");

module.exports = async (req, res) => {
  const supabase = supabaseForRequest(req);
  if (!supabase) return res.status(401).json({ error: "Manca l'header Authorization" });

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData?.user) return res.status(401).json({ error: "Sessione non valida" });
  const userId = userData.user.id;

  if (req.method === "GET") {
    const { data, error } = await supabase
      .from("api_tokens")
      .select("id, label, created_at, last_used_at")
      .order("created_at", { ascending: false });
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ tokens: data || [] });
  }

  if (req.method === "POST") {
    const label = (req.body?.label || "Agente IA").toString().slice(0, 100);
    const token = generateToken();

    const { data, error } = await supabase
      .from("api_tokens")
      .insert({ user_id: userId, label, token_hash: hashToken(token) })
      .select("id, label, created_at")
      .single();
    if (error) return res.status(500).json({ error: error.message });

    return res.status(201).json({ token, ...data });
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Metodo non consentito" });
};
