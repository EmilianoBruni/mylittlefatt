'use strict';

const db = require('../db');

module.exports = async function scadenzeRoutes(app) {
  // GET /api/scadenze?da=&a=&search=&saldata=&aperte=1&limit=&offset=
  app.get('/', async (req) => {
    const { da, a, search, saldata, aperte, doc } = req.query;
    const limit = Math.min(parseInt(req.query.limit || '250', 10), 5000);
    const offset = parseInt(req.query.offset || '0', 10);
    const where = [];
    const params = [];
    if (da) { where.push('YEAR(s.data) >= ?'); params.push(da); }
    if (a) { where.push('YEAR(s.data) <= ?'); params.push(a); }
    if (search) { where.push('a.ragione_sociale LIKE ?'); params.push(`%${search}%`); }
    if (saldata !== undefined && saldata !== '') { where.push('s.saldata = ?'); params.push(saldata ? 1 : 0); }
    if (aperte) { where.push('s.saldata = 0'); }
    if (doc) { where.push('s.documento_id = ?'); params.push(doc); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const rows = await db.query(
      `SELECT s.*, d.data AS data_documento, td.codice AS tipo_codice, d.numero,
              a.id AS anagrafica_id, a.ragione_sociale
       FROM scadenze s
       JOIN documenti d ON d.id = s.documento_id
       JOIN tab_documenti td ON td.id = d.tab_documento_id
       LEFT JOIN anagrafiche a ON a.id = d.anagrafica_id
       ${w}
       ORDER BY s.data, a.ragione_sociale
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const cnt = await db.query(
      `SELECT COUNT(*) AS n FROM scadenze s JOIN documenti d ON d.id=s.documento_id JOIN tab_documenti td ON td.id=d.tab_documento_id LEFT JOIN anagrafiche a ON a.id=d.anagrafica_id ${w}`,
      params
    );
    const tot = await db.query(
      `SELECT
         SUM(CASE WHEN s.saldata = 0 THEN s.importo ELSE 0 END) AS residuo,
         SUM(CASE WHEN s.saldata = 1 THEN s.importo ELSE 0 END) AS pagato,
         SUM(s.importo) AS totale
       FROM scadenze s JOIN documenti d ON d.id=s.documento_id JOIN tab_documenti td ON td.id=d.tab_documento_id LEFT JOIN anagrafiche a ON a.id=d.anagrafica_id ${w}`,
      params
    );
    return { totale: cnt[0].n, totali: tot[0], righe: rows };
  });

  // PUT /api/scadenze/:id — segna saldata / modifica
  app.put('/:id', async (req, reply) => {
    const b = req.body || {};
    const set = [];
    const vals = [];
    for (const c of ['data', 'descrizione', 'importo', 'visibile', 'nascondi_stampa']) {
      if (b[c] !== undefined) { set.push(`${c} = ?`); vals.push(b[c]); }
    }
    if (b.saldata !== undefined) {
      set.push('saldata = ?', 'data_saldatura = ?');
      vals.push(b.saldata ? 1 : 0, b.saldata ? (b.data_saldatura || new Date().toISOString().slice(0, 10)) : null);
    }
    if (!set.length) return reply.code(400).send({ error: 'Nessun campo da aggiornare' });
    vals.push(req.params.id);
    await db.execute(`UPDATE scadenze SET ${set.join(', ')} WHERE id = ?`, vals);
    return { ok: true };
  });

  // DELETE /api/scadenze/:id
  app.delete('/:id', async (req) => {
    await db.execute('DELETE FROM scadenze WHERE id = ?', [req.params.id]);
    return { ok: true };
  });
};