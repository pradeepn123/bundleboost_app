#!/bin/bash
# BundleBoost dev startup
#
# Uses Cloudflare Tunnel — zero browser interstitial, works in Shopify admin iframe.
# ngrok's free tier cannot be fixed (interstitial check happens before any code runs).
#
# Usage:  ./start-dev.sh [shop-domain]

set -e
cd "$(dirname "$0")"

SHOP="${1:-whispo-demo.myshopify.com}"
ENV_FILE="server/.env"
ENV_BACKUP="server/.env.bak"

cleanup() {
  echo ""
  echo "Stopping..."
  [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null || true
  [ -n "$CF_PID"     ] && kill "$CF_PID"     2>/dev/null || true
  if [ -f "$ENV_BACKUP" ]; then
    cp "$ENV_BACKUP" "$ENV_FILE" && rm -f "$ENV_BACKUP"
    echo "✓  server/.env restored."
  fi
  exit 0
}
trap cleanup INT TERM

# ── 1. Kill any leftover ngrok (causes ERR_NGROK_334 otherwise) ───────────────
pkill -f "ngrok start" 2>/dev/null || true
sleep 1

# ── 2. Start Cloudflare tunnel ────────────────────────────────────────────────
echo ""
echo "▶  Starting Cloudflare tunnel..."
CF_LOG="/tmp/bundleboost-cf.log"
rm -f "$CF_LOG"
cloudflared tunnel --url "http://localhost:3001" 2>"$CF_LOG" &
CF_PID=$!

echo -n "   Getting URL"
CF_URL=""
for i in $(seq 1 30); do
  CF_URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$CF_LOG" 2>/dev/null | head -1)
  [ -n "$CF_URL" ] && echo "" && break
  echo -n "." && sleep 1
done

if [ -z "$CF_URL" ]; then
  echo "" && echo "✗  Cloudflare tunnel failed. See: $CF_LOG"
  cleanup
fi
echo "✓  Tunnel: $CF_URL"

# ── 3. Update APP_URL in server/.env ─────────────────────────────────────────
cp "$ENV_FILE" "$ENV_BACKUP"
sed -i '' "s|^APP_URL=.*|APP_URL=${CF_URL}|" "$ENV_FILE"
echo "✓  APP_URL updated for this session."

# ── 4. Build React (so Express serves the latest frontend) ───────────────────
echo ""
echo "▶  Building React app..."
cd client && npm run build --silent && cd ..
echo "✓  React build done."

# ── 5. Start Express ──────────────────────────────────────────────────────────
echo ""
echo "▶  Starting Express on port 3001..."
cd server && npm run dev &
SERVER_PID=$!
cd ..
sleep 3
echo "✓  Express running."

# ── 6. Instructions ───────────────────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "  TUNNEL URL (no browser warning, works in Shopify admin):"
echo "  → ${CF_URL}"
echo ""
echo "  UPDATE SHOPIFY PARTNER DASHBOARD  (do this now, takes 1 min):"
echo "  1. Go to  https://partners.shopify.com"
echo "  2. Apps → BundleBoost → Configuration"
echo "  3. App URL      →  ${CF_URL}"
echo "  4. Redirect URL →  ${CF_URL}/auth/callback"
echo "  5. Save  →  open Shopify admin → Apps → BundleBoost  ✓"
echo ""
echo "  LOCAL DEV (hot reload):  cd client && npm start"
echo "  Express:                 http://localhost:3001"
echo ""
echo "  Ctrl-C to stop."
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

open "https://partners.shopify.com" 2>/dev/null || true

wait "$SERVER_PID"
