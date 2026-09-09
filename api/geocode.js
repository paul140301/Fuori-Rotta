// GET /api/geocode?q=indirizzo
// Proxy verso Nominatim (OpenStreetMap) — nessuna chiave richiesta. Usato
// dalla tab News per convertire un indirizzo suggerito in coordinate quando
// premi "Aggiungi alla mappa". Chiamate singole, on-demand (una per click):
// rispetta la policy d'uso di Nominatim molto meglio di un geocoding in
// blocco, e non richiede autenticazione perché non tocca dati dell'utente.

module.exports = async (req, res) => {
  if (req.method !== "GET") return res.status(405).json({ error: "Metodo non consentito" });

  const q = (req.query.q || "").toString().trim();
  if (!q) return res.status(400).json({ error: "Parametro 'q' mancante" });

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`;
    const r = await fetch(url, { headers: { "User-Agent": "FuoriRotta/1.0 (app personale di esplorazione urbana)" } });
    const data = await r.json();
    if (!data.length) return res.status(404).json({ error: "Nessun risultato" });
    res.status(200).json({ lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon), display_name: data[0].display_name });
  } catch (e) {
    res.status(502).json({ error: "Geocoding non disponibile al momento" });
  }
};
