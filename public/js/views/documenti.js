'use strict';
window.Views = window.Views || {};

Views.documenti = {
  title: 'Elenco Documenti',
  state: { search: '', anno: [], tipo: [], limit: 250, offset: 0, cache: {}, hide: [] },

  async render(el, hash) {
    // #/documenti/<id> o #/documenti/nuovo -> delega alla vista documento (pagina dedicata)
    const parti = String(hash || '').split('/');
    if (parti[1]) { await Views.documento.render(el, hash); return; }
    const st = this.state;
    //remember filtri
    try {
      const salvati = JSON.parse(localStorage.getItem('mylf_doc_filters') || '{}');
      if (Array.isArray(salvati.anno)) st.anno = salvati.anno;
      if (Array.isArray(salvati.tipo)) st.tipo = salvati.tipo;
      if (typeof salvati.search === 'string') st.search = salvati.search;
    } catch (e) {}
    try {
      const cols = JSON.parse(localStorage.getItem('mylf_doc_cols') || '[]');
      if (Array.isArray(cols)) st.hide = cols;
    } catch (e) {}
    if (!Object.keys(st.cache).length) {
      const [tab, anni] = await Promise.all([
        API.get('/config/tabelle/documenti'),
        API.get('/documenti/anni'),
      ]);
      st.cache.tab = tab.documenti || tab;
      st.cache.anni = anni.righe || anni;
    }
    const optsTipo = st.cache.tab.map(t => `<option value="${t.codice}" ${st.tipo.includes(t.codice)?'selected':''}>${t.codice} - ${t.descrizione}</option>`).join('');
    const optsAnno = st.cache.anni.map(a => `<option value="${a.anno}" ${st.tipo && st.anno.map(String).includes(String(a.anno))?'selected':''}>${a.anno}</option>`).join('');

    el.innerHTML = `
      <div class="toolbar">
        <input class="search" id="doc-search" type="text" placeholder="Cerca per Ragione Sociale..." value="${UI.esc(st.search)}">
        <select id="doc-anno" multiple size="1" style="width:auto;min-width:90px" title="Ctrl+clic per più anni">${optsAnno}</select>
        <select id="doc-tipo" multiple size="1" style="width:auto;min-width:180px" title="Ctrl+clic per più tipi">${optsTipo}</select>
        <div class="col-selettore" style="position:relative">
          <button type="button" class="btn btn-sm" id="doc-col-btn" title="Mostra/nascondi colonne">👁 Colonne</button>
          <div id="doc-col-menu" class="col-menu" style="display:none"></div>
        </div>
        <button class="btn btn-success" id="doc-nuovo" style="margin-left:auto">+ Nuovo documento</button>
      </div>
      <div class="box"><div class="box-body" id="doc-list"></div></div>`;

    const doSearch = () => {
      st.search = document.getElementById('doc-search').value;
      st.anno = Array.from(document.getElementById('doc-anno').selectedOptions).map(o => o.value);
      st.tipo = Array.from(document.getElementById('doc-tipo').selectedOptions).map(o => o.value);
      st.offset = 0;
      try { localStorage.setItem('mylf_doc_filters', JSON.stringify({ anno: st.anno, tipo: st.tipo, search: st.search })); } catch (e) {}
      this.loadList();
    };
    let t;
    document.getElementById('doc-search').addEventListener('input', () => { clearTimeout(t); t = setTimeout(doSearch, 350); });
    document.getElementById('doc-anno').addEventListener('change', doSearch);
    document.getElementById('doc-tipo').addEventListener('change', doSearch);
    document.getElementById('doc-nuovo').addEventListener('click', () => window.open(location.origin + location.pathname + '#/documenti/nuovo', '_blank'));

    // menu mostra/nascondi colonne
    const colBtn = document.getElementById('doc-col-btn');
    const colMenu = document.getElementById('doc-col-menu');
    const renderColMenu = () => {
      colMenu.innerHTML = `
        <div style="padding:6px 10px;font-weight:600;border-bottom:1px solid #e5e7eb">Colonne visibili</div>
        ${[
          {key:'tipo_codice',label:'Codice'},{key:'tipo_descrizione',label:'Tipo'},
          {key:'numero',label:'N°'},{key:'data',label:'Data'},
          {key:'anagrafica_codice',label:'Cod. Anagrafica'},{key:'ragione_sociale',label:'Ragione Sociale'},
          {key:'imponibile',label:'Imponibile €'},{key:'iva',label:'Iva €'},
          {key:'netto_pagare',label:'Dovuto €'},
        ].map(c => `<label style="display:flex;gap:8px;align-items:center;padding:5px 10px;cursor:pointer;font-size:13px">
          <input type="checkbox" data-col="${c.key}" ${st.hide.includes(c.key)?'':'checked'}> ${c.label}</label>`).join('')}
        <div style="border-top:1px solid #e5e7eb;padding:6px 10px;display:flex;gap:6px">
          <button type="button" class="btn btn-sm" id="col-tutti">Tutte</button>
          <button type="button" class="btn btn-sm" id="col-chiudi">Chiudi</button>
        </div>`;
      colMenu.querySelectorAll('input[data-col]').forEach(inp => {
        inp.addEventListener('change', () => {
          const k = inp.dataset.col;
          st.hide = st.hide.filter(x => x !== k);
          if (!inp.checked) st.hide.push(k);
          try { localStorage.setItem('mylf_doc_cols', JSON.stringify(st.hide)); } catch (e) {}
          this.loadList();
        });
      });
      document.getElementById('col-tutti').onclick = () => {
        st.hide = [];
        try { localStorage.setItem('mylf_doc_cols', '[]'); } catch (e) {}
        renderColMenu();
        this.loadList();
      };
      document.getElementById('col-chiudi').onclick = () => { colMenu.style.display = 'none'; };
    };
    colBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (colMenu.style.display === 'none') { renderColMenu(); colMenu.style.display = 'block'; }
      else colMenu.style.display = 'none';
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.col-selettore')) colMenu.style.display = 'none';
    });

    this.loadList();
  },

  async loadList() {
    const st = this.state;
    const q = new URLSearchParams();
    if (st.search) q.set('search', st.search);
    if (st.anno.length) q.set('anno', st.anno.join(','));
    if (st.tipo.length) q.set('tipo', st.tipo.join(','));
    q.set('limit', st.limit); q.set('offset', st.offset);
    const res = await API.get('/documenti?' + q);
    st.cache.docs = Object.fromEntries(res.righe.map(r => [String(r.id), r]));

    const allCols = [
      {key:'tipo_codice',label:'Codice'},{key:'tipo_descrizione',label:'Tipo'},
      {key:'numero',label:'N°',num:true},{key:'data',label:'Data'},
      {key:'anagrafica_codice',label:'Cod. Anag.'},{key:'ragione_sociale',label:'Ragione Sociale'},
      {key:'imponibile',label:'Imponibile €',num:true},{key:'iva',label:'Iva €',num:true},
      {key:'netto_pagare',label:'Dovuto €',num:true},{key:'op',label:''},
    ];
    const nascondi = k => st.hide.includes(k);
    const cols = allCols.filter(c => c.key === 'op' || !nascondi(c.key));
    const html = UI.grid(cols, res.righe, r => {
      const td = [];
      if (!nascondi('tipo_codice')) td.push(`<td><span class="badge ${r.tipo_colore ? '' : (r.direzione==='U'?'badge-uscita':'badge-ingresso')}" ${r.tipo_colore ? `style="background:${r.tipo_colore};color:#233240"` : ''}>${UI.esc(r.tipo_codice)}</span></td>`);
      if (!nascondi('tipo_descrizione')) td.push(`<td>${UI.esc(r.tipo_descrizione)}</td>`);
      if (!nascondi('numero')) td.push(`<td class="num">${UI.esc(r.numero + (r.serie || ''))}</td>`);
      if (!nascondi('data')) td.push(`<td>${Fmt.date(r.data)}</td>`);
      if (!nascondi('anagrafica_codice')) td.push(`<td>${UI.esc(r.anagrafica_codice||'')}</td>`);
      if (!nascondi('ragione_sociale')) td.push(`<td>${UI.esc(r.ragione_sociale||'—')}${r.scadenze_aperte>0?` <span class="badge ${r.prossima_scadenza && r.prossima_scadenza < Fmt.oggiIso()?'badge-scaduto':'badge-prossima'} scad-dot" data-doc="${r.id}" style="cursor:pointer" title="${r.prossima_scadenza && r.prossima_scadenza < Fmt.oggiIso()?'scadenza scaduta il '+Fmt.date(r.prossima_scadenza):'scadenza il '+Fmt.date(r.prossima_scadenza)} — clicca per aprire lo scadenzario">${r.scadenze_aperte}</span>`:''}</td>`);
      if (!nascondi('imponibile')) td.push(`<td class="num">${Fmt.money(r.imponibile)}</td>`);
      if (!nascondi('iva')) td.push(`<td class="num">${Fmt.money(r.iva)}</td>`);
      if (!nascondi('netto_pagare')) td.push(`<td class="num"><strong>${Fmt.money(r.netto_pagare)}</strong></td>`);
      td.push(`<td>
          <button class="btn-icon" data-act="edit" title="Modifica">✏️</button>
          <button class="btn-icon" data-act="clona" title="Genera documento">📄➕</button>
          <button class="btn-icon" data-act="del" title="Elimina">🗑️</button>
        </td>`);
      return `<tr data-id="${r.id}" class="doc-row" style="cursor:pointer">${td.join('')}</tr>`;
    });

    const box = document.getElementById('doc-list');
    box.innerHTML = html + `<div class="muted mt-2">${res.totale} documenti</div>`;
    box.querySelectorAll('.doc-row').forEach(tr => {
      const id = tr.dataset.id;
      tr.addEventListener('click', async (e) => {
        const act = e.target.dataset && e.target.dataset.act;
        if (act === 'del') {
          e.stopPropagation();
          const doc = st.cache.docs[String(id)];
          UI.confirmDelete("Stai per cancellare il documento. L'operazione è irreversibile: righe e scadenze verranno eliminate definitivamente.", async () => { await API.del('/documenti/' + id); this.loadList(); }, {
            titolo: 'Cancella documento',
            dati: doc ? `<strong>${UI.esc(doc.tipo_codice)} N° ${doc.numero}</strong> del ${Fmt.date(doc.data)} — ${UI.esc(doc.ragione_sociale || '')}` : ''
          });
        } else if (e.target.closest('.scad-dot')) {
          e.stopPropagation();
          // apre lo scadenzario con la scadenza del documento in modifica
          const d = e.target.closest('.scad-dot').dataset.doc;
          window.open(location.origin + location.pathname + '#/scadenzario?doc=' + d, '_blank');
        } else if (act === 'clona') {
          e.stopPropagation();
          // apre il modal 'Genera documento' (stesso della pagina documento)
          try {
            const doc = st.cache.docs[String(id)];
            await Views.documento.openGenera(doc);
          } catch (err) { UI.toast(err.message, true); }
        } else {
          // apre in un nuovo tab: così se ne possono aprire più di uno
          window.open(location.origin + location.pathname + '#/documenti/' + id, '_blank');
        }
      });
    });
  },

  async editDocumento(id) {
    let doc = null, anagrafiche = [], metodi = [], articoli = [];
    const [tab, anagraficheRes, configTab, artRes] = await Promise.all([
      API.get('/config/tabelle/documenti'),
      API.get('/anagrafiche?limit=5000'),
      API.get('/config/tabelle'),
      API.get('/articoli?limit=5000'),
    ]);
    articoli = (artRes.righe || artRes).filter(a => a.attivo);
    metodi = configTab.pagamenti;
    anagrafiche = anagraficheRes.righe;
    if (id) doc = await API.get('/documenti/' + id);
    // in edit il doc contiene l'id del metodo: convertilo in codice per la select
    if (doc && doc.metodo_pagamento_id) {
      const mp = metodi.find(m => m.id === doc.metodo_pagamento_id);
      if (mp) doc.metodo_pagamento_id = mp.codice;
    }

    const isNuovo = !doc;
    const oggi = Fmt.oggiIso();
    const voci = doc ? doc.voci : [{ descrizione: '', quantita: 1, prezzo: 0, sconto_pct: 0, cod_iva: '22', um: '', ritenuta_pct: 0, rivalsa_pct: 0 }];
    const scadenze = doc ? doc.scadenze : [];

    const html = `
      <form id="doc-form">
        <div class="modal-section">
          <div class="section-title">Intestazione</div>
          <div class="form-grid">
            ${isNuovo ? UI.select('Tipo documento *', 'tab_documento',
              (tab.documenti || tab).map(t => ({value: t.codice, label: `${t.codice} - ${t.descrizione} (${t.direzione==='U'?'uscita':'ingresso'})`})), 'FA')
              : `<div class="form-group"><label>Tipo</label><input type="text" value="${UI.esc(doc.tipo_codice + ' - ' + doc.tipo_descrizione)}" disabled></div>`}
            ${UI.field('N°', 'numero', doc ? doc.numero : '', 'number', isNuovo ? 'placeholder="auto"' : '')}
            ${UI.field('Data *', 'data', doc ? String(doc.data).slice(0,10) : oggi, 'date')}
            ${UI.select('Cliente / Fornitore', 'anagrafica_id',
              [{value:'',label:'— seleziona —'}, ...anagrafiche.map(a => ({value:a.id,label:`${a.codice} ${a.ragione_sociale}`})), ],
              doc && doc.anagrafica_id ? doc.anagrafica_id : '')}
            ${UI.select('Metodo di pagamento', 'metodo_pagamento_id',
              [{value:'',label:'— nessuno —'}, ...metodi.map(m => ({value:m.codice,label:m.descrizione}))],
              doc && doc.metodo_pagamento_id ? doc.metodo_pagamento_id : '')}
          </div>
        </div>

        <div class="modal-section">
          <div class="section-title">Corpo documento</div>
          <div class="grid-wrap"><table class="voci-edit" id="voci-table">
            <thead><tr><th style="width:10%">Codice</th><th style="width:17%">Descrizione</th><th style="width:6%">U.M.</th><th style="width:7%">Q.ta</th><th style="width:9%">Prezzo €</th><th style="width:5%">Sc.%</th><th style="width:8%">C.Iva</th><th style="width:6%">Riten.%</th><th style="width:6%">Riva.%</th><th style="width:10%">Imponibile €</th><th></th></tr></thead>
            <tbody id="voci-body"></tbody>
          </table></div>
          <button type="button" class="btn btn-secondary btn-sm mt-2" id="add-riga">+ Riga</button>
        </div>

        <div class="modal-section">
          <div class="section-title">Pagamenti / Scadenze</div>
          <div id="scadenze-list"></div>
          <button type="button" class="btn btn-secondary btn-sm mt-2" id="add-scadenza">+ Scadenza</button>
          <span class="muted" style="margin-left:10px;font-size:12px">Se non inserisci scadenze e selezioni un metodo di pagamento, la scadenza viene generata automaticamente.</span>
        </div>

        <div class="modal-section">
          <div class="section-title">Totali</div>
          <div class="form-grid">
            <div class="form-group"><label>Imponibile</label><input type="text" id="tot-imponibile" readonly value="0,00"></div>
            <div class="form-group"><label>IVA</label><input type="text" id="tot-iva" readonly value="0,00"></div>
            <div class="form-group"><label>Ritenuta d'acconto €</label><input type="text" id="tot-ritenuta" readonly value="0,00"></div>
            <div class="form-group"><label>Rivalsa INPS €</label><input type="text" id="tot-rivalsa" readonly value="0,00"></div>
            <div class="form-group"><label>Bollo</label><input type="number" step="0.01" name="bollo" value="${doc ? doc.bollo : 0}"></div>
            <div class="form-group"><label>Netto da pagare</label><input type="number" step="0.01" name="netto_pagare" value="${doc ? doc.netto_pagare : ''}" placeholder="= totale"></div>
          </div>
        </div>

        <div class="modal-section">
          <div class="section-title">Nota interna</div>
          <textarea name="note_interna">${UI.esc(doc ? doc.note_interna : '')}</textarea>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="doc-annulla">Annulla</button>
          <button type="submit" class="btn btn-success">💾 Salva</button>
        </div>
      </form>`;

    UI.openModal(isNuovo ? 'Nuovo documento' : `Documento ${doc.tipo_codice} N° ${doc.numero} del ${Fmt.date(doc.data)}`, html);

    const ivaOptions = configTab.iva.map(i => ({ value: i.codice, label: i.codice }));
    const umOptions = [{value:'',label:'—'}, ...configTab.um.map(u => ({ value: u.codice, label: u.codice + (u.descrizione && u.descrizione !== u.codice ? ' — ' + u.descrizione : '') }))];

    const vociBody = document.getElementById('voci-body');
    // applica un articolo del magazzino alla riga
    const applicaArticolo = (tr, art) => {
      if (!art) return;
      tr.querySelector('.v-desc').value = art.descrizione || '';
      tr.querySelector('.v-um').value = art.um || '';
      // prezzo: vendita per documenti di uscita, acquisto per ingresso
      const tdSel = document.querySelector('select[name="tab_documento"]');
      const tipo = tdSel ? tdSel.value : 'FA';
      const ingresso = /^(FAF|NCF|DDTF|OF|PR)/.test(tipo) || (configTab.documenti.find(t=>t.codice===tipo)||{}).direzione === 'I';
      tr.querySelector('.v-prezzo').value = ingresso ? (art.prezzo_acquisto || 0) : (art.prezzo_vendita || 0);
      tr.querySelector('.v-sc').value = art.sconto_pct || 0;
      if (art.cod_iva) {
        const selIva = tr.querySelector('.v-iva');
        selIva.value = art.cod_iva;
      }
      tr.dataset.articoloId = art.id;
      tr.dataset.articoloCodice = art.codice || '';
      ricalcolaTotali();
    };
    const addRiga = (v = { descrizione:'', quantita:1, prezzo:0, sconto_pct:0, cod_iva:'22', um:'' }) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="min-width:130px"><input type="text" class="v-art" list="dl-articoli" placeholder="codice..." value="${UI.esc(v.codice||'')}"></td>
        <td><input type="text" class="v-desc" value="${UI.esc(v.descrizione)}"></td>
        <td><select class="v-um">${umOptions.map(o=>`<option value="${o.value}" ${o.value===(v.um||'')?'selected':''}>${o.label}</option>`).join('')}</select></td>
        <td><input type="number" step="0.0001" class="v-qta" value="${v.quantita}"></td>
        <td><input type="number" step="0.0001" class="v-prezzo" value="${v.prezzo}"></td>
        <td><input type="number" step="0.01" class="v-sc" value="${v.sconto_pct||0}"></td>
        <td><select class="v-iva">${ivaOptions.map(o=>`<option value="${o.value}" ${o.value===v.cod_iva?'selected':''}>${o.label}</option>`).join('')}</select></td>
        <td><input type="number" step="0.01" class="v-rit" title="Ritenuta d'acconto %" value="${v.ritenuta_pct||0}"></td>
        <td><input type="number" step="0.01" class="v-riv" title="Rivalsa INPS %" value="${v.rivalsa_pct||0}"></td>
        <td><input type="text" class="v-tot" readonly tabindex="-1" style="background:#f4f6f9"></td>
        <td><button type="button" class="btn-icon v-del">🗑️</button></td>`;
      //datalist condivisa: popolata una sola volta per modale
      let dl = document.getElementById('dl-articoli');
      if (!dl) {
        dl = document.createElement('datalist');
        dl.id = 'dl-articoli';
        dl.innerHTML = articoli.map(a => `<option value="${UI.esc(a.codice||'')}">${UI.esc(a.descrizione||'')}</option>`).join('');
        vociBody.parentElement.appendChild(dl);
      }
      // autocompletamento: quando il codice corrisponde a un articolo, applica i dati
      const artIn = tr.querySelector('.v-art');
      const applica = () => {
        const cod = artIn.value.trim().toLowerCase();
        if (!cod) return;
        const art = articoli.find(a => (a.codice||'').toLowerCase() === cod);
        if (art) applicaArticolo(tr, art);
      };
      artIn.addEventListener('change', applica);
      artIn.addEventListener('blur', applica);
      vociBody.appendChild(tr);
      const calc = () => {
        const q = parseFloat(tr.querySelector('.v-qta').value) || 0;
        const p = parseFloat(tr.querySelector('.v-prezzo').value) || 0;
        const sc = parseFloat(tr.querySelector('.v-sc').value) || 0;
        const tot = Math.round(q * p * (1 - sc/100) * 100) / 100;
        tr.querySelector('.v-tot').value = Fmt.num(tot);
        ricalcolaTotali();
      };
      tr.querySelectorAll('input, select').forEach(i => i.addEventListener('input', calc));
      tr.querySelector('.v-del').addEventListener('click', () => { tr.remove(); ricalcolaTotali(); });
      calc();
    };

    const scadenzeList = document.getElementById('scadenze-list');
    const addScadenza = (s = { data: '', importo: '', descrizione: '' }) => {
      const div = document.createElement('div');
      div.style.cssText = 'display:flex;gap:8px;margin-bottom:6px;align-items:center';
      div.innerHTML = `
        <input type="date" class="s-data" value="${String(s.data||'').slice(0,10)}" style="width:150px">
        <input type="text" class="s-desc" value="${UI.esc(s.descrizione||'')}" placeholder="Descrizione" style="flex:1">
        <input type="number" step="0.01" class="s-importo" value="${s.importo ?? ''}" placeholder="Importo €" style="width:130px">
        <button type="button" class="btn-icon s-del">🗑️</button>`;
      scadenzeList.appendChild(div);
      div.querySelector('.s-del').addEventListener('click', () => div.remove());
    };

    voci.forEach(v => addRiga(v));
    scadenze.forEach(s => addScadenza(s));
    document.getElementById('add-riga').addEventListener('click', () => addRiga());
    document.getElementById('add-scadenza').addEventListener('click', () => addScadenza());
    document.getElementById('doc-annulla').addEventListener('click', UI.closeModal);

    function ricalcolaTotali() {
      let imp = 0, iva = 0, rit = 0, riv = 0;
      vociBody.querySelectorAll('tr').forEach(tr => {
        const q = parseFloat(tr.querySelector('.v-qta').value) || 0;
        const p = parseFloat(tr.querySelector('.v-prezzo').value) || 0;
        const sc = parseFloat(tr.querySelector('.v-sc').value) || 0;
        const codIva = tr.querySelector('.v-iva').value;
        const rigaImp = Math.round(q * p * (1 - sc/100) * 100) / 100;
        const ali = parseFloat(codIva);
        const rigaRit = rigaImp * (Math.abs(parseFloat(tr.querySelector('.v-rit').value) || 0)) / 100;
        const rigaRiv = rigaImp * (Math.abs(parseFloat(tr.querySelector('.v-riv').value) || 0)) / 100;
        imp += rigaImp;
        if (!isNaN(ali)) iva += rigaImp * ali / 100;
        rit += rigaRit;
        riv += rigaRiv;
      });
      document.getElementById('tot-imponibile').value = Fmt.num(imp);
      document.getElementById('tot-iva').value = Fmt.num(iva);
      // aggiorna anche i totali di ritenuta/rivalsa se i campi esistono
      const elRit = document.getElementById('tot-ritenuta');
      const elRiv = document.getElementById('tot-rivalsa');
      if (elRit) elRit.value = Fmt.num(rit);
      if (elRiv) elRiv.value = Fmt.num(riv);
    }
    ricalcolaTotali();

    document.getElementById('doc-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const body = UI.serializeForm(form);
      body.voci = Array.from(vociBody.querySelectorAll('tr')).map(tr => ({
        codice: tr.querySelector('.v-art') ? tr.querySelector('.v-art').value : null,
        articolo_id: tr.dataset.articoloId || null,
        descrizione: tr.querySelector('.v-desc').value,
        um: tr.querySelector('.v-um').value,
        quantita: tr.querySelector('.v-qta').value,
        prezzo: tr.querySelector('.v-prezzo').value,
        sconto_pct: tr.querySelector('.v-sc').value,
        cod_iva: tr.querySelector('.v-iva').value,
        ritenuta_pct: tr.querySelector('.v-rit').value,
        rivalsa_pct: tr.querySelector('.v-riv').value,
      })).filter(v => v.descrizione.trim());
      body.scadenze = Array.from(scadenzeList.children).map(div => ({
        data: div.querySelector('.s-data').value,
        descrizione: div.querySelector('.s-desc').value,
        importo: div.querySelector('.s-importo').value,
      })).filter(s => s.data);
      if (!isNuovo && !body.voci.length && !confirm('Il documento non ha righe. Procedere?')) return;
      try {
        if (isNuovo) {
          await API.post('/documenti', body);
          UI.toast('Documento creato');
        } else {
          await API.put('/documenti/' + id, body);
          UI.toast('Documento aggiornato');
        }
        UI.closeModal();
        this.loadList();
      } catch (err) { UI.toast(err.message, true); }
    });
  },
};