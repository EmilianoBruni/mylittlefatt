'use strict';

const db = require('../db');

const TABELLE = {
  documenti: { table: 'tab_documenti', campi: ['id', 'codice', 'descrizione', 'direzione', 'serie', 'attivo', 'predefinito', 'colore'], ordine: 'codice' },
  iva: { table: 'tab_aliquote_iva', campi: ['codice', 'aliquota', 'descrizione', 'attivo'], ordine: 'codice' },
  pagamenti: { table: 'tab_pagamenti', campi: ['id', 'codice', 'descrizione', 'giorni', 'fine_mese', 'tipo', 'attivo'], ordine: 'codice' },
  um: { table: 'tab_unita_misura', campi: ['id', 'codice', 'descrizione', 'attivo'], ordine: 'codice' },
  dicitura: { table: 'tab_dicitura', campi: ['id', 'codice', 'descrizione', 'attivo'], ordine: 'codice' },
  banche: { table: 'tab_banche', campi: ['agenzia', 'iban', 'bic', 'intestazione', 'attivo'], ordine: 'agenzia' },
};

module.exports = async function configRoutes(app) {
  // GET /api/config/tabelle
  app.get('/tabelle', async () => {
    const out = {};
    for (const [nome, { table, campi }] of Object.entries(TABELLE)) {
      const cols = campi.join(', ');
      const t0 = TABELLE[nome];
      out[nome] = await db.query(`SELECT ${cols} FROM ${table} ORDER BY ${t0.ordine || 'codice'}`);
    }
    return out;
  });

  // GET /api/config/tabelle/:nome
  app.get('/tabelle/:nome', async (req, reply) => {
    const t = TABELLE[req.params.nome];
    if (!t) return reply.code(404).send({ error: 'Tabella sconosciuta' });
    const cols = t.campi.join(', ');
    return db.query(`SELECT ${cols} FROM ${t.table} ORDER BY ${t.ordine || 'id'}`);
  });

  // POST /api/config/tabelle/:nome
  app.post('/tabelle/:nome', async (req, reply) => {
    const t = TABELLE[req.params.nome];
    if (!t) return reply.code(404).send({ error: 'Tabella sconosciuta' });
    const data = {};
    for (const c of t.campi) if (req.body[c] !== undefined) data[c] = req.body[c] === '' ? null : req.body[c];
    if (!Object.keys(data).length) return reply.code(400).send({ error: 'Nessun campo' });
    const cols = Object.keys(data);
    const id = await db.insert(
      `INSERT INTO ${t.table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
      Object.values(data)
    );
    return reply.code(201).send({ id });
  });

  // PUT /api/config/tabelle/:nome/:codice — update per codice (o iban per banche)
  app.put('/tabelle/:nome/:codice', async (req, reply) => {
    const t = TABELLE[req.params.nome];
    if (!t) return reply.code(404).send({ error: 'Tabella sconosciuta' });
    const keyCol = req.params.nome === 'banche' ? 'iban' : 'codice';
    const data = {};
    for (const c of t.campi) {
      if (req.body[c] !== undefined && c !== keyCol) data[c] = req.body[c] === '' ? null : req.body[c];
    }
    if (!Object.keys(data).length) return reply.code(400).send({ error: 'Nessun campo' });
    const cols = Object.keys(data);
    await db.execute(
      `UPDATE ${t.table} SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE ${keyCol} = ?`,
      [...Object.values(data), req.params.codice]
    );
    return { ok: true };
  });

  // DELETE /api/config/tabelle/:nome/:codice
  app.delete('/tabelle/:nome/:codice', async (req, reply) => {
    const t = TABELLE[req.params.nome];
    if (!t) return reply.code(404).send({ error: 'Tabella sconosciuta' });
    const keyCol = req.params.nome === 'banche' ? 'iban' : 'codice';
    await db.execute(`DELETE FROM ${t.table} WHERE ${keyCol} = ?`, [req.params.codice]);
    return { ok: true };
  });

  // --- Settings generali ---
  app.get('/settings', async () => {
    const rows = await db.query('SELECT chiave, valore FROM settings');
    const out = {};
    for (const r of rows) out[r.chiave] = r.valore;
    return out;
  });

  app.put('/settings', async (req) => {
    for (const [k, v] of Object.entries(req.body || {})) {
      await db.execute(
        'INSERT INTO settings (chiave, valore) VALUES (?,?) ON DUPLICATE KEY UPDATE valore = VALUES(valore)',
        [k, v === null || v === undefined ? '' : String(v)]
      );
    }
    return { ok: true };
  });
};