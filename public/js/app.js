'use strict';

// Registry view + router hash-based
window.Views = window.Views || {};

const App = {
  async navigate() {
    const hash = location.hash.replace(/^#\/?/, '') || 'dashboard';
    const [path, query] = hash.split('?');
    const [nome] = path.split('/');
    const view = Views[nome] || Views.dashboard;
    document.querySelectorAll('.nav-item').forEach(n =>
      n.classList.toggle('active', n.dataset.view === nome));
    document.getElementById('page-title').textContent = view.title || nome;
    const el = document.getElementById('content');
    el.innerHTML = '<div class="muted">Caricamento...</div>';
    try {
      await view.render(el, hash, query || '');
    } catch (e) {
      el.innerHTML = `<div class="box"><div class="box-body" style="color:var(--rosso)">Errore: ${UI.esc(e.message)}</div></div>`;
    }
  },
};

document.querySelectorAll('.nav-item').forEach(n => {
  n.addEventListener('click', () => { location.hash = '#/' + n.dataset.view; });
});
window.addEventListener('hashchange', () => App.navigate());
App.navigate();