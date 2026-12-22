# Verysure API

The backend is a Fastify REST API with PostgreSQL 17 and Prisma ORM 7.10.1. Development base URL: `http://localhost:4000`. All JSON mutations use `Content-Type: application/json`; IDs in URL paths must be URL-encoded.

## Authentication and errors

Register through an expiring OTP challenge or sign in with an existing account. Browser clients use a 30-day HttpOnly, SameSite Strict `vs_session` cookie. Native clients set `X-Client-Type: native` during login/registration to receive an opaque token, then send `Authorization: Bearer <token>`. Only a token hash is stored in PostgreSQL. Tokens are stored in native SecureStore; the web client relies on cookies rather than localStorage.

Cookie-authenticated mutations require an `Origin` in `CORS_ORIGINS`. Native bearer requests do not require a browser Origin. Passwords use salted scrypt. Suspended users cannot authenticate; suspension revokes existing sessions.

Errors return `{ "error": "Readable explanation", "code": "OPTIONAL_MACHINE_CODE" }`. Typical statuses: 400 invalid input, 401 missing/expired session, 402 insufficient funds, 403 forbidden role/ownership, 404 absent record, 409 conflict. Payloads are validated with Zod and reject unknown fields.

## Accounts and state

| Method and route               | Input or purpose                                                                                                                                                                  |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`                  | Checks database connectivity                                                                                                                                                      |
| `GET /api/auth/config`         | Reports whether development OTP/payment providers are enabled                                                                                                                     |
| `POST /api/auth/request-code`  | `name`, `email`, `phone`, `password`, `address`, `role`; retailer/wholesaler/manufacturer also require `company`; manufacturer requires `rc`, `category`, and `agency` (`NAFDAC`) |
| `POST /api/auth/register`      | `challengeId`, six-digit `code`; creates user, wallet and session                                                                                                                 |
| `POST /api/auth/login`         | `identifier` (email/phone), `password`, optional `location`                                                                                                                       |
| `POST /api/auth/logout`        | Revokes the current session and clears the cookie                                                                                                                                 |
| `GET /api/state`               | Role-scoped data for the authenticated mobile workspace                                                                                                                           |
| `PATCH /api/profile`           | `name`, `phone`, `address`, optional `company`, `locationEnabled`                                                                                                                 |
| `GET /api/history?cursor=<id>` | Own verification history; 50 items and `nextCursor`                                                                                                                               |

Public registration accepts `consumer`, `retailer`, `wholesaler` and `manufacturer`. Mobile sign-in is for the first three; the dashboard is for manufacturers, monitors and admins. Clients send `X-App-Surface: mobile` or `dashboard` to enforce this routing during authentication. The OTP expires after five minutes and permits at most five incorrect attempts. It can activate only one account, including under concurrent requests. Demo OTP responses include `demoCode`; SMTP and Resend responses do not. SMTP requires `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` with `OTP_PROVIDER=smtp`. Port 465 uses implicit TLS; other ports require STARTTLS. Provider errors are returned without SMTP responses or credentials.

`/api/state` contains no passwords, session tokens or OTP hashes. Consumers, retailers and wholesalers receive their own account, wallet, history, reports, messages and notifications. Manufacturers receive their own product codes and inbox. Regulators receive oversight records and relevant scanner contact details. Administrators receive platform records and aggregate counts. Ordinary clients never receive the global product-code list or other users' wallets. Recent collections are bounded (normally 100 records; directory/user/product collections up to 500). Use history pagination for older checks; broader administrative pagination remains a scale-out improvement.

## Verification and wallets

| Method and route                      | Input                                                |
| ------------------------------------- | ---------------------------------------------------- |
| `POST /api/verify`                    | `code`, `idempotencyKey`, optional `location`        |
| `GET /api/wallet/recipient/:id`       | Resolves an active six-digit public ID to its name   |
| `POST /api/wallet/transfer`           | `recipientId`, `amountKobo`, `idempotencyKey`        |
| `POST /api/payments`                  | `amountKobo`, `method`, `idempotencyKey`             |
| `POST /api/payments/:id/cancel`       | Cancels an owned pending payment                     |
| `POST /api/payments/:id/confirm-demo` | Development-only settlement of an owned demo payment |

`location` is `{ "latitude": 6.4, "longitude": 3.4 }`. It is retained only when the authenticated profile has enabled location sharing. Login location follows the same consent rule.

All amounts are integer kobo. All QR verifications are free, including Unknown results. Scans do not debit wallets or consume a free quota. Manufacturers pay a one-time activation fee per new NAFDAC-approved QR batch; the default is 100,000 kobo (NGN 1,000). Transfers have a minimum of 100 kobo; top-ups have a minimum of 10,000 kobo. Each payment, transfer or admin credit is limited to 100,000,000 kobo (₦1,000,000), and wallets are capped at 2,000,000,000 kobo (₦20,000,000) to stay within the database integer limits. These are implementation limits, not additional PRD commitments.

Use a unique request key between 12 and 100 characters. Retain it when retrying the same financial request after a network failure. Reusing a key with a changed payload returns a conflict. Wallet row locks serialize idempotent scans and balance changes. Transfers lock both wallets in a stable order and create equal, opposite ledger entries in the same transaction. PostgreSQL check constraints prevent negative balances and invalid quotas/amounts.

Payment `method` is `Moniepoint transfer` or `International card`. In development, these labels select a simulated provider; they do not call Moniepoint or a card network.

## Private photos and activity

| Method and route                                | Input                                                                     |
| ----------------------------------------------- | ------------------------------------------------------------------------- |
| `POST /api/photos`                              | Multipart upload with one JPEG, PNG or WebP file, maximum 5 MB            |
| `GET /api/photos/:id?expires=...&signature=...` | Short-lived signed URL minted only through an authorized data response    |
| `POST /api/reports`                             | `product`, optional `code`, `description`, optional `photoId`, `location` |
| `POST /api/messages`                            | `manufacturerId`, `subject`, `body` (consumer/retailer/wholesaler)        |
| `POST /api/messages/:id/reply`                  | `reply` (the owning manufacturer)                                         |
| `POST /api/notifications/read`                  | `{ "id": "..." }` or `{ "all": true }`                                    |

Photos are decoded with a pixel limit, resized, stripped of metadata and re-encoded as JPEG. User-supplied filenames do not control storage paths. Photo bytes default to PostgreSQL storage; optional legacy disk storage uses private `UPLOAD_DIR`. There is no public static-upload directory. Report records store a photo ID. Signed photo URLs expire after ten minutes and must be refreshed through `/api/state`. A report cannot attach another user's upload. Back up PostgreSQL photo bytes; legacy disk uploads still need their original files. Private object storage can replace database storage at larger scale.

## Manufacturers, regulators and administrators

| Method and route                             | Access and input                                                                                                                                                       |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/products`                         | Approved manufacturer: `name`, `category`, `description`, `unit`, `regulatory`                                                                                         |
| `POST /api/batches`                          | Approved manufacturer: `productId`, `number`, `quantity`, `manufactured`, `expires`, `type: "qr"`, optional `qrImageIds` array; agency inherited from company          |
| `PATCH /api/batches/:id`                     | Owning approved manufacturer: `status` = `active` / `recalled`                                                                                                         |
| `PATCH /api/codes/:id`                       | Owning approved manufacturer: `blocked` boolean                                                                                                                        |
| `POST /api/monitor/manufacturers/:id/review` | Assigned agency/admin: `status` = `approved` / `rejected`; rejection requires `reason`                                                                                 |
| `POST /api/monitor/issue-batch`              | Regulator/admin: `manufacturerId`                                                                                                                                      |
| `PATCH /api/admin/users/:id`                 | Admin: `status` = `active` / `suspended`                                                                                                                               |
| `PATCH /api/admin/manufacturers/:id`         | Admin: `status` = `pending` / `approved` / `rejected`                                                                                                                  |
| `PATCH /api/admin/reports/:id`               | Admin: `status` = `open` / `investigating` / `resolved`                                                                                                                |
| `POST /api/admin/credits`                    | Admin: `userId`, `amountKobo`, `note`, `idempotencyKey`                                                                                                                |
| `POST /api/admin/adverts`                    | Admin: `title`, `body`                                                                                                                                                 |
| `PATCH /api/admin/adverts/:id`               | Admin: one or more of `active`, `title`, `body`; updates are audited                                                                                                   |
| `POST /api/admin/monitor-users`              | Admin: `name`, `email`, `phone`, initial `password` (12+ characters), `address`, `organization` = `NAFDAC`; optional six-digit `id`, otherwise allocated by the server |

