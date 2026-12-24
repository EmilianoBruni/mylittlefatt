#!/usr/bin/env python3
"""Import dei dati reali dal servizio originale (API v1) nel DB locale.

Uso:
  1. estrarre i JSON (vedi README o comandi in history):
     /tmp/anagrafiche.json /tmp/articoli.json /tmp/docs_all.json
     /tmp/scadenze.json /tmp/tp.json (tabelle predefinite) /tmp/config1.json
  2. scaricare le righe dei documenti:
     python3 import_mylf.py --fetch-righe   (usa sessione in /tmp/session.txt)
  3. python3 import_mylf.py
"""
import json
import os
import re
import subprocess
import sys
import pymysql

DB = dict(host=os.environ.get('MYLF_DB_HOST', 'localhost'),
          user=os.environ.get('MYLF_DB_USER', 'mylittlefatt'),
          password=os.environ.get('MYLF_DB_PASS', ''),
          database=os.environ.get('MYLF_DB_NAME', 'mylittlefatt'),
          charset='utf8mb4')

def load(p):
    with open(p) as f:
        return json.load(f)

def api(path):
    """Chiama l'API del servizio originale con la sessione salvata in /tmp/session.txt"""
    import subprocess
    tok = ''
    try:
        tok = load('/tmp/auth.json')['token']
    except Exception:
        pass
    out = subprocess.run(['curl', '-s', '-b', '/tmp/session.txt',
                          '-H', f'Authorization: Bearer {tok}',
                          '-H', f'Origin: {os.environ.get("MYLF_IMPORT_ORIGIN", "https://app.example.com")}',
                          os.environ.get("MYLF_IMPORT_API", "https://api.example.com") + path], capture_output=True, text=True, timeout=60)
    return json.loads(out.stdout)

def fetch_righe():
    """Scarica ElencoRigheDocumento per ogni documento e salva /tmp/righe_docs.json"""
    docs = load('/tmp/docs_all.json')['data']
    out = {}
    for i, d in enumerate(docs):
        full = api(f"/v1/documenti/method/documento-completo/id/{d['id']}")
        out[d['id']] = full.get('ElencoRigheDocumento', [])
        if (i + 1) % 20 == 0:
            print(f"  {i+1}/{len(docs)}")
    with open('/tmp/righe_docs.json', 'w') as f:
        json.dump(out, f)
    print('righe salvate in /tmp/righe_docs.json')

def num(v, default=0):
    """Converte un valore numerico del JSON API in float.
    Il JSON API usa già il punto decimale (es. 23.616); gestisce solo virgola eventuale."""
    if v in (None, ''):
        return default
    s = str(v).replace(',', '.')
    try:
        return float(s)
    except ValueError:
        return default

# mappa codice originale -> tab_documento serie/numerazione
SERIE_MAP = {'': '', 'Fatturazione': 'Fatturazione', 'Fatturazione/PA': 'Fatturazione/PA', '/B': '/B', 'Fatturazione/B': 'Fatturazione/B'}

