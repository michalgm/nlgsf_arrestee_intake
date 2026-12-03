#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
git pull
npm install
npm run build

cd backend
npx pm2 restart ecosystem.config.cjs
npx pm2 status