Batch dates use real `YYYY-MM-DD` calendar dates. Expiry must follow manufacture. Quantity is 1–5,000, with exactly one unique QR code per unit. Duplicate codes roll back the entire batch. New batches use QR codes only; legacy non-QR records are retained as history and return Unknown. Reserved official batch numbers must have been issued to that manufacturer. Privileged status and credit operations write audit records.

Provision the first deployment administrator with `npm run admin:create --workspace backend`, setting `ADMIN_EMAIL`, `ADMIN_PASSWORD` (16+ characters), `ADMIN_NAME`, `ADMIN_PHONE`, `ADMIN_ADDRESS` in the backend environment. The command refuses to alter an existing account. Public registration cannot create admins or regulators.

## Provider configuration

`PAYMENT_PROVIDER=paystack` uses `PAYSTACK_SECRET_KEY` to initialize hosted checkout.
Set `ALLOW_DEMO_PAYMENTS=false`. The public key is not needed by this redirect flow.
`POST /api/payments` accepts `method: "Paystack checkout"` (legacy method labels
are also accepted). `POST /api/payments/:id/verify` checks an owned payment with
Paystack and credits only the matching successful NGN transaction. Its response
includes `status` and `alreadySettled`. Configure signed Paystack events at
`POST /api/payments/paystack/webhook`; signature verification uses the raw body
and `x-paystack-signature`, signed with the Paystack secret. The callback is
`GET /api/payments/paystack/callback?reference=...`. Both confirmation paths
check the amount, reference and test/live mode and share idempotent settlement.
Paystack payments cannot be cancelled locally after checkout initialization.
`sk_test_` keys never represent real deposits; production requires `sk_live_`.

