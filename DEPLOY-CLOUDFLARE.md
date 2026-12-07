# First Lane on Cloudflare Workers

This source package contains the public storefront, its 13 inventory listings
and 63 vehicle photos, the form handlers, and the private staff inbox. It
deploys as a Cloudflare Worker with Static Assets and D1. Trade-in photos are stored in private D1 rows and
served only through the verified staff inbox.

## Set up a staging Worker

1. Unzip the download and add its contents to an empty private GitHub repository.
   Keep `package.json` and `wrangler.jsonc` at the repository root.
2. The `website2` Worker uses the D1 database `website2-db` that Cloudflare
   provisioned in the deployment log. Under **Workers & Pages**, connect this
   repository to that Worker. Use `npm run build` and `npm run deploy`.
3. Before opening the inquiry forms to customers, run `npm ci`,
   `npx wrangler login` and `npx wrangler d1 migrations apply website2-db --remote`
   from an authenticated machine. This initializes the inbox and attachment tables.
4. Open the `workers.dev` staging URL and verify the inventory and galleries.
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
R2 export from the old Sites host. This package contains no customer records or old
credentials. Attach the production domain only after the staging checks pass.

## Local checks

Run `npm ci`, `npm run test:cloudflare` and `npx wrangler deploy --dry-run`.
The separate Flask and PostgreSQL Dealer System has its own repository and hosting.
