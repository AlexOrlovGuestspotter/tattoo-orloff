# Email notifications

Transactional notifications use Resend. Configure `RESEND_API_KEY` as a production secret and `EMAIL_FROM` as `Tattoo Orloff <update@tattoo-orloff.com>` in Sites runtime settings, then deploy a saved version. Never put API keys in source, build artifacts or the hosting manifest. Use a sending-only key restricted to tattoo-orloff.com.

Verify the sending domain in Resend using its exact DKIM and sending DNS records. Preserve the existing root MX/SPF records, website records and Fourthwall shop records. Receiving mail is separate from sending; Resend receiving stays disabled.

The signed-in artist can open `/email-test` to send a diagnostic email to their own account. The endpoint cannot select a client recipient and does not mutate any project or booking. Reposting the same form uses the same Resend idempotency key. A successful response means provider acceptance, not proven inbox delivery; verify the event in Resend and the receiving inbox.

Activating email does not replay stored drafts. Do not manually run `advance_inactive_projects` as a mail test: it changes real project states and can send due reminders. Existing scheduled processing continues as previously configured. Demo Custom projects do not send mail. Marketing broadcasts and web/mobile push are separate features, not enabled by these runtime variables.

Run `node tests/email-setup.mjs` for intercepted, non-delivering server checks.
