// Categorie di default: usate per "seminare" la tabella categories su
// Supabase al primo avvio di ogni utente (vedi js/categoriesStore.js).
// Da lì in poi le categorie vere vivono su Supabase e sono modificabili
// dall'utente in Impostazioni — questo elenco resta solo il punto di
// partenza, e un fallback se il caricamento da Supabase dovesse fallire.
const DEFAULT_CATEGORIES = [
  { key: "industrial", label: "Industriale", color: "#b8551f", minutes: 90 },
  { key: "hospital", label: "Ospedale / Manicomio", color: "#7c8a5e", minutes: 120 },
  { key: "military", label: "Militare / Bunker", color: "#5c6b73", minutes: 75 },
  { key: "villa", label: "Villa / Residenza", color: "#a8763e", minutes: 60 },
  { key: "religious", label: "Religioso", color: "#8a7ab5", minutes: 45 },
  { key: "rural", label: "Rurale / Casolare", color: "#8a9a5b", minutes: 45 },
  { key: "infrastructure", label: "Infrastruttura", color: "#4f7a8a", minutes: 60 },
  { key: "underground", label: "Sotterraneo", color: "#4a4640", minutes: 90 },
  { key: "leisure", label: "Parco / Svago", color: "#c48a3c", minutes: 90 },
  { key: "other", label: "Altro", color: "#8b96a1", minutes: 60 }
];

// Stato runtime, condiviso da tutti i moduli (radar/mappa/liste/itinerario
// leggono CATEGORIES[place.category] direttamente). categoriesStore.js lo
// sovrascrive con i dati veri di Supabase appena disponibili.
let CATEGORIES = Object.fromEntries(
  DEFAULT_CATEGORIES.map((c) => [c.key, { label: c.label, color: c.color, minutes: c.minutes }])
);

const ACCESS_LEVELS = {
  unknown: { label: "Da verificare", color: "#8b96a1" },
  easy: { label: "Facile", color: "#7c8a5e" },
  medium: { label: "Media", color: "#d9a441" },
  hard: { label: "Difficile", color: "#b8551f" },
  sealed: { label: "Murato / Sorvegliato", color: "#a83232" }
};

function categoryList() {
  return Object.entries(CATEGORIES).map(([id, c]) => ({ id, ...c }));
}

function accessList() {
  return Object.entries(ACCESS_LEVELS).map(([id, a]) => ({ id, ...a }));
}
