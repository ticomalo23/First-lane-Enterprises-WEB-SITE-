# First Lane on Cloudflare Workers

This source package contains the public storefront, its 13 inventory listings
and 63 vehicle photos, the form handlers, and the private staff inbox. It
deploys as a Cloudflare Worker with Static Assets, D1 and R2.

## Set up a staging Worker

1. Unzip the download and add its contents to an empty private GitHub repository.
   Keep `package.json` and `wrangler.jsonc` at the repository root.
2. Enable R2 in the Cloudflare account if needed. Keep R2 storage private.
   The Worker configuration lets Wrangler provision the D1 and R2 bindings
   automatically during the first deploy. R2 usage beyond the included limits
   is billable.
3. In **Workers & Pages**, create a Worker by importing the repository. Name it
   `first-lane-enterprises-web-site`, using the root directory, build command
   `npm run build` and deploy command `npm run deploy`. You can also use
   `npm run build && npm run deploy` locally after authenticating.
4. After the first deploy, initialize the generated D1 database with the included
   `drizzle/0000_lead_inbox.sql` migration. Use the actual database name or ID
   shown under the Worker's **Bindings**, for example
   `npx wrangler d1 migrations apply <database-name-or-id> --remote` from a
   terminal authenticated to the same Cloudflare account.
5. Open the `workers.dev` staging URL and verify the inventory and galleries.
   Use Cloudflare Access for the `/staff` and `/staff/*` paths before using
   the inbox. Restrict access to the named staff account and require MFA.

## Runtime settings

| Variable | Purpose |
| --- | --- |
| `LEAD_INBOX_EMAIL` | Authorized staff email for the inbox. |
| `LEAD_RATE_SECRET` | Long random secret used to rate-limit public forms. Set as a Worker secret. |
| `CF_ACCESS_TEAM_DOMAIN` | Full HTTPS team URL ending in `.cloudflareaccess.com`. |
| `CF_ACCESS_AUDIENCE` | Audience tag for the staff Access application. |
| `UAC_APPLICATION_URL` | Optional lender-approved application link. |
| `DEALER_API_ORIGIN` | Optional HTTPS origin of the Dealer System. Leave empty until its approved public feed is ready. |

Use the staff URL `/staff/leads` to verify a synthetic contact or trade-in
request and a private attachment. Verify that an anonymous visitor cannot view
either one. A migration of existing inquiries would require an authorized D1 and
R2 export from the old host. This package contains no customer records or old
credentials. Attach the production domain only after the staging checks pass.

## Local checks

Run `npm ci`, `npm run test:cloudflare` and `npx wrangler deploy --dry-run`.
The separate Flask and PostgreSQL Dealer System has its own repository and hosting.