`PHOTO_STORAGE=database` (default) stores processed photos in PostgreSQL bytes.
`PHOTO_STORAGE=local` retains the legacy private upload directory implementation.
Apply all migrations before enabling database storage. Existing deleted local
files cannot be recovered through the migration.

Default requested development settings:

```dotenv
OTP_PROVIDER=demo
PAYMENT_PROVIDER=demo
ALLOW_DEMO_PAYMENTS=true
```

`OTP_PROVIDER=resend` uses `RESEND_API_KEY` and `OTP_FROM` for actual email delivery. SMS delivery is not implemented; add a provider adapter when the selected SMS service is known.

`PAYMENT_PROVIDER=gateway` calls an HTTPS server-to-server bridge using `PAYMENT_INITIATE_URL` and `PAYMENT_API_KEY`. It sends `{ reference, amountKobo, currency: "NGN", method, email }` with the payment reference as an idempotency key and expects `{ externalRef, checkoutUrl }`. This is a bridge contract, not a completed vendor-specific Moniepoint integration.

The bridge posts to `POST /api/payments/webhook` with the exact JSON bytes signed as HMAC-SHA512 using `PAYMENT_WEBHOOK_SECRET`, in the `X-Verysure-Signature` header. Payload:

```json
{
  "reference": "VS-PAY-...",
  "amountKobo": 10000,
  "currency": "NGN",
  "status": "success",
  "externalRef": "provider-reference"
}
```

The server verifies the signature, amount, reference, provider and payment state before crediting. Replays return `alreadySettled: true` without a second credit. Missing secrets or unsigned payloads are rejected even in development. Adapt this bridge to the chosen provider's documented authentication, checkout and event formats before accepting real money.

Production startup rejects development providers, enabled demo settlement, placeholder secrets and non-HTTPS public API URLs. In production use independently generated secrets, restrict CORS, terminate HTTPS at a trusted proxy, and configure proxy/rate-limit storage deliberately. Current IP limits are held in memory for one API instance; multi-instance deployment needs a shared rate-limit store. Do not expose the development database or use the sample seed in production.

Manufacturer code pagination: `GET /api/manufacturer/codes` accepts optional `cursor` and `batchId` query values. It returns 100 owned codes per page with `nextCursor`. The manufacturer Codes screen can load successive pages.

### QR-only batch approval (6 November 2026)

- `POST /api/manufacturer/qr-images`: approved manufacturer, one PNG/JPEG/WebP QR image, at most 5 MB. Returns `photoId` and exact decoded `value`. Stored images are sanitized and persisted.
- `POST /api/batches`: optional `qrImageIds` must refer to the manufacturer’s uploads. If absent, generates new QR codes. New batches require one-time verified product registration and start eligible (`approved`); see the 14 December workflow below.
- `GET /api/monitor/batches/:id/codes?cursor=...`: assigned agency only; paginated inspection with signed image links.
- `POST /api/monitor/batches/:id/review`: retired (410 for officers). Verify product registration once through `POST /api/monitor/products/:id/review` instead.
- Pending/rejected/legacy non-QR codes return Unknown; only approved, activated QR batches can verify as Genuine. Values are case-sensitive; generated VS identifiers tolerate case differences for manual entry. QR URLs are not fetched.

