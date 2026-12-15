#!/usr/bin/env bash
# Double-click this file in Finder to deploy the latest main branch to
# the production VPS. It just runs scripts/deploy-vps.sh with no
# arguments (full rebuild of every service). Closes the Terminal window
# is up to you — leaves it open so you can read the result.
cd "$(dirname "$0")"
./scripts/deploy-vps.sh
echo ""
echo "Press any key to close this window..."
read -n 1 -s
