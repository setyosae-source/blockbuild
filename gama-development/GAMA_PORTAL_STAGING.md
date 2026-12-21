# Gama Listrik — development branch

## Status
Design approved. Phase 1 source implements customer login/registration, email confirmation and password recovery, customer profile, material request, private attachment, request history, and role-protected admin RFQ inbox/status. No integration to legacy sales documents yet. The isolated RFQ schema is applied in staging and catalog checks passed. Client connection remains disabled pending end-to-end testing.

## Files
- `gama-store.html` — customer landing page and portal.
- `gama-store.js` — customer auth and RFQ flow.
- `gama-rfq-admin.html` / `gama-rfq-admin.js` — admin review and customer-visible status.
- `gama-store-hero.jpg` — illustrative industrial photograph.
- `gama-portal-config.js` — disabled staging configuration.
- `gama-development/01_portal_rfq.sql` — new isolated RFQ tables and policies.
- `gama-development/02_legacy_access_review.sql` — staging legacy-access review record (no executable migration).

## Staging activation
1. Completed via dashboard SQL Editor. Connector credentials still failed, but the staging SQL Editor worked. Dashboard health indicator was Unhealthy; investigate before launch.
2. Check that the Supabase Authentication email/password provider and email confirmation are configured. Set exact staging site and redirect URLs, production URL later. Configure SMTP and password reset before public registration.
3. Completed initial isolated RFQ migration and catalog verification: 2 RLS-enabled portal tables, 10 portal policies, 4 attachment policies, a private bucket, no anonymous RFQ SELECT or admin RPC execution. Reuses existing private admin membership and live session guard; one active admin exists. The admin UI calls `gl_is_admin()`. Never allow self-assignment. Further runtime verification is pending.
4. Existing staging legacy policies were already hardened by p0_live_owner_session_guard; preserved unchanged. Check that the internal app uses a verified live admin session and works normally. Review any views/functions that could bypass policies. Production hardening must be handled separately with backup and compatibility testing.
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
Phase 2 implements itemized quotations, immutable price snapshot, withdraw/reissue history, customer acceptance or rejection, COD/transfer selection, preparation, shipping, receipt inspection/issue report and admin-confirmed payment. The accepted quote is also the order record. Match approved RFQs to existing product master and link profiles to legacy customers with admin verification; convert accepted quotation into a single legacy document and integrate accounting later. Determine business terms (verification, credit limits, delivery, tax, returns, revisions, quotation validity) with owner before go-live.

## Development limitations
The existing production source and four existing tables were inspected read-only. Staging connector access was restored and phase 2 migration applied successfully. Phase 1 was applied through dashboard SQL Editor. Catalog verification passed. Real customer/admin login, cross-account access, attachment upload, and full browser-to-database tests remain pending. No production database changes or main branch edits are part of this development.

## Phase 2 verification
- Migration `03_quotes_orders.sql` applied to staging via Supabase connector; RLS enabled, six policies and one guard trigger verified, anonymous read denied, price/item update grants absent.
- `gama-quotes.js` and `gama-quotes.css` shared by both dashboards. Amounts calculated server-side in whole IDR; price and quantities immutable after issue. Shipping and tax manually entered, no assumed tax rate. One active quotation/order per RFQ. Revision: withdraw, create new quote. No automatic payment collection; admin confirms payment only after inspection. For inspection issues, admin marks shipment again after resolution. Avoid sensitive payment information in notes.
- Portal config remains disabled until live auth and browser acceptance tests pass. Full test: issue 2-line quotation, verify totals, reject outsider reads and updates, accept once, prevent revision after acceptance, ship, report inspection issue and resolve, confirm receipt, confirm COD/transfer only after inspection, verify final status. Test expired and withdrawn quotations; do not use real customers or real orders.

Transactional SQL simulation passed for calculated total, cross-account denial, invalid early payment, acceptance, preparation, shipping, inspection issue, resolution, inspection and payment confirmation. Fixture accounts and rows rolled back; no actual authentication token was issued. Browser and email tests remain pending.

## Phase 3 — documents and existing administration integration
- Migration `04_documents_legacy_export.sql` applied to staging. Buyer/project/delivery snapshot captured when quotation issued; first dispatch timestamp recorded server-side. Printable A4 quotation available after issue, delivery note after dispatch, commercial invoice after receipt inspection. Documents use existing Gama logo and deterministic numbers; paid invoice reflects confirmed payment, no tax invoice or automatic accounting. Staging printouts marked STAGING. One full shipment per quotation, no partial shipment or returns module yet.
- Explicit admin-only `gl_export_approved_quote` RPC creates approved quotation plus line items in existing `documents`/`document_items` in one transaction, shipping represented as separate line and tax separate. Optional manual match to existing customer master; no automatic creation of customers or product ID matching, no financial journal or sale posting. Advisory lock and unique legacy key make repeated export idempotent. Existing data not changed. Export is a copy; subsequent legacy edits are not synced back into portal.
- SQL transaction simulation passed: buyer snapshot survives profile rename, pre-approval and non-admin export denied, duplicate export returns same ID, subtotal/total/line count correct, dispatch timestamp populated. Simulation rolled back. Portal remains disabled pending browser testing, hosting and auth callback setup. Seller legal name, address, bank/payment details, terms and tax treatment to be confirmed before launch.

- JavaScript syntax and document template tests passed for three document types, escaping, status gates and no prices on delivery note. Local Chromium executable unavailable; actual print layout/browser and real login still need testing. No production branch merge or deployment performed.

## Private staging deployment
- Owner-only ChatGPT Site deployment succeeded from a sanitized copy of staging branch source. No public audience, no production deployment, no changes to main. The temporary site copy has staging publishable key enabled; canonical GitHub config remains disabled.
- Browser checked customer landing page, login modal, and separate admin login form. Active staging admin has confirmed email and password configured. Real credential sign-in has not been performed. Staging Auth URL Configuration currently shows localhost default, no redirects, and controls disabled; email signup/verification and password reset are pending until dashboard configuration can be edited. No security settings were weakened. Use existing admin credentials for initial login test and only test data.
