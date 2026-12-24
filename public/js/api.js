'use strict';

// Client API minimale
const API = {
  async request(method, path, body) {
    const hasBody = body !== undefined;
    const opts = { method };
    if (hasBody) opts.headers = { 'Content-Type': 'application/json' };
    if (hasBody) opts.body = JSON.stringify(body);
    const res = await fetch('/api' + path, opts);
    if (!res.ok) {
      let msg = 'Errore ' + res.status;
      try { const j = await res.json(); if (j.error) msg = j.error; } catch {}
      throw new Error(msg);
    }
    if (res.status === 204) return null;
    return res.json();
  },
  get(path) { return this.request('GET', path); },
  post(path, body) { return this.request('POST', path, body); },
  put(path, body) { return this.request('PUT', path, body); },
  del(path) { return this.request('DELETE', path); },
};

// Utility formattazione (stile italiano)
const Fmt = {
  money(v) {
    if (v === null || v === undefined) return '';
    return Number(v).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },
  euro(v) { return this.money(v) + ' €'; },
  num(v, dec = 2) {
    if (v === null || v === undefined || v === '') return '';
    return Number(v).toLocaleString('it-IT', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  },
  date(iso) {
    if (!iso) return '';
    const s = String(iso).slice(0, 10);
    const [y, m, d] = s.split('-');
    return `${d}/${m}/${y}`;
  },
  oggiIso() { return new Date().toISOString().slice(0, 10); },
};