### Manufacturer batch activation

`POST /api/manufacturer/batches/:id/pay` accepts an empty body. Only the approved owning manufacturer can pay. Verified product registration, batch eligibility and an active batch are required. The server debits the stored `activationFeeKobo`, records a charge/audit event and sets `paidAt` in one transaction. Wallet and batch row locks make retries safe; subsequent calls return `alreadyPaid: true` without a second debit. Insufficient balance returns 402 without partial writes. The client cannot set the amount.

`MANUFACTURER_BATCH_FEE_KOBO` defaults to 100000 and affects newly submitted batches only. Existing batches are migrated with zero fee to avoid retroactive charges. QR results remain Unknown for approved new batches until activation payment; no scan ever debits a buyer wallet.

# Web workflow additions — 26 November 2026

`POST /api/auth/change-password` requires an authenticated session and strict `{currentPassword,newPassword,confirmPassword}` input. The new password must be different, match its confirmation and contain 12–128 characters. A user-row lock serializes changes; wrong current passwords return 403, invalid input 400, and expired/revoked sessions 401. Success clears `mustChangePassword`, revokes all other sessions and records an audit/notification without passwords. New NAFDAC accounts have `mustChangePassword=true`; such sessions can only read their own minimal `/api/state`, change password or log out. The migration also requires password setup for existing NAFDAC officers. Self-service password recovery is not included.

The redesigned Admin workspace also uses `GET /api/admin/overview` (database counts, pending work and recent audit), `GET /api/admin/manufacturers`, `GET /api/admin/verifications`, `GET /api/admin/reports`, and `GET /api/admin/adverts`. All require Admin access. List endpoints return 50 records, total and next cursor; they accept `search` and `cursor`, plus company/report/advert `status` or verification `verdict`. Company and report responses include permitted contact/evidence information. Normal local seeding creates one Admin only; test fixtures are restricted to local `verysure_test`.

- `POST /api/products`: accepts the existing fields plus `sizeValue`, `sizeUnit` (`ml`, `cl`, `l`, `g`, `kg`, `units`), `country`, `ingredients` (`name`, positive decimal-string `quantity`, `unit`), `allergens`, `specialChemicals`, and up to six own `referencePhotoIds`. Omitted new fields have backwards-compatible defaults. Responses/state/history/verification include signed `referencePhotos`.
- `PATCH /api/products/:id`: full product input, owning approved manufacturer only, no existing batches or scans. `DELETE` at the same path removes only such a draft. Both return 409 for a used product and audit the operation.
- `POST /api/manufacturer/application`: `{name, rc, category, documentPhotoIds}` for the signed-in manufacturer while pending/rejected. Validates image ownership, sets pending, clears the previous decision and notifies active NAFDAC officers. Approved applications return 409. Documents appear only in the owner's/oversight state.
- `POST /api/photos`: additionally returns a signed `url`; image validation/storage are unchanged. `GET /api/photos/:id/link` renews the owner's signed picture link.
- `PATCH /api/reports/:id/status`: existing `status` plus optional `expectedStatus`, internal `note`, nullable `assignedToId`. NAFDAC/Admin only. Stale status returns 409; assignment must target an active NAFDAC/Admin account. Updates create case history/audit records; status changes notify the reporter and new assignments notify the reviewer.
- `GET /api/reports/:id/history`: oversight or report owner; up to 500 chronological updates. Owner responses omit internal notes, reviewer IDs and assignments. `GET /api/reports/assignees`: oversight-only active reviewer directory.
- `GET /api/analytics?days=30`: 1–90 days, web roles only. Manufacturer queries are scoped by product ownership. Returns scan/consented-location counts, verdicts, UTC daily counts, all-time product/batch totals, approximate check areas (≈11 km grid), most-checked products and suspicious activity (non-genuine checks, blocked codes, recalled batches), and either manufacturer enquiry counts or oversight report counts. No payment data is changed.
- `GET /api/admin/users?search=&role=&cursor=`: admin only, 50 users/page plus matching total and next cursor; password hashes are never returned.
- `GET /api/admin/audit?search=&cursor=`: admin only, action/actor/target search, 50 records/page and next cursor.

## Partner dashboards — 27 November 2026

