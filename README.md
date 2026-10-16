# Tattoo Orloff

Private first release of the custom-commission studio. Vinext / React, Cloudflare D1 and R2. Owned source is synchronized by Sites. Do not change the Site audience as part of deployment.

## Implemented
- Original cream/ink/orange illustrated identity, responsive landing page and process FAQ.
- Six-step custom application, device-local text draft, references, optional meaning/composition, marked body photo or front/back outline, budgets, travel preferences, other-artist disclosure, optional reuse consent and separate marketing consent.
- Durable projects, private file uploads, artist review, personalized offer, design fee / tattoo credit / session deposit, first-version deadline and expiring offer.
- Design versions, approval, two consolidated revision rounds, optional artist-controlled third round, annotated feedback and references. Rejecting a third round does not close the project.
- Support, manual verification of external payments, pause checking at 6/7 days, three-month free return window.
- Shared availability windows with local-city time conversion, duration checks and atomic overlap protection. Artist confirms final quote and session duration including setup.
- Stripe Checkout and signed webhook integration, temporary session holds and payment verification. Credentials must be configured before real payments.
- Email templates/outbox and optional Resend dispatch for configured mutations.

## Not yet live / launch requirements
This release is owner-private, not open to tattoo clients. First authenticated owner initializes the artist workspace. Do not make public until artist identity is explicitly provisioned and customer sign-in is reviewed. The runtime uses Sites-owned authenticated identity; client email magic-link access is not implemented.

Stripe and outbound email keys have not been supplied. No money is collected and no external emails are sent without configuration. Configure the key names in `.env.example` via Sites runtime secrets; never commit credentials. Set a webhook for `/api/stripe`. Reconcile expiry, idempotency and async payment behavior in Stripe test mode before live use. Wallets depend on Stripe/domain configuration.

Pause/reminder maintenance currently runs from the artist action. An unattended scheduler, pre-session reminders, review links and automated marketing delivery are not enabled yet. Email bodies and legal/care policies are drafts. External Google Calendar conflict sync is not connected; do not rely on the internal calendar for external appointments until connected or manually blocked.

The initial city selector is provisional and explicitly promises no guest dates. Publish Alex’s real annual city list and confirmed visits before launch. Flash catalog is intentionally deferred.

The example walkthrough is clearly marked and kept in memory. It uses Alex’s Pennsylvania Dutch bird as a demonstration, not a real client commission.

## Validation
`node tests/workflow.mjs` executes route handlers against isolated SQLite + in-memory R2 fixtures. Covers owner/client boundaries, deadlines, uploads, revisions, optional-round refusal, approval, payment gates, slot length, overlaps, pause and expiry. No external transactions.
`node node_modules/typescript/bin/tsc --noEmit`
Build and source sync follow the Sites skill. Native preview is for internal QA only.

## Editorial direction — agreed with Alex
Develop and review the complete interface in Russian. English translation comes only after the final Russian version is approved. Brand remains Tattoo Orloff. Describe clients’ ideas with respect and without judging or categorizing them; never call them strange, weird, odd, or equivalent Russian labels. Use the headline «Твоя идея. Твоя татуировка.» and straightforward, warm language. This applies to examples, form prompts, states, email templates, and future features. City and placement IDs stay stable internally; display labels are Russian. Customer-authored content is not automatically translated or rewritten.

## Application update
- City and a desired date range are the first step. The calendar accepts multi-month ranges or whole weeks, and never treats them as a booked appointment.
- Preliminary accessible SVG front/back body map: ordinary placement, coefficient areas, and unavailable areas. Alex will supply final boundaries. Zone geometry is in `app/body-zones.ts`.
- Size slider from 3 to 12 inches with 0.5-inch steps, exact cm conversion and approximate familiar-object comparisons. Reference dimensions: iPhone 17 Pro height 150 mm (https://support.apple.com/en-bn/125090), A6 105 × 148 mm and A4 210 × 297 mm (https://publications.lexmark.com/publications/lexmark_hardware/Paper_and_Specialty_Media_Guide/html/en/GUID-2f529c85-1785-4fe9-a9ec-3180f93ca5fb-en.html). The displayed illustration is a ratio, not physical screen scale.
- Optional Instagram handle, shared client/server field validation, inline errors, a linked error summary, and navigation/focus to the first invalid field. New submissions preserve the date range, body region/side, cm/inch size and Instagram.
- Reuse remains a clear, optional, unchecked consent at the end; removed from homepage FAQ. External-artist questions are available only inside project support, not promoted in the application or homepage.
- Uploaded brand mark is a transparent PNG, preserving the original flower and stem. The original JPG is retained as source.

## Entrance and original artwork
- Homepage shows only branding and three destinations, in order: Flash, Custom, Merch. No process copy, FAQ, application, extra navigation or footer on this screen.
- The existing custom introduction, process, FAQ and application are reached after choosing Custom. Flash catalog remains deferred; Merch is only a placeholder, with no shop implementation.
- Transparent PNG assets: `public/brand/orloff-mark.png`, `public/artwork/pennsylvania-bird.png`, `public/artwork/bugs-leaves.png`. Preserve Alex’s motifs; do not replace with invented drawings.
- Bird source: https://www.instagram.com/p/DImpE8Fuw7-/?img_index=4 (Pennsylvania Dutch). Leaves source: https://www.instagram.com/tattoo.orloff/p/DNsyUaRWtSS/ (Bugs sheet with spider and beetles).
- Image edits used background extraction: preserve the exact black silhouette, hand-drawn edges and internal negative space; remove paper/other motifs to alpha; do not redraw or invent details.
