# Verysure

React Native mobile app for consumers, retailers and wholesalers, plus a responsive web dashboard for manufacturers, certifying bodies and administrators. Both use the connected Fastify backend with PostgreSQL and Prisma. QR verification is free; manufacturers pay ₦1,000 to activate each new NAFDAC-approved QR batch. Every QR batch requires approval by the manufacturer’s assigned agency. Paystack hosted checkout supports verified wallet top-ups. Resend supports email OTPs on Render Free; sender credentials are required. Local development can still use explicit demo providers.

```text
VerySure/
  frontend/             Expo native app + platform-specific desktop web dashboard
  backend/
    src/                Authenticated API and services
    prisma/             PostgreSQL schema, migrations and development seed
    scripts/            Test migrations and administrator provisioning
    tests/              Integration tests using a separate PostgreSQL database
    .env                Local configuration and generated secrets (ignored)
  scripts/              Windows local database start/stop helpers
  docs/                 API and implementation notes
```

Mobile application code and assets live in `frontend`; API code, Prisma migrations and server tests live in `backend`. The root `node_modules` directory is shared by the npm workspaces. Generated Prisma files and build output are generated dependencies, rather than additional copies of the app. The backend production build includes only server source; tests and setup scripts stay outside that output.

See [the current local review guide](docs/LOCAL-REVIEW.md) for the new mobile/web split, test workflow and port 4100 review setup.

## Run on this Windows computer

Use PowerShell. Node.js 24 and PostgreSQL 17 are installed here. The setup helper manages a dedicated cluster on **127.0.0.1:55432** inside `backend/.local`; it leaves the existing PostgreSQL service on port 5432 alone.

First-time installation or setup:

```powershell
cd C:\Users\HP\Desktop\VerySure
npm install
.\scripts\setup-local-db.ps1
npm run db:generate
npm run db:migrate
npm run db:seed
```

The database and seed were configured during implementation. After a restart, run the database helper again, then use two terminals:

**Terminal 1 — backend**

```powershell
cd C:\Users\HP\Desktop\VerySure
npm run dev:backend
```

API health: http://localhost:4000/health

**Terminal 2 — Android app**

Start your Android emulator from Android Studio's Device Manager and wait for its home screen. Then:

```powershell
cd C:\Users\HP\Desktop\VerySure
npm run android
```

The root commands forward to `frontend`, so you do not need to change into that folder. If the emulator still quits during startup, fix its boot in Android Studio first; the API does not require an emulator to run.

For the partner web dashboard, use `npm run web`. If automatic browser launch fails, use `npm start`, then open the displayed localhost address manually. If an old Metro instance is running, stop it in its terminal or select another port.

## API address for each device

The app chooses these development defaults:

| Client                   | Backend address                                                   |
| ------------------------ | ----------------------------------------------------------------- |
| Browser or iOS simulator | `http://localhost:4000`                                           |
| Android Studio emulator  | `http://10.0.2.2:4000`                                            |
| Physical phone           | Set `EXPO_PUBLIC_API_URL` to this computer's LAN IP and port 4000 |

To override, copy `frontend/.env.example` to `frontend/.env` and set `EXPO_PUBLIC_API_URL`. Restart Metro after changing it. A phone must share the network with this computer, and the API must be reachable through the firewall. Production builds require an HTTPS API URL.

## Log in and explore

The normal local seed creates **one Admin only**, by default `admin.test@verysure.ng` (ID `910006`). For a new database, configure `SEED_ADMIN_PASSWORD` or `SEED_PASSWORD` in `backend/.env` with at least 12 characters. Rerunning the seed preserves an existing Admin and its password. No other users, products, QR codes, reports, wallet credits or adverts are seeded.

Open `http://localhost:8081/admin`. The current local review account and preserved-password instructions are in the private `backend/.local/REVIEW-LOGINS.md` file.

Create NAFDAC officers through **NAFDAC team → Add officer**; account IDs are assigned by the server. Businesses register themselves on the website and NAFDAC reviews their applications. Consumers, retailers and wholesalers register in the mobile app. There is no public privileged-role switching.

Automated integration fixtures are isolated under `backend/tests/fixtures` and refuse every database except local `verysure_test`. They cannot populate the review database through `db:seed`.

Standard QR verification is free and new wallets start empty. Manufacturer batch activation behaviour is unchanged. See [the Admin review guide](docs/ADMIN-REVIEW.md) for the clean setup and full walkthrough.

With `PAYMENT_PROVIDER=demo` and `ALLOW_DEMO_PAYMENTS=true`, create a payment and choose **Simulate successful payment**. It credits a development wallet once; no real money moves. Production startup rejects demo providers.

## Validate

```powershell
npm run typecheck
npm test
npm run build:backend
npm run build:web
cd frontend
npx expo export --platform all
```

Backend tests migrate and reset only the dedicated `verysure_test` database. They reject any test URL with a different database name. Do not point it at valuable data. Device camera, GPS, permission handling, signing and store distribution still require physical-device testing.

## Stop

Press **Ctrl+C** in each server terminal. To stop only the dedicated Verysure PostgreSQL cluster:

```powershell
.\scripts\stop-local-db.ps1
```

## Other environments and deployment

For this project's Render + Neon test deployment and Expo APK build, follow
[the deployment guide](docs/DEPLOYMENT.md). The included `render.yaml` prepares
a backend with Resend email OTPs, Paystack payments and private photos stored in PostgreSQL.

Use `backend/.env.example` as the configuration reference. Keep actual `.env` files and `backend/.local` private. Docker Compose is supplied as an alternative to the Windows cluster helper; it requires `POSTGRES_PASSWORD` and an available Docker engine. Do not run both database options on port 55432 at the same time.

For a deployed backend, use managed PostgreSQL, run `prisma migrate deploy`, create a dedicated admin with `npm run admin:create --workspace backend`, configure HTTPS and allowed browser origins, persist private uploads, and configure real providers. See [backend API documentation](docs/API.md) and [implementation notes](docs/IMPLEMENTATION.md).

The existing EAS profiles in `frontend/eas.json` can produce signed account-owned Android/iOS builds. No APK/IPA has been submitted or deployed to an app store.