- `GET /api/workspace/overview`: Manufacturer or NAFDAC only. Database totals and recent work; manufacturer queries are restricted to its company/products. Includes pending/approved batches, unanswered company messages or oversight report counts.
- `GET /api/workspace/products?search=&cursor=`: Manufacturer or NAFDAC. Returns product DTOs with signed picture links and `batchCount`, 50 items/page, `total` and `nextCursor`. Manufacturer ownership is enforced server-side.
- `GET /api/workspace/batches?search=&status=&cursor=`: same access/scope, `pending|approved|rejected` filter; includes full product DTO, company name, QR count and normalized manufacture/expiry dates.
- `GET /api/monitor/manufacturers?search=&status=&cursor=`, `/api/monitor/reports?search=&status=&cursor=` and `/api/monitor/verifications?search=&verdict=&cursor=`: NAFDAC-only paginated lists, separate from the Admin-only URLs. Company queries restrict agency to NAFDAC; the single supported regulator has oversight access to reports and scans.
- `GET /api/manufacturer/messages?search=&status=&cursor=`: owning Manufacturer only, 50 enquiries/page. Optional status is `unanswered|replied`; includes sender name and the company's own reply.
- `/api/state` includes an exact own-account unread notification count for all roles. Forced password-setup sessions still receive only their minimal own state.

## Mobile journeys — 28 November 2026

- GET /api/mobile/reports, /api/mobile/messages, /api/mobile/notifications and /api/mobile/manufacturers: Consumer/Retailer/Wholesaler only; 50 records/page and nextCursor. Optional cursor/search (100 characters; notifications do not search). Reports/messages/notifications enforce own userId. Company selection exposes only names/IDs of approved companies with active accounts. Own report DTOs omit assignments; message DTOs include company name.
- GET /api/history?search=&verdict=&cursor= validates inputs, searches all own records, filters GENUINE/FAKE/UNKNOWN and uses stable date/ID ordering. Results include full product/batch details and fresh signed image links. State includes all-time own checks and genuine counts for mobile roles.
- POST /api/reports accepts QR values up to 2048 characters and optional idempotencyKey (12–100 characters). POST /api/messages also accepts this key and notifies the manufacturer once. Actor/command-namespaced hashed IDs and user-row locks serialize retries. Same content/key returns the existing record; different content returns 409. Existing clients without keys remain compatible. No schema migration is needed.
- GET /api/photos/:id/link can renew an own upload, an authorised oversight image or a product reference image linked to the buyer's verification. Company documents stay private.
- Verification returns UNKNOWN with an explanatory reason for expiry, future manufacture dates or inactive manufacturer accounts; it never charges buyers. Existing approval, activation, recall and block rules remain.

## Admin communication endpoints — 30 November 2026

- POST /api/admin/notifications/preview accepts {allUsers,roles} and returns active-account counts by role. POST /api/admin/notifications/send adds title, body and idempotencyKey (12–100 characters), returning broadcast ID and actual recipient count. All require Admin. Choose everyone with roles=[] or one/more of consumer, retailer, wholesaler, manufacturer, monitor (NAFDAC), admin. Unsupported regulator accounts and suspended accounts are excluded.
- Sending stores a NotificationBroadcast and ordinary per-user Notification rows atomically, in chunks. An actor-row lock and unique actor/request key prevent duplicate delivery. Reusing a key with different content returns 409. Empty audiences return 400. No provider, SMS/email or push notification is invoked.
- GET /api/admin/notifications/sent?search=&cursor= returns 50 campaigns/page, total, next cursor, author and read count. GET /api/notifications?cursor= returns the authenticated user's own inbox, 50/page; marking read still uses POST /api/notifications/read.
- Advert POST/PATCH accept optional nullable photoId. New attachments must be the Admin's own non-QR upload. Existing attachments may be retained by another Admin; null removes the picture. State and Admin lists include signed photo URLs. Viewer renewal requires a published advert; an Admin may renew hidden pictures. Existing signed URLs expire normally.
- Requires migration 20261130000000_admin_communications. Existing records are retained and text-only adverts remain valid.

## Admin wallet directory — 30 November 2026

