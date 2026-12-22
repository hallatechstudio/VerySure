# Certifying bodies — local review, 2 December 2026

SON and NAFDAC now have separate web workspaces. Both use the shared certifying-officer permission model (`monitor` internally), with the body's code stored in `organization`. The interface displays the actual body, such as SON, on officer workspaces and user/wallet rows. Body membership is assigned by Admin and cannot be selected through public officer registration.

## Admin flow

1. Open `/admin`, sign in, then choose **Certifying bodies**.
2. NAFDAC and SON are listed with their full names, status, officer count and manufacturer count.
3. **Add certifying body** creates another organisation with a unique, permanent short code and full name. No source-code changes are required for its workspace.
4. **Manage officers** opens that body's officer directory. Choose **Invite officer** and enter their name/email. They receive a single-use email link and choose their own password/contact details during acceptance. Existing seeded officers retain their initial-password setup flow. Existing accounts can be suspended/reactivated. See ADMIN-INVITATIONS.md.
5. **Edit** changes the body's name or active status. Deactivation revokes officer sessions, blocks officer sign-in and new registrations for that body, and pauses new manufacturer product/batch creation. Records and existing approval decisions are retained. Reactivate to resume. Codes cannot be renamed or deleted through this interface.

## Manufacturer and officer flow

Manufacturers choose one active certifying body at web registration. Existing manufacturers retain their current body; this change does not silently reassign companies. Company applications and product registration submissions notify officers of that body. Officers verify company evidence and each product registration once. New batches of verified products require no separate approval. Batch records remain available for read-only oversight. Officers cannot review another body's manufacturers, list their private products/batches, inspect their registration documents, or read/update their reports. Admin retains oversight across bodies. Payments and pricing have not changed.

Reports containing a registered QR value are routed to that batch's body, including SON. Reports with unknown/blank codes continue to NAFDAC and Admin for triage. Notifications go to the reporter, matching-body officers and Admin. Case assignments must be an active matching-body officer or Admin. Private case history and picture-link renewal follow the same scope. Analytics and scan lists are filtered to the officer's body's products; unknown scans with no registered product remain visible to Admin rather than being attributed to SON or another body.

Broadcasts to the **Certifying body** role category include active officers belonging to active registered bodies. Public body listings expose only active body codes and names. No officer credentials are returned by those listings.

## Local login

The dedicated helper `backend/scripts/setup-son-review.ts` creates one local SON review officer, preserves an existing matching account and never resets other users. Its private login note is in ignored `backend/.local/SON-REVIEW-LOGIN.md`. Use the regular web login at `http://localhost:8081`, not the Admin-only `/admin` login. First sign-in requires a new password of at least 12 characters.

## Migration and verification

Migration `20261202000000_certifying_bodies` adds the body registry, registers NAFDAC and SON, and adds report routing. Existing reports are backfilled using exact known QR values; unmatched reports remain NAFDAC. Applied locally only. A release must generate the Prisma client and apply this migration before starting the updated backend.

Automated coverage includes custom-body creation, duplicate-code rejection, SON public manufacturer registration, initial-password setup, company approval and one-time product registration verification, cross-body access denial, registration-document and report-photo privacy, report updates, analytics scope, and deactivation/session revocation. No application, browser or emulator was launched for this work.
