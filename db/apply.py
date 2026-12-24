#!/usr/bin/env python3
"""Applica schema.sql e seed.sql al database su MariaDB."""
import os, re, sys
import pymysql

def split_statements(sql: str):
    # rimuove commenti di riga
    lines = [l for l in sql.splitlines() if not l.strip().startswith('--')]
    body = '\n'.join(lines)
    stmts, cur = [], []
    depth = 0
    in_str = False
    quote = ''
    i = 0
    while i < len(body):
        ch = body[i]
        if in_str:
            if ch == quote:
                in_str = False
            cur.append(ch)
        else:
            if ch in ("'", '"'):
                in_str = True; quote = ch; cur.append(ch)
            elif ch == '(':
                depth += 1; cur.append(ch)
            elif ch == ')':
                depth -= 1; cur.append(ch)
            elif ch == ';' and depth == 0:
                s = ''.join(cur).strip()
                if s: stmts.append(s)
                cur = []
            else:
                cur.append(ch)
        i += 1
    s = ''.join(cur).strip()
    if s: stmts.append(s)
    return stmts

def main():
    host = os.environ.get('MYLF_DB_HOST', 'localhost')
    user = os.environ.get('MYLF_DB_USER', 'mylittlefatt')
    password = os.environ.get('MYLF_DB_PASS', '')
    db = os.environ.get('MYLF_DB_NAME', 'mylittlefatt')
    here = os.path.dirname(os.path.abspath(__file__))
    conn = pymysql.connect(host=host, user=user, password=password, database=db,
                           charset='utf8mb4', autocommit=False)
    cur = conn.cursor()
    for fname in ('schema.sql', 'seed.sql'):
        path = os.path.join(here, fname)
        with open(path, encoding='utf-8') as f:
            sql = f.read()
        ok, err = 0, 0
        for stmt in split_statements(sql):
            try:
                cur.execute(stmt)
                ok += 1
            except pymysql.err.MySQLError as e:
                code = e.args[0]
                if code == 1062:  # duplicate -> seed già applicato
                    err += 1
                else:
                    print(f"ERRORE in {fname}: {e}\n  stmt: {stmt[:120]}...")
                    conn.rollback()
                    sys.exit(1)
        conn.commit()
        print(f"{fname}: {ok} statements ok, {err} duplicati ignorati")
    # riepilogo
    cur.execute("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=%s ORDER BY TABLE_NAME", (db,))
    print("Tabelle:", [r[0] for r in cur.fetchall()])
    conn.close()

if __name__ == '__main__':
    main()