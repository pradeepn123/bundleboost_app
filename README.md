# BundleBoost

A Shopify embedded app for creating product bundle and discount offers — Fixed bundles, Volume discounts, BOGO (Buy X Get Y), and Mix & Match — with a storefront widget that shows the offer on the product page and adds it to cart.

## How it works

- **Merchant admin (React)** — merchants create/manage bundles from an embedded page inside Shopify admin.
- **Server (Express + MongoDB)** — handles Shopify OAuth, stores bundles per shop, syncs Shopify discount codes/price rules, and serves a public API the storefront widget reads from.
- **Storefront widget (Shopify Theme App Extension)** — a `body`-target app embed block that injects `bundle-widget.js` into the merchant's theme. It reads the current product page, fetches matching bundles from the server, renders the right UI (multi-product bundle, volume-discount tiers, or BOGO trigger/reward), and adds items to the Shopify cart on click.

```
client/       React admin UI (served as static build by the Express server)
server/       Express API, MongoDB models, Shopify OAuth + webhooks
extensions/   Shopify Theme App Extension (the storefront widget, app-embed block)
widget/       Legacy ScriptTag-based copy of the widget (older integration path,
              auto-installed via server/controllers/scriptTag.js)
```

## Bundle types

| Type | Description |
|---|---|
| `fixed` | A fixed set of products sold together at a discount |
| `volume` | Buy-more-save-more quantity tiers on a single product |
| `bogo` | Buy a trigger product, get reward product(s) free / discounted |
| `mix_match` | Pick-any-N-from-a-group style bundle |

Bundle data model: [server/models/Bundle.js](server/models/Bundle.js).

## Prerequisites

- Node.js
- A MongoDB database (e.g. MongoDB Atlas) — connection string for `MONGODB_URI`
- A [Shopify Partner](https://partners.shopify.com) account with a development store
- [Shopify CLI](https://shopify.dev/docs/apps/tools/cli) (`npm install -g @shopify/cli`)
- [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) for local dev tunneling (`brew install cloudflared`)

## Setup

1. Clone the repo and create `server/.env`:

   ```
   PORT=3001
   SHOPIFY_API_KEY=<from Partner Dashboard, must match client_id in shopify.app.toml>
   SHOPIFY_API_SECRET=<from Partner Dashboard>
   SHOPIFY_SCOPES=<comma-separated scopes>
   APP_URL=<your app's public URL — see Local development below>
   CLIENT_URL=<same as APP_URL in production; http://localhost:3001 locally>
   MONGODB_URI=<your MongoDB connection string>
   SESSION_SECRET=<random string>
   NODE_ENV=development
   ```

   `SHOPIFY_API_KEY` **must match** `client_id` in [shopify.app.toml](shopify.app.toml) — if the app is ever recreated in the Partner Dashboard, update both, or `shopify app deploy` will fail with "No app with client ID ... found".

2. Install dependencies:
   ```
   npm install --prefix server
   npm install --prefix client
   ```

## Local development

Local dev needs a public HTTPS URL (Shopify won't load the embedded app or call webhooks against `localhost`). Use the provided script — it starts a Cloudflare tunnel, points `APP_URL` at it for the session, builds the client, and starts the server:

```
./start-dev.sh [shop-domain]      # defaults to whispo-demo.myshopify.com
```

It prints a tunnel URL and reminds you to update **App URL** / **Redirect URL** in the Partner Dashboard to match (dev tunnels get a new random URL every run). On Ctrl-C it restores your original `server/.env`.

For frontend-only work with hot reload: `cd client && npm start` (proxies API calls to `http://localhost:3001`).

## Deploying

- **Server**: currently deployed on Render (`https://bundleboost-app.onrender.com`), auto-deploying from the `main` branch. Environment variables are set in the Render dashboard (Environment tab) — must include everything in `server/.env` above, with `APP_URL`/`CLIENT_URL` set to the Render URL and `NODE_ENV=production`.
- **Theme extension**: after changing anything under `extensions/bundleboost-widget/`, push it live with:
  ```
  shopify app deploy
  ```
  This requires an interactive login to the Shopify Partner account that owns the app.
- **Storefront app embed**: the widget only appears once a merchant enables it in **Online Store → Themes → Customize → App embeds → BundleBoost Widget**, and its "BundleBoost Server URL" setting must point at the current server URL (this is stored per-theme, so it doesn't update automatically when the server URL changes).

## Key routes

| Route | Purpose |
|---|---|
| `GET /auth` , `GET /auth/callback` | Shopify OAuth install flow |
| `GET/POST/PUT/DELETE /api/bundles` | Bundle CRUD (merchant admin, session-protected) |
| `GET /api/widget/bundles` | Public — storefront widget fetches bundles for a shop/product |
| `POST /api/analytics/track` | Public — storefront widget event tracking |
| `POST /webhooks/app/uninstalled`, `/webhooks/shop/redact`, `/webhooks/customers/redact`, `/webhooks/customers/data_request` | Shopify mandatory webhooks |
| `GET /health` | Used by hosting platforms for health checks |
