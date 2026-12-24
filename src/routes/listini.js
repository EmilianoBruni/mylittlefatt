'use strict';

const db = require('../db');

module.exports = async function listiniRoutes(app) {
  // GET /api/listini — tutti i listini attivi con le righe
  app.get('/', async () => {
    const listini = await db.query('SELECT id, codice, descrizione, direzione FROM tab_listini WHERE attivo = 1 ORDER BY codice');
    for (const l of listini) {
      l.righe = await db.query(
        `SELECT r.articolo_id, a.codice, a.descrizione, a.um, a.cod_iva, r.prezzo, r.sconto_pct
         FROM tab_listini_righe r JOIN articoli a ON a.id = r.articolo_id
         WHERE r.listino_id = ? ORDER BY r.pos`, [l.id]);
    }
    return listini;
  });

  // GET /api/listini/:id — dettaglio con righe
  app.get('/:id', async (req, reply) => {
    const rows = await db.query('SELECT id, codice, descrizione, direzione FROM tab_listini WHERE id = ?', [req.params.id]);
    if (!rows.length) return reply.code(404).send({ error: 'Listino non trovato' });
    const listino = rows[0];
    listino.righe = await db.query(
      `SELECT r.articolo_id, a.codice, a.descrizione, a.um, a.cod_iva, r.prezzo, r.sconto_pct
       FROM tab_listini_righe r JOIN articoli a ON a.id = r.articolo_id
       WHERE r.listino_id = ? ORDER BY r.pos`, [listino.id]);
    return listino;
  });

  // POST /api/listini — nuovo listino {codice, descrizione, direzione, righe:[{articolo_id, prezzo, sconto_pct}]}
  app.post('/', async (req, reply) => {
    const b = req.body || {};
    if (!b.codice || !b.descrizione) return reply.code(400).send({ error: 'codice e descrizione obbligatori' });
    const [res] = await db.withTransaction(async (conn) => {
      const [r] = await conn.execute(
        'INSERT INTO tab_listini (codice, descrizione, direzione, attivo) VALUES (?,?,?,1)',
        [b.codice, b.descrizione, b.direzione === 'I' ? 'I' : 'U']);
      const id = r.insertId;
      let pos = 0;
      for (const riga of (b.righe || [])) {
        await conn.execute(
          'INSERT IGNORE INTO tab_listini_righe (listino_id, articolo_id, prezzo, sconto_pct, pos) VALUES (?,?,?,?,?)',
          [id, riga.articolo_id, parseFloat(riga.prezzo) || 0, parseFloat(riga.sconto_pct) || 0, pos++]);
      }
      return [id];
    });
    return reply.code(201).send({ id: res[0] });
  });

  // PUT /api/listini/:id — sostituzione righe
  app.put('/:id', async (req, reply) => {
    const b = req.body || {};
    const existing = await db.query('SELECT id FROM tab_listini WHERE id = ?', [req.params.id]);
    if (!existing.length) return reply.code(404).send({ error: 'Listino non trovato' });
    await db.withTransaction(async (conn) => {
      if (b.descrizione !== undefined) {
        await conn.execute('UPDATE tab_listini SET descrizione = ? WHERE id = ?', [b.descrizione, req.params.id]);
      }
      if (b.righe) {
        await conn.execute('DELETE FROM tab_listini_righe WHERE listino_id = ?', [req.params.id]);
        let pos = 0;
        for (const riga of b.righe) {
          await conn.execute(
            'INSERT INTO tab_listini_righe (listino_id, articolo_id, prezzo, sconto_pct, pos) VALUES (?,?,?,?,?)',
            [req.params.id, riga.articolo_id, parseFloat(riga.prezzo) || 0, parseFloat(riga.sconto_pct) || 0, pos++]);
        }
      }
    });
    return { ok: true };
  });

  // DELETE /api/listini/:id
  app.delete('/:id', async (req, reply) => {
    const existing = await db.query('SELECT id FROM tab_listini WHERE id = ?', [req.params.id]);
    if (!existing.length) return reply.code(404).send({ error: 'Listino non trovato' });
    await db.query('DELETE FROM tab_listini WHERE id = ?', [req.params.id]);
    return reply.code(204).send();
  });
};

function rigza_price(r) { return r.prezzo; }
function rigza_sconto(r) { return r.sconto_pct; }