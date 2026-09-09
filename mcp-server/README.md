# Fuori Rotta — server MCP

Espone i tuoi luoghi (leggere, creare, aggiornare, eliminare) a un client MCP. Gira in locale sul tuo computer come processo a parte, un'istanza per client — non su Vercel.

## Prerequisiti

1. Il resto del progetto già deployato (vedi `../DEPLOY.md`), con `/api/places` raggiungibile.
2. Un token da agente: nell'app → Impostazioni → **"Accesso per agenti IA"** → Genera token. Il valore in chiaro (`frk_...`) si vede solo lì, una volta sola — copialo subito.

## Installazione

```bash
cd mcp-server
npm install
```

## Configurazione

Il server legge due variabili d'ambiente:

- `FUORI_ROTTA_API_BASE` — es. `https://tuo-dominio.vercel.app/api`
- `FUORI_ROTTA_API_TOKEN` — il token `frk_...` generato nell'app

Come passargliele dipende dal client MCP. Esempio per **Claude Desktop** (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "fuori-rotta": {
      "command": "node",
      "args": ["/percorso/assoluto/a/mcp-server/index.js"],
      "env": {
        "FUORI_ROTTA_API_BASE": "https://tuo-dominio.vercel.app/api",
        "FUORI_ROTTA_API_TOKEN": "frk_xxxxxxxxxxxx"
      }
    }
  }
}
```

Altri client MCP (o framework agentici che sanno lanciare un server MCP via stdio) usano una configurazione dello stesso tipo — comando, argomenti, variabili d'ambiente.

## Strumenti esposti

- `list_places` — filtri per categoria, stato visita, testo libero, vicinanza a un punto
- `get_place` — dettaglio di un luogo dato l'id
- `create_place` — crea un nuovo luogo
- `update_place` — aggiorna campi (segna visitato, note, categoria, accessibilità…)
- `delete_place` — elimina un luogo

## E se il mio client/modello non parla MCP?

Non tutti i client (soprattutto setup con Mistral, Hermes o modelli locali via framework custom) hanno un client MCP integrato. In quel caso salta questa cartella e usa direttamente la REST API sotto `/api/places`, descritta in `../openapi.json` — funziona con qualunque framework di tool-calling in grado di leggere una spec OpenAPI (LangChain, GPT Actions, agent framework custom, ecc.), stesso token `frk_...` nell'header `Authorization: Bearer`.

## Limiti onesti

- Nessun controllo di scrittura oltre l'autenticazione: un agente con questo token può creare, modificare ed **eliminare** qualunque luogo dell'account a cui appartiene il token. Non c'è modalità "sola lettura" — se ti serve, è una modifica semplice (basta che il server rifiuti le chiamate a `update_place`/`delete_place`/`create_place`).
- Un token compromesso va revocato dall'app (Impostazioni → lista token → Revoca): niente scadenza automatica, dura finché non lo revochi tu.
