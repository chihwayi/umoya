#!/usr/bin/env bash
# R8 / S-013: dependency-audit drift gate.
# Fails when a NEW critical/high advisory package appears in
# services/ehr-service (or a recorded severity increases).
# Baseline entries warn; only drift blocks.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASELINE="$ROOT/remediation/dependency-baseline.json"
cd "$ROOT/services/ehr-service"
# NOTE: `npm audit` exits nonzero when advisories exist — the `|| true`
# keeps `set -euo pipefail` from aborting before the comparison runs.
CURRENT="$( (npm audit --json 2>/dev/null || true) | python3 -c "
import json,sys
d = json.load(sys.stdin)
v = d.get('vulnerabilities', {})
out = {}
for k in sorted(v):
    x = v[k]
    if x.get('severity') in ('critical','high'):
        out[k] = x.get('severity')
print(json.dumps(out))
")"
python3 - "$CURRENT" "$BASELINE" <<'EOF'
import json, sys
current = json.loads(sys.argv[1])
with open(sys.argv[2]) as f:
    baseline = json.load(f)
base_sev = {k: v.get('severity') for k, v in baseline.items()}
new_keys = [k for k in current if k not in base_sev]
raised = [k for k in current if k in base_sev and current[k] == 'critical' and base_sev[k] != 'critical']
if new_keys or raised:
    print('DEP-AUDIT-GATE FAIL: new or escalated critical/high advisories:')
    for k in sorted(set(new_keys) | set(raised)):
        print(f'  - {k}: {current[k]} (baseline: {base_sev.get(k, "absent")})')
    sys.exit(1)
print(f'DEP-AUDIT-GATE PASS: no new critical/high advisories ({len(current)} tracked, {len(baseline)} baselined).')
EOF
