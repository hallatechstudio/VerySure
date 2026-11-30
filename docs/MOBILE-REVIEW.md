# Consumer and retailer mobile review

Updated 28 November 2026. Local changes only; no application, emulator, hosted deployment or APK build was launched.

## Accounts and startup

One Consumer and one Retailer account were added alongside the existing Admin, NAFDAC and Manufacturer. Credentials are in ignored backend/.local/MOBILE-REVIEW-LOGINS.md. Both wallets start at zero. No sample products, scans or reports were added to the main database. Normal db:seed still provisions only Admin; the explicit scripts/setup-mobile-review.ts operation is local-only and preserves existing accounts.

Terminal 1, repository root:

```powershell
.\scripts\setup-local-db.ps1
$env:PORT='4000'
$env:PUBLIC_API_URL='http://localhost:4000'
npm run dev:backend
```

Terminal 2, Android emulator:

```powershell
cd C:\Users\HP\Desktop\VerySure\frontend
$env:EXPO_PUBLIC_API_URL='http://10.0.2.2:4000'
npm run android -- --port 8082
```

Terminal 3, web dashboards:

```powershell
cd C:\Users\HP\Desktop\VerySure\frontend
$env:EXPO_PUBLIC_API_URL='http://localhost:4000'
npm run web -- --port 8081
```

For a physical phone use the computer's reachable LAN IP instead of 10.0.2.2; both API and Metro must be reachable. Camera testing needs a real or usable emulator camera; manual QR entry is available.

The old APK contains the old frontend. Test the current development bundle, or build a new APK when release is authorised. A hosted APK also needs these backend changes deployed. Nothing was deployed during this work.

## Connected features

| Feature | Consumer | Retailer |
| --- | --- | --- |
| Account | Configured OTP signup, native-token login/logout, profile and password change. | Same, with business identity and address. |
| Verification | Camera QR capture or manual entry, product/batch details, reference pictures and free server checks. | Same, presented as checking supplied stock. |
| Home/history | Recent checks, database search, verdict filters and older-page loading. | Business header and all-time server totals for checked, genuine and review-needed stock. |
| Reports | Optional picture and consented GPS, clear validation, submission reference and own status history. | Same, with supplier/delivery prompts. |
| Messages | Contact the manufacturer from a result, or search approved companies; see replies in own inbox. | Same, for stock, packaging and authenticity enquiries. |
| Notifications | Own paginated updates, mark one/all read, pull-to-refresh and app-resume refresh. | Same. |

## Cross-role acceptance flow

1. In the web dashboards, approve the manufacturer company, register a product, submit a generated/imported QR batch and approve the batch as NAFDAC. Existing manufacturer activation requirements still apply; payment behaviour was not changed and no wallet funds were seeded. Buyer scans remain free.
2. Sign in as Consumer on mobile. Scan or manually enter the full QR value. Confirm product details, pictures and history. Unknown does not establish that a product is counterfeit. Pending/unpaid codes cannot verify as Genuine.
3. Choose Contact manufacturer from the result. The company, product and QR are prefilled. Send a question, reply from the manufacturer's web inbox, and refresh mobile to see the reply and notification.
4. Submit a report with a product name, description of at least ten characters, and optional picture. Open its evidence in NAFDAC/Admin, assign a reviewer and change status. The buyer receives status updates; internal notes and reviewer IDs stay private. A concern can be reported even for a matching QR, since a scan cannot establish the bottle's physical condition.
5. Retry an unchanged report or message after a network failure while the form remains open. The request key is reused and the server returns the same record. Changed content under the same key is rejected.
6. Sign out and repeat as Retailer. Confirm the business header, stock history/totals and supplier-related report wording. Consumer records must not appear under Retailer.
7. Enable optional location sharing and grant device permission. New scans/reports include GPS only when available and consented. Denial must not block other work. Turning it off excludes location from subsequent requests.
8. Load older history, reports, messages and notifications. History search/filtering runs against all records, including those older than the snapshot. Expired batches, future manufacture dates and inactive manufacturer accounts cannot return a new Genuine result. Expiry is evaluated at the end of the UTC expiry date.

## Validation limits

All 28 backend tests and 2 frontend tests passed. Automated native-token journeys cover signup/relogin, free zero-balance scans, long QR values, evidence upload, duplicate submission retries, investigation, replies, privacy and 106-record history pagination. Main review logins were checked separately without inventing activity. Both TypeScript checks, backend compilation, web export and Android/Hermes export passed. PostgreSQL was temporarily started for verification and then stopped again.

Device acceptance remains: camera/gallery permissions, actual capture, SecureStore persistence and visual layout were not exercised on a running phone/emulator. Live SMS, Moniepoint funding and optional paid customer extras remain separate work. Signup uses the configured OTP provider.
