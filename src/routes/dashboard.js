'use strict';

const db = require('../db');

module.exports = async function dashboardRoutes(app) {
  // GET /api/dashboard — dati home: fatturato annuo, crediti/debiti, scadenze prossime
  app.get('/', async (req) => {
    const anno = parseInt(req.query.anno || new Date().getFullYear(), 10);
    const oggi = new Date().toISOString().slice(0, 10);

    const fatturato = await db.query(
      `SELECT td.direzione,
              SUM(CASE WHEN td.codice LIKE 'NC%' THEN -d.imponibile ELSE d.imponibile END) AS imponibile,
              SUM(CASE WHEN td.codice LIKE 'NC%' THEN -d.iva ELSE d.iva END) AS iva,
              SUM(CASE WHEN td.codice LIKE 'NC%' THEN -d.totale_doc ELSE d.totale_doc END) AS totale
       FROM documenti d
       JOIN tab_documenti td ON td.id = d.tab_documento_id
       WHERE YEAR(d.data) = ? AND td.codice IN ('FA', 'FA-DDT', 'FA-PA', 'NC-PA')
       GROUP BY td.direzione`,
      [anno]
    );

    const crediti = await db.query(
      `SELECT COALESCE(SUM(s.importo),0) AS credito,
              SUM(CASE WHEN s.data < ? THEN 1 ELSE 0 END) AS scaduti,
              SUM(CASE WHEN s.data < ? THEN s.importo ELSE 0 END) AS scaduti_importo
       FROM scadenze s
       WHERE s.saldata = 0`,
      [oggi, oggi]
    );

    // scadenze aperte prossime (10 giorni) e scadute
    const prossime = await db.query(
      `SELECT s.id, s.data, s.importo, a.ragione_sociale, d.numero, td.codice AS tipo, d.data AS data_doc
       FROM scadenze s
       JOIN documenti d ON d.id = s.documento_id
       JOIN tab_documenti td ON td.id = d.tab_documento_id
       LEFT JOIN anagrafiche a ON a.id = d.anagrafica_id
       WHERE s.saldata = 0 AND s.data <= DATE_ADD(?, INTERVAL 10 DAY)
       ORDER BY s.data LIMIT 50`,
      [oggi]
    );

    const mesi = await db.query(
      `SELECT MONTH(d.data) AS mese,
              SUM(CASE WHEN td.codice LIKE 'NC%' THEN -d.imponibile ELSE d.imponibile END) AS imponibile,
              SUM(CASE WHEN td.codice LIKE 'NC%' THEN -d.iva ELSE d.iva END) AS iva
       FROM documenti d
       JOIN tab_documenti td ON td.id = d.tab_documento_id
       WHERE YEAR(d.data) = ? AND td.direzione = 'U' AND td.codice IN ('FA', 'FA-DDT', 'FA-PA', 'NC-PA')
       GROUP BY MONTH(d.data)`,
      [anno]
    );

    const trimestri = new Array(4).fill(0).map(() => ({ imponibile: 0, iva: 0 }));
    for (const m of mesi) {
      const i = parseInt(m.mese, 10);
      const t = Math.floor((i - 1) / 3);
      if (t >= 0 && t < 4) {
        trimestri[t].imponibile += parseFloat(m.imponibile) || 0;
        trimestri[t].iva += parseFloat(m.iva) || 0;
      }
    }

    const anni = await db.query('SELECT DISTINCT YEAR(data) AS anno FROM documenti ORDER BY anno DESC');

    return { anno, fatturato, crediti: crediti[0], prossime_scadenze: prossime, andamento_mensile: mesi, trimestri, anni, oggi };
  });

  // GET /api/dashboard/anni
  app.get('/anni', async () => db.query('SELECT DISTINCT YEAR(data) AS anno FROM documenti ORDER BY anno DESC'));
};