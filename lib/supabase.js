const { createClient } = require("@supabase/supabase-js");

// Client "per utente": passa il JWT dell'utente loggato così le Row Level
// Security policy di Supabase si applicano automaticamente (nessun bisogno
// di una service role key per le normali operazioni CRUD dell'app).
function supabaseForRequest(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return null;
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false }
  });
}

// Client "admin": bypassa RLS con la service role key. Usato SOLO per
// verificare i token da agente in lib/apiToken.js (un agente non ha un vero
// JWT Supabase, quindi non può autenticarsi come utente normale) — e per le
// query su /api/places quando la richiesta arriva con un token invece che
// con una sessione: in quel caso il filtro per user_id lo mettiamo a mano
// in ogni query, dato che RLS non si applica. La service role key non deve
// mai arrivare al client.
function supabaseAdmin() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false }
  });
}

module.exports = { supabaseForRequest, supabaseAdmin };