- `GET /api/admin/wallets?search=&role=&status=&balance=&cursor=`: Admin only; 50 accounts/page, `total` and `nextCursor`. Search name/email or exact Verysure ID. Roles are consumer, retailer, wholesaler, manufacturer, monitor (NAFDAC), admin. Status is active/suspended; balance is funded/empty. Includes name, email, role, account status and wallet balance only. Accounts without wallets remain visible and are explicitly labelled in the interface; unsupported legacy regulator accounts are excluded.
- `GET /api/admin/wallets/summary` accepts the same filters (without cursor) and returns matching accounts, funded/empty counts and total balance in kobo across all pages. These are stored wallet balances, not revenue or pending deposits. Queries use a repeatable-read transaction for consistent aggregates.
- `GET /api/admin/wallets/:userId/transactions?type=&cursor=`: Admin only; returns safe account information and 50 ledger rows/page, total and next cursor. Optional type: topup, charge, transfer_in, transfer_out, admin_credit. Amounts retain their signed kobo values. Other users cannot access these administrative URLs; their existing own-wallet endpoints are unchanged.
- The existing `POST /api/admin/credits` remains the authorised credit action. The redesigned Wallet page retains confirmation, idempotent handling, recipient notification and audit records. No additional migration or payment integration change is required.

## Certifying bodies — 2 December 2026 (supersedes NAFDAC-only restrictions)

- `GET /api/certifying-bodies`: public active body codes and names, for manufacturer registration.
- `GET /api/admin/certifying-bodies`: Admin body registry with officer/manufacturer counts.
- `POST /api/admin/certifying-bodies`: Admin creates `{code,name}`. Codes are uppercase letters/digits/hyphens, 2–30 characters, starting with a letter. Duplicate codes return 409.
- `PATCH /api/admin/certifying-bodies/:code`: Admin updates `{name,active}`; deactivation revokes that body's officer sessions. Codes are immutable.
- `POST /api/admin/monitor-users` now accepts an active registered body's code in `organization`; NAFDAC remains the compatibility default. Public manufacturer `agency` accepts active registered bodies. Both public OTP request and completion validate body availability.
- `/api/admin/users` supports `organization` filtering. Monitor manufacturer/product/batch/scan/report lists, analytics, document renewal, case history and review writes are scoped to `actor.organization`. Admin remains global. Matching known QR reports inherit batch agency; unknown-code reports default to NAFDAC for triage.
- Migration `20261202000000_certifying_bodies` is required. See CERTIFYING-BODIES.md for the complete workflow. Admin Wallet now provides viewing only; its credit controls and unused credit-form component have been removed. The existing internal credit endpoint remains unchanged.

## Super Admin and invitations — 2 December 2026

- User DTOs include `isSuperAdmin`. Only the owner can manage other Admins; existing operational Admin endpoints remain available to ordinary Admins, except that account-status changes targeting an Admin require Super Admin and cannot suspend an owner.
- `GET /api/admin/invitations?role=&organization=&cursor=`: 50/page, total/nextCursor and delivery/lifecycle status. Ordinary Admins see officer invitations only. No raw token or hash is exposed.
- `POST /api/admin/invitations`: `{name,email,role:admin|monitor,organization?}`. Admin role requires Super Admin. Officer role requires an active body. Existing user/invitation emails return 409. Email failure leaves a failed invitation with no usable token and no created user.
- `POST /api/admin/invitations/:id/resend` and `/revoke`: authorised Admin; resends rotate tokens, revocations invalidate them. Admin invitations remain owner-only. Accepted invitations cannot be resent/revoked.
- `POST /api/auth/invitations/inspect`: public `{token}` returns fixed name/email/access/expiry for a usable invitation. `POST /api/auth/invitations/accept` adds phone, address, password and confirmPassword (12+ characters); creates a non-owner account once, clears any existing browser session cookie and returns its login path. Invalid/expired/revoked/used links return 410.
- `EMAIL_PROVIDER` and `WEB_APP_URL` configure delivery and links independently of demo OTPs. Migration `20261202010000_admin_invitations` is required; see ADMIN-INVITATIONS.md.

## Wallet visibility and customer extras — 8 December 2026

- Manufacturer is the only role with a company-wallet interface. Admin's wallet interface is filtered to Manufacturer oversight; other roles have no wallet screens. Historical account/ledger records are retained.
- New wallet top-ups via `POST /api/payments` require Manufacturer (other roles receive 403). Legacy wallet-transfer and recipient-lookup routes return 410; financial reconciliation for existing payments remains intact.
- `GET /api/services/catalog` requires Consumer or Retailer and returns the NGN 5,000 monthly plan, payment mode, membership expiry, most recent pending checkout and free-scanning status. Ingredient/allergen declaration checks are implemented; automatic label-image comparison remains unavailable and is excluded from checkout.
- `POST /api/services/checkout` accepts an 8–120 character `idempotencyKey`, initializes a server-priced Paystack checkout and persists a separate subscription order. Test-key mode is explicitly disclosed. No manufacturer wallet is credited.
- `POST /api/services/orders/:id/verify` verifies an owned payment. The Paystack callback and signed webhook also reconcile it. Exact amount/currency/domain checks and transaction locks prevent duplicate subscription grants. Each successful payment grants one calendar month, extending an unexpired membership; renewal is manual.
- `POST /api/services/check` accepts `{ code, concerns: string[] }`. Only subscribed Consumer/Retailer accounts can check active, approved manufacturer product records. Results include declarations, matching concerns and limitations; no match is not a safety guarantee. See [wallet and service testing notes](WALLETS-AND-PAID-SERVICES.md) for fictional local QR fixtures.
- Apply migration `20261208010000_customer_services` for subscription orders and memberships. See WALLETS-AND-PAID-SERVICES.md.

