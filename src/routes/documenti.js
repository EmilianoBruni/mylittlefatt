'use strict';
const { generaPdf, nomeFile } = require('./stampa');

const db = require('../db');

// Risolve il metodo di pagamento: accetta id numerico o codice (es. '01')
async function risolveMetodoPagamento(conn, v) {
  if (!v) return null;
  if (/^\d+$/.test(v) && Number(v) > 1000) return Number(v); // id classico
  const [rows] = await conn.execute('SELECT id FROM tab_pagamenti WHERE codice = ?', [String(v)]);
  return rows.length ? rows[0].id : null;
}

// Calcola la data di scadenza da un metodo di pagamento
function calcolaScadenza(dataDoc, metodo) {
  if (!metodo || !metodo.giorni) return dataDoc;
  const d = new Date(dataDoc);
  d.setDate(d.getDate() + metodo.giorni);
  if (metodo.fine_mese) {
    // fine mese
    return new Date(d.getFullYear(), d.getMonth() + 1, 0);
  }
  return d;
}

function fmtDate(d) {
  const dt = new Date(d);
  const p = n => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
}

async function prossimaNumerazione(conn, tabDocId, serie, anno) {
  const [rows] = await conn.execute(
    'SELECT ultimo FROM numerazioni WHERE tab_documento_id = ? AND serie = ? AND anno = ? FOR UPDATE',
    [tabDocId, serie, anno]
  );
  if (!rows.length) {
    await conn.execute(
      'INSERT INTO numerazioni (tab_documento_id, serie, anno, ultimo) VALUES (?,?,?,1)',
      [tabDocId, serie, anno]
    );
    return 1;
  }
  const nuovo = rows[0].ultimo + 1;
  await conn.execute('UPDATE numerazioni SET ultimo = ? WHERE tab_documento_id = ? AND serie = ? AND anno = ?',
    [nuovo, tabDocId, serie, anno]);
  return nuovo;
}

function calcolaRighe(voci) {
  let imponibile = 0, iva = 0;
  const righe = (voci || []).map((v, i) => {
    const qta = parseFloat(v.quantita) || 0;
    const prezzo = parseFloat(v.prezzo) || 0;
    const sc = parseFloat(v.sconto_pct) || 0;
    const imp = Math.round(qta * prezzo * (1 - sc / 100) * 100) / 100;
    const aliquotaRow = parseFloat(v.cod_iva);
    const isN = isNaN(aliquotaRow);
    const ali = isN ? 0 : aliquotaRow;
    const ivaRiga = isN ? 0 : Math.round(imp * ali) / 100;
    imponibile += imp;
    iva += ivaRiga;
    return { ...v, pos: i, imponibile: imp, iva_calcolata: ivaRiga };
  });
  // ritenuta d'acconto: % e base a documento; il flag sulla riga decide se entra nella base (vedi calcolaRitenuta).
  return {
    righe,
    imponibile: Math.round(imponibile * 100) / 100,
    iva: Math.round(iva * 100) / 100,
  };
}

// Calcola la ritenuta d'acconto del documento: % a documento, base = somma imponibili delle righe con flag, sul = % della base
function calcolaRitenuta(righe, opts) {
  const pct = Math.abs(parseFloat(opts.ritenuta_pct) || 0);
  if (!pct) return { ritenuta: 0, ritenuta_pct: 0, ritenuta_sul_pct: 100 };
  const sul = Math.min(100, Math.max(0, parseFloat(opts.ritenuta_sul_pct) || 100));
  const base = righe.reduce((s, r) => s + (r.ritenuta_flag ? Number(r.imponibile) : 0), 0);
  const tot = Math.round(base * (sul / 100) * pct) / 100;
  return { ritenuta: -tot, ritenuta_pct: pct, ritenuta_sul_pct: sul };
}

