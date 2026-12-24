'use strict';
window.Views = window.Views || {};

Views.scadenzario = {
  title: 'Scadenzario',
  state: { da: '', a: '', search: '', saldata: 'aperte' },

  async render(el, hash, query) {
    const st = this.state;
    // #/scadenzario?doc=<id>: apre in modifica la scadenza del documento
    let docId = null;
    let scadId = null;
    const params = new URLSearchParams(query || '');
    if (params.get('doc')) docId = params.get('doc');
    if (params.get('scad')) scadId = params.get('scad');
    el.innerHTML = `
      <div class="toolbar">
        <input class="search" id="sc-search" type="text" placeholder="Cerca ragione sociale..." value="${UI.esc(st.search)}">
        ${UI.field('Dal', 'sc-da', st.da, 'date')}
        ${UI.field('Al', 'sc-a', st.a, 'date')}
        <select id="sc-filtro" style="width:auto">
          <option value="aperte" ${st.saldata==='aperte'?'selected':''}>Solo aperte</option>
          <option value="saldate" ${st.saldata==='saldate'?'selected':''}>Solo saldate</option>
          <option value="tutte" ${st.saldata==='tutte'?'selected':''}>Tutte</option>
        </select>
      </div>
      <div class="dash-grid" id="sc-stats"></div>
      <div class="box"><div class="box-body" id="sc-list"></div></div>`;

    const doSearch = () => {
      st.search = document.getElementById('sc-search').value;
      st.da = document.querySelector('[name=sc-da]').value;
      st.a = document.querySelector('[name=sc-a]').value;
      st.saldata = document.getElementById('sc-filtro').value;
      this.loadList();
    };
    let t;
    document.getElementById('sc-search').addEventListener('input', () => { clearTimeout(t); t = setTimeout(doSearch, 350); });
    document.getElementById('sc-filtro').addEventListener('change', doSearch);
    el.querySelectorAll('input[type=date]').forEach(i => i.addEventListener('change', doSearch));
    if (docId || scadId) {
      st.saldata = 'tutte';
      await this.loadList(docId);
      let scad = null;
      if (scadId) {
        scad = this._ultime.find(s => String(s.id) === String(scadId));
      } else {
        scad = this._ultime.find(s => String(s.documento_id) === String(docId));
      }
      if (scad) this.openModifica(scad.id, scad);
    } else {
      this.loadList();
    }
  },

  async loadList(docId) {
    const st = this.state;
    const q = new URLSearchParams();
    if (st.search) q.set('search', st.search);
    if (st.da) q.set('da', st.da);
    if (st.a) q.set('a', st.a);
    if (st.saldata === 'aperte') q.set('aperte', '1');
    if (st.saldata === 'saldate') q.set('saldata', '1');
    if (docId) q.set('doc', docId);
    q.set('limit', '500');
    const res = await API.get('/scadenze?' + q);
    this._ultime = res.righe;

    const oggi = Fmt.oggiIso();
    const stats = document.getElementById('sc-stats');
    stats.innerHTML = `
      <div class="stat-card"><div class="label">Residuo (da incassare/pagare)</div><div class="value">${Fmt.euro(res.totali ? res.totali.residuo : 0)}</div></div>
      <div class="stat-card"><div class="label">Pagato</div><div class="value verde">${Fmt.euro(res.totali ? res.totali.pagato : 0)}</div></div>
      <div class="stat-card"><div class="label">Scaduti non saldati</div><div class="value rosso">${res.righe.filter(r => !r.saldata && r.data < oggi).length}</div></div>`;

    const box = document.getElementById('sc-list');
    box.innerHTML = UI.grid(
      [{key:'data',label:'Data Scad.'},{key:'tipo',label:'Doc'},{key:'rs',label:'Ragione Sociale'},
       {key:'importo',label:'Importo €',num:true},{key:'saldata',label:'Stato'},{key:'op',label:''}],
      res.righe,
      r => {
        let badge;
        if (r.saldata) badge = '<span class="badge badge-ok">Saldato</span>';
        else if (r.data < oggi) badge = '<span class="badge badge-scaduto">Scaduto</span>';
        else badge = '<span class="badge badge-prossima">Aperta</span>';
        return `<tr data-id="${r.id}">
          <td>${Fmt.date(r.data)}</td>
          <td>${UI.esc(r.tipo_codice)} N° ${r.numero}<br><span class="muted">${Fmt.date(r.data_documento)}</span></td>
          <td>${UI.esc(r.ragione_sociale||'—')}</td>
          <td class="num"><strong>${Fmt.money(r.importo)}</strong></td>
          <td>${badge}${r.saldata && r.data_saldatura ? '<br><span class="muted">il '+Fmt.date(r.data_saldatura)+'</span>' : ''}</td>
          <td>
              <button class="btn-icon" data-act="mod" title="Modifica">✏️</button>
              <button class="btn-icon" data-act="del" title="Elimina">🗑️</button></td>
        </tr>`;
      }
    );

    box.querySelectorAll('tr[data-id]').forEach(tr => {
      const id = tr.dataset.id;
      tr.querySelectorAll('button').forEach(btn => btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const act = btn.dataset.act;
        if (act === 'mod') { this.openModifica(id, res.righe.find(x => x.id == id)); return; }
        try {
          if (act === 'del') {
            if (!confirm('Eliminare questa scadenza?')) return;
            await API.del('/scadenze/' + id);
            UI.toast('Scadenza eliminata');
          }
          this.loadList();
        } catch (err) { UI.toast(err.message, true); }
      }));
    });
  },

  openModifica(id, r) {
    const html = `
      <form id="sc-mod-form">
        <div class="form-grid">
          <div class="form-group"><label>Data scadenza</label><input type="date" name="data" class="input" value="${r.data}"></div>
          <div class="form-group"><label>Importo €</label><input type="number" step="0.01" name="importo" class="input" value="${r.importo}"></div>
        </div>
        <div class="form-group"><label>Descrizione</label><input type="text" name="descrizione" class="input" value="${UI.esc(r.descrizione || '')}"></div>
        <hr style="margin:12px 0">
        <div class="form-grid">
          <div class="form-group"><label>Stato</label>
            <select name="saldata">
              <option value="0" ${!r.saldata?'selected':''}>Aperta</option>
              <option value="1" ${r.saldata?'selected':''}>Saldata</option>
            </select></div>
          <div class="form-group"><label>Data saldata</label><input type="date" name="data_saldatura" class="input" value="${r.data_saldatura || Fmt.oggiIso()}"></div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn" id="sc-mod-annulla">Annulla</button>
          <button type="submit" class="btn btn-success">💾 Salva</button>
        </div>
      </form>`;
    UI.openModal('Modifica scadenza', html);
    document.getElementById('sc-mod-annulla').onclick = () => UI.closeModal();
    document.getElementById('sc-mod-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        await API.put('/scadenze/' + id, {
          data: f.data.value,
          importo: f.importo.value,
          descrizione: f.descrizione.value,
          saldata: f.saldata.value === '1' ? 1 : 0,
          data_saldatura: f.saldata.value === '1' ? f.data_saldatura.value : null,
        });
        UI.closeModal();
        UI.toast('Scadenza aggiornata');
        this.loadList();
      } catch (err) { UI.toast(err.message, true); }
    });
  },
};