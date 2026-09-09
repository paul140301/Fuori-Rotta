#!/usr/bin/env node
// Server MCP locale, transport stdio: lo lanci come processo dal client MCP
// (Claude Desktop, o qualunque altro client che supporti MCP), che gli parla
// via stdin/stdout. Non gira su Vercel — è pensato per stare in esecuzione
// sul tuo computer, un processo per agente/client.
//
// Fa da ponte verso la REST API già esposta da /api/places: chi lo usa non
// ha bisogno di sapere nulla di Supabase, solo del token da agente generato
// nell'app (Impostazioni → "Accesso per agenti IA").
//
// Configurazione via variabili d'ambiente (vedi mcp-server/README.md):
//   FUORI_ROTTA_API_BASE   es. https://tuo-dominio.vercel.app/api
//   FUORI_ROTTA_API_TOKEN  il token che inizia con frk_

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const API_BASE = process.env.FUORI_ROTTA_API_BASE;
const API_TOKEN = process.env.FUORI_ROTTA_API_TOKEN;

if (!API_BASE || !API_TOKEN) {
  console.error(
    "[fuori-rotta-mcp] Mancano FUORI_ROTTA_API_BASE e/o FUORI_ROTTA_API_TOKEN nell'ambiente. Vedi mcp-server/README.md."
  );
  process.exit(1);
}

async function apiFetch(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_TOKEN}`,
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function toolResult(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}
function toolError(e) {
  return { content: [{ type: "text", text: `Errore: ${e.message}` }], isError: true };
}

// Le categorie non sono più un elenco fisso: sono personalizzabili
// dall'utente in Impostazioni. Usa list_categories per scoprire quelle
// attuali prima di crearne/aggiornarne una, se ti serve coerenza — non è
// comunque obbligatorio, create_place/update_place accettano qualsiasi stringa.
const ACCESS_IDS = ["unknown", "easy", "medium", "hard", "sealed"];

const server = new McpServer({ name: "fuori-rotta", version: "1.0.0" });

server.registerTool(
  "list_categories",
  {
    title: "Elenca categorie",
    description: "Elenca le categorie di luoghi attualmente configurate dall'utente (nome, colore, tempo di visita di default)."
  },
  async () => {
    try {
      return toolResult(await apiFetch("/categories"));
    } catch (e) {
      return toolError(e);
    }
  }
);

server.registerTool(
  "list_places",
  {
    title: "Elenca luoghi",
    description:
      "Elenca i luoghi abbandonati salvati, con filtri opzionali per categoria, stato di visita, testo libero, o vicinanza a un punto.",
    inputSchema: {
      category: z.string().optional().describe("Chiave di una categoria esistente (vedi list_categories)"),
      visited: z.boolean().optional(),
      q: z.string().optional().describe("Cerca nel nome o nelle note"),
      near_lat: z.number().optional(),
      near_lng: z.number().optional(),
      radius_km: z.number().optional().describe("Default 10, usato solo insieme a near_lat/near_lng"),
      limit: z.number().int().max(200).optional()
    }
  },
  async (args) => {
    try {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(args)) if (v !== undefined) params.set(k, String(v));
      const data = await apiFetch(`/places?${params.toString()}`);
      return toolResult(data);
    } catch (e) {
      return toolError(e);
    }
  }
);

server.registerTool(
  "get_place",
  {
    title: "Dettaglio luogo",
    description: "Recupera un singolo luogo dal suo id.",
    inputSchema: { id: z.string().uuid() }
  },
  async ({ id }) => {
    try {
      return toolResult(await apiFetch(`/places/${id}`));
    } catch (e) {
      return toolError(e);
    }
  }
);

server.registerTool(
  "create_place",
  {
    title: "Crea luogo",
    description: "Crea un nuovo luogo abbandonato nello schedario.",
    inputSchema: {
      name: z.string(),
      lat: z.number(),
      lng: z.number(),
      category: z.string().optional().describe("Chiave di una categoria esistente (vedi list_categories), o una nuova stringa"),
      accessibility: z.enum(ACCESS_IDS).optional(),
      notes: z.string().optional(),
      tags: z.array(z.string()).optional(),
      source: z.string().optional()
    }
  },
  async (args) => {
    try {
      const data = await apiFetch("/places", { method: "POST", body: JSON.stringify(args) });
      return toolResult(data);
    } catch (e) {
      return toolError(e);
    }
  }
);

server.registerTool(
  "update_place",
  {
    title: "Aggiorna luogo",
    description:
      "Aggiorna uno o più campi di un luogo esistente — es. segnarlo visitato, aggiungere/correggere note, cambiare categoria o accessibilità.",
    inputSchema: {
      id: z.string().uuid(),
      name: z.string().optional(),
      lat: z.number().optional(),
      lng: z.number().optional(),
      category: z.string().optional(),
      accessibility: z.enum(ACCESS_IDS).optional(),
      notes: z.string().optional(),
      tags: z.array(z.string()).optional(),
      visited: z.boolean().optional(),
      visitCount: z.number().int().optional()
    }
  },
  async ({ id, ...patch }) => {
    try {
      const data = await apiFetch(`/places/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      return toolResult(data);
    } catch (e) {
      return toolError(e);
    }
  }
);

server.registerTool(
  "delete_place",
  {
    title: "Elimina luogo",
    description: "Elimina definitivamente un luogo dallo schedario.",
    inputSchema: { id: z.string().uuid() }
  },
  async ({ id }) => {
    try {
      await apiFetch(`/places/${id}`, { method: "DELETE" });
      return toolResult({ deleted: id });
    } catch (e) {
      return toolError(e);
    }
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("[fuori-rotta-mcp] pronto — in ascolto su stdio");
