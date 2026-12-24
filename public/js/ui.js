'use strict';

// Helper UI condivisi
const UI = {
  esc(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },

  toast(msg, isError = false) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.className = isError ? 'error' : '';
    setTimeout(() => t.classList.add('hidden'), 3200);
  },

  openModal(title, bodyHtml) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-backdrop').classList.remove('hidden');
  },

  closeModal() {
    document.getElementById('modal-backdrop').classList.add('hidden');
    document.getElementById('modal-body').innerHTML = '';
  },

  field(label, name, value = '', type = 'text', attrs = '') {
    return `<div class="form-group"><label>${this.esc(label)}</label>
      <input type="${type}" name="${name}" value="${this.esc(value)}" ${attrs}></div>`;
  },

  select(label, name, options, selected, attrs = '') {
    const opts = options.map(o => {
      const val = typeof o === 'object' ? o.value : o;
      const lab = typeof o === 'object' ? o.label : o;
      return `<option value="${this.esc(val)}" ${String(val) === String(selected ?? '') ? 'selected' : ''}>${this.esc(lab)}</option>`;
    }).join('');
    return `<div class="form-group"><label>${this.esc(label)}</label>
      <select name="${name}" ${attrs}>${opts}</select></div>`;
  },

  serializeForm(form) {
    const out = {};
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') out[el.name] = el.checked ? 1 : 0;
      else out[el.name] = el.value;
    }
    return out;
  },

  // Costruzione tabella griglia
  grid(columns, rows, renderRow) {
    const thead = `<thead><tr>${columns.map(c =>
      `<th class="${c.num ? 'num' : ''}" ${c.sortable ? `data-sort="${c.key}"` : ''}>${this.esc(c.label)}</th>`).join('')}</tr></thead>`;
    const tbody = rows.length
      ? `<tbody>${rows.map(r => renderRow(r)).join('')}</tbody>`
      : `<tbody><tr><td colspan="${columns.length}" class="muted" style="text-align:center;padding:20px">Nessun dato</td></tr></tbody>`;
    return `<div class="grid-wrap"><table class="grid">${thead}${tbody}</table></div>`;
  },

  async confirmDelete(msg, fn, opts = {}) {
    // form modale invece del msgbox nativo
    const html = `
      <div style="display:flex;gap:10px;align-items:flex-start;background:#fff3cd;border:1px solid #ffc107;border-radius:8px;padding:12px;margin-bottom:14px">
        <span style="font-size:20px">⚠️</span>
        <div>${UI.esc(msg)}</div>
      </div>
      ${opts.dati ? `<div class="muted" style="margin-bottom:14px">${opts.dati}</div>` : ''}
      <div class="modal-actions">
        <button type="button" class="btn" id="del-annulla">Annulla</button>
        <button type="button" class="btn btn-danger" id="del-conferma">🗑 Elimina</button>
      </div>`;
    UI.openModal(opts.titolo || 'Conferma eliminazione', html);
    document.getElementById('del-annulla').onclick = () => UI.closeModal();
    document.getElementById('del-conferma').onclick = async () => {
      UI.closeModal();
      try { await fn(); UI.toast('Eliminato'); }
      catch (e) { UI.toast(e.message, true); }
    };
  },
};

document.getElementById('modal-close').addEventListener('click', UI.closeModal);
document.getElementById('modal-backdrop').addEventListener('click', (e) => {
  if (e.target.id === 'modal-backdrop') UI.closeModal();
});