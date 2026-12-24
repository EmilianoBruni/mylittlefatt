'use strict';
window.Views = window.Views || {};

Views.dashboard = {
  title: 'Home',
  async render(el, hash) {
    const annoSel = parseInt(((hash || '').match(/dashboard\/(\d{4})/) || [])[1]) || new Date().getFullYear();
    const d = await API.get('/dashboard?anno=' + annoSel);
    const vend = d.fatturato.find(f => f.direzione === 'U');
    const acr = d.fatturato.find(f => f.direzione === 'I');
    const oggi = Fmt.date(d.oggi);

    const scadute = (d.prossime_scadenze || []).filter(s => s.data < d.oggi);
    const future = (d.prossime_scadenze || []).filter(s => s.data >= d.oggi);

    el.innerHTML = `
      <div class="dash-grid">
        <div class="stat-card stat-card-sel">
          <div class="label">Vendite
            <select id="dashAnno" class="anno-select" title="Anno di riferimento">
              ${(d.anni || []).map(a => `<option value="${a.anno}" ${a.anno == d.anno ? 'selected' : ''}>${a.anno}</option>`).join('')}
            </select>
          </div>
          <div class="value verde">${Fmt.euro(vend ? vend.imponibile : 0)}</div>
          <div class="muted">IVA ${Fmt.euro(vend ? vend.iva : 0)}</div>
        </div>
        <div class="stat-card">
          <div class="label">Crediti aperti</div>
          <div class="value ${d.crediti && d.crediti.scaduti > 0 ? 'rosso' : ''}">${Fmt.euro(d.crediti ? d.crediti.credito : 0)}</div>
          <div class="muted">${d.crediti && d.crediti.scaduti > 0 ? d.crediti.scaduti + ' scaduti per ' + Fmt.euro(d.crediti.scaduti_importo) : 'nessun scaduto'}</div>
        </div>
        <div class="stat-card">
          <div class="label">Scadenze nei 10 gg</div>
          <div class="value">${future.length}</div>
          <div class="muted">al ${oggi}</div>
        </div>
      </div>

      <div class="box">
        <div class="box-header">Andamento fatturato ${d.anno}
          <span class="muted" style="font-weight:400;font-size:12px">(vendite: fatture — imponibile e IVA)</span>
        </div>
        <div class="box-body">
          <div class="trim-grid" style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:14px">
            ${d.trimestri.map((t, i) => `
            <div style="background:var(--sfondo-bordo, #f4f6f8);border-radius:6px;padding:10px 14px">
              <div style="font-size:12px;color:#8a93a0">${['1°','2°','3°','4°'][i]} trimestre</div>
              <div style="font-size:17px;font-weight:600;color:#3474e0">${Fmt.euro(t.imponibile)}</div>
              <div style="font-size:12px;color:#8a93a0">IVA ${Fmt.euro(t.iva)}</div>
            </div>`).join('')}
          </div>
          ${this.graficoFatturato(d.andamento_mensile || [])}
        </div>
      </div>

      <div class="box">
        <div class="box-header">Situazione scadenze</div>
        <div class="box-body">
          ${scadute.length ? '<h4 style="color:var(--rosso);margin-bottom:6px">⚠ Scadenze scadute</h4>' : ''}
          ${scadute.map(s => this.rowScadenza(s, true)).join('')}
          ${future.length ? '<h4 style="margin:10px 0 6px">Prossime scadenze</h4>' : ''}
          ${future.map(s => this.rowScadenza(s, false)).join('')}
          ${!scadute.length && !future.length ? '<span class="muted">Nessuna scadenza aperta per oggi!</span>' : ''}
        </div>
      </div>

    `;
    this.disegnaGrafico(d.andamento_mensile || []);
    this.bindScadLinks();
    document.getElementById('dashAnno').onchange = (ev) => {
      location.hash = '/dashboard/' + ev.target.value;
    };
  },

  MESI: ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'],

  graficoFatturato(mesi) {
    return `<canvas id="dashChart" style="width:100%"></canvas>
            <div class="chart-legenda" style="display:flex;gap:18px;margin-top:8px;font-size:12px;color:var(--testo-scorpione)">
              <span><span style="display:inline-block;width:12px;height:12px;background:#3474e0;border-radius:2px;vertical-align:-1px;margin-right:5px"></span>Imponibile</span>
              <span><span style="display:inline-block;width:12px;height:12px;background:#f0a832;border-radius:2px;vertical-align:-1px;margin-right:5px"></span>IVA</span>
            </div>`;
  },

  disegnaGrafico(mesi) {
    const cv = document.getElementById('dashChart');
    if (!cv) return;
    const imp = new Array(12).fill(0), iva = new Array(12).fill(0);
    for (const m of mesi) {
      const i = parseInt(m.mese, 10) - 1;
      if (i >= 0 && i < 12) { imp[i] = parseFloat(m.imponibile) || 0; iva[i] = parseFloat(m.iva) || 0; }
    }
    const dpr = window.devicePixelRatio || 1;
    const W = cv.parentElement.clientWidth - 4;
    const H = 260;
    cv.width = W * dpr; cv.height = H * dpr;
    cv.style.height = H + 'px';
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    const padL = 70, padR = 16, padT = 14, padB = 26;
    const chartW = W - padL - padR, chartH = H - padT - padB;
    const maxV = Math.max(...imp, ...iva, 1);
    // scala "rotonda": prossimo multiplo di 1000 sopra il max
    const step = Math.pow(10, Math.floor(Math.log10(maxV))) / 2;
    const maxY = Math.ceil(maxV / step) * step;
    const x = i => padL + (i + 0.5) * (chartW / 12);
    const y = v => padT + chartH - (v / maxY) * chartH;

    ctx.clearRect(0, 0, W, H);
    // griglia orizzontale + etichette
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#8a93a0';
    ctx.textAlign = 'right';
    const righe = 4;
    for (let r = 0; r <= righe; r++) {
      const v = (maxY / righe) * r;
      const yy = y(v);
      ctx.strokeStyle = r === 0 ? '#c8cdd4' : '#eceef1';
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(W - padR, yy); ctx.stroke();
      ctx.fillText(v >= 1000 ? (v / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + 'k' : Math.round(v), padL - 8, yy + 4);
    }
    // etichette mesi
    ctx.textAlign = 'center';
    for (let i = 0; i < 12; i++) ctx.fillText(this.MESI[i], x(i), H - 8);

    // barre (imponibile) + linea (iva)
    const bw = (chartW / 12) * 0.45;
    for (let i = 0; i < 12; i++) {
      if (imp[i] <= 0) continue;
      const bx = x(i) - bw / 2;
      const by = y(imp[i]);
      ctx.fillStyle = '#3474e0';
      ctx.fillRect(bx, by, bw, padT + chartH - by);
    }
    // linea IVA
    ctx.strokeStyle = '#f0a832';
    ctx.lineWidth = 2;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < 12; i++) {
      if (iva[i] <= 0) continue;
      if (!started) { ctx.moveTo(x(i), y(iva[i])); started = true; }
      else ctx.lineTo(x(i), y(iva[i]));
    }
    ctx.stroke();
    // punti linea
    ctx.fillStyle = '#f0a832';
    for (let i = 0; i < 12; i++) {
      if (iva[i] <= 0) continue;
      ctx.beginPath(); ctx.arc(x(i), y(iva[i]), 3, 0, Math.PI * 2); ctx.fill();
    }
    // valori sopra le barre (solo mesi con dati, se c'è spazio)
    ctx.fillStyle = '#5a6472';
    ctx.font = '10px sans-serif';
    for (let i = 0; i < 12; i++) {
      if (imp[i] <= 0) continue;
      ctx.fillText(Math.round(imp[i]).toLocaleString('it-IT'), x(i), y(imp[i]) - 5);
    }
  },

  bindScadLinks() {
    document.querySelectorAll('.scad-link').forEach(r => {
      r.addEventListener('click', () => {
        const scadId = r.dataset.scad;
        window.open(location.origin + location.pathname + '#/scadenzario?scad=' + scadId, '_blank');
      });
    });
  },
  rowScadenza(s, scaduta) {
    return `<div class="scadenza-row scad-link" data-scad="${s.id}" style="cursor:pointer" title="Clicca per modificare questa scadenza">
      <span class="badge ${scaduta ? 'badge-scaduto' : 'badge-prossima'}">${Fmt.date(s.data)}</span>
      <span>Devi ricevere <strong>${Fmt.euro(s.importo)}</strong> — ${UI.esc(s.ragione_sociale || '—')}
      <span class="muted">(${UI.esc(s.tipo)} N° ${s.numero} del ${Fmt.date(s.data_doc)})</span></span>
    </div>`;
  },
};
