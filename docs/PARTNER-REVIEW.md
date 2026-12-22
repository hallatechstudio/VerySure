# Manufacturer and NAFDAC review

Updated 27 November 2026. Local implementation only. No hosted deployment, APK build, application server, browser or emulator was launched. PostgreSQL was temporarily started for account creation and in-process integration checks.

## Local accounts

Exactly one account exists for each of Admin, Manufacturer and NAFDAC in the local review database. The existing NAFDAC officer was retained; its initial review password was reset and its old sessions revoked. Admin credentials were preserved. Partner credentials are in the ignored `backend/.local/PARTNER-REVIEW-LOGINS.md` file, not application screens or committed documentation.

The manufacturer starts **pending**. No products, QR codes, scans or wallet credits were fabricated. Default `db:seed` continues to create only Admin. `backend/scripts/setup-partner-review.ts` is a separate additive local setup script, guarded to localhost:55432/verysure and an explicit flag. It refuses multiple existing accounts in either review role and does not delete records. Credentials are preserved on repeated execution unless the explicit password reset flag is supplied.

## Run when ready

Use two PowerShell terminals from the repository root:

```powershell
# Terminal 1: database and API
.\scripts\setup-local-db.ps1
$env:PORT='4000'
$env:PUBLIC_API_URL='http://localhost:4000'
npm run dev:backend
```

```powershell
# Terminal 2: web
$env:EXPO_PUBLIC_API_URL='http://localhost:4000'
npm run web -- --port 8081
```

At http://localhost:8081 choose **Sign in**. The account role opens its workspace automatically. Admin uses http://localhost:8081/admin. Use a different browser or private window for the second account; normal tabs share the session cookie.

## Manufacturer workspace

| Screen | Connected behaviour |
| --- | --- |
| Overview | Database totals for own products, pending/approved batches and unanswered enquiries; current application status and latest batches. |
| Products | Search/pagination, registration, full product details, sizes, country, ingredients and quantities, allergens, chemicals and reference pictures. Edit/delete drafts; records with batches are locked. |
| QR batches | Search/filter/pagination, generated QR codes or server-decoded QR image imports, manufacture/expiry dates, approval feedback and confirmation before recall/reactivation. |
| QR codes | Paginated exact code values, QR previews, PNG download, CSV export for the current page and confirmation before blocking/unblocking. |
| Customer inbox | Own-company enquiries only, unanswered/replied filters, paginated search and reply notifications to the customer. |
| Analytics | Own-product totals, 7/30/90-day activity, verdicts, approximate check areas, most-checked products, suspicious activity, batch decisions and CSV export. |
| Company & account | Application documents, correction/resubmission, contact profile and password change. Existing wallet tools are accessible here. |

## NAFDAC workspace

| Screen | Connected behaviour |
| --- | --- |
| First sign-in | Initial password must be replaced with a different password of at least 12 characters. Backend denies business endpoints until this completes. |
| Overview | Database counts for pending companies, pending QR batches, unresolved reports and flagged scans; oldest pending company applications. |
| Company applications | Search/filter/pagination, company/contact details and clickable supporting pictures. Approve/reject with confirmation; rejection requires a reason. Approved companies can receive official batch numbers. |
| QR batch reviews | Product details, reference pictures, batch dates and QR inspection. Confirm approval/rejection for the whole batch; manufacturer is notified. |
| Product reports | Search/filter/pagination, evidence/photo viewer, consented map location, reviewer assignment, private findings and status history. Reporter receives status updates, not private notes. |
| Scan activity | Search/filter/pagination of real verification records with verdict, reason, product, batch and consented location details. |
| Analytics | Recorded scan and report activity, verdicts, approximate check areas, most-checked products, suspicious activity, batch decisions and CSV export. |
| Officer profile | Contact details and password change. Changing a password revokes other signed-in sessions. |

Notifications and refresh are available in both workspaces. Duplicate review screens were consolidated into the company and batch registers; each starts with the relevant pending filter for NAFDAC.

## Test the full journey

1. Sign in as the manufacturer. In **Company & account**, check the company information and upload supporting registration pictures. Submit the application.
2. In a separate browser sign in as NAFDAC, complete required password setup, then open **Company applications → Review application**. Inspect the pictures and approve the company. Alternatively reject with a reason, correct/resubmit as manufacturer, then approve.
3. Refresh the manufacturer workspace. Register a product with accurate regulatory information, size, ingredients and reference pictures. Check it in Products; edit/delete are available before batch creation.
4. Create a QR batch using that product. Generate new values or upload existing PNG/JPEG/WebP QR images. The batch starts pending. Pending QR values cannot verify as genuine.
5. As NAFDAC open **QR batch reviews**, inspect product details, dates and QR values, then confirm approval or reject with a reason. Refresh as manufacturer and confirm the decision and notification arrive.
6. Existing manufacturer activation/payment requirements still apply. Payment behaviour was not changed and no balance was seeded. Approval alone does not bypass an unpaid fee, recall, blocked code or expiry. Integration tests exercise activation using isolated test-database wallet funds; external money movement was not tested here.
7. With an eligible code, a registered mobile buyer can verify for free, send an enquiry and submit a report with a picture. The manufacturer replies from Customer inbox. NAFDAC receives the report in Product reports, assigns it and saves investigation updates; the buyer receives status/reply notifications.
8. Check Analytics in each role. Manufacturer data is restricted to its products; NAFDAC has oversight access. Confirm the page refresh retrieves new submissions.

## Verification and limits

- 27 backend integration/seed tests and 2 frontend tests pass, including company evidence, rejection/resubmission, product management, imported/generated QR approval, reports/photos, messages, first-login passwords, role restrictions, 52-record pagination and cross-company privacy.
- Both TypeScript checks, backend compilation and web export pass.
- Both actual local review accounts were signed in with browser-cookie request injection, their roles checked, and temporary sessions signed out. NAFDAC's required password setup was verified without consuming its initial password; the user can perform that step.
- Visual browser/device acceptance remains for the user. No app was opened for visual review.
- Payment provider changes, SMS signup, paid personalised alerts and label comparison remain outside this update.
