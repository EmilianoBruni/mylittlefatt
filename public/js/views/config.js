'use strict';
window.Views = window.Views || {};

Views.config = {
  title: 'Configurazioni',
  tab: 'generali',

  tabs: {
    generali: 'Generali',
    documenti: 'Tipi documento',
    iva: 'Aliquote IVA',
    pagamenti: 'Metodi pagamento',
    um: 'Unità di misura',
    dicitura: 'Diciture',
    banche: 'Banche',
  },

  async render(el) {
    this._el = el;
    el.innerHTML = `
      <div class="tabs">
        ${Object.entries(this.tabs).map(([k, lab]) =>
          `<div class="tab ${this.tab===k?'active':''}" data-tab="${k}">${lab}</div>`).join('')}
      </div>
      <div class="box"><div class="box-body" id="cfg-body">Caricamento...</div></div>`;
    el.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
      this.tab = t.dataset.tab;
      this.render(el);
    }));
    const body = document.getElementById('cfg-body');
    if (this.tab === 'generali') await this.renderGenerali(body);
    else await this.renderTabella(body);
  },

  async renderGenerali(el) {
    const s = await API.get('/config/settings');
    const campi = [
      ['ragione_sociale', 'Ragione Sociale', 'text'],
      ['indirizzo', 'Indirizzo', 'text'],
      ['cap', 'CAP', 'text'],
      ['comune', 'Comune', 'text'],
      ['provincia', 'Provincia', 'text'],
      ['stato', 'Stato', 'text'],
      ['partita_iva', 'Partita IVA', 'text'],
      ['codice_fiscale', 'Codice Fiscale', 'text'],
      ['codice_destinatario', 'Codice Destinatario SDI', 'text'],
      ['pec', 'PEC', 'text'],
      ['rea', 'REA', 'text'],
      ['socio_unico', 'Socio Unico', 'text'],
      ['causale_pagamento', 'Causale pagamento', 'text'],
      ['ritenuta_acconto', 'Ritenuta_acconto %', 'number'],
      ['rivalsa_inps', 'Rivalsa INPS %', 'number'],
      ['primanota_automatica', 'Primanota automatica', 'checkbox'],
      ['proponi_codice_anagrafica', 'Proponi codice anagrafica', 'checkbox'],
      ['decimali_prezzo', 'Decimali prezzo', 'number'],
      ['decimali_quantita', 'Decimali quantità', 'number'],
    ];
    el.innerHTML = `
      <form id="cfg-form">
        <div class="form-grid">
          ${campi.map(([k, lab, tipo]) => tipo === 'checkbox'
            ? `<div class="form-group"><label>${lab}</label>
               <select name="${k}"><option value="1" ${s[k]==='1'?'selected':''}>Sì</option><option value="0" ${s[k]!=='1'?'selected':''}>No</option></select></div>`
            : UI.field(lab, k, s[k] ?? '', tipo)).join('')}
        </div>
        <div class="modal-actions">
          <button type="submit" class="btn btn-success">💾 Salva</button>
        </div>
      </form>`;
    el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await API.put('/config/settings', UI.serializeForm(e.target));
        UI.toast('Configurazione salvata');
      } catch (err) { UI.toast(err.message, true); }
    });
  },

  async renderTabella(el) {
    const nome = this.tab;
    const data = await API.get('/config/tabelle');
    const righe = data[nome];
    if (!righe) { el.innerHTML = '<span class="muted">Tabella non disponibile</span>'; return; }

    const cols = Object.keys(righe[0] || {});
    const labelMap = {
      codice: 'Codice', descrizione: 'Descrizione', direzione: 'Direzione', serie: 'Serie',
      attivo: 'Attivo', predefinito: 'Predefinito', aliquota: 'Aliquota %',
      giorni: 'Giorni', fine_mese: 'Fine mese', tipo: 'Tipo',
      agenzia: 'Agenzia', iban: 'IBAN', bic: 'BIC', intestazione: 'Intestazione',
      colore: 'Colore',
    };
    const html = `
      <div class="toolbar">
        <button class="btn btn-success btn-sm" id="cfg-add">+ Aggiungi riga</button>
      </div>
      <div class="grid-wrap"><table class="grid" id="cfg-table">
        <thead><tr>${cols.filter(c => c !== 'id').map(c => `<th>${labelMap[c] || c}</th>`).join('')}<th></th></tr></thead>
        <tbody>
          ${righe.map(r => `<tr data-key="${UI.esc(r[cols[0]])}">
            ${cols.map(c => {
              if (c === 'id') return '';
              if (c === 'attivo') return `<td><input type="checkbox" data-col="attivo" ${r[c]?'checked':''}></td>`;
              if (c === 'colore') {
                const col = r[c] || '#ffffff';
                return `<td style="white-space:nowrap">
                  <span class="badge" style="background:${col};color:#233240">${UI.esc(r.codice ?? '')}</span>
                  <input type="color" data-col="colore" value="${col}" title="Colore badge" style="width:34px;padding:1px;border:1px solid #ccc;border-radius:3px;cursor:pointer">
                  <button type="button" class="btn-icon colore-random" title="Colore casuale">🎲</button>
                </td>`;
              }
              if (c === 'id') return '';  // non mostrare la colonna id
              return `<td><input type="text" data-col="${c}" value="${UI.esc(r[c] ?? '')}"></td>`;
            }).join('')}
            <td><button class="btn-icon" data-act="del">🗑️</button></td>
          </tr>`).join('')}
        </tbody>
      </table></div>
      <div class="modal-actions"><button class="btn btn-success" id="cfg-save">💾 Salva modifiche</button></div>`;
    el.innerHTML = html;

    const keyCol = nome === 'banche' ? 'iban' : 'codice';

    el.querySelector('#cfg-add').addEventListener('click', async () => {
      const vuoto = {};
      for (const c of cols) vuoto[c] = c === 'attivo' ? 1 : '';
      try {
        await API.post('/config/tabelle/' + nome, vuoto);
        this.render(this._el || document.getElementById('content'));
      } catch (err) { UI.toast(err.message, true); }
    });

    // pulsante 🎲: colore pastello casuale + anteprima badge
    const palette = ['#a8e6cf','#dcedc1','#ffd3b6','#ffaaa5','#a8d8ea','#c7ceea','#f6e2b4','#d5aaff','#b5ead8','#ffe5b4','#e6e6fa','#ffd1dc','#c1e1c1','#add8e6','#f4c2c2'];
    el.querySelectorAll('.colore-random').forEach(btn => btn.addEventListener('click', () => {
      const td = btn.closest('td');
      const inp = td.querySelector('input[type=color]');
      const badge = td.querySelector('.badge');
      const col = palette[Math.floor(Math.random() * palette.length)];
      inp.value = col;
      badge.style.background = col;
    }));
    // anteprima live mentre scegli il colore
    el.querySelectorAll('#cfg-table input[type=color][data-col=colore]').forEach(inp => {
      inp.addEventListener('input', () => {
        const td = inp.closest('td');
        td.querySelector('.badge').style.background = inp.value;
      });
    });

    el.querySelector('#cfg-save').addEventListener('click', async () => {
      try {
        for (const tr of el.querySelectorAll('#cfg-table tbody tr')) {
          const key = tr.dataset.key;
          const body = {};
          tr.querySelectorAll('input[data-col]').forEach(inp => {
            body[inp.dataset.col] = inp.type === 'checkbox' ? (inp.checked ? 1 : 0) : inp.value;
          });
          await API.put(`/config/tabelle/${nome}/${encodeURIComponent(key)}`, body);
        }
        UI.toast('Tabella salvata');
        this.render(this._el || document.getElementById('content'));
      } catch (err) { UI.toast(err.message, true); }
    });

    el.querySelectorAll('[data-act=del]').forEach(btn => btn.addEventListener('click', async (e) => {
      const tr = e.target.closest('tr');
      const key = tr.dataset.key;
      UI.confirmDelete(`Eliminare la riga "${key}"?`, async () => {
        await API.del(`/config/tabelle/${nome}/${encodeURIComponent(key)}`);
        this.render(this._el || document.getElementById('content'));
      });
    }));
  },
};