'use strict';
// Generazione PDF documento — bianco e nero
const PDFDocument = require('pdfkit');

const MARGIN = 40;

function num(x, dec = 2) {
  if (x === null || x === undefined || isNaN(x)) x = 0;
  const neg = x < 0;
  const [i, d] = Math.abs(x).toFixed(dec).split('.');
  const withThousand = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '-' : '') + withThousand + (d ? ',' + d : '');
}
function fmtData(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
// nome breve per il file: "Alcamed S.r.l." -> "Alcamed";
// ragione sociale interamente maiuscola (>=3 parole iniziali, esenti preposizioni) -> acronimo + prima parola del comune
function nomeBreve(ragSoc, comune) {
  if (!ragSoc) return 'documento';
  const words = ragSoc.trim().split(/\s+/);
  const isUpperWord = w => {
    const t = w.replace(/[^\w]/g, '');
    return t.length >= 1 && t === t.toUpperCase() && /[A-Z]/.test(t);
  };
  const skipWords = /^(DI|DE|DA|DEL|DELLA|E|ED|OF|FOR|PER|SU|IN|AT)$/i;
  const leadingUpper = [];
  for (const w of words) {
    if (isUpperWord(w) && !skipWords.test(w)) leadingUpper.push(w);
    else break;
  }
  if (leadingUpper.length >= 3 && words.length > leadingUpper.length) {
    const acr = leadingUpper.map(w => w[0]).join('');
    const c = (comune || '').trim().split(/\s+/)[0] || '';
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
    return (acr + (c ? ' ' + cap(c) : '')).replace(/[^\w\s-]/g, '').trim();
  }
  for (const w of words) {
    if (skipWords.test(w) && words.indexOf(w) !== 0) continue;
    const t = w.replace(/[^\w]/g, '');
    if (t.length >= 2) return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
  }
  return words[0].replace(/[^\w]/g, '');
}

// nome file: FA 18/2026 -> "202618 - Alcamed.pdf"; serie /PA -> "PA-202611 - ..."
function nomeFile(doc) {
  const anno = new Date(doc.data).getFullYear();
  const isPa = (doc.serie || '') === '/PA' || doc.tipo_codice === 'FA-PA';
  const prefisso = isPa ? 'PA-' : '';
  return `${prefisso}${anno}${doc.numero} - ${nomeBreve(doc.ragione_sociale, doc.anagrafica?.comune)}.pdf`;
}

function generaPdf(doc) {
  return new Promise((resolve, reject) => {
    const out = [];
    const docPdf = new PDFDocument({ size: 'A4', margin: MARGIN });
    docPdf.on('data', c => out.push(c));
    docPdf.on('end', () => resolve(Buffer.concat(out)));
    docPdf.on('error', reject);

    const W = docPdf.page.width - MARGIN * 2;
    const right = MARGIN + W;

    // ---------- Intestazione azienda ----------
    docPdf.font('Helvetica-Bold').fontSize(11).fillColor('#000');
    docPdf.text(doc.settings.ragione_sociale || '', MARGIN, MARGIN);
    docPdf.font('Helvetica').fontSize(9);
    docPdf.text(`${doc.settings.indirizzo || ''} - ${doc.settings.cap || ''} ${doc.settings.comune || ''} (${doc.settings.provincia || ''})`, MARGIN);
    docPdf.text(`P. Iva: ${doc.settings.partita_iva || ''} - C.F. ${doc.settings.codice_fiscale || ''}`, MARGIN);
    let y = docPdf.y + 26;

    // ---------- Titolo documento ----------
    docPdf.font('Helvetica-Bold').fontSize(13);
    const numDoc = doc.serie ? `${doc.numero}${doc.serie}` : String(doc.numero);
    docPdf.text(`${doc.tipo_descrizione} N° ${numDoc} del ${fmtData(doc.data)}`, MARGIN, y);
    y = docPdf.y + 20;

    // ---------- Cliente (allineato a sinistra, compatto) ----------
    docPdf.font('Helvetica-Bold').fontSize(10);
    docPdf.text(doc.ragione_sociale || '', MARGIN, y);
    y += 11;
    docPdf.font('Helvetica').fontSize(9);
    docPdf.text(doc.anagrafica?.indirizzo || '', MARGIN, y); y += 10;
    docPdf.text(`${doc.anagrafica?.cap || ''} - ${doc.anagrafica?.comune || ''}${doc.anagrafica?.provincia ? ' (' + doc.anagrafica.provincia + ')' : ''}${doc.anagrafica?.stato && doc.anagrafica.stato !== 'IT' ? ' ' + doc.anagrafica.stato : ''}`, MARGIN, y); y += 10;
    docPdf.text(`P.Iva: ${doc.anagrafica?.partita_iva || ''} - C.F.: ${doc.anagrafica?.codice_fiscale || ''}`, MARGIN, y); y += 10;
    if (doc.anagrafica?.codice_destinatario) {
      docPdf.text(`SDI: ${doc.anagrafica.codice_destinatario}`, MARGIN, y); y += 10;
    }
    y += 14;

    // ---------- Tabella righe ----------
    const cols = [
      { label: 'CODICE', x: MARGIN, w: 62 },          // ridotto da 80
      { label: 'DESCRIZIONE', x: MARGIN + 66, w: 205 },
      { label: 'U.M.', x: MARGIN + 276, w: 26 },      // ridotto da 30
      { label: "Q.TA'", x: MARGIN + 305, w: 38, align: 'right' },  // ridotto da 42
      { label: 'PREZZO U.', x: MARGIN + 346, w: 60, align: 'right' },
      { label: 'TOTALE', x: MARGIN + 408, w: 58, align: 'right' },
      { label: 'C.IVA', x: MARGIN + 468, w: 47, align: 'right' },  // termina a 555
    ];
    const rowH = 14;
    // header con sfondo grigio chiaro
    docPdf.rect(MARGIN - 4, y - 3, right - MARGIN + 8, rowH).fill('#e8e8e8');
    docPdf.font('Helvetica-Bold').fontSize(8).fillColor('#000');
    for (const c of cols) docPdf.text(c.label, c.x, y, { width: c.w, align: c.align || 'left' });
    y += rowH + 4;

    // righe
    for (const v of doc.voci) {
      const imp = parseFloat(v.imponibile) || 0;
      docPdf.font('Helvetica').fontSize(9);
      const hDesc = docPdf.heightOfString(v.descrizione || '', { width: cols[1].w });
      const righeAltezza = Math.max(rowH, hDesc + 4);
      const yy = y;
      docPdf.text(v.codice || '', cols[0].x, yy, { width: cols[0].w });
      docPdf.text(v.descrizione || '', cols[1].x, yy, { width: cols[1].w });
      docPdf.text(v.um || '', cols[2].x, yy);
      docPdf.text(num(parseFloat(v.quantita) || 0, 2), cols[3].x, yy, { width: cols[3].w, align: 'right' });
      docPdf.text(num(parseFloat(v.prezzo) || 0, 2), cols[4].x, yy, { width: cols[4].w, align: 'right' });
      docPdf.text(num(imp, 2), cols[5].x, yy, { width: cols[5].w, align: 'right' });
      // C.IVA + (R) sulla stessa riga
      const codIva = v.cod_iva || '';
      const txtIva = v.ritenuta_flag ? `${codIva} (R)` : codIva;
      docPdf.text(txtIva, cols[6].x - (v.ritenuta_flag ? 12 : 0), yy, { width: cols[6].w + (v.ritenuta_flag ? 12 : 0), align: 'right' });
      y += righeAltezza;
    }
    y += 20;

    // ---------- Colonna sinistra ----------
    const leftW = 300;
    const leftEnd = MARGIN + leftW;
    let ly = y;

    // Tabella alquote IVA
    docPdf.font('Helvetica-Bold').fontSize(8);
    docPdf.text('C.I.', MARGIN, ly);
    docPdf.text('Aliquota Iva', MARGIN + 25, ly);
    docPdf.text('Imponibile', MARGIN + 130, ly, { width: 75, align: 'right' });
    docPdf.text('Iva', MARGIN + 220, ly, { width: 65, align: 'right' });
    ly += 12;
    docPdf.font('Helvetica').fontSize(9);
    for (const a of doc.tabellaIva) {
      const h = Math.max(12, docPdf.heightOfString(a.descrizione || '', { width: 100 }) + 2);
      docPdf.text(a.codice, MARGIN, ly);
      docPdf.text(a.descrizione || '', MARGIN + 25, ly, { width: 100 });
      docPdf.text(num(parseFloat(a.imponibile), 2) + ' €', MARGIN + 130, ly, { width: 75, align: 'right' });
      docPdf.text(num(parseFloat(a.iva), 2) + ' €', MARGIN + 220, ly, { width: 65, align: 'right' });
      ly += h;
    }
    ly += 14;

    // Pagamento (blocco separato)
    if (doc.metodo_pagamento_descrizione) {
      docPdf.font('Helvetica-Bold').fontSize(9);
      docPdf.text('Pagamento:', MARGIN, ly);
      docPdf.font('Helvetica');
      docPdf.text(doc.metodo_pagamento_descrizione, MARGIN + 70, ly, { width: leftW - 70 });
      ly += 15;
    }

    // Banca (etichetta a capo, dati indentati sotto)
    if (doc.bancaRow) {
      const b = doc.bancaRow;
      const indX = MARGIN + 12;
      docPdf.font('Helvetica-Bold').fontSize(9);
      docPdf.text('Banca:', MARGIN, ly);
      ly += 13;
      docPdf.font('Helvetica');
      docPdf.text(b.intestazione || '', indX, ly, { width: leftW - 12 });
      ly += 13;
      docPdf.text(b.agenzia || '', indX, ly, { width: leftW - 12 });
      ly += 13;
      docPdf.text('IBAN: ' + (b.iban || ''), indX, ly, { width: leftW - 12 });
      ly += 16;
    }

    // Scadenze in riquadro
    const scadVisibili = (doc.scadenze || []).filter(s => !s.nascondi_stampa);
    if (scadVisibili.length) {
      const boxTop = ly + 4;
      docPdf.font('Helvetica-Bold').fontSize(9);
      docPdf.text('Scadenze:', MARGIN, boxTop);
      let sy = boxTop + 14;
      for (const s of scadVisibili) {
        docPdf.font('Helvetica');
        docPdf.text(fmtData(s.data), MARGIN + 10, sy);
        docPdf.text(num(parseFloat(s.importo), 2) + ' €', MARGIN + 10, sy, { width: leftW - 20, align: 'right' });
        sy += 13;
      }
      const boxBottom = sy + 4;
      docPdf.rect(MARGIN - 6, boxTop - 6, leftW, boxBottom - boxTop + 8).lineWidth(0.7).stroke();
      ly = boxBottom + 12;
    }

    // ---------- Colonna destra: totali ----------
    let ty = y;
    const labelX = right - 200;
    const rigaTot = (label, val, bold) => {
      docPdf.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
      docPdf.text(label, labelX, ty, { width: 110, align: 'right' });
      docPdf.text(val, labelX + 115, ty, { width: 85, align: 'right' });
      ty += 16;
    };
    rigaTot('Totale Imponibile:', num(parseFloat(doc.imponibile), 2) + ' €');
    rigaTot('Totale Iva:', num(parseFloat(doc.iva), 2) + ' €');
    rigaTot('Totale Documento:', num(parseFloat(doc.totale_doc), 2) + ' €', true);
    const rit = parseFloat(doc.ritenuta) || 0;
    if (rit !== 0) {
      docPdf.fontSize(8.5);
      docPdf.text(`(R) Rit. (${num(parseFloat(doc.ritenuta_pct), 0)}% su ${num(parseFloat(doc.ritenuta_sul_pct), 0)}%):`, labelX, ty, { width: 110, align: 'right' });
      docPdf.text(num(rit, 2) + ' €', labelX + 115, ty, { width: 85, align: 'right' });
      ty += 16;
    }
    ty += 4;
    docPdf.moveTo(labelX - 10, ty - 6).lineTo(right, ty - 6).lineWidth(0.7).stroke();
    docPdf.font('Helvetica-Bold').fontSize(10);
    docPdf.text('Netto da Pagare:', labelX, ty, { width: 110, align: 'right' });
    docPdf.text(num(parseFloat(doc.netto_pagare), 2) + ' €', labelX + 115, ty, { width: 85, align: 'right' });

    docPdf.end();
  });
}

module.exports = { generaPdf, nomeFile };