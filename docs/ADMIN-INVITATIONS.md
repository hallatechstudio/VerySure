# Super Admin and email invitations — 2 December 2026

## Ownership and permissions

The original active administrator is now **Super Admin**. The migration selects the earliest active Admin by creation date/ID, changes only its ownership flag, and preserves its email/password/data. The local owner is `admin.test@verysure.ng`. Fresh normal seeds create one Super Admin; ordinary invited administrators never receive ownership. `role=admin` remains the shared operational permission model, with `isSuperAdmin` controlling administrator management.

Only Super Admin can invite, resend/revoke invitations for, or suspend/reactivate other administrators. Super Admin cannot suspend its own account, and owner accounts are protected from suspension through the web API. Ordinary Admins retain the existing platform operations and can invite officers for active certifying bodies, but cannot grant or modify Admin/Super Admin access. Public registration cannot create administrative roles or set the ownership flag.

## How to invite an administrator

1. Sign in at `/admin` with the existing owner credentials.
2. Choose **Administrators → Invite administrator**.
3. Enter the invitee's name and email. No password is requested or emailed.
4. Verysure sends a branded invitation email. The pending invitation appears under **Invitations**.
5. The invitee opens the link, confirms phone/address and chooses a password of at least 12 characters. Name, email and role are fixed by the invitation.
6. Acceptance creates one active Admin with an empty wallet. The invitee signs in through `/admin` using their chosen password.

## How to invite NAFDAC, SON or another body's officer

Choose **Certifying bodies → Manage officers → Invite officer**. The same email and acceptance process applies, with access fixed to the selected body. The officer uses the regular web login. No additional first-login password replacement is necessary because they already chose a private password during acceptance. Existing seeded/password-provisioned officers keep their existing password-setup flow. Manufacturer self-registration and buyer mobile registration remain separate existing flows.

## Invitation lifecycle

- Links expire after 48 hours, can be used once and contain a cryptographically random 256-bit token. Only a SHA-256 digest is stored. Raw tokens are never returned in Admin API responses or audit records.
- Tokens travel in the email URL fragment, then POST bodies for inspection/acceptance. They do not appear in backend request URL logs. The fragment is removed from the browser address after successful acceptance.
- Repeated/concurrent acceptance creates only one account. Failed email delivery creates no user and invalidates the token; the Admin can resend from the invitation list.
- Resend rotates the token and resets the 48-hour window. Older links stop working. A delivery still in progress is protected against overlapping resends; an interrupted send can be retried after one minute.
- Revoke immediately invalidates an unaccepted invitation. Accepted invitations cannot be resent or revoked; manage the created account from Users/Administrators.
- An invitation does not convert an existing user into an Admin or reactivate an existing account. Existing emails are rejected. Suspended inviters and inactive certifying bodies cannot activate pending invitations.
- Create, resend, revoke, accept and account-status actions are audited without passwords or raw invitation links.

## Email configuration

The supplied Gmail SMTP account is configured in the ignored local `backend/.env` with `EMAIL_PROVIDER=smtp`, `SMTP_PORT=465` and a Verysure sender name. Nodemailer uses TLS automatically for port 465; a separate SMTP_SECURE variable is not needed. Connection and authentication were verified without sending an email. Do not commit credentials or put them in frontend variables.

`EMAIL_PROVIDER` supports smtp, resend or disabled. The sender requires the existing SMTP variables, or `RESEND_API_KEY` plus `OTP_FROM` for Resend. Invitation delivery is independent of `OTP_PROVIDER`: existing demo OTP settings remain unchanged, while live OTP emails use the new branded template when enabled.

`WEB_APP_URL=http://localhost:8081` currently controls invitation links. Before inviting users who are outside this computer, set it to the actual reachable/hosted **web dashboard** URL and allow that dashboard origin in CORS. Production requires HTTPS. This is distinct from `PUBLIC_API_URL`, which points to the backend. A static web host must route `/accept-invite` to its application entry page.

Render Free blocks outbound SMTP ports 25, 465 and 587. Gmail SMTP is therefore suitable for the local setup and a host permitting those ports; use the supported HTTPS Resend integration or a paid Render instance for that deployment. Source: https://render.com/docs/free.

## Design and validation

Invitation and verification-code emails share off-white backgrounds, red accents, a clear action/code, expiry/security guidance and plain-text alternatives. Names/organisation text are escaped before being rendered into HTML. SMTP requires TLS; provider details and credentials are not exposed through API failures.

Static, nonfunctional sample emails are available under ignored `backend/.local/email-previews/` as `admin-invitation.html`, `son-invitation.html` and `verification-code.html`. No live token or password appears in them.

Migration `20261202010000_admin_invitations` was applied locally. Release requires client generation and migration deployment before starting the updated backend. Automated tests cover ownership restrictions, duplicate/concurrent acceptance, role tampering, expiry/resend/revocation, delivery failures and recovery, officer scope, protected owner access and HTML escaping. No user-facing email was sent during automated tests, and no application/browser/emulator was launched.