## One-time product registration — 14 December 2026

This supersedes the earlier repeated QR-batch review workflow. The assigned body verifies each product registration once. POST /api/batches then creates eligible batches for that product without another regulatory decision. New product registrations are pending; Manufacturer and Admin cannot self-verify them. GET /api/workspace/products supports the registrationStatus filter. Edits to unused product records reset verification, and records with batches/scans remain immutable. Prior approved batches are used to carry forward existing product verification without discarding recalls, rejected batches or fee history. See [the complete workflow](PRODUCT-REGISTRATION-AND-BATCHES.md).

## Existing printed QR values — 14 December 2026

POST /api/batches accepts existingCodes (1–5,000 single-line QR strings, up to 2,048 characters each) instead of qrImageIds. The supplied quantity must match the number of unique codes. Neither source is silently combined with generation. Exact payloads, including leading zeroes, case and significant spaces, are preserved in image import, list import and verification. Duplicates already registered anywhere return 409 without partial writes or reassignment. Both import paths retain one-time product registration and activation requirements. Barcode support and codes shared by several items are outside the confirmed scope. See [the manufacturer flow](PRODUCT-REGISTRATION-AND-BATCHES.md).

## Compact mobile report history — 14 December 2026

GET /api/mobile/reports remains restricted to the signed-in Consumer/Retailer/Wholesaler's reports. It supports search across product name, product code and report description; optional status=open|investigating|resolved; cursor pagination; and limit (default 10, maximum 50). The response includes total matching reports, items, and nextCursor. Internal reviewer assignments stay excluded. Mobile history now uses compact two-line previews, search/status tabs, an exact matching count and Load more reports. Selecting a report opens its full description, code, submitted photo and existing case-history controls. Successful submissions reset the history filters so the newly submitted report appears in the newest-first list. No reports were seeded into the review database for this UI change; the 23-report pagination scenario is an isolated automated fixture.


## 17 December 2026 workflow update

The current manufacturer journey and endpoint permissions are documented in PRODUCT-REGISTRATION-AND-BATCHES.md. This supersedes earlier officer approval instructions: Admin now reviews company applications, product registrations and submitted paid batches. New batches start as drafts; wallet payment and submission are atomic, and returned paid drafts can be corrected/resubmitted without another charge. The manufacturer document endpoint supports private PDF/image uploads through authenticated Cloudinary storage. Regulators have read-only assigned oversight and cannot access company documents, commercial analytics or scan exports.

## Allergen and ingredient trial (17 December 2026)

Consumers and retailers each receive three successful declaration checks per account, shared across allergen and ingredient services. The lifetime allowance is stored on User.serviceTrialUsed and does not reset on reinstall, logout or subscription expiry. Active subscribers do not consume trial checks. Standard QR verification remains free.

GET /api/services/catalog returns trial.limit, trial.used and trial.remaining alongside membership. POST /api/services/check accepts an optional idempotencyKey; the current mobile client always supplies one. Repeated requests with the same user/key/input return the saved result without another decrement; different input with a reused key returns 409. User-row locking prevents concurrent requests exceeding three. Invalid or ineligible products do not consume a check. Once exhausted without active membership, new checks return 403 with code SUBSCRIPTION_REQUIRED. Trial checks never debit a wallet or create a payment.

Mobile navigation is named Allergen and ingredient checks. The subscription prompt appears only when an exhausted user attempts another check; it retains Copy link and Continue in browser. Subscription requirements are disclosed in the introductory text.


### Automatic manufacturer QR batch drafts

