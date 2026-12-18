# RADAR

**Reporting, Activity, Documentation, Analytics & Results**

RADAR is a multi-period marketing workspace. It uses Google Sheets for operational records and Supabase Auth for sign-in and user identity. The workspace includes the dashboard, periods, schools and their period-specific tiers, Rute Sowan, Pengajuan Presentasi, Kalender Marketing, Calon Siswa, Follow-up, Siswa Terdaftar, Pembayaran, and Log Aktivitas.

## Run locally

1. Use Node.js 22.12 or newer.
2. Open `.env.local` (use `.env.example` as the template for a new installation). Set `GOOGLE_SPREADSHEET_ID` to the RADAR spreadsheet ID, `VITE_SUPABASE_URL` to the project URL, and `VITE_SUPABASE_ANON_KEY` to its publishable or anon key.
3. Keep the provided Google service-account JSON in the project root. RADAR discovers a valid service-account JSON for local development. The key file is ignored by Git and is read only by the server.
4. In Supabase **Authentication → Users**, select or create your email/password account. Copy its **User UID** to `RADAR_OWNER_USER_ID` in `.env.local`. Only this account has access to the dashboard.
5. Run `npm install`, then `npm run dev`.

The frontend is available at `http://127.0.0.1:5173`; its API runs on `http://127.0.0.1:3001`.

## Security and data

- The service account key and private key stay on the server. Never use a `VITE_` variable for Google credentials.
- The service account must have Editor access to the RADAR spreadsheet to use the write endpoints.
- The server verifies each operational request with Supabase and matches the authenticated user ID to `RADAR_OWNER_USER_ID`. The owner can manage schools and periods. The `Pengguna` worksheet can stay empty.
- School tiers are read from `Segmentasi Sekolah` for the selected `id_periode`; the legacy `TIER` value in `Sekolah` is not authoritative.
- School, period, visit, and presentation changes are logged in `Log Aktivitas`. Period locks are checked in the backend.
- Google Sheets does not enforce unique IDs or transactional constraints. RADAR rechecks IDs and references before writing and records an idempotency key in the audit log. Strict multi-instance concurrency requires a transactional database.

## Commands

- `npm run dev` — start the API and Vite development server.
- `npm run build` — create the production frontend in `dist/`.
- `npm start` — start the API and serve a built frontend locally.
- `npm test` — run the project verification suite.
- `npm run test:browser` — run desktop and mobile admission flows against an isolated local fixture. Install a Chromium-based browser first and set `BROWSER_EXECUTABLE_PATH` if Edge or Chrome is not in a standard location.
- `npm run test:browser:fixture` — start the local-only fixture at `http://127.0.0.1:4175` for manual inspection. It uses synthetic data and has no connection to Google Sheets or Supabase.

See [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md) for the verified spreadsheet mapping, setup steps, API routes, Vercel configuration, QA results, and remaining setup requirements.
