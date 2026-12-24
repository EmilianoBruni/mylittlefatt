'use strict';

const db = require('../db');

// Campi anagrafica ammessi in insert/update
const CAMPI = [
  'codice', 'tipo', 'attivo', 'ragione_sociale', 'nome', 'cognome',
  'indirizzo', 'cap', 'comune', 'provincia', 'stato', 'nazione',
  'partita_iva', 'codice_fiscale', 'codice_destinatario', 'pec',
  'persona_giuridica', 'tipo_fe', 'data_nascita', 'luogo_nascita', 'sesso',
  'metodo_pagamento_id', 'sconto_pct', 'listino', 'cod_iva', 'dicitura',
  'banca', 'agenzia', 'iban', 'bic', 'banca_cliente', 'riferimento_persona',
  'telefono1', 'telefono2', 'telefono3', 'email1', 'email2', 'sito_web',
  'campo1', 'campo2', 'campo3', 'campo4', 'campo5', 'campo6', 'note',
];

async function nextCodice() {
  const rows = await db.query('SELECT codice FROM anagrafiche ORDER BY CAST(codice AS UNSIGNED) DESC LIMIT 1');
  if (!rows.length) return '00001';
  const n = parseInt(rows[0].codice, 10) + 1;
  return String(n).padStart(5, '0');
}

function pick(body, campi = CAMPI) {
  const out = {};
  for (const c of campi) {
    if (body[c] !== undefined) out[c] = body[c] === '' ? null : body[c];
  }
  return out;
}

module.exports = async function anagraficheRoutes(app) {
  // GET /api/anagrafiche?search=&tipo=&attivo=&limit=&offset=
  app.get('/', async (req) => {
    const { search, tipo, attivo } = req.query;
    const limit = Math.min(parseInt(req.query.limit || '250', 10), 5000);
    const offset = parseInt(req.query.offset || '0', 10);
    const where = [];
    const params = [];
    if (search) { where.push('ragione_sociale LIKE ?'); params.push(`%${search}%`); }
    if (tipo) { where.push('tipo IN (?, 3)'); params.push(tipo); }
    if (attivo !== undefined && attivo !== '') { where.push('attivo = ?'); params.push(attivo ? 1 : 0); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const rows = await db.query(
      `SELECT * FROM anagrafiche ${w} ORDER BY ragione_sociale LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const cnt = await db.query(`SELECT COUNT(*) AS n FROM anagrafiche ${w}`, params);
    return { totale: cnt[0].n, righe: rows };
  });

  // GET /api/anagrafiche/prossimo-codice
  app.get('/prossimo-codice', async () => ({ codice: await nextCodice() }));

  // GET /api/anagrafiche/:id
  app.get('/:id', async (req, reply) => {
    const rows = await db.query('SELECT * FROM anagrafiche WHERE id = ?', [req.params.id]);
    if (!rows.length) return reply.code(404).send({ error: 'Anagrafica non trovata' });
    const riga = rows[0];
    riga.destinatari = await db.query(
      'SELECT * FROM anagrafiche_destinatari WHERE anagrafica_id = ? ORDER BY predefinito DESC, denominazione',
      [req.params.id]
    );
    return riga;
  });

  // POST /api/anagrafiche
  app.post('/', async (req, reply) => {
    const data = pick(req.body || {});
    if (!data.ragione_sociale) return reply.code(400).send({ error: 'ragione_sociale obbligatoria' });
    if (!data.codice) data.codice = await nextCodice();
    data.tipo = data.tipo ?? 1;
    data.attivo = data.attivo ?? 1;
    const cols = Object.keys(data);
    const id = await db.insert(
      `INSERT INTO anagrafiche (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
      Object.values(data)
    );
    return reply.code(201).send({ id });
  });

  // PUT /api/anagrafiche/:id
  app.put('/:id', async (req, reply) => {
    const data = pick(req.body || {});
    if (!Object.keys(data).length) return reply.code(400).send({ error: 'Nessun campo da aggiornare' });
    const cols = Object.keys(data);
    await db.execute(
      `UPDATE anagrafiche SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE id = ?`,
      [...Object.values(data), req.params.id]
    );
    return { ok: true };
  });

  // DELETE /api/anagrafiche/:id
  app.delete('/:id', async (req, reply) => {
    const doc = await db.query('SELECT COUNT(*) AS n FROM documenti WHERE anagrafica_id = ?', [req.params.id]);
    if (doc[0].n > 0) return reply.code(409).send({ error: `Anagrafica utilizzata in ${doc[0].n} documenti`, doc_count: doc[0].n });
    await db.execute('DELETE FROM anagrafiche WHERE id = ?', [req.params.id]);
    return { ok: true };
  });

  // --- Destinatari ---
  app.post('/:id/destinatari', async (req, reply) => {
    const b = req.body || {};
    if (!b.denominazione) return reply.code(400).send({ error: 'denominazione obbligatoria' });
    const id = await db.insert(
      `INSERT INTO anagrafiche_destinatari (anagrafica_id, denominazione, indirizzo, cap, comune, provincia, nazione, telefono, note)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [req.params.id, b.denominazione, b.indirizzo || null, b.cap || null, b.comune || null,
       b.provincia || null, b.nazione || 'IT', b.telefono || null, b.note || null]
    );
    return reply.code(201).send({ id });
  });

  app.put('/:id/destinatari/:did', async (req, reply) => {
    const b = req.body || {};
    const campi = ['denominazione', 'indirizzo', 'cap', 'comune', 'provincia', 'nazione', 'telefono', 'note'];
    const set = [];
    const vals = [];
    for (const c of campi) if (b[c] !== undefined) { set.push(`${c} = ?`); vals.push(b[c]); }
    if (!set.length) return reply.code(400).send({ error: 'Nessun campo da aggiornare' });
    await db.execute(
      `UPDATE anagrafiche_destinatari SET ${set.join(', ')} WHERE id = ? AND anagrafica_id = ?`,
      [...vals, req.params.did, req.params.id]
    );
    return { ok: true };
  });

  app.delete('/:id/destinatari/:did', async (req) => {
    await db.execute('DELETE FROM anagrafiche_destinatari WHERE id = ? AND anagrafica_id = ?', [req.params.did, req.params.id]);
    return { ok: true };
  });
};