'use strict';
window.Views = window.Views || {};

Views.anagrafiche = {
  title: 'Clienti / Fornitori',
  state: { search: '', tipo: '', offset: 0, hide: [] },

  async render(el) {
    const st = this.state;
    try {
      const cols = JSON.parse(localStorage.getItem('mylf_an_cols') || '[]');
      if (Array.isArray(cols)) st.hide = cols;
    } catch (e) {}
    el.innerHTML = `
      <div class="toolbar">
        <input class="search" id="an-search" type="text" placeholder="Cerca tra gli account..." value="${UI.esc(st.search)}">
        <select id="an-tipo" style="width:auto">
          <option value="">Clienti e Fornitori</option>
          <option value="1" ${st.tipo==='1'?'selected':''}>Clienti</option>
          <option value="2" ${st.tipo==='2'?'selected':''}>Fornitori</option>
        </select>
        <div class="col-selettore" style="position:relative">
          <button type="button" class="btn btn-sm" id="an-col-btn" title="Mostra/nascondi colonne">👁 Colonne</button>
          <div id="an-col-menu" class="col-menu" style="display:none"></div>
        </div>
        <button class="btn btn-success" id="an-nuova" style="margin-left:auto">+ Nuova anagrafica</button>
      </div>
      <div class="box"><div class="box-body" id="an-list"></div></div>`;

    const doSearch = () => { st.search = document.getElementById('an-search').value; st.tipo = document.getElementById('an-tipo').value; st.offset = 0; this.loadList(); };
    let t;
    document.getElementById('an-search').addEventListener('input', () => { clearTimeout(t); t = setTimeout(doSearch, 350); });
    document.getElementById('an-tipo').addEventListener('change', doSearch);

    // menu mostra/nascondi colonne
    const colBtn = document.getElementById('an-col-btn');
    const colMenu = document.getElementById('an-col-menu');
    const COLS = [
      {key:'codice',label:'Codice'},{key:'ragione_sociale',label:'Ragione Sociale'},
      {key:'tipo',label:'Tipo'},{key:'indirizzo',label:'Indirizzo'},
      {key:'cap',label:'CAP'},{key:'comune',label:'Comune'},{key:'provincia',label:'PR'},
      {key:'partita_iva',label:'Partita IVA'},{key:'codice_fiscale',label:'Cod. Fiscale'},
      {key:'codice_destinatario',label:'Cod. Dest.'},{key:'email1',label:'Email'},
    ];
    const renderColMenu = () => {
      colMenu.innerHTML = `
        <div style="padding:6px 10px;font-weight:600;border-bottom:1px solid #e5e7eb">Colonne visibili</div>
        ${COLS.map(c => `<label style="display:flex;gap:8px;align-items:center;padding:5px 10px;cursor:pointer;font-size:13px">
          <input type="checkbox" data-col="${c.key}" ${st.hide.includes(c.key)?'':'checked'}> ${c.label}</label>`).join('')}
        <div style="border-top:1px solid #e5e7eb;padding:6px 10px;display:flex;gap:6px">
          <button type="button" class="btn btn-sm" id="acol-tutti">Tutte</button>
          <button type="button" class="btn btn-sm" id="acol-chiudi">Chiudi</button>
        </div>`;
      colMenu.querySelectorAll('input[data-col]').forEach(inp => {
        inp.addEventListener('change', () => {
          const k = inp.dataset.col;
          st.hide = st.hide.filter(x => x !== k);
          if (!inp.checked) st.hide.push(k);
          try { localStorage.setItem('mylf_an_cols', JSON.stringify(st.hide)); } catch (e) {}
          this.loadList();
        });
      });
      document.getElementById('acol-tutti').onclick = () => {
        st.hide = [];
        try { localStorage.setItem('mylf_an_cols', '[]'); } catch (e) {}
        renderColMenu();
        this.loadList();
      };
      document.getElementById('acol-chiudi').onclick = () => { colMenu.style.display = 'none'; };
    };
    colBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (colMenu.style.display === 'none') { renderColMenu(); colMenu.style.display = 'block'; }
      else colMenu.style.display = 'none';
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.col-selettore')) colMenu.style.display = 'none';
    });
    document.getElementById('an-nuova').addEventListener('click', () => this.editAnagrafica(null));
    this.loadList();
  },

  async loadList() {
    const st = this.state;
    const q = new URLSearchParams();
    if (st.search) q.set('search', st.search);
    if (st.tipo) q.set('tipo', st.tipo);
    q.set('limit', '500'); q.set('offset', st.offset);
    const res = await API.get('/anagrafiche?' + q);

    const allCols = [
      {key:'codice',label:'Codice'},{key:'ragione_sociale',label:'Ragione Sociale'},
      {key:'tipo',label:'Tipo'},{key:'indirizzo',label:'Indirizzo'},
      {key:'cap',label:'CAP'},{key:'comune',label:'Comune'},{key:'provincia',label:'PR'},
      {key:'partita_iva',label:'Partita IVA'},{key:'codice_fiscale',label:'Cod. Fiscale'},
      {key:'codice_destinatario',label:'Cod. Dest.'},{key:'email1',label:'Email'},
      {key:'op',label:''},
    ];
    const nascondi = k => st.hide.includes(k);
    const cols = allCols.filter(c => c.key === 'op' || !nascondi(c.key));
    const html = UI.grid(cols, res.righe, r => {
      const td = [];
      if (!nascondi('codice')) td.push(`<td>${UI.esc(r.codice)}</td>`);
      if (!nascondi('ragione_sociale')) td.push(`<td>${UI.esc(r.ragione_sociale)}${r.attivo ? '' : ' <span class="badge badge-ingresso">disattivo</span>'}</td>`);
      if (!nascondi('tipo')) td.push(`<td>${r.tipo == 3 ? 'C+F' : r.tipo == 1 ? 'Cliente' : 'Fornitore'}</td>`);
      if (!nascondi('indirizzo')) td.push(`<td>${UI.esc(r.indirizzo||'')}</td>`);
      if (!nascondi('cap')) td.push(`<td>${UI.esc(r.cap||'')}</td>`);
      if (!nascondi('comune')) td.push(`<td>${UI.esc(r.comune||'')}</td>`);
      if (!nascondi('provincia')) td.push(`<td>${UI.esc(r.provincia||'')}</td>`);
      if (!nascondi('partita_iva')) td.push(`<td>${UI.esc(r.partita_iva||'')}</td>`);
      if (!nascondi('codice_fiscale')) td.push(`<td>${UI.esc(r.codice_fiscale||'')}</td>`);
      if (!nascondi('codice_destinatario')) td.push(`<td>${UI.esc(r.codice_destinatario||'')}</td>`);
      if (!nascondi('email1')) td.push(`<td>${UI.esc(r.email1||'')}</td>`);
      td.push(`<td>
          <button class="btn-icon" data-act="edit" title="Modifica">✏️</button>
          <button class="btn-icon" data-act="del" title="Elimina">🗑️</button>
        </td>`);
      return `<tr data-id="${r.id}" class="an-row" style="cursor:pointer">${td.join('')}</tr>`;
    });

    const box = document.getElementById('an-list');
    box.innerHTML = html + `<div class="muted mt-2">${res.totale} anagrafiche</div>`;
    box.querySelectorAll('.an-row').forEach(tr => {
      const id = tr.dataset.id;
      tr.addEventListener('click', (e) => {
        const act = e.target.dataset && e.target.dataset.act;
        if (act === 'del') {
          e.stopPropagation();
          UI.confirmDelete('Eliminare questa anagrafica?', async () => { await API.del('/anagrafiche/' + id); this.loadList(); });
        } else {
          this.editAnagrafica(id);
        }
      });
    });
  },

  async editAnagrafica(id) {
    let an = null;
    const [config, prossimo] = await Promise.all([
      API.get('/config/tabelle'),
      id ? null : API.get('/anagrafiche/prossimo-codice'),
    ]);
    if (id) an = await API.get('/anagrafiche/' + id);

    const v = (x) => an ? (an[x] ?? '') : '';
    const html = `
      <form id="an-form">
        <div class="modal-section">
          <div class="section-title">Dati anagrafici</div>
          <div class="form-grid">
            ${UI.field('Codice', 'codice', an ? an.codice : (prossimo ? prossimo.codice : ''), 'text', id ? 'readonly' : 'placeholder="auto"')}
            <div class="form-group"><label>Attivo</label>
              <select name="attivo"><option value="1" ${!an || an.attivo ? 'selected':''}>Attivo</option><option value="0" ${an && !an.attivo ? 'selected':''}>Disattivo</option></select></div>
            ${UI.field('Ragione Sociale *', 'ragione_sociale', v('ragione_sociale'))}
            ${UI.field('Cognome', 'cognome', v('cognome'))}
            ${UI.field('Nome', 'nome', v('nome'))}
            ${UI.field('Indirizzo', 'indirizzo', v('indirizzo'))}
            ${UI.field('CAP', 'cap', v('cap'))}
            ${UI.field('Comune', 'comune', v('comune'))}
            ${UI.field('PR', 'provincia', v('provincia'))}
            ${UI.field('Stato', 'stato', an ? an.stato : 'IT')}
          </div>
        </div>

        <div class="modal-section">
          <div class="section-title">Dati fiscali</div>
          <div class="form-grid">
            ${UI.field('Partita IVA', 'partita_iva', v('partita_iva'))}
            ${UI.field('Codice Fiscale', 'codice_fiscale', v('codice_fiscale'))}
            ${UI.field('Codice Destinatario (SDI)', 'codice_destinatario', v('codice_destinatario'))}
            ${UI.field('PEC', 'pec', v('pec'))}
            ${UI.select('Tipo per fattura elettronica', 'tipo_fe',
              [{value:'',label:'—'}, {value:'PubbA',label:'Pubblica Amministrazione'}, {value:'Azienda',label:'Azienda privata'}, {value:'Privato',label:'Privato'}], v('tipo_fe'))}
          </div>
        </div>

        <div class="modal-section">
          <div class="section-title">Recapiti</div>
          <div class="form-grid">
            ${UI.field('Telefono 1', 'telefono1', v('telefono1'))}
            ${UI.field('Telefono 2', 'telefono2', v('telefono2'))}
            ${UI.field('Email', 'email1', v('email1'), 'email')}
            ${UI.field('Email 2', 'email2', v('email2'), 'email')}
            ${UI.field('Sito Web', 'sito_web', v('sito_web'))}
          </div>
        </div>

        <div class="modal-section">
          <div class="section-title">Pagamenti e condizioni</div>
          <div class="form-grid">
            ${UI.select('Metodo di pagamento', 'metodo_pagamento_id',
              [{value:'',label:'— nessuno —'}, ...config.pagamenti.map(m => ({value:m.id,label:m.descrizione}))], v('metodo_pagamento_id'))}
            ${UI.field('Sconto %', 'sconto_pct', v('sconto_pct'), 'number')}
            ${UI.field('Dicitura', 'dicitura', v('dicitura'))}
            ${UI.field('Banca', 'banca', v('banca'))}
            ${UI.field('IBAN', 'iban', v('iban'))}
            ${UI.field('BIC', 'bic', v('bic'))}
          </div>
        </div>

        ${id ? `
        <div class="modal-section">
          <div class="section-title">Destinatari / Sedi secondarie</div>
          <div id="dest-list"></div>
          <button type="button" class="btn btn-secondary btn-sm mt-2" id="add-dest">+ Destinatario</button>
        </div>` : ''}

        <div class="modal-section">
          <div class="section-title">Note</div>
          <textarea name="note">${UI.esc(v('note'))}</textarea>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="an-annulla">Annulla</button>
          <button type="submit" class="btn btn-success">💾 Salva</button>
        </div>
      </form>`;

    UI.openModal(id ? `Anagrafica ${an.codice} - ${an.ragione_sociale}` : 'Nuova anagrafica', html);

    const destList = document.getElementById('dest-list');
    if (destList) {
      const addDest = (d) => {
        const div = document.createElement('div');
        div.style.cssText = 'display:flex;gap:8px;margin-bottom:6px;align-items:center';
        div.innerHTML = `
          <input type="text" class="d-denom" value="${UI.esc(d.denominazione)}" placeholder="Denominazione" style="flex:1">
          <input type="text" class="d-ind" value="${UI.esc(d.indirizzo||'')}" placeholder="Indirizzo" style="flex:1">
          <input type="text" class="d-cap" value="${UI.esc(d.cap||'')}" placeholder="CAP" style="width:80px">
          <input type="text" class="d-com" value="${UI.esc(d.comune||'')}" placeholder="Comune" style="flex:1">
          <button type="button" class="btn-icon d-del" title="Rimuovi">🗑️</button>`;
        div._id = d.id || null;
        destList.appendChild(div);
        div.querySelector('.d-del').addEventListener('click', async () => {
          if (div._id) { await API.del(`/anagrafiche/${id}/destinatari/${div._id}`).catch(e => UI.toast(e.message, true)); }
          div.remove();
        });
      };
      (an.destinatari || []).forEach(addDest);
      document.getElementById('add-dest').addEventListener('click', () => addDest({}));
    }

    document.getElementById('an-annulla').addEventListener('click', UI.closeModal);

    document.getElementById('an-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = UI.serializeForm(e.target);
      if (id && destList) {
        body.destinatari = Array.from(destList.children).map(div => ({
          _id: div._id,
          denominazione: div.querySelector('.d-denom').value,
          indirizzo: div.querySelector('.d-ind').value,
          cap: div.querySelector('.d-cap').value,
          comune: div.querySelector('.d-com').value,
        })).filter(d => d.denominazione.trim());
      }
      try {
        if (id) {
          await API.put('/anagrafiche/' + id, body);
          // sincronizza destinatari
          if (body.destinatari) {
            const keep = new Set(body.destinatari.filter(d => d._id).map(d => d._id));
            const current = an.destinatari || [];
            for (const d of current.filter(d => !keep.has(d.id))) {
              await API.del(`/anagrafiche/${id}/destinatari/${d.id}`);
            }
            for (const d of body.destinatari) {
              if (d._id) await API.put(`/anagrafiche/${id}/destinatari/${d._id}`, d);
              else await API.post(`/anagrafiche/${id}/destinatari`, d);
            }
          }
          UI.toast('Anagrafica salvata');
        } else {
          await API.post('/anagrafiche', body);
          UI.toast('Anagrafica creata');
        }
        UI.closeModal();
        this.loadList();
      } catch (err) { UI.toast(err.message, true); }
    });
  },
};