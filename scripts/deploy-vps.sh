#!/usr/bin/env bash
# deploy-vps.sh — one-command production deploy, no GitHub Actions needed.
#
# Why this exists: the GitHub Actions CD pipeline (.github/workflows/ci.yml)
# needs a paid GitHub plan to run. When billing is locked, every workflow run
# is cancelled before it starts — including the deploy job — so merging to
# main does NOT reach the server by itself. This script does the same steps
# that job would have done (git pull, validate secrets, rebuild, restart,
# health-check), run directly over SSH from your machine.
#
# Usage:
#   ./scripts/deploy-vps.sh                  # deploy everything (full rebuild)
#   ./scripts/deploy-vps.sh ehr-service       # rebuild + restart one service only
#   ./scripts/deploy-vps.sh ehr-service tenant-service   # a few services
#
# Requires: SSH host alias "umoya-vps" already configured (see ~/.ssh/config).
set -euo pipefail

HOST="umoya-vps"
DEPLOY_PATH="/opt/umoya"
COMPOSE_FILE="docker-compose.prod.yml"

RED='\033[0;31m'; YELLOW='\033[1;33m'; GREEN='\033[0;32m'; BOLD='\033[1m'; NC='\033[0m'
say()  { echo -e "${BOLD}▸${NC} $1"; }
ok()   { echo -e "${GREEN}✓${NC} $1"; }
warn() { echo -e "${YELLOW}⚠${NC} $1"; }
die()  { echo -e "${RED}✗${NC} $1"; exit 1; }

SERVICES="$*"

say "Checking SSH connectivity to $HOST..."
ssh -o ConnectTimeout=10 -o BatchMode=yes "$HOST" "echo ok" >/dev/null 2>&1 \
  || die "Cannot reach $HOST over SSH. Check ~/.ssh/config and that the VPS is up."
ok "Connected."

say "Checking server working tree for local, uncommitted drift..."
DIRTY=$(ssh "$HOST" "cd $DEPLOY_PATH && git status --porcelain --untracked-files=no" || true)
if [ -n "$DIRTY" ]; then
  warn "Server has local modifications to tracked files:"
  echo "$DIRTY" | sed 's/^/    /'
  warn "Pull will proceed only if these files aren't touched by the incoming commits."
fi

say "Pulling latest main (fast-forward only — will refuse to merge/rebase)..."
ssh "$HOST" "cd $DEPLOY_PATH && git fetch origin -q && git pull --ff-only origin main" \
  || die "git pull --ff-only failed. The server branch has probably diverged from origin/main — investigate manually before deploying (do NOT force-push or reset without checking what's there)."
NEW_HEAD=$(ssh "$HOST" "cd $DEPLOY_PATH && git log -1 --format='%h %s'")
ok "Server now at: $NEW_HEAD"

say "Validating production secrets before touching any container..."
if ! ssh "$HOST" "cd $DEPLOY_PATH && bash scripts/validate-secrets.sh"; then
  die "Secrets validation failed (see output above). Fix .env on the server, then re-run this script. Nothing was rebuilt — the currently running containers are untouched."
fi
ok "Secrets look sane."

if [ -z "$SERVICES" ]; then
  say "Rebuilding and restarting ALL services (this can take several minutes)..."
else
  say "Rebuilding and restarting: $SERVICES"
fi
ssh "$HOST" "cd $DEPLOY_PATH && docker compose -f $COMPOSE_FILE up -d --build --remove-orphans $SERVICES" \
  || die "docker compose up failed. Run 'ssh $HOST \"docker logs umoya-ehr-service --tail 100\"' (or whichever service) to see why."

say "Pruning dangling images..."
ssh "$HOST" "docker image prune -f" >/dev/null 2>&1 || true

say "Waiting 15s for services to settle, then checking health..."
sleep 15

FAILED=0
CHECK_LIST="${SERVICES:-ehr-service tenant-service cdss-service ehr-frontend patient-portal}"
for svc in $CHECK_LIST; do
  STATUS=$(ssh "$HOST" "docker inspect --format='{{.State.Status}}' umoya-$svc 2>/dev/null" || echo "missing")
  if [ "$STATUS" = "running" ]; then
    ok "$svc: running"
  else
    warn "$svc: $STATUS — last 30 log lines:"
    ssh "$HOST" "docker logs umoya-$svc --tail 30 2>&1" | sed 's/^/    /'
    FAILED=1
  fi
done

say "Checking /health endpoint..."
if ssh "$HOST" "curl -sf --max-time 10 http://localhost:3013/health" >/dev/null 2>&1; then
  ok "ehr-service /health responded OK."
else
  warn "ehr-service /health did not respond — check logs above."
  FAILED=1
fi

echo ""
if [ "$FAILED" -eq 0 ]; then
  echo -e "${GREEN}${BOLD}Deploy succeeded.${NC} $NEW_HEAD is live."
else
  echo -e "${RED}${BOLD}Deploy finished with problems — see warnings above.${NC}"
  echo "The previous containers were already replaced; this is not a safe auto-rollback."
  echo "To roll back manually: ssh $HOST, then in $DEPLOY_PATH run:"
  echo "  git log --oneline -5   # find the previous commit"
  echo "  git checkout <previous-commit> -- . && docker compose -f $COMPOSE_FILE up -d --build"
  exit 1
fi
