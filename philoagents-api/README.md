# Babilonia API

Backend Python per il gioco Babilonia: Il Segreto di Bobby.

Vedi [CLAUDE.md](../CLAUDE.md) per la documentazione tecnica completa.

## Modello in produzione

Dal 3 dicembre 2026 Babilonia usa OpenAI `gpt-6-luna` per i dialoghi e i
riassunti. La configurazione è:

```dotenv
LLM_PROVIDER=openai
LLM_MODEL=gpt-6-luna
LLM_MODEL_SUMMARY=gpt-6-luna
```

La factory imposta `reasoning_effort=none` e omette `temperature` per GPT-6 Luna,
così le chiamate Chat Completions supportano anche la funzione di vittoria di
Nicolò. Gli altri modelli mantengono i propri parametri.

Il backend è pubblicato come Worker + Container Cloudflare:
<https://babilonia-api.stefano-2b9.workers.dev>. I valori sono inoltrati al
container da `cf-worker/index.ts`. Dopo un aggiornamento della configurazione
il container deve ripartire; verificare il risultato con `GET /models/current`.

## Quick Start

```bash
# Con Docker (consigliato)
cd ..
make infrastructure-up

# Senza Docker
uv venv .venv && source .venv/bin/activate
uv pip install -e .
cp .env.example .env  # Configura le API keys
uv run fastapi run src/philoagents/infrastructure/api.py --port 8000
```

## Comandi Utili

```bash
make format-check    # Controlla formattazione
make format-fix      # Correggi formattazione
make lint-check      # Controlla linting
make lint-fix        # Correggi linting
make test            # Esegui test
```

## API Endpoints

| Endpoint | Metodo | Descrizione |
|----------|--------|-------------|
| `/ws/chat` | WebSocket | Chat streaming (primario) |
| `/chat` | POST | Chat non-streaming (fallback) |
| `/models/current` | GET | Provider LLM corrente |
| `/models/test` | POST | Testa un provider |
| `/reset-memory` | POST | Reset memoria conversazioni |
| `/debug/prompt-config` | GET | Verifica versione prompt |