def main():
    anagrafiche = load('/tmp/anagrafiche.json')
    articoli = load('/tmp/articoli.json')
    docs = load('/tmp/docs_all.json')['data']
    scadenze = load('/tmp/scadenze.json')
    tp = load('/tmp/tp.json')
    cfg = load('/tmp/config1.json')
    righe = load('/tmp/righe_docs.json') if len(sys.argv) > 1 else None

    conn = pymysql.connect(**DB, autocommit=False)
    cur = conn.cursor()

    # ---------- anagrafiche ----------
    anag_id = {}  # id remoto -> id locale
    for a in anagrafiche:
        if a['Cliente'] == '1' and a['Fornitore'] == '1':
            tipo = 3
        elif a['Fornitore'] == '1':
            tipo = 2
        else:
            tipo = 1
        sess = None
        if a['Maschio'] == '1':
            sess = 'M'
        elif a['Femmina'] == '1':
            sess = 'F'
        cur.execute("""INSERT INTO anagrafiche
            (codice, tipo, attivo, ragione_sociale, nome, cognome, indirizzo, cap, comune, provincia, stato,
             partita_iva, codice_fiscale, codice_destinatario, pec, persona_giuridica, data_nascita, luogo_nascita, sesso,
             metodo_pagamento_id, sconto_pct, listino, cod_iva, dicitura, banca, agenzia, iban, bic,
             riferimento_persona, telefono1, telefono2, telefono3, email1, email2, sito_web,
             campo1, campo2, campo3, campo4, campo5, campo6, note)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,
                    %s,%s,%s,%s,%s,%s,%s,%s)
            ON DUPLICATE KEY UPDATE ragione_sociale=VALUES(ragione_sociale)""", (
            a['Codice'], tipo, int(a['Attivo'] or 1), a['RagioneSociale'],
            a['Nome'] or None, a['Cognome'] or None,
            a['Indirizzo'] or None, a['Cap'] or None, a['Comune'] or None,
            a['Provincia'] or None, a['Stato'] or 'IT',
            a['PartitaIva'] or None, a['CodiceFiscale'] or None,
            a['CodiceUfficio'] or None, a['EmailPec'] or None,
            int(a['PubblicaAmministrazione'] != '1'),  # persona_giuridica approssimata
            a['DataNascita'] or None, a['LuogoNascita'] or None, sess,
            None,  # metodo_pagamento_id: risolta dopo
            num(a['Sconto']) or None,
            a['Listino'] or None, a['CodiceIva'] or None, a['DicituraAliquotaIva'] or None,
            a['Banca'] or None, a['Agenzia'] or None, a['Iban'] or None, a['Bic'] or None,
            a['RiferimentoPersona'] or None,
            a['Recapito1'] or None, a['Recapito2'] or None, a['Recapito3'] or None,
            a['Email1'] or None, a['Email2'] or None, a['SitoWeb'] or None,
            a['Campo1'] or None, a['Campo2'] or None, a['Campo3'] or None,
            a['Campo4'] or None, a['Campo5'] or None, a['Campo6'] or None,
            a['Note'] or None,
        ))
        if a['id'] in anag_id:
            continue
        cur.execute("SELECT id FROM anagrafiche WHERE codice=%s", (a['Codice'],))
        anag_id[a['id']] = cur.fetchone()[0]
    print(f"anagrafiche: {len(anag_id)}")

    # collegare metodo_pagamento via codice (tab_pagamenti.codice)
    for a in anagrafiche:
        if a['CodicePagamento']:
            cur.execute("SELECT id FROM tab_pagamenti WHERE codice=%s AND attivo=1 LIMIT 1", (a['CodicePagamento'],))
            row = cur.fetchone()
            if row:
                cur.execute("UPDATE anagrafiche SET metodo_pagamento_id=%s WHERE id=%s",
                            (row[0], anag_id[a['id']]))
    print("metodi pagamento anagrafiche collegati")

    # ---------- tab_pagamenti: riallinea con il servizio ----------
    cur.execute("SELECT id, codice, descrizione FROM tab_pagamenti")
    mp_local = {(c, d): i for i, c, d in cur.fetchall()}
    mp_id = {}  # codice remoto -> id locale
    for m in tp['MetodiDiPagamento']:
        codice, desc = m['Codice'], m['Descrizione']
        # giorni/fine_mese dal modello originale: usa MesiDopoPrimaRata/GiorniDopoPrimaRata
        mesi = int(m['MesiDopoPrimaRata'] or 0)
        gg = int(m['GiorniDopoPrimaRata'] or 0)
        giorni = mesi * 30 + gg  # approssimazione: le rate mensili ~30gg
        fine_mese = 1 if 'FM' in desc else 0
        tipo = 'riba' if m.get('Riba') == '1' else ('bonifico' if m.get('BonificoBancario') == '1' else 'altro')
        key = (codice, desc)
        if key in mp_local:
            mp_id[codice] = mp_local[key]
            cur.execute("UPDATE tab_pagamenti SET giorni=%s, fine_mese=%s, tipo=%s, attivo=1 WHERE id=%s",
                        (giorni, fine_mese, tipo, mp_local[key]))
        else:
            cur.execute("INSERT INTO tab_pagamenti (codice, descrizione, giorni, fine_mese, tipo, attivo) VALUES (%s,%s,%s,%s,%s,1)",
                        (codice, desc, giorni, fine_mese, tipo))
            cur.execute("SELECT id FROM tab_pagamenti WHERE codice=%s AND descrizione=%s", (codice, desc))
            mp_id[codice] = cur.fetchone()[0]
    print(f"tab_pagamenti: {len(mp_id)}")

    # ---------- documenti ----------
    # tab_documento: usa i codici del seed, serie di tab_documenti
    cur.execute("SELECT id, codice, direzione, serie FROM tab_documenti")
    td = {c: (i, d, s) for i, c, d, s in cur.fetchall()}
    doc_id = {}  # id remoto -> id locale
    num_used = {}  # (td_id, serie, anno) -> max
    for d in docs:
        cod = d['CodiceDocumento']
        if cod not in td:
            print('  skip tipo sconosciuto:', cod)
            continue
        td_id, direzione, _ = td[cod]
        # serie: '' per le ordinarie, '/PA' per le PA
        serie_web = d['SerieDocumento'] or ''
        serie_loc = td[cod][2] or ''
        if serie_loc == 'Fatturazione': serie_loc = ''
        elif serie_loc == 'Fatturazione/PA': serie_loc = '/PA'
        anno = int(d['DataDocumento'][:4])
        numero = int(d['NumeroDocumento'])
        key = (td_id, serie_loc, anno)
        num_used[key] = max(num_used.get(key, 0), numero)
        anag_local = anag_id.get(d['IndiceAnagrafica'])
        mp = d['CodicePagamento']
        mp_local_id = mp_id.get(mp) if mp else None
        cur.execute("""INSERT INTO documenti
            (tab_documento_id, numero, serie, data, direzione, anagrafica_id,
             imponibile, iva, totale_doc, netto_pagare, bollo, ritenuta,
             sconto_netto_pct, metodo_pagamento_id, note_interna)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""", (
            td_id, numero, serie_loc, d['DataDocumento'], direzione, anag_local,
            num(d['ImponibileDocumento']), num(d['IvaDocumento']), num(d['TotaleDocumento']),
            num(d['NettoDaPagareDocumento']), num(d['ImportoBollo']), num(d['TotaleRitenuta']),
            num(d['ValoreScontoNettoDaPagare']), mp_local_id, d['NoteInterne'] or None,
        ))
        doc_id[d['id']] = cur.lastrowid
    print(f"documenti: {len(doc_id)}")
    # aggiorna numerazioni
    for (td_id, serie, anno), mx in num_used.items():
        cur.execute("""INSERT INTO numerazioni (tab_documento_id, serie, anno, ultimo) VALUES (%s,%s,%s,%s)
                       ON DUPLICATE KEY UPDATE ultimo=GREATEST(ultimo, VALUES(ultimo))""",
                    (td_id, serie, anno, mx))
    print(f"numerazioni: {len(num_used)}")

    # ---------- righe documenti ----------
    if righe:
        n_voci = 0
        for did, righe_doc in righe.items():
            doc_local = doc_id.get(did)
            if not doc_local:
                continue
            for pos, r in enumerate(sorted(righe_doc, key=lambda x: int(x['OrdineRiga'] or 0)), 1):
                cur.execute("""INSERT INTO documento_voci
                    (documento_id, pos, articolo_id, codice, descrizione, um, quantita, prezzo, sconto_pct, cod_iva, imponibile)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""", (
                    doc_local, pos, None, r['Codice'] or None, (r['Descrizione'] or '')[:500],
                    r['UM'] or None, num(r['Quantita'], 1), num(r['PrezzoUnitario']),
                    num(r['Sconto']), r['CodiceIva'] or '22', num(r['Imponibile']),
                ))
                n_voci += 1
        print(f"documento_voci: {n_voci}")

    # ---------- scadenze ----------
    n_scad = 0
    for s in scadenze:
        doc_local = doc_id.get(s['IndiceDocumento'])
        if not doc_local:
            continue
        cur.execute("""INSERT INTO scadenze (documento_id, data, descrizione, importo, saldata, data_saldatura, visibile)
                       VALUES (%s,%s,%s,%s,%s,%s,%s)""", (
            doc_local, s['DataScadenza'], s['Riferimento'] or s['Descrizione'] or None,
            num(s['Avere']) or num(s['ResiduoDaPagare']),
            int(s['Saldata'] or 0), s['DataSaldo'], int(s['Visibile'] or 1),
        ))
        n_scad += 1
    print(f"scadenze: {n_scad}")

    # ---------- articoli ----------
    for art in articoli:
        um = art['UM'] or None
        cur.execute("""INSERT INTO articoli (codice, descrizione, um, attivo, prezzo_vendita, prezzo_acquisto, cod_iva, giacenza, soglia_giacenza)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
                       ON DUPLICATE KEY UPDATE descrizione=VALUES(descrizione)""", (
            art['Codice'], art['Descrizione'], um, int(art['Attivo'] or 1),
            num(art['PrezzoVendita2']) or num(art['PrezzoVendita1']), num(art['PrezzoAcquisto']),
            art['CodiceIva'] or '22', num(art['Giacenza']), num(art['ScortaMinima']),
        ))
    print(f"articoli: {len(articoli)}")

    # ---------- tabelle riferimento extra ----------
    for b in tp.get('Banche', []):
        cur.execute("""INSERT INTO tab_banche (agenzia, iban, bic, intestazione) VALUES (%s,%s,%s,%s)
                       ON DUPLICATE KEY UPDATE intestazione=VALUES(intestazione)""",
                    (b['Agenzia'], b['Iban'], b.get('BicSwift') or None, b['Banca']))
    print(f"banche: {len(tp.get('Banche', []))}")

    # ---------- settings ----------
    settings = {
        'ragione_sociale': cfg.get('RagioneSociale', ''),
        'indirizzo': cfg.get('Indirizzo', ''),
        'cap': cfg.get('Cap', ''),
        'comune': cfg.get('Comune', ''),
        'provincia': cfg.get('Provincia', ''),
        'partita_iva': cfg.get('PartitaIva', ''),
        'codice_fiscale': cfg.get('CodiceFiscale', ''),
        'codice_fiscale_azienda': cfg.get('CodiceFiscale', ''),
        'codice_destinatario': cfg.get('IDFatturaElettronica', ''),
        'pec': cfg.get('PECAziendale', ''),
        'regime_fiscale': cfg.get('RegimeFiscale', ''),
        'rea': cfg.get('NumeroREA', ''),
        'socio_unico': cfg.get('SocioUnico', '0'),
        'in_liquidazione': cfg.get('StatoLiquidazione', '0'),
        'stabile_organizzazione': cfg.get('IndirizzoStabileOrganizzazione', ''),
        'decimali_prezzo': cfg.get('DecimaliPrezzoUnitario', '2'),
        'decimali_quantita': cfg.get('DecimaliQuantita', '2'),
        'formato_numerazione': cfg.get('NumerazioneDocumenti', 'N.ro'),
        'proponi_codice_anagrafica': cfg.get('ProponiCodiceAnagrafiche', '1'),
        'primanota_automatica': cfg.get('AbilitaPrimaNota', '1'),
        'rivalsa_inps': '0',
    }
    for k, v in settings.items():
        cur.execute("UPDATE settings SET valore=%s WHERE chiave=%s", (v, k))
    print(f"settings aggiornati: {len(settings)}")

    conn.commit()
    conn.close()
    print("COMMIT OK")

