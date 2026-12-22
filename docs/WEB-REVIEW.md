# Web workflow review — 26 November 2026

**Latest Admin update:** see [ADMIN-REVIEW.md](ADMIN-REVIEW.md). The local review database now contains one Admin and no sample records; old multi-role review logins and QR fixtures are no longer registered. Other accounts must be created through their actual flows.

Changes are local. Nothing was pushed to GitHub, Render or Expo. Payments were left unchanged; no real payment was attempted.

## What is connected

- Manufacturer: company details and up to six supporting document pictures; rejected/pending applications can be corrected and submitted to NAFDAC. Approved company information is protected from this editing path.
- Products: size quantity/unit, country, ingredient names/quantities/units, declared allergens/chemicals and up to six product/packaging/label reference pictures. The same product information is returned in NAFDAC review, buyer results and verification history. These declarations do not implement personalised paid alerts or automated label comparison.
- Product management: create, list, edit and delete drafts. A product with batches or scan history cannot be edited/deleted; create a new product version to preserve reviewed records. Ownership, company approval and photo ownership are enforced by the API.
- NAFDAC: company supporting pictures can be enlarged; QR batch review includes the full product information and reference pictures. Company and QR decisions remain separate.
- Reports: NAFDAC/Admin can assign an active reviewer, save internal notes, change status and read history. New assignments notify the reviewer. Status changes notify the reporter; internal notes and assignments are excluded from the reporter's history. A stale status update is rejected until the reviewer refreshes.
- Analytics: each web role has a 7/30/90-day view with scan totals, verdicts, daily activity and location-sharing counts, plus approximate check areas (≈11 km grid), most-checked products and suspicious activity (non-genuine checks, blocked codes and recalled batches). Manufacturer data is restricted to its products, with enquiry counts; oversight roles also receive report counts. Product and batch counts are all-time. Aggregation uses database records rather than the bounded dashboard snapshot. CSV export is available.
- Admin: server-side user search/filtering with pagination, suspension/reactivation, searchable paginated audit history and CSV export of loaded audit records.
- Admin Users now uses a compact table with account name/email, Verysure ID, supported role, mobile/web platform, status and row actions. Search supports Enter; role/status dropdowns filter on the server. Previous/Next navigation uses 50-row pages. Suspension/reactivation has an inline confirmation, and the current account is protected. Retired regulatory accounts are excluded from the directory without deleting their history. The supported labels are Consumer, Retailer, Wholesaler / Distributor, Manufacturer, NAFDAC and Admin.
- Uploaded reference-picture links can be renewed without resubmitting the form.

## Validation

- `npm run typecheck`: frontend and backend passed.
- `npm test`: 2 frontend and 23 backend tests passed.
- `npm run build:backend`: passed.
- Web export: passed. No browser, emulator or app server was launched for visual testing.
- Migrations through `20261126000000_web_workflows` were applied to the local `verysure` and disposable `verysure_test` databases. The test suite resets only `verysure_test`; local review records were preserved.
- Cross-role integration checks use Fastify request injection with browser cookies, allowed origins and native buyer sessions. They cover rejection/resubmission, document/photo ownership, product draft editing/deletion, QR approval, Consumer/Retailer/Wholesaler verification, report routing/status/history, private notes, stale status rejection, analytics scoping and paginated user search.

These are API/integration and build checks, not a substitute for clicking through the interfaces in a browser or testing a physical camera.

## Start the local web review yourself

Use two PowerShell terminals from the repository root. The database helper starts the existing dedicated local PostgreSQL cluster. No servers were left running after this work.

```powershell
# Terminal 1: local database and backend
.\scripts\setup-local-db.ps1
$env:PORT='4100'
$env:PUBLIC_API_URL='http://localhost:4100'
npm run dev:backend
```

```powershell
# Terminal 2: web dashboard
$env:EXPO_PUBLIC_API_URL='http://localhost:4100'
npm run web -- --port 8081
```

Open http://localhost:8081. Use the private local review logins in `backend/.local/REVIEW-LOGINS.md`. Web roles are Manufacturer, NAFDAC and Admin. Buyer roles use the mobile app.

The public landing page focuses on the product: a product-record illustration, verification steps, product information and FAQs. Role names and role-specific login cards have been removed. Choose the single **Sign in** button; the server-assigned account role opens the correct dashboard automatically. **Register your business** still creates only a manufacturer application. No review passwords are displayed on the public landing page. The cream background is retained, with a dark-green process section, refined spacing and responsive layouts.

For direct Admin access, open **http://localhost:8081/admin** (also `/admin/login`). This shows only the sign-in card, with no landing page, back link or registration link. Admin sessions open the dashboard directly and logout returns to this form. Requests from this portal use the `admin` surface; the backend rejects other account roles and public registration on that surface. Existing non-Admin sessions must sign in with an Admin account. Local review login: `admin.test@verysure.ng`; the password is in the private review guide. Production static hosting must rewrite `/admin` and `/admin/login` to the web app's `index.html`.

Both local services should use `localhost`; do not mix `localhost` with `127.0.0.1` or point the browser dashboard directly at Render. Browser authentication uses an HttpOnly, SameSite=Strict cookie; hosted dashboard/API configuration requires deliberate same-site HTTPS hosting.

## Manual walkthrough

1. Sign in as Admin, create a NAFDAC officer under NAFDAC team, then register a business through the public website. Submit its company details and supporting document pictures.
2. Sign in using the newly created NAFDAC account, open Pending reviews, inspect the pictures and approve or reject the company. To test rejection, return as the business applicant, correct the application and resubmit.
3. As an approved manufacturer, register a product with ingredients and reference pictures. Edit a draft, or delete a separate unused draft after confirming the action.
4. Create a QR batch or upload existing QR images. As NAFDAC, inspect the product and codes, then approve/reject the batch.
5. Payments are unchanged: a new fee-bearing batch still needs its existing activation step before it verifies. Fee-exempt fixtures exist only in the disposable automated test database; no sample codes remain in the review database. Do not disable payment validation in the application.
6. Submit a report with a picture from a buyer account. In NAFDAC/Admin Reports, inspect it, assign a reviewer, save a note and update status. Confirm the reporter sees the status without the internal note.
7. Check each web role's Analytics page. Confirm manufacturer figures only concern its products.
8. As Admin, search/filter users, test a disposable account's suspension/reactivation, and inspect Audit history.

## Deliberately outside this change

Live payments, Moniepoint/generated account funding, pricing administration, SMS-provider integration, paid personalised alerts and label-comparison services remain separate work. Supporting documents currently accept images, not PDFs. Existing product/batch/review snapshot screens still have collection limits; the new user directory and audit screen have pagination. Full interactive geographic analysis is not included. Hosted deployment and browser/device acceptance testing remain pending.
