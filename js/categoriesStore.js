// Gestione categorie su Supabase: seed dei default al primo avvio, poi
// aggiungi/rinomina/elimina dall'app (Impostazioni). CATEGORIES (in
// js/categories.js) è l'oggetto condiviso che tutto il resto dell'app legge
// per nome/colore/tempo di visita — qui lo teniamo sincronizzato.

const CategoriesStore = {
  async load() {
    const { data, error } = await sb.from("categories").select("*").order("created_at", { ascending: true });
    if (error) throw error;

    if (!data || !data.length) {
      await this.seedDefaults();
      return this.load();
    }

    CATEGORIES = {};
    for (const row of data) {
      CATEGORIES[row.key] = { label: row.label, color: row.color, minutes: row.minutes, _id: row.id };
    }
    return CATEGORIES;
  },

  async seedDefaults() {
    const { data: userData, error: userErr } = await sb.auth.getUser();
    if (userErr || !userData?.user) throw new Error("Devi accedere prima di caricare le categorie.");
    const rows = DEFAULT_CATEGORIES.map((c) => ({
      user_id: userData.user.id,
      key: c.key,
      label: c.label,
      color: c.color,
      minutes: c.minutes
    }));
    const { error } = await sb.from("categories").insert(rows);
    if (error) throw error;
  },

  async add(label) {
    const { data: userData, error: userErr } = await sb.auth.getUser();
    if (userErr || !userData?.user) throw new Error("Devi accedere prima di aggiungere una categoria.");

    const key = slugifyCategory(label);
    const palette = [
      "#b8551f", "#7c8a5e", "#5c6b73", "#a8763e", "#8a7ab5",
      "#8a9a5b", "#4f7a8a", "#4a4640", "#c48a3c", "#a83232", "#3c7a5e", "#6b6ba8"
    ];
    const color = palette[Object.keys(CATEGORIES).length % palette.length];

    const { data, error } = await sb
      .from("categories")
      .insert({ user_id: userData.user.id, key, label, color, minutes: 60 })
      .select()
      .single();
    if (error) throw error;

    CATEGORIES[data.key] = { label: data.label, color: data.color, minutes: data.minutes, _id: data.id };
    return data;
  },

  async rename(key, newLabel) {
    const cat = CATEGORIES[key];
    if (!cat?._id) throw new Error("Categoria non trovata.");
    const label = newLabel.trim();
    if (!label) throw new Error("Il nome non può essere vuoto.");
    const { error } = await sb.from("categories").update({ label }).eq("id", cat._id);
    if (error) throw error;
    cat.label = label;
  },

  async remove(key) {
    if (key === "other") throw new Error('La categoria "Altro" non si può eliminare.');
    const cat = CATEGORIES[key];
    if (!cat?._id) throw new Error("Categoria non trovata.");

    // Riassegna a "Altro" i luoghi che la usano, prima di eliminarla.
    const affected = DB.all().filter((p) => p.category === key);
    for (const p of affected) {
      await DB.upsert({ ...p, category: "other" });
    }

    const { error } = await sb.from("categories").delete().eq("id", cat._id);
    if (error) throw error;
    delete CATEGORIES[key];
  }
};

function slugifyCategory(label) {
  const base =
    label
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "categoria";
  let key = base;
  let i = 2;
  while (CATEGORIES[key]) key = `${base}-${i++}`;
  return key;
}
