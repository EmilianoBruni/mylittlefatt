'use strict';
window.Views = window.Views || {};

Views.articoli = {
  title: 'Magazzino',
  tab: 'articoli', // o 'movimenti'
  state: { search: '', sottoscorta: false, hide: [] },

  async render(el) {
    el.innerHTML = `
      <div class="tabs">
        <div class="tab ${this.tab==='articoli'?'active':''}" data-tab="articoli">Articoli</div>
        <div class="tab ${this.tab==='movimenti'?'active':''}" data-tab="movimenti">Movimenti</div>
      </div>
      <div id="art-body"></div>`;
    el.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
      this.tab = t.dataset.tab;
      this.render(el);
    }));
    const body = document.getElementById('art-body');
    if (this.tab === 'articoli') this.renderArticoli(body);
    else this.renderMovimenti(body);
  },

  renderArticoli(el) {
    const st = this.state;
    try {
      const cols = JSON.parse(localStorage.getItem('mylf_art_cols') || '[]');
      if (Array.isArray(cols)) st.hide = cols;
    } catch (e) {}
    el.innerHTML = `
      <div class="toolbar">
        <input class="search" id="art-search" type="text" placeholder="Cerca..." value="${UI.esc(st.search)}">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer">
          <input type="checkbox" id="art-scorta" ${st.sottoscorta?'checked':''}> Sottoscorta
        </label>
        <div class="col-selettore" style="position:relative">
          <button type="button" class="btn btn-sm" id="art-col-btn" title="Mostra/nascondi colonne">👁 Colonne</button>
          <div id="art-col-menu" class="col-menu" style="display:none"></div>
        </div>
        <button class="btn btn-success" id="art-nuovo" style="margin-left:auto">+ Nuovo articolo</button>
      </div>
      <div class="box"><div class="box-body" id="art-list"></div></div>`;

    const doSearch = () => {
      st.search = document.getElementById('art-search').value;
      st.sottoscorta = document.getElementById('art-scorta').checked;
      this.loadArticoli();
    };
    let t;
    document.getElementById('art-search').addEventListener('input', () => { clearTimeout(t); t = setTimeout(doSearch, 350); });
    document.getElementById('art-scorta').addEventListener('change', doSearch);
    document.getElementById('art-nuovo').addEventListener('click', () => this.editArticolo(null));

    // menu mostra/nascondi colonne
    const colBtn = document.getElementById('art-col-btn');
    const colMenu = document.getElementById('art-col-menu');
    const COLS = [
      {key:'codice',label:'Codice'},{key:'descrizione',label:'Descrizione'},
      {key:'um',label:'U.M.'},{key:'prezzo_vendita',label:'Vendita €'},
      {key:'cod_iva',label:'Iva'},{key:'giacenza',label:'Giacenza'},{key:'attivo',label:'Attivo'},
    ];
    const renderColMenu = () => {
      colMenu.innerHTML = `
        <div style="padding:6px 10px;font-weight:600;border-bottom:1px solid #e5e7eb">Colonne visibili</div>
        ${COLS.map(c => `<label style="display:flex;gap:8px;align-items:center;padding:5px 10px;cursor:pointer;font-size:13px">
          <input type="checkbox" data-col="${c.key}" ${st.hide.includes(c.key)?'':'checked'}> ${c.label}</label>`).join('')}
        <div style="border-top:1px solid #e5e7eb;padding:6px 10px;display:flex;gap:6px">
          <button type="button" class="btn btn-sm" id="acrt-tutti">Tutte</button>
          <button type="button" class="btn btn-sm" id="acrt-chiudi">Chiudi</button>
        </div>`;
      colMenu.querySelectorAll('input[data-col]').forEach(inp => {
        inp.addEventListener('change', () => {
          const k = inp.dataset.col;
          st.hide = st.hide.filter(x => x !== k);
          if (!inp.checked) st.hide.push(k);
          try { localStorage.setItem('mylf_art_cols', JSON.stringify(st.hide)); } catch (e) {}
          this.loadArticoli();
        });
      });
      document.getElementById('acrt-tutti').onclick = () => {
        st.hide = [];
        try { localStorage.setItem('mylf_art_cols', '[]'); } catch (e) {}
        renderColMenu();
        this.loadArticoli();
      };
      document.getElementById('acrt-chiudi').onclick = () => { colMenu.style.display = 'none'; };
    };
    colBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (colMenu.style.display === 'none') { renderColMenu(); colMenu.style.display = 'block'; }
      else colMenu.style.display = 'none';
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.col-selettore')) colMenu.style.display = 'none';
    });
    this.loadArticoli();
  },

  async loadArticoli() {
    const st = this.state;
    const q = new URLSearchParams();
    if (st.search) q.set('search', st.search);
    if (st.sottoscorta) q.set('sottoscorta', '1');
    q.set('limit', '500');
    const res = await API.get('/articoli?' + q);
    const allCols = [
      {key:'codice',label:'Codice'},{key:'descrizione',label:'Descrizione'},
      {key:'um',label:'U.M.'},{key:'prezzo_vendita',label:'Vendita €',num:true},
      {key:'cod_iva',label:'Iva'},{key:'giacenza',label:'Giacenza',num:true},
      {key:'attivo',label:'Attivo'},
    ];
    const nascondi = k => st.hide.includes(k);
    const cols = allCols.filter(c => !nascondi(c.key));
    const box = document.getElementById('art-list');
    box.innerHTML = UI.grid(cols, res.righe, r => {
      const td = [];
      if (!nascondi('codice')) td.push(`<td>${UI.esc(r.codice||'')}</td>`);
      if (!nascondi('descrizione')) td.push(`<td>${UI.esc(r.descrizione)}</td>`);
      if (!nascondi('um')) td.push(`<td>${UI.esc(r.um||'')}</td>`);
      if (!nascondi('prezzo_vendita')) td.push(`<td class="num">${Fmt.money(r.prezzo_vendita)}</td>`);
      if (!nascondi('cod_iva')) td.push(`<td>${UI.esc(r.cod_iva)}</td>`);
      if (!nascondi('giacenza')) td.push(`<td class="num" style="${r.giacenza <= r.soglia_giacenza ? 'color:var(--rosso);font-weight:700' : ''}">${Fmt.num(r.giacenza, 2)}</td>`);
      if (!nascondi('attivo')) td.push(`<td>${r.attivo ? '✔' : '—'}</td>`);
      return `<tr data-id="${r.id}" class="art-row" style="cursor:pointer">${td.join('')}</tr>`;
    }) + `<div class="muted mt-2">${res.totale} articoli</div>`;

    box.querySelectorAll('.art-row').forEach(tr => {
      const id = tr.dataset.id;
      tr.addEventListener('click', (e) => {
        if (e.target.dataset.act === 'del') return;
        this.editArticolo(id);
      });
    });
  },

  async editArticolo(id) {
    let art = null;
    const config = await API.get('/config/tabelle');
    if (id) art = await API.get('/articoli/' + id);
    const v = (x) => art ? (art[x] ?? '') : '';
    const html = `
      <form id="art-form">
        <div class="form-grid">
          ${UI.field('Codice', 'codice', v('codice'))}
          ${UI.field('Descrizione *', 'descrizione', v('descrizione'))}
          ${UI.select('U.M.', 'um', [{value:'',label:'—'}, ...config.um.map(u=>u.codice)], v('um'))}
          ${UI.select('Cod. IVA', 'cod_iva', config.iva.map(i=>({value:i.codice,label:i.codice+(i.aliquota?` (${i.aliquota}%)`:'')})), v('cod_iva')||'22')}
          ${UI.field('Prezzo vendita', 'prezzo_vendita', v('prezzo_vendita'), 'number')}
          ${UI.field('Prezzo acquisto', 'prezzo_acquisto', v('prezzo_acquisto'), 'number')}
          ${UI.field('Sconto %', 'sconto_pct', v('sconto_pct'), 'number')}
          ${UI.field('Giacenza', 'giacenza', v('giacenza'), 'number')}
          ${UI.field('Soglia giacenza', 'soglia_giacenza', v('soglia_giacenza'), 'number')}
          <div class="form-group"><label>Attivo</label>
            <select name="attivo"><option value="1" ${!art||art.attivo?'selected':''}>Attivo</option><option value="0" ${art&&!art.attivo?'selected':''}>Disattivo</option></select></div>
        </div>
        <div class="modal-actions">
          ${id ? '<button type="button" class="btn btn-danger" id="art-del" style="margin-right:auto">Elimina</button>' : ''}
          <button type="button" class="btn btn-secondary" id="art-annulla">Annulla</button>
          <button type="submit" class="btn btn-success">💾 Salva</button>
        </div>
      </form>`;
    UI.openModal(id ? 'Modifica articolo' : 'Nuovo articolo', html);

    if (id) document.getElementById('art-del').addEventListener('click', () => {
      UI.closeModal();
      UI.confirmDelete('Eliminare questo articolo?', async () => { await API.del('/articoli/' + id); this.loadArticoli(); });
    });
    document.getElementById('art-annulla').addEventListener('click', UI.closeModal);
    document.getElementById('art-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = UI.serializeForm(e.target);
      try {
        if (id) await API.put('/articoli/' + id, body);
        else await API.post('/articoli', body);
        UI.toast('Articolo salvato');
        UI.closeModal();
        this.loadArticoli();
      } catch (err) { UI.toast(err.message, true); }
    });
  },

  async renderMovimenti(el) {
    el.innerHTML = `
      <div class="toolbar">
        <button class="btn btn-success" id="mov-nuovo">+ Nuovo movimento</button>
      </div>
      <div class="box"><div class="box-body" id="mov-list"></div></div>`;
    document.getElementById('mov-nuovo').addEventListener('click', () => this.editMovimento(null));
    this.loadMovimenti();
  },

  async loadMovimenti() {
    const res = await API.get('/articoli/movimenti/lista?limit=500');
    const box = document.getElementById('mov-list');
    box.innerHTML = UI.grid(
      [{key:'data_mov',label:'Data Mov.'},{key:'articolo_codice',label:'Articolo'},{key:'articolo_descrizione',label:'Descrizione'},
       {key:'quantita',label:'Carica',num:true},{key:'quantita',label:'Scarica',num:true},
       {key:'doc',label:'Documento'},{key:'rs',label:'Ragione Sociale'}],
      res,
      r => `<tr>
        <td>${Fmt.date(r.data_mov)}</td>
        <td>${UI.esc(r.articolo_codice||'')}</td>
        <td>${UI.esc(r.articolo_descrizione)}</td>
        <td class="num" style="color:var(--verde)">${r.quantita > 0 ? Fmt.num(r.quantita) : ''}</td>
        <td class="num" style="color:var(--rosso)">${r.quantita < 0 ? Fmt.num(-r.quantita) : ''}</td>
        <td>${r.doc_tipo ? UI.esc(r.doc_tipo) + ' ' + r.doc_numero : ''}</td>
        <td>${UI.esc(r.ragione_sociale||'')}</td>
      </tr>`
    );
  },

  async editMovimento() {
    const articoli = await API.get('/articoli?limit=5000');
    const html = `
      <form id="mov-form">
        <div class="form-grid">
          ${UI.select('Articolo *', 'articolo_id',
            [{value:'',label:'— seleziona —'}, ...articoli.righe.map(a => ({value:a.id,label:(a.codice?a.codice+' ':'')+a.descrizione}))], '')}
          ${UI.field('Data *', 'data_mov', Fmt.oggiIso(), 'date')}
          ${UI.field('Quantità (negativa = scarica) *', 'quantita', '', 'number')}
          ${UI.field('Prezzo unitario', 'prezzo_unitario', '', 'number')}
          ${UI.field('Note', 'note', '')}
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="mov-annulla">Annulla</button>
          <button type="submit" class="btn btn-success">💾 Salva</button>
        </div>
      </form>`;
    UI.openModal('Nuovo movimento di magazzino', html);
    document.getElementById('mov-annulla').addEventListener('click', UI.closeModal);
    document.getElementById('mov-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = UI.serializeForm(e.target);
      try {
        await API.post('/articoli/movimenti', body);
        UI.toast('Movimento registrato');
        UI.closeModal();
        this.loadMovimenti();
      } catch (err) { UI.toast(err.message, true); }
    });
  },
};