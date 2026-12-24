'use strict';

const db = require('../db');

module.exports = async function articoliRoutes(app) {
  // GET /api/articoli?search=&attivo=&sottoscorta=1&limit=&offset=
  app.get('/', async (req) => {
    const { search, attivo, sottoscorta } = req.query;
    const limit = Math.min(parseInt(req.query.limit || '250', 10), 5000);
    const offset = parseInt(req.query.offset || '0', 10);
    const where = [];
    const params = [];
    if (search) { where.push('(descrizione LIKE ? OR codice LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
    if (attivo !== undefined && attivo !== '') { where.push('attivo = ?'); params.push(attivo ? 1 : 0); }
    if (sottoscorta) { where.push('giacenza <= soglia_giacenza'); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const rows = await db.query(`SELECT * FROM articoli ${w} ORDER BY descrizione LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const cnt = await db.query(`SELECT COUNT(*) AS n FROM articoli ${w}`, params);
    return { totale: cnt[0].n, righe: rows };
  });

  app.get('/:id', async (req, reply) => {
    const rows = await db.query('SELECT * FROM articoli WHERE id = ?', [req.params.id]);
    if (!rows.length) return reply.code(404).send({ error: 'Articolo non trovato' });
    return rows[0];
  });

  app.post('/', async (req, reply) => {
    const b = req.body || {};
    if (!b.descrizione) return reply.code(400).send({ error: 'descrizione obbligatoria' });
    const id = await db.insert(
      `INSERT INTO articoli (codice, descrizione, um, attivo, prezzo_vendita, prezzo_acquisto, sconto_pct, cod_iva, giacenza, soglia_giacenza)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [b.codice || null, b.descrizione, b.um || null, b.attivo ?? 1,
       parseFloat(b.prezzo_vendita) || 0, parseFloat(b.prezzo_acquisto) || 0,
       parseFloat(b.sconto_pct) || 0, b.cod_iva || '22',
       parseFloat(b.giacenza) || 0, parseFloat(b.soglia_giacenza) || 0]
    );
    return reply.code(201).send({ id });
  });

  app.put('/:id', async (req, reply) => {
    const b = req.body || {};
    const campi = ['codice', 'descrizione', 'um', 'attivo', 'prezzo_vendita', 'prezzo_acquisto', 'sconto_pct', 'cod_iva', 'giacenza', 'soglia_giacenza'];
    const set = [];
    const vals = [];
    for (const c of campi) {
      if (b[c] !== undefined) {
        let v = b[c];
        if (v === '') v = null;
        if (['prezzo_vendita', 'prezzo_acquisto', 'sconto_pct', 'giacenza', 'soglia_giacenza'].includes(c)) v = parseFloat(v) || 0;
        set.push(`${c} = ?`); vals.push(v);
      }
    }
    if (!set.length) return reply.code(400).send({ error: 'Nessun campo da aggiornare' });
    vals.push(req.params.id);
    await db.execute(`UPDATE articoli SET ${set.join(', ')} WHERE id = ?`, vals);
    return { ok: true };
  });

  app.delete('/:id', async (req, reply) => {
    const mv = await db.query('SELECT COUNT(*) AS n FROM movimenti_articoli WHERE articolo_id = ?', [req.params.id]);
    if (mv[0].n > 0) return reply.code(409).send({ error: `Articolo con ${mv[0].n} movimenti: disattivarlo invece di eliminarlo` });
    await db.execute('DELETE FROM articoli WHERE id = ?', [req.params.id]);
    return { ok: true };
  });

  // GET /api/articoli/:id/movimenti
  app.get('/:id/movimenti', async (req) => {
    return db.query(
      `SELECT m.*, d.numero AS doc_numero, td.codice AS doc_tipo, a.ragione_sociale
       FROM movimenti_articoli m
       LEFT JOIN documenti d ON d.id = m.documento_id
       LEFT JOIN tab_documenti td ON td.id = d.tab_documento_id
       LEFT JOIN anagrafiche a ON a.id = d.anagrafica_id
       WHERE m.articolo_id = ? ORDER BY m.data_mov DESC, m.id DESC LIMIT 200`,
      [req.params.id]
    );
  });

  // GET /api/articoli/movimenti/lista — tutti i movimenti
  app.get('/movimenti/lista', async (req) => {
    const limit = Math.min(parseInt(req.query.limit || '250', 10), 5000);
    const offset = parseInt(req.query.offset || '0', 10);
    return db.query(
      `SELECT m.*, art.descrizione AS articolo_descrizione, art.codice AS articolo_codice,
              d.numero AS doc_numero, td.codice AS doc_tipo, a.ragione_sociale
       FROM movimenti_articoli m
       JOIN articoli art ON art.id = m.articolo_id
       LEFT JOIN documenti d ON d.id = m.documento_id
       LEFT JOIN tab_documenti td ON td.id = d.tab_documento_id
       LEFT JOIN anagrafiche a ON a.id = d.anagrafica_id
       ORDER BY m.data_mov DESC, m.id DESC LIMIT ? OFFSET ?`,
      [limit, offset]
    );
  });

  // POST /api/articoli/movimenti — inserimento manuale
  app.post('/movimenti', async (req, reply) => {
    const b = req.body || {};
    if (!b.articolo_id || !b.data_mov) return reply.code(400).send({ error: 'articolo_id e data_mov obbligatori' });
    const qta = parseFloat(b.quantita) || 0;
    await db.withTransaction(async (conn) => {
      await conn.execute(
        'INSERT INTO movimenti_articoli (data_mov, articolo_id, documento_id, quantita, prezzo_unitario, note) VALUES (?,?,?,?,?,?)',
        [b.data_mov, b.articolo_id, b.documento_id || null, qta, b.prezzo_unitario != null ? parseFloat(b.prezzo_unitario) : null, b.note || null]
      );
      await conn.execute('UPDATE articoli SET giacenza = giacenza + ? WHERE id = ?', [qta, b.articolo_id]);
    });
    return reply.code(201).send({ ok: true });
  });
};