if __name__ == '__main__':
    if '--fetch-righe' in sys.argv:
        fetch_righe()
        sys.exit(0)
    if '--righe-only' in sys.argv:
        import pymysql as _pm
        c = _pm.connect(**DB)
        cu = c.cursor()
        # mappa (codice, numero, serie, data) -> id locale
        cu.execute("SELECT d.id, td.codice, d.numero, d.serie, d.data FROM documenti d JOIN tab_documenti td ON td.id=d.tab_documento_id")
        docs_all = load('/tmp/docs_all.json')['data']
        # per trovare la serie remota di tab_documento: FA-PA -> Fatturazione/PA
        rem_serie = {'FA': '', 'FA-DDT': '', 'FA-PA': '/PA', 'NC-PA': '/PA'}
        # la serie locale di tab_documenti: FA=Fatturazione, FA-PA=Fatturazione/PA
        # mappiamo per (codice, numero, data) - unico tra documenti importati
        from collections import defaultdict
        by_key = defaultdict(list)
        for lid, cod, nnum, ser, data in cu.fetchall():
            by_key[(cod, nnum, str(data))].append(lid)
        righe = load('/tmp/righe_docs.json')
        cu.execute('SET FOREIGN_KEY_CHECKS=0')
        cu.execute('DELETE FROM documento_voci')
        cu.execute('SET FOREIGN_KEY_CHECKS=1')
        n = 0
        mancanti = 0
        for did, righe_doc in righe.items():
            rem = next((d for d in docs_all if d['id'] == did), None)
            if not rem:
                mancanti += 1
                continue
            key = (rem['CodiceDocumento'], int(rem['NumeroDocumento']), rem['DataDocumento'])
            lids = by_key.get(key, [])
            if len(lids) != 1:
                mancanti += 1
                continue
            doc_local = lids[0]
            for pos, r in enumerate(sorted(righe_doc, key=lambda x: int(x['OrdineRiga'] or 0)), 1):
                cu.execute("""INSERT INTO documento_voci
                    (documento_id, pos, articolo_id, codice, descrizione, um, quantita, prezzo, sconto_pct, cod_iva, imponibile)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""", (
                    doc_local, pos, None, r['Codice'] or None, (r['Descrizione'] or '')[:500],
                    r['UM'] or None, num(r['Quantita'], 1), num(r['PrezzoUnitario']),
                    num(r['Sconto']), r['CodiceIva'] or '22', num(r['Imponibile']),
                ))
                n += 1
        c.commit()
        c.close()
        print(f'documento_voci inserite: {n}, documenti senza match: {mancanti}')
        sys.exit(0)
    if '--purge' in sys.argv:
        import pymysql as _pm
        c = _pm.connect(**DB, autocommit=True)
        cu = c.cursor()
        cu.execute('SET FOREIGN_KEY_CHECKS=0')
        for t in ['movimenti_articoli', 'scadenze', 'documento_voci', 'documenti', 'numerazioni',
                  'articoli', 'anagrafiche_destinatari', 'anagrafiche', 'tab_banche']:
            cu.execute(f'TRUNCATE {t}')
        cu.execute('SET FOREIGN_KEY_CHECKS=1')
        c.close()
        print('DB ripulito')
        sys.exit(0)
    main()