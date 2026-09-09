// Token per accesso da agente (non è la sessione dell'app). Si genera in
// chiaro una volta sola lato client, e qui salviamo/confrontiamo solo il suo
// hash SHA-256 — nemmeno noi possiamo risalire al valore originale dal
// database, stessa logica di una password.

const crypto = require("crypto");
const { supabaseAdmin } = require("./supabase");

const TOKEN_PREFIX = "frk_"; // "Fuori Rotta Key" — riconoscibile a colpo d'occhio nei log

function generateToken() {
  return TOKEN_PREFIX + crypto.randomBytes(24).toString("hex");
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// Ritorna { userId } se il token nell'header Authorization è valido, altrimenti null.
async function resolveUserFromToken(req) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token || !token.startsWith(TOKEN_PREFIX)) return null;

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("api_tokens")
    .select("id, user_id")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (error || !data) return null;

  // Fire-and-forget: non blocchiamo la risposta per aggiornare last_used_at.
  admin.from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", data.id).then(
    () => {},
    () => {}
  );

  return { userId: data.user_id };
}

module.exports = { generateToken, hashToken, resolveUserFromToken, TOKEN_PREFIX };