module.exports = async function documentiRoutes(app) {
  // GET /api/documenti?search=&anno=&direzione=&tipo=&limit=&offset=
  app.get('/', async (req) => {
    const { search, anno, direzione, tipo } = req.query;
    const limit = Math.min(parseInt(req.query.limit || '250', 10), 5000);
    const offset = parseInt(req.query.offset || '0', 10);
    const where = [];
    const params = [];
    if (search) { where.push('a.ragione_sociale LIKE ?'); params.push(`%${search}%`); }
    if (anno) {
      const anni = String(anno).split(',').map(s => s.trim()).filter(Boolean);
      if (anni.length > 1) { where.push(`YEAR(d.data) IN (${anni.map(() => '?').join(',')})`); params.push(...anni); }
      else if (anni.length === 1) { where.push('YEAR(d.data) = ?'); params.push(anni[0]); }
    }
    if (direzione) { where.push('d.direzione = ?'); params.push(direzione); }
    if (tipo) {
      const tipi = String(tipo).split(',').map(s => s.trim()).filter(Boolean);
      if (tipi.length > 1) { where.push(`td.codice IN (${tipi.map(() => '?').join(',')})`); params.push(...tipi); }
      else if (tipi.length === 1) { where.push('td.codice = ?'); params.push(tipi[0]); }
    }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const rows = await db.query(
      `SELECT d.id, td.codice AS tipo_codice, td.descrizione AS tipo_descrizione, td.colore AS tipo_colore, d.numero, d.serie,
              d.data, d.direzione, d.anagrafica_id, a.codice AS anagrafica_codice, a.ragione_sociale,
              a.codice_destinatario, d.imponibile, d.iva, d.totale_doc, d.netto_pagare,
              (SELECT COUNT(*) FROM scadenze s WHERE s.documento_id = d.id AND s.saldata = 0) AS scadenze_aperte,
              (SELECT MIN(s.data) FROM scadenze s WHERE s.documento_id = d.id AND s.saldata = 0) AS prossima_scadenza
       FROM documenti d
       JOIN tab_documenti td ON td.id = d.tab_documento_id
       LEFT JOIN anagrafiche a ON a.id = d.anagrafica_id
       ${w}
       ORDER BY d.data DESC, d.numero DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const cnt = await db.query(`SELECT COUNT(*) AS n FROM documenti d JOIN tab_documenti td ON td.id=d.tab_documento_id LEFT JOIN anagrafiche a ON a.id=d.anagrafica_id ${w}`, params);
    return { totale: cnt[0].n, righe: rows };
  });

  // GET /api/documenti/anni
  app.get('/anni', async () => db.query('SELECT DISTINCT YEAR(data) AS anno FROM documenti ORDER BY anno DESC'));

  // GET /api/documenti/:id
  // GET /api/documenti/prossimo-numero?tipo=FA&anno=2026 — suggerisce il prossimo numero
  app.get('/prossimo-numero', async (req, reply) => {
    const { tipo, anno } = req.query;
    if (!tipo) return reply.code(400).send({ error: 'tipo richiesto' });
    const tds = await db.query('SELECT * FROM tab_documenti WHERE codice = ?', [tipo]);
    if (!tds.length) return reply.code(404).send({ error: 'Tipo documento non trovato' });
    const td = tds[0];
    const a = anno || new Date().getFullYear();
    // massimo numero effettivamente usato per tipo/serie/anno (la numerazione puo' essere indietro)
    const mx = await db.query(
      `SELECT COALESCE(MAX(CAST(numero AS UNSIGNED)), 0) AS maxn FROM documenti
       WHERE tab_documento_id = ? AND (serie = ? OR (serie = '' AND ? = '')) AND YEAR(data) = ?`,
      [td.id, td.serie || '', td.serie || '', a]);
    const n = parseInt(mx[0].maxn, 10) || 0;
    return { numero: n + 1 };
  });

  app.get('/:id', async (req, reply) => {
    const rows = await db.query(
      `SELECT d.*, td.codice AS tipo_codice, td.descrizione AS tipo_descrizione, td.colore AS tipo_colore, td.serie AS tipo_serie,
              a.codice AS anagrafica_codice, a.ragione_sociale,
              mp.descrizione AS metodo_pagamento_descrizione
       FROM documenti d
       JOIN tab_documenti td ON td.id = d.tab_documento_id
       LEFT JOIN anagrafiche a ON a.id = d.anagrafica_id
       LEFT JOIN tab_pagamenti mp ON mp.id = d.metodo_pagamento_id
       WHERE d.id = ?`,
      [req.params.id]
    );
    if (!rows.length) return reply.code(404).send({ error: 'Documento non trovato' });
    const doc = rows[0];
    doc.voci = await db.query('SELECT * FROM documento_voci WHERE documento_id = ? ORDER BY pos', [req.params.id]);
    doc.scadenze = await db.query('SELECT * FROM scadenze WHERE documento_id = ? ORDER BY data', [req.params.id]);
    if (doc.anagrafica_id) {
      const an = await db.query('SELECT * FROM anagrafiche WHERE id = ?', [doc.anagrafica_id]);
      doc.anagrafica = an[0] || null;
    }
    return doc;
  });

  // POST /api/documenti  {tab_documento, data, anagrafica_id, destinataria_id, metodo_pagamento_id, voci[], ...}
  app.post('/', async (req, reply) => {
    const b = req.body || {};
    if (!b.tab_documento) return reply.code(400).send({ error: 'tab_documento obbligatorio' });
    if (!b.data) return reply.code(400).send({ error: 'data obbligatoria' });

    const tds = await db.query('SELECT * FROM tab_documenti WHERE codice = ?', [b.tab_documento]);
    if (!tds.length) return reply.code(400).send({ error: 'Tipo documento inesistente' });
    const td = tds[0];

    const { righe, imponibile, iva } = calcolaRighe(b.voci);
    const { ritenuta, ritenuta_pct, ritenuta_sul_pct } = calcolaRitenuta(righe, b);
    const bollo = parseFloat(b.bollo) || 0;
    const totale = Math.round((imponibile + iva + bollo) * 100) / 100;
    const netto = Math.round((totale + ritenuta) * 100) / 100;

    const result = await db.withTransaction(async (conn) => {
      const anno = new Date(b.data).getFullYear();
      const serie = td.serie || '';
      const numero = b.numero || await prossimaNumerazione(conn, td.id, serie, anno);
      const metodoId = await risolveMetodoPagamento(conn, b.metodo_pagamento_id);
      const [res] = await conn.execute(
        `INSERT INTO documenti (tab_documento_id, numero, serie, data, direzione, anagrafica_id, destinatario_id,
                                imponibile, iva, totale_doc, netto_pagare, bollo, ritenuta, ritenuta_pct, ritenuta_sul_pct, metodo_pagamento_id, note_interna)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [td.id, numero, serie, b.data, td.direzione, b.anagrafica_id || null, b.destinatario_id || null,
         imponibile, iva, totale, netto, bollo, ritenuta, ritenuta_pct, ritenuta_sul_pct, metodoId, b.note_interna || null]
      );
      const docId = res.insertId;
      for (const v of righe) {
        await conn.execute(
          `INSERT INTO documento_voci (documento_id, pos, articolo_id, codice, descrizione, um, quantita, prezzo, sconto_pct, cod_iva, imponibile, ritenuta_flag)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          [docId, v.pos, v.articolo_id || null, v.codice || null, v.descrizione, v.um || null,
           parseFloat(v.quantita) || 0, parseFloat(v.prezzo) || 0, parseFloat(v.sconto_pct) || 0,
           v.cod_iva || '22', v.imponibile, v.ritenuta_flag ? 1 : 0]
        );
      }
      // scadenze automatiche dal metodo di pagamento
      if (b.genera_scadenze !== false) {
        let mp = null;
        if (metodoId) {
          const [mrows] = await conn.execute('SELECT * FROM tab_pagamenti WHERE id = ?', [metodoId]);
          mp = mrows[0];
        }
        if (b.scadenze && Array.isArray(b.scadenze)) {
          for (const s of b.scadenze) {
            await conn.execute(
              'INSERT INTO scadenze (documento_id, data, descrizione, importo, nascondi_stampa) VALUES (?,?,?,?,?)',
              [docId, s.data, s.descrizione || null, (s.importo === '' || s.importo == null || isNaN(parseFloat(s.importo))) ? netto : parseFloat(s.importo), s.nascondi_stampa ? 1 : 0]
            );
          }
        } else if (mp) {
          const dataScad = fmtDate(calcolaScadenza(b.data, mp));
          await conn.execute(
            'INSERT INTO scadenze (documento_id, data, descrizione, importo) VALUES (?,?,?,?)',
            [docId, dataScad, `${td.descrizione} N° ${numero} del ${b.data}`, netto]
          );
        }
      }
      return docId;
    });

    return reply.code(201).send({ id: result });
  });

  // PUT /api/documenti/:id — sostituzione completa righe/scadenze
  app.put('/:id', async (req, reply) => {
    const b = req.body || {};
    const existing = await db.query('SELECT d.*, td.direzione, td.serie AS tipo_serie FROM documenti d JOIN tab_documenti td ON td.id=d.tab_documento_id WHERE d.id=?', [req.params.id]);
    if (!existing.length) return reply.code(404).send({ error: 'Documento non trovato' });
    const doc = existing[0];

    const upd = {};
    for (const c of ['data', 'anagrafica_id', 'destinatario_id', 'note_interna', 'numero', 'serie']) {
      if (b[c] !== undefined) upd[c] = b[c] === '' ? null : b[c];
    }
    // il campo numero del form puo' contenere '12/PA' (numero+serie): separa e converti a intero
    if (upd.numero !== undefined && upd.numero !== null) {
      const m = String(upd.numero).match(/^(\d+)\s*(?:\/|-)?\s*(\/?.*)?$/);
      if (m) {
        upd.numero = parseInt(m[1], 10);
        if (m[2] && m[2].trim()) upd.serie = m[2].trim().startsWith('/') ? m[2].trim() : '/' + m[2].trim();
      }
    }
    if (b.metodo_pagamento_id !== undefined) {
      upd.metodo_pagamento_id = b.metodo_pagamento_id === '' ? null : b.metodo_pagamento_id;
    }

    let calc = null;
    if (b.voci) calc = calcolaRighe(b.voci);
    const bollo = b.bollo !== undefined ? parseFloat(b.bollo) || 0 : parseFloat(doc.bollo);
    const imponibile = calc ? calc.imponibile : parseFloat(doc.imponibile);
    const iva = calc ? calc.iva : parseFloat(doc.iva);
    let ritenuta, ritenuta_pct, ritenuta_sul_pct;
    if (calc) {
      const r = calcolaRitenuta(calc.righe, b);
      ritenuta = r.ritenuta; ritenuta_pct = r.ritenuta_pct; ritenuta_sul_pct = r.ritenuta_sul_pct;
    } else {
      ritenuta = parseFloat(doc.ritenuta);
      ritenuta_pct = parseFloat(doc.ritenuta_pct);
      ritenuta_sul_pct = parseFloat(doc.ritenuta_sul_pct);
    }
    const totale = Math.round((imponibile + iva + bollo) * 100) / 100;
    const netto = Math.round((totale + ritenuta) * 100) / 100;

    await db.withTransaction(async (conn) => {
      if (upd.metodo_pagamento_id !== undefined) {
        upd.metodo_pagamento_id = await risolveMetodoPagamento(conn, upd.metodo_pagamento_id);
      }
      const setCols = [];
      const vals = [];
      for (const [k, v] of Object.entries(upd)) { setCols.push(`${k} = ?`); vals.push(v); }
      setCols.push('bollo = ?', 'imponibile = ?', 'iva = ?', 'totale_doc = ?', 'netto_pagare = ?', 'ritenuta = ?', 'ritenuta_pct = ?', 'ritenuta_sul_pct = ?');
      vals.push(bollo, imponibile, iva, totale, netto, ritenuta, ritenuta_pct, ritenuta_sul_pct);
      vals.push(req.params.id);
      await conn.execute(`UPDATE documenti SET ${setCols.join(', ')} WHERE id = ?`, vals);

      if (b.voci) {
        await conn.execute('DELETE FROM documento_voci WHERE documento_id = ?', [req.params.id]);
        for (const v of calc.righe) {
          await conn.execute(
            `INSERT INTO documento_voci (documento_id, pos, articolo_id, codice, descrizione, um, quantita, prezzo, sconto_pct, cod_iva, imponibile, ritenuta_flag)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
            [req.params.id, v.pos, v.articolo_id || null, v.codice || null, v.descrizione, v.um || null,
             parseFloat(v.quantita) || 0, parseFloat(v.prezzo) || 0, parseFloat(v.sconto_pct) || 0,
             v.cod_iva || '22', v.imponibile, v.ritenuta_flag ? 1 : 0]
          );
        }
      }
      if (b.scadenze) {
        await conn.execute('DELETE FROM scadenze WHERE documento_id = ?', [req.params.id]);
        for (const s of b.scadenze) {
          await conn.execute(
            'INSERT INTO scadenze (documento_id, data, descrizione, importo, saldata, data_saldatura, visibile, nascondi_stampa) VALUES (?,?,?,?,?,?,?,?)',
            [req.params.id, s.data, s.descrizione || null, (s.importo === '' || s.importo == null || isNaN(parseFloat(s.importo))) ? netto : parseFloat(s.importo),
             s.saldata ? 1 : 0, s.data_saldatura || null, s.visibile === false ? 0 : 1, s.nascondi_stampa ? 1 : 0]
          );
        }
      }
    });
    return { ok: true };
  });

  // POST /api/documenti/:id/clona — genera un nuovo documento a partire da questo
  // body opzionale: { tipo: codice tab_documento, numero: number, data: iso }
  // Il documento generato ha come primo rigo "Rif. Doc. preventivo/fattura n. X del Y"
  app.post('/:id/clona', async (req, reply) => {
    const b = req.body || {};
    const src = await db.query(
      `SELECT d.*, td.codice AS tipo_codice FROM documenti d JOIN tab_documenti td ON td.id = d.tab_documento_id WHERE d.id = ?`,
      [req.params.id]);
    if (!src.length) return reply.code(404).send({ error: 'Documento non trovato' });
    const s = src[0];
    const voci = await db.query('SELECT * FROM documento_voci WHERE documento_id = ? ORDER BY pos', [s.id]);
    const oggi = (b.data && /^\d{4}-\d{2}-\d{2}$/.test(b.data)) ? b.data : new Date().toISOString().slice(0, 10);
    // tipo documento: di default come origine, se richiesto diverso si cambia tab_documento_id
    const tipoCod = (b.tipo && b.tipo !== s.tipo_codice) ? b.tipo : null;
    let tipoNuovo = null;
    if (tipoCod) {
      const t = await db.query('SELECT * FROM tab_documenti WHERE codice = ?', [tipoCod]);
      if (!t.length) return reply.code(400).send({ error: 'Tipo documento non trovato: ' + tipoCod });
      tipoNuovo = t[0];
    }
    // descrizione del documento di origine per il rigo di riferimento
    const tipoOrigine = tipoNuovo
      ? (await db.query('SELECT descrizione FROM tab_documenti WHERE id = ?', [s.tab_documento_id]))[0]?.descrizione || 'documento'
      : (await db.query('SELECT descrizione FROM tab_documenti WHERE id = ?', [s.tab_documento_id]))[0]?.descrizione || 'documento';
    const numOrigine = s.serie ? `${s.numero}${s.serie}` : String(s.numero);
    const dp = new Date(s.data);
    const dataOrigine = `${String(dp.getDate()).padStart(2, '0')}/${String(dp.getMonth() + 1).padStart(2, '0')}/${dp.getFullYear()}`;
    const rifDesc = `Rif. Doc. ${tipoOrigine.toLowerCase()} n. ${numOrigine} del ${dataOrigine}`;

    const vociFinali = [
      { codice: null, articolo_id: null, descrizione: rifDesc, um: null, quantita: 1, prezzo: 0, sconto_pct: 0, cod_iva: '22', ritenuta_flag: 0 },
      ...voci.map(v => ({
        codice: v.codice, articolo_id: v.articolo_id, descrizione: v.descrizione, um: v.um,
        quantita: v.quantita, prezzo: v.prezzo, sconto_pct: v.sconto_pct, cod_iva: v.cod_iva,
        ritenuta_flag: v.ritenuta_flag,
      })),
    ];

    const { righe, imponibile, iva } = calcolaRighe(vociFinali.map(v => ({
      codice: v.codice, articolo_id: v.articolo_id, descrizione: v.descrizione, um: v.um,
      quantita: v.quantita, prezzo: v.prezzo, sconto_pct: v.sconto_pct, cod_iva: v.cod_iva,
      ritenuta_flag: v.ritenuta_flag,
    })));
    const opts = {
      ritenuta_pct: parseFloat(s.ritenuta_pct) || 0,
      ritenuta_sul_pct: parseFloat(s.ritenuta_sul_pct) || 100,
    };
    const { ritenuta, ritenuta_pct, ritenuta_sul_pct } = calcolaRitenuta(righe, opts);
    const bollo = parseFloat(s.bollo) || 0;
    const totale = Math.round((imponibile + iva + bollo) * 100) / 100;
    const netto = Math.round((totale + ritenuta) * 100) / 100;

    const docId = await db.withTransaction(async (conn) => {
      const td = tipoNuovo || await (await conn.execute('SELECT * FROM tab_documenti WHERE id = ?', [s.tab_documento_id]))[0][0];
      const anno = new Date(oggi).getFullYear();
      const serie = td.serie || '';
      let numero;
      if (b.numero !== undefined && b.numero !== null && b.numero !== '') {
        numero = parseInt(b.numero, 10);
        // allinea la numerazione al numero usato (non deve retrocedere)
        await conn.execute(
          `INSERT INTO numerazioni (tab_documento_id, serie, anno, ultimo) VALUES (?,?,?,?)
           ON DUPLICATE KEY UPDATE ultimo = IF(ultimo > VALUES(ultimo), ultimo, VALUES(ultimo))`,
          [td.id, serie, anno, numero]
        );
      } else {
        numero = await prossimaNumerazione(conn, td.id, serie, anno);
      }
      const [res] = await conn.execute(
        `INSERT INTO documenti (tab_documento_id, numero, serie, data, direzione, anagrafica_id, destinatario_id,
                                imponibile, iva, totale_doc, netto_pagare, bollo, ritenuta, ritenuta_pct, ritenuta_sul_pct,
                                metodo_pagamento_id, banca, note_interna)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [td.id, numero, serie, oggi, td.direzione, s.anagrafica_id, s.destinatario_id,
         imponibile, iva, totale, netto, bollo, ritenuta, ritenuta_pct, ritenuta_sul_pct,
         s.metodo_pagamento_id, s.banca, s.note_interna || null]
      );
      const newId = res.insertId;
      for (const v of righe) {
        await conn.execute(
          `INSERT INTO documento_voci (documento_id, pos, articolo_id, codice, descrizione, um, quantita, prezzo, sconto_pct, cod_iva, imponibile, ritenuta_flag)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          [newId, v.pos, v.articolo_id || null, v.codice || null, v.descrizione, v.um || null,
           parseFloat(v.quantita) || 0, parseFloat(v.prezzo) || 0, parseFloat(v.sconto_pct) || 0,
           v.cod_iva || '22', v.imponibile, v.ritenuta_flag ? 1 : 0]
        );
      }
      // scadenza generata dal metodo di pagamento (nuova data)
      if (s.metodo_pagamento_id) {
        const [mrows] = await conn.execute('SELECT * FROM tab_pagamenti WHERE id = ?', [s.metodo_pagamento_id]);
        if (mrows[0]) {
          const dataScad = fmtDate(calcolaScadenza(oggi, mrows[0]));
          await conn.execute(
            'INSERT INTO scadenze (documento_id, data, descrizione, importo) VALUES (?,?,?,?)',
            [newId, dataScad, `${td.descrizione} N° ${numero} del ${oggi}`, netto]
          );
        }
      }
      return newId;
    });

    return reply.code(201).send({ id: docId });
  });

  // GET /api/documenti/:id/pdf — scarica il PDF del documento
  app.get('/:id/pdf', async (req, reply) => {
    const rows = await db.query(
      `SELECT d.*, td.codice AS tipo_codice, td.descrizione AS tipo_descrizione,
              a.codice AS anagrafica_codice, a.ragione_sociale,
              mp.descrizione AS metodo_pagamento_descrizione
       FROM documenti d
       JOIN tab_documenti td ON td.id = d.tab_documento_id
       LEFT JOIN anagrafiche a ON a.id = d.anagrafica_id
       LEFT JOIN tab_pagamenti mp ON mp.id = d.metodo_pagamento_id
       WHERE d.id = ?`,
      [req.params.id]
    );
    if (!rows.length) return reply.code(404).send({ error: 'Documento non trovato' });
    const doc = rows[0];
    doc.voci = await db.query('SELECT * FROM documento_voci WHERE documento_id = ? ORDER BY pos', [req.params.id]);
    doc.scadenze = await db.query('SELECT * FROM scadenze WHERE documento_id = ? ORDER BY data', [req.params.id]);
    if (doc.anagrafica_id) {
      const an = await db.query('SELECT * FROM anagrafiche WHERE id = ?', [doc.anagrafica_id]);
      doc.anagrafica = an[0] || null;
    }
    // banca: documenti.banca contiene l'id di tab_banche
    doc.bancaRow = null;
    if (doc.banca) {
      const b = await db.query('SELECT * FROM tab_banche WHERE id = ?', [doc.banca]);
      doc.bancaRow = b[0] || null;
    }
    // settings azienda
    const srows = await db.query('SELECT chiave, valore FROM settings');
    doc.settings = Object.fromEntries(srows.map(s => [s.chiave, s.valore]));
    // tabella alquote IVA
    const perIva = {};
    for (const v of doc.voci) {
      const imp = parseFloat(v.imponibile) || 0;
      const cod = v.cod_iva || '';
      if (!perIva[cod]) perIva[cod] = { codice: cod, imponibile: 0, iva: 0 };
      perIva[cod].imponibile += imp;
      const ali = parseFloat(cod);
      perIva[cod].iva += isNaN(ali) ? 0 : Math.round(imp * ali) / 100;
    }
    const aliquote = await db.query('SELECT codice, descrizione FROM tab_aliquote_iva');
    const descMap = Object.fromEntries(aliquote.map(a => [a.codice, a.descrizione]));
    doc.tabellaIva = Object.values(perIva).map(a => ({
      ...a,
      descrizione: descMap[a.codice] || a.codice,
      imponibile: Math.round(a.imponibile * 100) / 100,
      iva: Math.round(a.iva * 100) / 100,
    }));

    const pdf = await generaPdf(doc);
    const fname = nomeFile(doc);
    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fname)}`)
      .send(pdf);
  });

  // DELETE /api/documenti/:id
  app.delete('/:id', async (req) => {
    await db.execute('DELETE FROM documenti WHERE id = ?', [req.params.id]);
    return { ok: true };
  });

  // POST /api/documenti/:id/scadenze — righe scadenze manuali
  app.post('/:id/scadenze', async (req, reply) => {
    const b = req.body || {};
    if (!b.data) return reply.code(400).send({ error: 'data obbligatoria' });
    const id = await db.insert(
      'INSERT INTO scadenze (documento_id, data, descrizione, importo) VALUES (?,?,?,?)',
      [req.params.id, b.data, b.descrizione || null, parseFloat(b.importo) || 0]
    );
    return reply.code(201).send({ id });
  });
};