- `GET /api/manufacturer/batch-drafts` returns the signed-in manufacturer's unfinished editor drafts and closed draft IDs for cache reconciliation.
- `PATCH /api/manufacturer/batch-drafts/:uuid` saves incomplete batch fields, QR source, imported image references and exact QR values. Only the owner can read/write. No wallet debit or QR registration happens here.
- `DELETE /api/manufacturer/batch-drafts/:uuid` deletes an unfinished editor draft. Tombstones stop delayed autosaves from recreating it.
- `POST /api/batches` accepts optional `draftId`. Next validates all required fields, creates the payable batch once, and closes the editor draft atomically. Retrying the same draft returns its existing batch.
- `DELETE /api/manufacturer/batches/:uuid/draft` removes an owned unpaid batch draft and its unsubmitted QR codes. Paid/submitted records are protected.
- Web Step 1 auto-saves after a short typing pause and keeps a per-account local recovery copy immediately. Save and close / Next explicitly flush server saving. Step 2 shows the stored batch fee and current wallet balance, with Make Payment and Top Up. Next never debits the wallet. Make Payment retains confirmation, one-time settlement and Admin review.


### Mobile scan-first product checks

Camera QR and supported retail-barcode reads immediately call verification; manual entry remains available. Codes only return genuine when they match an eligible Verysure record. Retail barcodes do not establish per-item uniqueness.

The product result shows identity, manufacturer approval status and an available manufacturer reference photo. Ingredients and Allergies open checks for that scanned code; Pictures shows reference images without a subscription. More → Allergen and ingredient checks opens the same scanner and product-result actions as Verify. The visible trial counter remains hidden. Three successful ingredient/allergen requests per account remain enforced server-side, shared across these checks. The fourth request prompts for subscription; invalid checks and idempotent retries do not consume extra allowance. Ordinary verification remains free. Composition matching uses manufacturer declarations and does not establish allergy safety.


### Verification history product names

Verification records now save `productName` when a registered code is checked. `/api/verify`, `/api/state` and `/api/history` retain this name after the product or manufacturer is removed. History search includes the saved name. Names are backfilled from existing product links during migration; a missing legacy name is shown as “Product record unavailable” for a confirmed historical check rather than describing it as unregistered. Historical verdicts remain unchanged; this does not restore deleted codes for new scans.


### Batch/carton QR and barcode model

- `POST /api/manufacturer/code-images`: decode PNG/JPEG/WebP to `{value,type,format,reference}` without a Photo row or stored image bytes. Existing `/qr-images` is a legacy compatibility path.
- `POST /api/batches`: explicit `codeLevel` (`batch` or `carton`), `cartonCount`, `unitsPerCarton`; optional `codes` descriptors, `existingCodes` or legacy `qrImageIds` are mutually exclusive. `type` accepts QR/barcode; `format` records the symbology. Batch-level generation creates one shared code, carton-level generation creates one per carton. `quantity` remains the number of registered symbols for compatibility; `unitCount` tracks physical units. Older clients omitting `codeLevel` retain item-level semantics.
- `GET /api/manufacturer/code-render?value=...`: authorized owner/Admin/assigned body can render a registered symbol as a PNG data URL; no generated image is persisted.
- Verification, ingredient checks and report routing accept registered QR/barcode values. UPC/EAN aliases are resolved without normalizing arbitrary QR values; cross-batch conflicts are rejected.
- Monitor payloads omit carton/unit volumes and payment information. Existing approval/payment and free-scan policies are unchanged.


### Saved allergies (mobile consumers and retailers)

- `GET /api/allergy-preferences`: returns the authenticated buyer's private saved allergy list.
- `PUT /api/allergy-preferences`: `{ "allergies": ["coconut", "milk"] }`; at most 30 names, 80 characters each. Normalizes and deduplicates names; an empty list clears preferences. No other account can be targeted.
- `POST /api/services/check`: for automatic scan checks, send `{ "code": "<scanned value>", "useSavedAllergies": true, "verificationId": "<own genuine scan UUID>" }`. Uses server-saved preferences; returns `matches`, indexed `ingredientMatches`, and the exact checked declaration. The same scan/preferences/declaration combination is idempotent. Existing manual-check clients remain supported.
- Successful automatic checks use the existing three-check allowance or an active subscription. Missing declarations and invalid scans do not consume the allowance. Free product verification remains separate.
- Preferences are excluded from shared user lists, regulator views and analytics. Text matching highlights manufacturer declarations and does not establish allergy safety or rule out cross-contact.

Mobile testing: More → My profile / Business profile → My allergies → add and save an allergy → scan a confirmed product with that declared ingredient. Check the highlighted ingredient and named allergy warning; open the same result again to confirm the allowance is not consumed twice.
