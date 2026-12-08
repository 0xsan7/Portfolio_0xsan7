# Community services for 0xsan7.in

Production API: https://0xsan7-portfolio.santiagojerald734.workers.dev

The deployed Worker is bound to the persistent `portfolio-community` D1 database (`bcacb0f5-6d90-423b-a358-4dfe95cf161c`). The schema is applied and `RATE_LIMIT_SALT` is stored as a Worker secret. The existing website remains on GitHub Pages at `https://0xsan7.in`; DNS, `CNAME` and its deployment workflow are unchanged. The composer currently uses an email-app draft until a verified sender is configured.

The Worker provides `POST /api/visit`, `GET /api/insights`, `GET/POST /api/guestbook` and `POST /api/contact`. All database queries are parameterized. Public notes are plain text; author names are visitor-provided, not verified accounts. The guestbook has a honeypot, input limits and one submission per minute per IP. Messages have a separate rate limit. No visitor-facing sample notes or traffic numbers are seeded.

## Local preview

Use Node.js 24. The official Wrangler CLI is the only extra development tool; it is not a browser dependency.

```sh
npm ci
npm run build
cp .dev.vars.example .dev.vars
npx --yes wrangler@4 d1 execute portfolio-community --local --file worker/schema.sql
npx --yes wrangler@4 dev --local --port 4187
```

Open http://localhost:4187/. Wrangler serves `dist/` and the real API with a local D1 database. `.dev.vars` and `.wrangler/` are ignored by Git. Local notes and visits never transfer to the production database. The existing `npm run dev` remains a static-only preview; it cannot serve `/api/`.

Local preview notes are clearly marked as local testing in the browser. Tests use an isolated in-memory SQLite database and never send email.

## Connect production

1. Sign into the Cloudflare account that should own these services:

   ```sh
   npx --yes wrangler@4 login
   npx --yes wrangler@4 d1 create portfolio-community
   ```

2. For a new installation, set `database_id` in `wrangler.jsonc` to the returned ID. The checked-in ID already points to the deployed database; do not create a replacement database for routine deployments. Keep `SITE_ORIGIN` as `https://0xsan7.in`. Run the schema against the new database:

   ```sh
   npx --yes wrangler@4 d1 execute portfolio-community --remote --file worker/schema.sql
   ```

3. Set a long random secret for short-lived, keyed IP hashes used for rate limiting:

   ```sh
   npx --yes wrangler@4 secret put RATE_LIMIT_SALT
   ```

4. For direct email delivery, create a Resend API key and verify a sender domain in that account. Set the key as a secret, and add `CONTACT_FROM` to `vars` in `wrangler.jsonc` using a verified sender such as `Portfolio <hello@your-verified-domain.example>`:

   ```sh
   npx --yes wrangler@4 secret put RESEND_API_KEY
   ```

   After configuring both sender and key, set `directContact: true` in `js/community-config.js` and rebuild. `CONTACT_TO` already points to Santiago's existing public contact address. The visitor's address is used as Reply-To, never as the sender. If email delivery is unavailable or fails, the UI preserves the draft and offers a mailto link; it does not claim delivery.

5. When ready to publish the service:

   ```sh
   npm run build
   npx --yes wrangler@4 deploy
   ```

   This publishes a separate `workers.dev` URL. The asset binding also allows the same Worker to serve a preview copy of the portfolio. It does not move `0xsan7.in` away from GitHub Pages.

6. Set `apiBase` in `js/community-config.js` to the returned HTTPS Worker origin, with no trailing `/api`. Build again and publish the website through its existing GitHub Pages workflow. The checked-in `apiBase` already points to production and automatically uses the same origin for `localhost` / `127.0.0.1` previews.

## Data and moderation

- Visitors receive a random first-party browser ID. It is used only to deduplicate visitors. Repeated page loads increment views and retain the original visitor ordinal. Clearing browser storage creates a new browser visitor. These are approximate browser counts, not proof of individual people.
- Insights show unique browsers and page views for the latest seven UTC calendar days, including today; comparison uses the preceding seven days. No historical traffic is invented. Before connection or on failure, counts show an unavailable state.
- Do Not Track / Global Privacy Control and unavailable storage prevent visitor tracking. No fingerprinting or raw IP storage is used. Rate-limit records expire and are purged on subsequent write requests. Visit IDs and daily aggregates persist in D1 until the owner removes them.
- Notes are public. Names are not authenticated. To remove spam, use D1's dashboard or a parameterized administrative SQL operation. No unauthenticated delete endpoint is exposed. For example, the owner can run `DELETE FROM notes WHERE id = 123` in the D1 dashboard after checking the note.
- A public site can require stronger spam protection if targeted; Cloudflare Turnstile or authenticated posting can be added then. Current limits and origin checks are already enforced server-side.

## Verification

`npm test` covers persisted unique visits/page views, seven-day windows, guestbook pagination and throttling, invalid payloads, cross-origin rejection, unavailable email, ordinal suffixes and chart geometry. `npx --yes wrangler@4 deploy --dry-run` validates the Worker bundle without publishing it.

References: [D1 Worker API](https://developers.cloudflare.com/d1/worker-api/), [Worker static asset bindings](https://developers.cloudflare.com/workers/static-assets/binding/), [Resend send-email API](https://resend.com/docs/api-reference/emails/send-email), [Spotify embed API](https://developer.spotify.com/documentation/embeds/references/iframe-api).
