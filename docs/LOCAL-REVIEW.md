# Verysure local review

Updated 28 November 2026. See [MOBILE-REVIEW.md](MOBILE-REVIEW.md) for Consumer/Retailer testing. See [PARTNER-REVIEW.md](PARTNER-REVIEW.md) for the manufacturer and NAFDAC review walkthrough and [ADMIN-REVIEW.md](ADMIN-REVIEW.md) for Admin.

The local review database contains one Admin, one manufacturer, one NAFDAC officer, one Consumer and one Retailer. Mobile credentials are in the private backend/.local/MOBILE-REVIEW-LOGINS.md file. Partner credentials are recorded in the private backend/.local/PARTNER-REVIEW-LOGINS.md guide. The existing NAFDAC account was reused. The company starts pending with no sample products, batches or funded wallet. The normal db:seed still provisions only one administrator; partner review setup is a separate, explicit local operation. Automated fixtures are isolated to local verysure_test.

## Start locally when ready

From the repository root, use two PowerShell terminals.

```powershell
# Terminal 1
.\scripts\setup-local-db.ps1
$env:PORT='4000'
$env:PUBLIC_API_URL='http://localhost:4000'
npm run dev:backend
```

```powershell
# Terminal 2
$env:EXPO_PUBLIC_API_URL='http://localhost:4000'
npm run web -- --port 8081
```

Open http://localhost:8081 and choose Sign in for manufacturer or NAFDAC. Open http://localhost:8081/admin for Admin. Use separate browsers or a private window to test roles simultaneously. Consumers, retailers and wholesalers register in the mobile app.

For an Android emulator, use a separate Metro terminal with EXPO_PUBLIC_API_URL=http://10.0.2.2:4000 and npm run android -- --port 8082.

Keep the local web frontend and backend on localhost. Pointing the localhost dashboard at Render prevents the strict same-site session cookie from working across those sites. No hosted release has been performed. Payments are unchanged.
