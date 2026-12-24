#!/usr/bin/env bash
# Allinea il repo GitHub pubblico (EmilianoBruni/mylittlefatt) al codice corrente.
# Pubblica SOLO il codice attuale (un singolo commit "clean"), senza la storia git
# (la storia contiene vecchi commit con credenziali e NON va pubblicata).
#
# Uso:
#   scripts/publish-github.sh              (usa ~/.mylf_gh_token)
#   GITHUB_TOKEN=ghp_xxx scripts/publish-github.sh
#
# Il token deve avere scope "repo". Non viene mai scritto in file del repo.

set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
GH_REMOTE="https://github.com/EmilianoBruni/mylittlefatt.git"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# token da env o da file
TOKEN="${GITHUB_TOKEN:-}"
if [ -z "$TOKEN" ] && [ -f "$HOME/.mylf_gh_token" ]; then
  TOKEN="$(tr -d ' \n' < "$HOME/.mylf_gh_token")"
fi
if [ -z "$TOKEN" ]; then
  echo "ERRORE: token GitHub mancante. Esporta GITHUB_TOKEN o crea ~/.mylf_gh_token" >&2
  exit 1
fi

cd "$REPO_DIR"

# 1) esporta solo i file tracciati dal repo (niente node_modules, pdf, ecc.)
git archive HEAD | tar -x -C "$TMP"

# 2) nel repo pubblico il repository punta a github, non al gitea
python3 - "$TMP" <<'PYEOF'
import json, sys
p = sys.argv[1] + "/package.json"
d = json.load(open(p))
d["repository"] = {"type": "git", "url": "git+https://github.com/EmilianoBruni/mylittlefatt.git"}
json.dump(d, open(p, "w"), indent=2, ensure_ascii=False)
PYEOF

# 3) repo git pulito, un solo commit
cd "$TMP"
git init -b main -q
git config user.name "Emiliano Bruni"
git config user.email "totalnow@gmail.com"
git add -A
git commit -q -m "MyLittleFatt — gestionale fatture italiano (Fastify + MariaDB, UI SPA vanilla JS)"

# 4) push forzato al pubblico (sostituisce il contenuto, la storia resta di 1 commit)
git remote add origin "https://x-access-token:${TOKEN}@github.com/EmilianoBruni/mylittlefatt.git"
git push -f -u origin main
echo "OK: github.com/EmilianoBruni/mylittlefatt allineato al commit gitea $(cd "$REPO_DIR" && git rev-parse --short HEAD)"
