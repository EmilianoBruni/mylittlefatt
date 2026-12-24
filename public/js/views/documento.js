'use strict';

// Vista documento su pagina dedicata (non modale): #/documenti/<id> o #/documenti/nuovo
// Layout documento: Cliente, Corpo/Nota interna,
// Pag./Scadenze + Banche, Riten./Varie, Tabella Aliquote + Totali.

window.Views = window.Views || {};
window.Views.documento = {
  title: 'Documento',

  async render(el, hash) {
    const id = (hash || '').replace(/^documenti\//, '');
    if (id === 'nuovo' || !id) {
      this.renderNuovo(el);
    } else {
      await this.renderEsistente(el, parseInt(id, 10));
    }
  },

  // ---------- helpers comuni ----------
  async caricaDati() {
    const [tab, anagraficheRes, configTab, artRes, listini] = await Promise.all([
      API.get('/config/tabelle/documenti'),
      API.get('/anagrafiche?limit=5000'),
      API.get('/config/tabelle'),
      API.get('/articoli?limit=5000'),
      API.get('/listini'),
    ]);
    return {
      tipi: tab.documenti || tab,
      anagrafiche: anagraficheRes.righe || anagraficheRes,
      config: configTab,
      articoli: (artRes.righe || artRes).filter(a => a.attivo),
      listini: listini || [],
    };
  },

  // ---------- nuova pagina documento ----------
  async renderNuovo(el) {
    const dati = await this.caricaDati();
    const oggi = Fmt.oggiIso();
    el.innerHTML = `
      <div class="doc-page">
        <div class="doc-page-header">
          <button class="btn" id="doc-back">← Elenco documenti</button>
          <h2 style="margin:0">Nuovo documento</h2>
          <div style="flex:1"></div>
          <button class="btn btn-primary" id="doc-salva">💾 Salva</button>
        </div>
        <div id="doc-page-body">${this.formHtml(dati, null, oggi)}</div>
      </div>`;
    document.getElementById('doc-back').onclick = () => { location.hash = '#/documenti'; };
    this.collegaEventi(el, dati, null);
  },

  async renderEsistente(el, id) {
    const dati = await this.caricaDati();
    const doc = await API.get('/documenti/' + id);
    // metodo pagamento: id -> codice per la select
    const mp = dati.config.pagamenti.find(p => p.id === doc.metodo_pagamento_id);
    if (mp) doc.metodo_pagamento_id = mp.codice;
    el.innerHTML = `
      <div class="doc-page">
        <div class="doc-page-header">
          <button class="btn" id="doc-back">← Elenco documenti</button>
          <h2 style="margin:0"><span class="badge" ${doc.tipo_colore ? `style="background:${doc.tipo_colore};color:#233240;margin-right:8px"` : ''}>${UI.esc(doc.tipo_codice)}</span> ${UI.esc(doc.tipo_descrizione)} — N° ${UI.esc(doc.numero + (doc.serie || ''))} del ${Fmt.date(doc.data)}</h2>
          <div style="flex:1"></div>
          <button class="btn" id="doc-pdf" title="Scarica PDF">🖨️ PDF</button>
          <button class="btn" id="doc-genera">📄➕ Genera documento</button>
          <button class="btn btn-primary" id="doc-salva">💾 Salva</button>
        </div>
        <div id="doc-page-body">${this.formHtml(dati, doc, Fmt.oggiIso())}</div>
      </div>`;
    document.getElementById('doc-back').onclick = () => { location.hash = '#/documenti'; };
    document.getElementById('doc-pdf').onclick = () => {
      window.open('/api/documenti/' + doc.id + '/pdf', '_blank');
    };
    document.getElementById('doc-genera').onclick = () => this.openGenera(doc);
    this.collegaEventi(el, dati, doc);
  },

  // ---------- HTML del form ----------
  formHtml(dati, doc, oggi) {
    const { tipi, anagrafiche, config, listini } = dati;
    const isNuovo = !doc;
    const tipoSel = isNuovo
      ? `<select name="tab_documento" id="f-tipo" class="input">${tipi
          .map(t => `<option value="${UI.esc(t.codice)}" ${t.codice === 'FA' ? 'selected' : ''}>${UI.esc(t.codice)} — ${UI.esc(t.descrizione)} (${t.direzione === 'U' ? 'uscita' : 'ingresso'})</option>`)
          .join('')}</select>`
      : `<input type="text" class="input" value="${UI.esc(doc.tipo_codice + ' — ' + doc.tipo_descrizione)}" disabled>`;

    const voci = doc ? doc.voci : [];
    const scadenze = doc ? doc.scadenze : [];

    return `
    <form id="doc-form">
      <div class="doc-row-top">
        <div class="doc-box doc-box-cliente">
          <div class="doc-box-title">👤 Cliente / Fornitore</div>
          <div class="form-group">
            <select name="anagrafica_id" id="f-anagrafica" class="input" required>
              <option value="">— seleziona —</option>
              ${anagrafiche.map(a => `<option value="${a.id}" ${doc && doc.anagrafica_id === a.id ? 'selected' : ''}>${UI.esc(a.codice)} ${UI.esc(a.ragione_sociale)}</option>`).join('')}
            </select>
          </div>
          <div id="f-anagrafica-dettaglio" class="muted" style="font-size:12px;margin-top:6px"></div>
        </div>
        <div class="doc-box doc-box-intestazione">
          <div class="doc-box-title">📄 Intestazione</div>
          <div class="form-grid-3">
            <div class="form-group"><label>Tipo documento *</label>${tipoSel}</div>
            <div class="form-group"><label>N°</label><input type="text" name="numero" class="input" value="${doc ? UI.esc(doc.numero + (doc.serie || '')) : ''}" ${isNuovo ? 'placeholder="auto"' : ''}></div>
            <div class="form-group"><label>Data *</label><input type="date" name="data" class="input" value="${doc ? doc.data : oggi}" required></div>
          </div>
        </div>
      </div>

      <div class="doc-box">
        <div class="doc-box-tabs">
          <div class="doc-tab active" data-tab="corpo">≡ Corpo</div>
          <div class="doc-tab" data-tab="nota">📝 Nota interna</div>
          <div style="flex:1"></div>
          <span class="muted" style="font-size:12px">Listino in uso</span>
          <select id="f-listino" class="input" style="width:auto;padding:3px 8px">
            <option value="">— nessuno —</option>
            ${listini.map(l => `<option value="${l.id}" data-dir="${l.direzione}">${UI.esc(l.descrizione)}</option>`).join('')}
          </select>
          <button type="button" class="btn" id="listino-applica" title="Applica il listino alle righe">↻</button>
        </div>
        <div class="doc-tab-panel" data-panel="corpo">
          <table class="table" id="voci-table">
            <thead><tr>
              <th style="width:11%">Codice</th><th style="width:24%">Descrizione</th>
              <th style="width:6%">U.M.</th><th style="width:7%">Q.tà</th><th style="width:9%">Prezzo €</th>
              <th style="width:6%">Sc.%</th><th style="width:8%">C.Iva</th><th style="width:6%">Rit.</th>
              <th style="width:11%">Imponibile €</th><th style="width:5%"></th>
            </tr></thead>
            <tbody id="voci-body"></tbody>
          </table>
          <button type="button" class="btn mt-2" id="add-riga">+ Riga</button>
        </div>
        <div class="doc-tab-panel" data-panel="nota" style="display:none">
          <textarea name="note_interna" class="input" rows="6" style="width:100%">${doc ? UI.esc(doc.note_interna || '') : ''}</textarea>
        </div>
      </div>

      <div class="doc-row-bottom">
        <div class="doc-box doc-box-scadenze">
          <div class="doc-box-tabs">
            <div class="doc-tab active" data-tab2="pag">💳 Pag. / Scadenze</div>
          </div>
          <div class="doc-tab-panel" data-panel2="pag">
            <div class="form-group">
              <label>Metodo di pagamento</label>
              <select name="metodo_pagamento_id" id="f-metodo" class="input">
                <option value="">— nessuno —</option>
                ${config.pagamenti.map(m => `<option value="${UI.esc(m.codice)}" ${doc && doc.metodo_pagamento_id === m.codice ? 'selected' : ''}>${UI.esc(m.codice)} ${UI.esc(m.descrizione)}</option>`).join('')}
              </select>
            </div>
            <table class="table" id="scadenze-table">
              <thead><tr><th style="width:35%">Data</th><th style="width:40%">Descrizione</th><th style="width:20%">Importo €</th><th style="width:5%"></th></tr></thead>
              <tbody id="scadenze-body"></tbody>
            </table>
            <div style="display:flex;gap:8px;align-items:center" class="mt-2">
              <button type="button" class="btn" id="add-scadenza">+ Scadenza</button>
              <label style="font-size:12px"><input type="checkbox" id="f-gen-scadenza" checked> genera dal metodo di pagamento</label>
            </div>
          </div>
        </div>
        <div class="doc-box doc-box-ritenute">
          <div class="doc-box-tabs">
            <div class="doc-tab active" data-tab3="acc">⚙ Riten. / Varie</div>
          </div>
          <div class="doc-tab-panel" data-panel3="acc">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
              <label style="font-size:13px;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="f-rit-abilita" ${doc && parseFloat(doc.ritenuta_pct) > 0 ? 'checked' : ''}>
                Abilita ritenuta d'acconto
              </label>
              <input type="number" step="0.01" id="f-rit-pct" style="width:70px" value="${doc && parseFloat(doc.ritenuta_pct) > 0 ? doc.ritenuta_pct : 20}">
              <span>%</span>
              <span style="margin-left:8px">sul:</span>
              <input type="number" step="1" id="f-rit-sul" style="width:70px" value="${doc && doc.ritenuta_sul_pct != null ? doc.ritenuta_sul_pct : 100}">
              <span>%</span>
              <span style="margin-left:8px">di:</span>
              <input type="text" id="f-rit-base" readonly class="input" style="width:110px" value="0,00">
            </div>
            <div class="form-group" style="max-width:260px">
              <label>Bollo €</label>
              <input type="number" step="0.01" name="bollo" class="input" value="${doc ? doc.bollo : 0}">
            </div>
            <div style="display:flex;align-items:center;gap:8px;margin-top:8px">
              <span style="font-size:13px">Totale ritenuta d'acconto:</span>
              <input type="text" id="tot-ritenuta" readonly class="input" style="width:120px;font-weight:700;color:#c0392b" value="0,00">
            </div>
          </div>
        </div>
      </div>

      <div class="doc-row-bottom">
        <div class="doc-box doc-box-aliquote">
          <div class="doc-box-title">Tabella Aliquote IVA</div>
          <table class="table" id="aliquote-table">
            <thead><tr><th>Codice</th><th>Aliquota %</th><th style="text-align:right">Imponibile €</th><th style="text-align:right">Iva €</th></tr></thead>
            <tbody id="aliquote-body"></tbody>
          </table>
        </div>
        <div class="doc-box doc-box-totali">
          <div class="doc-box-title">Totali</div>
          <div class="tot-riga"><span>Imponibile:</span><strong id="tot-imponibile">0,00</strong></div>
          <div class="tot-riga"><span>Iva:</span><strong id="tot-iva">0,00</strong></div>
          <div class="tot-riga"><span>Tot. documento:</span><strong id="tot-doc">0,00</strong></div>
          <div class="tot-riga" id="riga-ritenuta" style="display:none"><span>Ritenuta d'acconto:</span><strong id="tot-ritenuta-totali" style="color:#c0392b">0,00</strong></div>
          <div class="tot-riga" id="riga-bollo" style="display:none"><span>Bollo:</span><strong id="tot-bollo">0,00</strong></div>
          <div class="tot-riga tot-netto"><span>Netto da pagare:</span><strong id="tot-netto" style="color:var(--blu-scuro,#233240)">0,00</strong></div>
        </div>
      </div>
    </form>`;
  },

  // ---------- eventi e logica ----------
  collegaEventi(el, dati, doc) {
    const { config, articoli, listini } = dati;
    const ivaOptions = config.iva.map(i => ({ value: i.codice, label: i.codice + ' (' + (i.aliquota || '') + '%)' }));
    const umOptions = [{ value: '', label: '—' }, ...config.um.map(u => ({ value: u.codice, label: u.codice }))];

    // datalist articoli
    let dl = document.getElementById('dl-articoli');
    if (!dl) {
      dl = document.createElement('datalist');
      dl.id = 'dl-articoli';
      dl.innerHTML = articoli.map(a => `<option value="${UI.esc(a.codice || '')}">${UI.esc(a.descrizione || '')}</option>`).join('');
      document.body.appendChild(dl);
    }

    const vociBody = document.getElementById('voci-body');
    const scadenzeBody = document.getElementById('scadenze-body');

    const applicaArticolo = (tr, art) => {
      if (!art) return;
      tr.querySelector('.v-desc').value = art.descrizione || '';
      const umSel = tr.querySelector('.v-um');
      if (art.um && umOptions.some(o => o.value === art.um)) umSel.value = art.um;
      const tdSel = document.getElementById('f-tipo');
      const tipo = tdSel ? tdSel.value : 'FA';
      const tipoDef = config.documenti.find(t => t.codice === tipo) || {};
      const ingresso = tipoDef.direzione === 'I';
      tr.querySelector('.v-prezzo').value = ingresso ? (art.prezzo_acquisto || 0) : (art.prezzo_vendita || 0);
      tr.querySelector('.v-sc').value = art.sconto_pct || 0;
      if (art.cod_iva) tr.querySelector('.v-iva').value = art.cod_iva;
      tr.dataset.articoloId = art.id;
    };

    const addRiga = (v = {}) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><input type="text" class="v-art" list="dl-articoli" placeholder="codice" value="${UI.esc(v.codice || '')}"></td>
        <td><input type="text" class="v-desc" value="${UI.esc(v.descrizione || '')}"></td>
        <td><select class="v-um">${umOptions.map(o => `<option value="${o.value}" ${o.value === (v.um || '') ? 'selected' : ''}>${o.label}</option>`).join('')}</select></td>
        <td><input type="number" step="0.0001" class="v-qta" value="${v.quantita != null ? v.quantita : 1}"></td>
        <td><input type="number" step="0.0001" class="v-prezzo" value="${v.prezzo != null ? v.prezzo : 0}"></td>
        <td><input type="number" step="0.01" class="v-sc" value="${v.sconto_pct || 0}"></td>
        <td><select class="v-iva">${ivaOptions.map(o => `<option value="${o.value}" ${o.value === (v.cod_iva || '22') ? 'selected' : ''}>${o.label}</option>`).join('')}</select></td>
        <td style="text-align:center"><input type="checkbox" class="v-rit" ${v.ritenuta_flag ? 'checked' : ''} title="Riga soggetta a ritenuta d'acconto"></td>
        <td><input type="text" class="v-tot" readonly tabindex="-1" style="background:#f4f6f9"></td>
        <td><button type="button" class="btn-icon v-del">✕</button></td>`;
      const artIn = tr.querySelector('.v-art');
      const applica = () => {
        const cod = artIn.value.trim().toLowerCase();
        if (!cod) return;
        const art = articoli.find(a => (a.codice || '').toLowerCase() === cod);
        if (art) applicaArticolo(tr, art);
      };
      artIn.addEventListener('change', applica);
      artIn.addEventListener('blur', applica);
      tr.querySelector('.v-del').onclick = () => { tr.remove(); ricalcola(); };
      vociBody.appendChild(tr);
    };

    const addScadenza = (s = {}) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><input type="date" class="s-data" value="${s.data || ''}"></td>
        <td><input type="text" class="s-desc" value="${UI.esc(s.descrizione || '')}"></td>
        <td><input type="number" step="0.01" class="s-importo" value="${s.importo != null ? s.importo : ''}"></td>
        <td><button type="button" class="btn-icon s-del">✕</button></td>`;
      tr.querySelector('.s-del').onclick = () => { tr.remove(); ricalcola(); };
      scadenzeBody.appendChild(tr);
    };

    // populate voci/scadenze
    if (doc && doc.voci && doc.voci.length) {
      doc.voci.forEach(v => addRiga(v));
    } else {
      addRiga();
    }
    if (doc && doc.scadenze && doc.scadenze.length) {
      doc.scadenze.forEach(s => addScadenza(s));
    }

    // tab interne (Corpo/Nota, Pag/Scadenze)
    el.querySelectorAll('.doc-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const gruppo = tab.dataset.tab ? 'data-tab' : (tab.dataset.tab2 ? 'data-tab2' : 'data-tab3');
        const val = tab.dataset.tab || tab.dataset.tab2 || tab.dataset.tab3;
        el.querySelectorAll(`[${gruppo}]`).forEach(t => t.classList.toggle('active', t === tab));
        if (tab.dataset.tab) {
          el.querySelectorAll('[data-panel]').forEach(p => p.style.display = p.dataset.panel === val ? '' : 'none');
        } else if (tab.dataset.tab2) {
          el.querySelectorAll('[data-panel2]').forEach(p => p.style.display = p.dataset.panel2 === val ? '' : 'none');
        } else {
          el.querySelectorAll('[data-panel3]').forEach(p => p.style.display = p.dataset.panel3 === val ? '' : 'none');
        }
      });
    });

    // listino in uso: applica alle righe
    document.getElementById('listino-applica').onclick = () => {
      const sel = document.getElementById('f-listino');
      const lid = sel.value;
      if (!lid) { UI.toast('Seleziona un listino'); return; }
      const listino = listini.find(l => String(l.id) === String(lid));
      if (!listino) return;
      vociBody.innerHTML = '';
      listino.righe.forEach(r => addRiga({
        codice: r.codice, descrizione: r.descrizione, um: r.um, quantita: 1,
        prezzo: r.prezzo, sconto_pct: r.sconto_pct, cod_iva: r.cod_iva,
      }));
      ricalcola();
      UI.toast('Listino "' + listino.descrizione + '" applicato');
    };

    // dettaglio anagrafica selezionata
    const agg = document.getElementById('f-anagrafica');
    const aggDet = document.getElementById('f-anagrafica-dettaglio');
    const mostraDettaglio = () => {
      const a = dati.anagrafiche.find(x => String(x.id) === String(agg.value));
      aggDet.innerHTML = a ? [a.indirizzo, [a.cap, a.comune].filter(Boolean).join(' '), a.telefono].filter(Boolean).map(UI.esc).join(' · ') : '';
    };
    agg.addEventListener('change', mostraDettaglio);
    mostraDettaglio();

    document.getElementById('add-riga').onclick = () => { addRiga(); ricalcola(); };
    document.getElementById('add-scadenza').onclick = () => addScadenza();

    function ricalcola() {
      let imp = 0, iva = 0, baseRit = 0;
      const perIva = {};
      vociBody.querySelectorAll('tr').forEach(tr => {
        const q = parseFloat(tr.querySelector('.v-qta').value) || 0;
        const p = parseFloat(tr.querySelector('.v-prezzo').value) || 0;
        const sc = parseFloat(tr.querySelector('.v-sc').value) || 0;
        const codIva = tr.querySelector('.v-iva').value;
        const rigaImp = Math.round(q * p * (1 - sc / 100) * 100) / 100;
        const ali = parseFloat(codIva);
        imp += rigaImp;
        if (!isNaN(ali)) {
          const iv = rigaImp * ali / 100;
          iva += iv;
          perIva[codIva] = perIva[codIva] || { imp: 0, iva: 0 };
          perIva[codIva].imp += rigaImp;
          perIva[codIva].iva += iv;
        }
        if (tr.querySelector('.v-rit').checked) baseRit += rigaImp;
        tr.querySelector('.v-tot').value = Fmt.num(rigaImp);
      });
      // ritenuta: abilita + % + sul% (base = imponibile righe flaggate)
      const abilita = document.getElementById('f-rit-abilita').checked;
      const pctRit = abilita ? Math.abs(parseFloat(document.getElementById('f-rit-pct').value) || 0) : 0;
      const sulRit = Math.min(100, Math.max(0, parseFloat(document.getElementById('f-rit-sul').value) || 100));
      const rit = pctRit ? Math.round(baseRit * (sulRit / 100) * pctRit) / 100 : 0;
      document.getElementById('f-rit-base').value = Fmt.num(baseRit);
      // tabella aliquote
      const ab = document.getElementById('aliquote-body');
      ab.innerHTML = Object.entries(perIva).map(([cod, v]) => {
        const def = config.iva.find(i => i.codice === cod);
        return `<tr><td>${UI.esc(cod)}</td><td style="text-align:right">${def ? def.aliquota : ''}</td>
          <td style="text-align:right">${Fmt.money(v.imp)}</td><td style="text-align:right">${Fmt.money(v.iva)}</td></tr>`;
      }).join('');
      const bollo = parseFloat(document.querySelector('[name=bollo]').value) || 0;
      document.getElementById('tot-imponibile').textContent = Fmt.money(imp);
      document.getElementById('tot-iva').textContent = Fmt.money(iva);
      document.getElementById('tot-doc').textContent = Fmt.money(imp + iva + bollo);
      document.getElementById('tot-ritenuta').value = Fmt.num(rit);
      // netto da pagare = tot documento - ritenuta (testo, non modificabile)
      document.getElementById('tot-netto').textContent = Fmt.money(imp + iva + bollo - rit);
      // mostra la riga ritenuta solo se c'è, e bollo solo se > 0
      document.getElementById('riga-ritenuta').style.display = rit > 0 ? '' : 'none';
      document.getElementById('tot-ritenuta-totali').textContent = '-' + Fmt.money(rit);
      document.getElementById('riga-bollo').style.display = bollo > 0 ? '' : 'none';
      document.getElementById('tot-bollo').textContent = Fmt.money(bollo);
    }

    // ricalcolo on input
    el.addEventListener('input', (e) => {
      if (e.target.closest('#voci-body') || e.target.name === 'bollo' ||
          e.target.closest('.doc-box-ritenute')) ricalcola();
    });

    // generatore scadenze dal metodo di pagamento
    const genCheck = document.getElementById('f-gen-scadenza');
    const metodoSel = document.getElementById('f-metodo');
    const generaScadenze = () => {
      if (!genCheck.checked) return;
      const cod = metodoSel.value;
      if (!cod) return;
      const mp = config.pagamenti.find(m => m.codice === cod);
      if (!mp || !mp.giorni) return;
      const dataDoc = document.querySelector('[name=data]').value;
      if (!dataDoc) return;
      const [yy, mm, dd] = dataDoc.split('-').map(Number);
      const d = new Date(yy, mm - 1, dd); // data locale (no shift UTC)
      d.setDate(d.getDate() + parseInt(mp.giorni, 10));
      if (mp.fine_mese) { d.setMonth(d.getMonth() + 1, 0); }
      const p2 = n => String(n).padStart(2, '0');
      const iso = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
      // sostituisci le scadenze esistenti con una sola generata
      scadenzeBody.innerHTML = '';
      addScadenza({ data: iso, descrizione: document.querySelector('[name=numero]').value ? 'Fattura N° ' + document.querySelector('[name=numero]').value : '', importo: '' });
    };
    metodoSel.addEventListener('change', generaScadenze);
    genCheck.addEventListener('change', generaScadenze);
    // cambiando la data del documento la scadenza si rigenera dal metodo di pagamento
    document.querySelector('[name=data]').addEventListener('change', generaScadenze);
    // in creazione: genera subito la scadenza se c'è un metodo
    if (!doc) generaScadenze();

    // salvataggio
    document.getElementById('doc-salva').onclick = async () => {
      const form = document.getElementById('doc-form');
      const body = UI.serializeForm(form);
      const tdSel = document.getElementById('f-tipo');
      body.tab_documento = tdSel ? tdSel.value : doc.tipo_codice;
      body.voci = Array.from(vociBody.querySelectorAll('tr')).map(tr => ({
        codice: tr.querySelector('.v-art').value || null,
        articolo_id: tr.dataset.articoloId || null,
        descrizione: tr.querySelector('.v-desc').value,
        um: tr.querySelector('.v-um').value,
        quantita: tr.querySelector('.v-qta').value,
        prezzo: tr.querySelector('.v-prezzo').value,
        sconto_pct: tr.querySelector('.v-sc').value,
        cod_iva: tr.querySelector('.v-iva').value,
        ritenuta_flag: tr.querySelector('.v-rit').checked ? 1 : 0,
      })).filter(v => v.descrizione.trim());
      const abilitaRit = document.getElementById('f-rit-abilita').checked;
      body.ritenuta_pct = abilitaRit ? document.getElementById('f-rit-pct').value : 0;
      body.ritenuta_sul_pct = abilitaRit ? document.getElementById('f-rit-sul').value : 100;
      const scad = Array.from(scadenzeBody.querySelectorAll('tr')).map(tr => ({
        data: tr.querySelector('.s-data').value,
        descrizione: tr.querySelector('.s-desc').value,
        importo: tr.querySelector('.s-importo').value,
      })).filter(s => s.data);
      if (scad.length) {
        body.scadenze = scad;
      } else if (metodoSel && metodoSel.value) {
        // nessun scadenzario manuale: lascio generare la scadenza dal backend
        body.genera_scadenze = true;
      }
      try {
        if (doc) {
          await API.put('/documenti/' + doc.id, body);
          UI.toast('Documento aggiornato');
        } else {
          const r = await API.post('/documenti', body);
          UI.toast('Documento creato');
          location.hash = '#/documenti/' + (r.id || r);
          return;
        }
      } catch (e) { UI.toast(e.message, true); }
    };

    ricalcola();
  },
  async openGenera(doc) {
    try {
      const tipi = await API.get('/config/tabelle/documenti');
      const lista = tipi.documenti || tipi;
      const opzioni = lista.map(t =>
        `<option value="${UI.esc(t.codice)}" ${t.codice === doc.tipo_codice ? 'selected' : ''}>${UI.esc(t.descrizione)}${t.serie ? ' (serie ' + UI.esc(t.serie) + ')' : ''}</option>`).join('');
      const oggi = Fmt.oggiIso();
      const html = `
        <form id="gen-doc-form">
          <div class="form-group"><label>Tipo documento</label>
            <select name="tipo" id="gen-tipo" class="input">${opzioni}</select></div>
          <div class="form-grid">
            <div class="form-group"><label>Numero</label>
              <input type="number" name="numero" id="gen-numero" class="input" min="1" required></div>
            <div class="form-group"><label>Data</label>
              <input type="date" name="data" class="input" value="${oggi}" required></div>
          </div>
          <div class="muted" style="margin:8px 0">Come primo rigo verr&agrave; aggiunto: &quot;Rif. Doc. ${UI.esc(doc.tipo_codice)} n. ${doc.numero} del ${Fmt.date(doc.data)}&quot;</div>
          <div class="modal-actions">
            <button type="button" class="btn" id="gen-annulla">Annulla</button>
            <button type="submit" class="btn btn-primary">Genera</button>
          </div>
        </form>`;
      UI.openModal('Genera documento', html);
      // autogenera il numero: prossimo della serie scelta
      const aggNumero = async () => {
        const cod = document.getElementById('gen-tipo').value;
        const r = await API.get('/documenti/prossimo-numero?tipo=' + encodeURIComponent(cod) + '&anno=' + document.querySelector('#gen-doc-form [name=data]').value.slice(0, 4));
        document.getElementById('gen-numero').value = r.numero;
      };
      document.getElementById('gen-tipo').addEventListener('change', aggNumero);
      aggNumero();
      document.getElementById('gen-annulla').onclick = () => UI.closeModal();
      document.getElementById('gen-doc-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        try {
          const r = await API.post('/documenti/' + doc.id + '/clona', {
            tipo: f.tipo.value,
            numero: f.numero.value,
            data: f.data.value,
          });
          UI.closeModal();
          UI.toast('Documento generato');
          window.open(location.origin + location.pathname + '#/documenti/' + r.id, '_blank');
        } catch (err) { UI.toast(err.message, true); }
      });
    } catch (e) { UI.toast(e.message, true); }
  },
};