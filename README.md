# MyLittleFatt

Gestionale fatture italiana:
Node.js + Fastify + MariaDB, UI SPA vanilla JS.

## Funzionalità

- **Elenco Documenti** — fatture, note di credito, DDT, preventivi, ordini (uscita/ingresso),
  numerazioni automatiche per serie/anno, righe documento con sconti e aliquota IVA,
  scadenze generate automaticamente dal metodo di pagamento (GG FM/DF).
- **Clienti / Fornitori** — anagrafiche complete (ragione sociale, PF/GI, SDI/PEC,
  dati nascita, metodi di pagamento, sconti/listini, campi personalizzati, destinatari).
- **Scadenzario** — residuo/pagato, filtri per data e ragione sociale, segna-saldatura.
- **Magazzino** — articoli con giacenza e soglia, movimenti di carica/scarica, sottoscorta.
- **Configurazioni** — dati azienda, tipi documento, aliquote IVA, metodi pagamento,
  unità di misura, diciture, banche.
- **Home** — fatturato annuo, crediti aperti/scaduti, prossime scadenze, sottoscorta.

## Docker

Immagine pronta su Docker Hub: **`ebruni/mylittlefatt`** (DB escluso, si collega a un MariaDB esistente).

```bash
# con docker compose (consigliato)
cd docker
cp .env.example .env    # inserisci host/utente/password del tuo MariaDB
docker compose up -d    # usa l'immagine ebruni/mylittlefatt:latest

# oppure da solo
docker run -d --name mylittlefatt -p 3000:3000 \
  -e MYLF_DB_HOST=tuo-mariadb -e MYLF_DB_USER=... -e MYLF_DB_PASS=... -e MYLF_DB_NAME=... \
  ebruni/mylittlefatt:latest
```

Variabili d'ambiente (tutte opzionali, default `localhost`/`mylittlefatt`):

| Variabile | Default |
|---|---|
| `MYLF_DB_HOST` | `localhost` |
| `MYLF_DB_PORT` | `3306` |
| `MYLF_DB_USER` | `mylittlefatt` |
| `MYLF_DB_PASS` | — |
| `MYLF_DB_NAME` | `mylittlefatt` |
| `MYLF_PORT` | `3000` |

Build locale: `docker build -f docker/Dockerfile -t ebruni/mylittlefatt .` (dalla root del repo).

## Requisiti

- Node.js ≥ 20
- MariaDB ≥ 10.6 con un database e un utente dedicato

## Setup

```bash
npm install

# configura la connessione (oppure esporta le variabili MYLF_DB_*)
# di default punta a localhost/mylittlefatt
mysql -h localhost -u mylittlefatt -p mylittlefatt < db/schema.sql
mysql -h localhost -u mylittlefatt -p mylittlefatt < db/seed.sql

npm start        # → http://localhost:3000
# oppure in development con riavvio automatico:
npm run dev
```

## Variabili d'ambiente

| Variabile | Default |
|---|---|
| `MYLF_HOST` | `0.0.0.0` |
| `MYLF_PORT` | `3000` |
| `MYLF_DB_HOST` | `localhost` |
| `MYLF_DB_PORT` | `3306` |
| `MYLF_DB_USER` | `mylittlefatt` |
| `MYLF_DB_PASS` | — (vedi `src/config.js`) |
| `MYLF_DB_NAME` | `mylittlefatt` |

## API (prefisso `/api`)

| Metodo | Endpoint | Descrizione |
|---|---|---|
| GET | `/dashboard` | Dati home |
| GET/POST | `/documenti` | Elenco / creazione documento |
| GET/PUT/DELETE | `/documenti/:id` | Dettaglio / modifica / eliminazione |
| GET/POST | `/anagrafiche` | Elenco / creazione anagrafica |
| GET/PUT/DELETE | `/anagrafiche/:id` | Dettaglio / modifica / eliminazione |
| GET | `/scadenze` | Scadenzario (filtri `da`, `a`, `search`, `aperte`) |
| PUT/DELETE | `/scadenze/:id` | Saldata / eliminazione scadenza |
| GET/POST/PUT/DELETE | `/config/tabelle[/:nome][/:codice]` | Tabelle riferimento |
| GET/PUT | `/config/settings` | Configurazione generale |
| GET/POST/PUT/DELETE | `/articoli`, `/articoli/:id` | Magazzino |
| GET/POST | `/articoli/movimenti[/lista]` | Movimenti magazzino |

## Struttura

```
db/            schema.sql, seed.sql, apply.py (init rapido)
src/
  server.js    bootstrap Fastify
  config.js    configurazione (env)
  db.js        pool mysql2 + helper query/transaction
  routes/      anagrafiche, documenti, scadenzario, config, articoli, dashboard
public/        SPA (index.html, css, js/views per sezione)
```

## Note

- I numeri documento sono progressivi per (tipo, serie, anno) con lock transazionale.
- La scadenza automatica usa il metodo di pagamento: `giorni` + `fine_mese` (GG FM/DF)
  es. 30 GG FM → ultimo giorno del mese + 30 gg, fine mese).
- Le scadenze manuali del documento hanno priorità su quella generata.