# Admin workspace review

Updated 27 November 2026. All changes are local; no hosted deployment or APK build was performed. The later [partner review setup](PARTNER-REVIEW.md) adds one manufacturer and reuses the one NAFDAC officer created after the reset; the reset description below records the earlier starting point.

## Clean starting point

The local `localhost:55432/verysure` database was backed up to the ignored `backend/.local/backups` directory before the requested reset. It now contains one active Admin (ID `910006`, email `admin.test@verysure.ng`). The existing password was preserved and verified. Other local users, company/product/batch records, scans, reports, messages, wallet activity and sample adverts were cleared. The retained wallet has a zero balance. The reset itself has a real audit entry.

The normal `db:seed` now provisions one Admin only and preserves an existing administrator. It is local-only and does not create sample products, codes or extra accounts. Automated fixtures live under `tests/fixtures` with explicit localhost and `verysure_test` guards. The old private review setup entry point now calls the one-Admin seed too.

The reset script is `backend/scripts/reset-local-admin.ts`; it refuses hosted databases and requires the explicit `--reset-local-to-one-admin` flag. Do not include it in startup or deployment commands: rerunning it deliberately clears the local workspace again.

## Redesigned Admin screens

- **Overview:** compact totals from database counts, first-use setup checklist, company applications, unresolved cases and recent audit actions. No sample metrics, invented trends or oversized marketing panels.
- **Users:** the six supported roles, server search/status filters, table pagination, confirmation before access changes, and current-account protection.
- **Manufacturers:** searchable company register, review/account status, contact information, document pictures, product counts and return-to-review confirmation. NAFDAC retains QR approval responsibility.
- **NAFDAC team:** searchable officer directory, creation form with password visibility, automatically allocated ID, and suspend/reactivate confirmation. No officer is created until the Admin submits the form.
- **Officer password setup:** newly provisioned NAFDAC officers must replace their initial password before opening the workspace. The backend restricts these sessions to their own minimal state, password setup and logout. Officers can change their password again under Officer profile → Password and security. Other sessions are revoked after every successful password change.
- **Product reports:** paginated search/filtering, case details and photo viewer, reviewer assignment, internal notes, status updates and chronological history. Reporter status notifications are retained.
- **Verifications:** paginated real scan records, verdict filtering, product/user details and available consented location links.
- **Analytics:** database totals, selectable periods, UTC daily activity, verdict/review tables, empty states and CSV export. No financial provider logic changed.
- **Audit history:** searchable paginated records, readable action names, record details and export of the current page.
- **Adverts:** optional picture upload/replace/remove with preview; create/publish, preview, edit and hide/publish confirmation. Changes are audited and visibility is reflected in app state.
- **Wallet:** searchable, paginated account directory for all six roles, including suspended accounts and zero balances. Filter by role, account status and funded/zero balance. Summary cards total the full filtered results, not just the current page. Open a wallet for its current balance and paginated, type-filtered ledger (date, description, reference and signed amount). The Wallet page is now for viewing only; its credit controls and unused credit form have been removed. Existing ledger entries remain visible. No new schema migration is needed for wallet viewing.
- **Profile:** contact editing with immutable role/email and audited profile saves. Admin has no header notification bell. Operations → Notifications now provides category/everyone sending, sent history and an own-inbox tab; see ADMIN-COMMUNICATIONS.md.

The Admin now has its own responsive navigation, header, tables, dialogs and forms. Legacy Admin components were removed from the partner dashboard path. The public website and other role workspaces remain separate.

## Real account creation walkthrough

1. Open `/admin`, refresh the page and sign in again after the reset (old sessions were revoked).
2. Verify Users contains only the current Admin. Company, scan, report and advert lists should be empty.
3. Open **NAFDAC team → Add officer**, enter real review-account details and an initial password of at least 12 characters, and create the officer. Share the credentials securely. On first sign-in the officer enters the initial password, chooses and confirms a different password of at least 12 characters, then continues to the workspace. Admin cannot see their personal password.
4. Sign out. On the public website use **Register your business** to create a manufacturer application. Complete the configured OTP step, supply company details and upload document pictures.
5. Sign in as the new NAFDAC officer and review the application. Approval unlocks product management; rejection permits correction and resubmission.
6. As the approved business, create a product and QR batch. As NAFDAC, review the batch. Existing manufacturer activation requirements still apply; payment work was deliberately left unchanged.
7. Register a buyer in the mobile app and scan the QR code. Submit a report with evidence, inspect it in Admin, assign a reviewer and change its status. Confirm the buyer receives the update while internal notes remain private.
8. Check analytics and audit history. Publish an advert and verify it appears for the buyer; hide it and confirm it disappears.

Local demo OTP is still configured for testing. SMS, Moniepoint integration and paid customer extras remain separate work. No new payment bypass was added.

## Verification

- 27 backend tests and 2 frontend tests passed, including one-Admin seeding, officer password setup, partner pagination/ownership and the browser-cookie Admin operational workflow.
- Both frontend/backend typechecks and the web export passed.
- The retained local Admin login was verified through request injection; overview and operational lists returned the expected one-account/zero-data results.
- No browser, emulator or application server was launched for visual review. Browser/device acceptance testing remains for the user.
- Existing user-started services were left alone. No hosted database was reset.

## Certifying bodies update — 2 December 2026

The NAFDAC team tab is now **Certifying bodies**. Admin can view NAFDAC and SON, add other bodies, edit names/status, and manage each body’s officer accounts. Body-scoped reviews, reports, documents and analytics are covered in CERTIFYING-BODIES.md. The new local SON account requires a password change on first login; other accounts were preserved. All 33 automated tests passed, with frontend/backend type checks and builds verified.

## Super Admin and email invitations — 2 December 2026

The original owner is now Super Admin. Administrators → Invite administrator sends a branded, single-use 48-hour email invitation. Certifying bodies → Manage officers → Invite officer uses the same process for NAFDAC, SON and other active bodies. Invitees choose their own passwords; no password is emailed. Invitations supports history, resend and revoke, with failed delivery visible for recovery. Ordinary Admins cannot grant/manage Admin ownership or suspend Super Admin. Existing owner credentials are unchanged. See ADMIN-INVITATIONS.md for configuration and deployment limits.
