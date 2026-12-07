# First Lane on Cloudflare Workers

This source package contains the public storefront, its 13 inventory listings
and 63 vehicle photos, the form handlers, and the private staff inbox. It
deploys as a Cloudflare Worker with Static Assets, D1 and R2.

## Set up a staging Worker

1. Unzip the download and add its contents to an empty private GitHub repository.
   Keep `package.json` and `wrangler.jsonc` at the repository root.
2. Create a D1 database named `first-lane-leads` and a **private** R2 bucket
   named `first-lane-trade-photos` in your Cloudflare account. R2 usage beyond
   the included limits is billable. Replace the all-zero D1 ID in
   `wrangler.jsonc` with your database ID. If you use different names, update
   the configuration accordingly.
3. To initialize the new database, run `npm ci`, `npx wrangler login`
   and `npx wrangler d1 migrations apply DB --remote` from the source folder.
   Keep these resources separate from an existing deployment until the migration
   and test submissions have been verified.
4. In **Workers & Pages**, create a Worker by importing the repository. Name it
   `first-lane-enterprises-web-site`, using the root directory, build command
   `npm run build` and deploy command `npm run deploy`. You can also use
   `npm run build && npm run deploy` locally after authenticating.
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

