# Verysure

A product verification platform with a React Native mobile app, web dashboards, and a shared PostgreSQL backend.

- **Mobile:** Consumers, retailers, and wholesalers/distributors.
- **Web:** Manufacturers, certifying bodies, and administrators.
- **Stack:** Expo, React Native, Fastify, PostgreSQL, and Prisma.

## Setup

With Node.js 24 and PostgreSQL 17 installed, run these commands from the project root in PowerShell:

```powershell
npm install
.\scripts\setup-local-db.ps1
npm run db:generate
npm run db:migrate
npm run db:seed
```

Use `backend/.env.example` and `frontend/.env.example` as configuration references. Keep actual `.env` files private.

## Run

Use a separate terminal for each:

| Application | Command |
| --- | --- |
| Backend | `npm run dev:backend` |
| Web dashboard | `npm run web -- --port 8081` |
| Android app | `npm run android -- --port 8082` |

Start an Android emulator before running the Android command. For a physical phone, set `EXPO_PUBLIC_API_URL` to a backend address the phone can reach.

More details: [API](docs/API.md) · [Deployment](docs/DEPLOYMENT.md).
