# Gama Listrik — development branch

## Status
Design approved. Phase 1 source implements customer login/registration, email confirmation and password recovery, customer profile, material request, private attachment, request history, and role-protected admin RFQ inbox/status. No integration to legacy sales documents yet. No migration or configuration enabled until staging access is restored.

## Files
- `gama-store.html` — customer landing page and portal.
- `gama-store.js` — customer auth and RFQ flow.
- `gama-rfq-admin.html` / `gama-rfq-admin.js` — admin review and customer-visible status.
- `gama-store-hero.jpg` — illustrative industrial photograph.
- `gama-portal-config.js` — disabled staging configuration.
- `gama-development/01_portal_rfq.sql` — new isolated RFQ tables and policies.
- `gama-development/02_legacy_access_review.sql` — separately reviewed legacy hardening migration, not applied.

## Staging activation
1. Restore database query access for Gama Listrik staging, then inspect the actual database schema and policies. Do not assume it matches production.
2. Check that the Supabase Authentication email/password provider and email confirmation are configured. Set exact staging site and redirect URLs, production URL later. Configure SMTP and password reset before public registration.
3. Review the first migration and apply it to staging. Inspect database grants, exposed views, RPCs, storage policies and security advisors. Provision an authorised admin by inserting that person's verified Auth UUID into `gl_admins` via authenticated database administration. Never allow self-assignment from the customer UI.
4. Verify all legacy tables, row policies and grants. The reviewed legacy application creates an unauthenticated Supabase client. Migrate its login to a verified admin session, then run and test the separate legacy hardening draft on staging. Review any views/functions that could bypass policies. Preserve administration access and back up the schema before hardening.
5. Set the actual staging publishable key in config and enable staging. This branch intentionally rejects production URL and secret/service-role keys. The browser cannot connect while disabled.
6. Deploy the branch to staging, check the official SDK loads, and complete the end-to-end tests below. Keep production untouched until go-live approval.

## End-to-end acceptance tests
- Anonymous visitor cannot access RFQs, profiles, admins or private storage.
- Customer A registers, confirms email, logs in, completes profile, submits text RFQ and PDF/Excel/image attachment.
- Customer B cannot read or update A's profile or RFQ, manipulate status, assign admin membership, or read/download A's attachment.
- A cannot assign customer_note/status at submission, transfer ownership, edit statuses, change an uploaded attachment, or delete a submitted attachment.
- Reject missing material and missing attachment, oversize file, invalid extension, malformed path, and a nonexistent attachment.
- Verified admin sees RFQ and customer profile, downloads attachment, and changes status/note. Customer sees the status/note. A regular account is denied admin access.
- Verify concurrent admin edits do not overwrite each other, and retries within the same RFQ form reuse the request ID. Test interruption/reload; cross-reload idempotency is a later improvement.
- Customer account and admin account cannot access legacy products, customers, documents or items unless explicitly authorised. Verify all four tables and any views/RPCs. Confirm internal admin app still performs normal operations.
- Test desktop and mobile browsers, authentication redirects, password recovery, session refresh, email delivery and attachment upload failure.
- No real orders, pricing, or customer files should be used in staging tests.

## Next phase
Match approved RFQs to existing product master and link profiles to existing customer records with admin verification. Add quotation revisions, per-line prices, immutable accepted quotation and conversion into a single legacy document. Add order, delivery, receipt inspection and payment, then integrate accounting. Determine business terms (verification, credit limits, delivery, tax, returns, revisions, quotation validity) with owner before go-live.

## Development limitations
The existing production source and four existing tables were inspected read-only. Staging database credentials currently fail authentication; SQL migration execution and browser-to-database tests remain pending. No production database changes or main branch edits are part of this development.
