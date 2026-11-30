# Tattoo Orloff on Cloudflare

The live domain `https://tattoo-orloff.com` uses the independent Worker `tattoo-orloff-staging`, its D1 database and private R2 bucket of the same name. The historical staging name now identifies the live service. Its automatic build branch is `cloudflare-migration`. Keep releases on that branch deliberate. The original Sites publication remains available at its original platform URL.

The separate `cloudflare-preview` branch targets `tattoo-orloff-preview`, with its own D1 database and private R2 bucket. Build it with `pnpm build:cloudflare:preview`. Its generated configuration must name only the preview resources. Secrets and artist credentials must be provisioned separately before authentication can be tested. The live `workers.dev` URL shares the production database and is unsuitable for isolated testing.

## Live service (historical staging name)

- Worker: `tattoo-orloff-staging`
- D1: `tattoo-orloff-staging`, bound as `DB`
- R2: `tattoo-orloff-staging`, bound as `BUCKET`. Use a private bucket with public access disabled.
- Configure `ARTIST_EMAIL` and `EMAIL_FROM` as Worker variables. Store `AUTH_CODE_SECRET` (at least 32 randomly generated characters) and `RESEND_API_KEY` as Worker secrets. The Resend key needs sending access for the verified sender domain. Use separate secrets for staging and production.
- Build with `pnpm build:cloudflare:staging`. Apply the committed SQL migrations with `pnpm exec wrangler d1 migrations apply tattoo-orloff-staging --env staging --remote`. Deploy the built Worker with `pnpm exec wrangler deploy --config dist/server/wrangler.json`. Confirm that Wrangler targets the staging Worker and database before using either remote command.
- Use synthetic projects and files only in the separate preview environment. Check email recipients before sending.

The artist can set the initial password through **Set or reset your password** on `/signin?mode=artist&return_to=%2F%3Fstudio%3D1`. Only the address configured as `ARTIST_EMAIL` receives an artist recovery code. Clients submit requests without registration. A random browser session owns draft files and new requests. Returning clients enter the order number and request email. The server grants that browser access only to the matching project. New Flash and Custom orders share a daily counter in Boston time. The eight-digit reference is MMDDYY followed by 01 through 99. Previously issued 16-character references still work. Order lookup retains its attempt limits. Client email-code sign-in is disabled. Artist email/password and password recovery remain separate. The artist link is visible in the homepage footer.

## Validation

Run `pnpm exec tsc --noEmit --incremental false`, then run `node tests/standalone-auth.mjs`, `node tests/domain-routes.mjs`, and `node tests/booking-integrity.mjs` from the repository root. These tests use local fixtures. Validate the deployed Worker separately with real delivery, file isolation, Venmo screenshots, session recovery, date conflicts and 72-hour expiry.

Keep future work on separate branches. Review and test changes in staging before merging a production release. The independent Worker does not expose the Sites automation endpoint.

## Data and DNS

Before cutover, take and verify a backup of the Sites database and private file store. Preserve stable ownership or create an explicitly verified mapping from old account IDs to new accounts. A contact email entered on a past project is insufficient proof for assigning it to a different account. Reconcile the database and file manifests after import. Store backups outside Git.

Export the full current DNS zone before editing the website records. Preserve the Fourthwall and mail records. Test rollback by confirming the old Sites service is still available. After cutover, stop new writes and reconcile requests, uploads and bookings created on the new host before rolling back the website DNS records.

The `project_access` table is created by migration `0002_guest_project_access.sql`. The runtime also initializes this additive table idempotently for existing deployments that have not applied the migration. Preview notifications link back to the preview host.
