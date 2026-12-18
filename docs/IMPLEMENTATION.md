# RADAR implementation notes

## Project structure and reference

RADAR uses React and Vite for the frontend and an Express API for server-side access checks and Google Sheets. The UI imports the supplied `src/assets/css/theme.css`, then applies the RADAR palette (`#06509B`) and responsive styles in `src/styles.css`. The visual approach follows SIDUPER's sidebar, period selector, summary cards, form, and table patterns. SIDUPER source and operational data were not changed or copied.

Google Sheets access uses `google-auth-library` on the server. Vercel runs the same Express app through `api/index.mjs`; `vercel.json` routes the API and frontend separately.

## Spreadsheet inspection

The supplied service-account JSON was parsed locally without printing its private key. A Google Sheets API read-only request verified the spreadsheet metadata and read the worksheet contents. No spreadsheet values were changed. No matching `MRKTNG_DUPER` CSV or CSV export was present in `D:\dashboard-radar`, so this mapping uses the live spreadsheet.

Workbook: `MRKTNG_DUPER`  
Spreadsheet ID: configured through `GOOGLE_SPREADSHEET_ID`.  
Worksheet count: 19

### Header updates on 17 December 2026

RADAR resolves headers separately for each operational worksheet, ignoring capitalization and treating spaces and underscores alike. A header such as `ID Periode` maps to `id_periode`. The adapter uses the column positions from the current sheet when writing. Duplicate matches and missing required fields produce an error identifying the worksheet and field.

| Worksheet | Current heading | Internal field |
|---|---|---|
| Pengajuan Presentasi | NAMA SEKOLAH | `nama_sekolah_sumber` |
| Pengajuan Presentasi | PENGAJUAN AWAL | `pengajuan_jadwal` |
| Rute Sowan | ASAL SEKOLAH | `nama_sekolah_sumber` |
| Rute Sowan | TIER | `tier_sumber` |

The `Sekolah` worksheet now places `DAERAH` before `TIER`. Operational tiers still come from `Segmentasi Sekolah`. A live read after these changes returned 73 schools, 73 presentation records, and 48 visits for the active 2026/2027 workspace. The renamed headings in `Casis`, `Siswa`, and `Pembayaran` are outside the six sheets used by the current application.

### Original workbook inspection

| Worksheet | Original row-1 layout / column names | Inspection notes |
|---|---|---|
| Panduan | `RADAR  \|  Panduan database jangka panjang V2` | Guide text, not a record table. |
| Ringkasan | `RADAR  \|  Ringkasan operasional` | Summary layout; 20 formula cells detected. |
| Periode | `id_periode`, `nama_periode`, `tanggal_mulai`, `tanggal_selesai`, `status`, `dikunci`, `keterangan`, `created_at`, `updated_at` | One active, unlocked period: 2026/2027. The ID is unique. Dropdowns allow status `Belum Aktif`, `Aktif`, `Ditutup`; lock `Ya` or `Tidak`. Dates use `dd/mm/yyyy`. |
| Sekolah | `ID SEKOLAH`, `NAMA SEKOLAH`, `TIER`, `DAERAH`, `GURU BK/BKK`, `JABATAN`, `WHATSAPP`, `KETERANGAN`, `created_at`, `updated_at` | 70 school records; all IDs unique. `TIER` is retained as legacy data and is not the operational tier source. The Tier dropdown contains `Tier 1`, `Tier 2`, `Tier 3`; timestamps use `dd/mm/yyyy hh:mm`. |
| Segmentasi Sekolah | `id_segmentasi`, `id_sekolah`, `id_periode`, `tier`, `target_siswa`, `evaluasi`, `keterangan`, `created_at`, `updated_at` | 70 records; IDs and school-period pairs are unique. All school and period references resolve. The Tier dropdown contains `Tier 1`, `Tier 2`, `Tier 3`; an empty cell represents undetermined. |
| Pengajuan Presentasi | `id_presentasi`, `id_sekolah`, `id_periode`, `nama_sekolah_sumber`, `pengajuan_jadwal`, `status_pengajuan`, `fix_jadwal`, `jadwal_asli`, `sistem_presentasi`, `status_presentasi`, `tanggal_realisasi`, `jumlah_peserta`, `jumlah_kontak`, `keterangan`, `created_at`, `updated_at` | 51 records; school and period references resolve. Dropdowns include request status `Not Started`, `On Progress`, `Allowed`, `Rejected`, `Cancelled`; presentation status `Not Started`, `Scheduled`, `Done`, `Cancelled`; meeting type `Kelas`, `Aula`, `Online`, `Edufair`, `Lainnya`. Dates use `dd/mm/yyyy` and `dd/mm/yyyy hh:mm`. |
| Rute Sowan | `id_sowan`, `id_sekolah`, `id_periode`, `nama_sekolah_sumber`, `tier_sumber`, `tanggal`, `tanggal_asli`, `status_kunjungan`, `tindak_lanjut`, `tanggal_followup`, `keterangan`, `created_at`, `updated_at` | 48 records; 47 have a school ID and all non-empty references resolve. Status values: `Planned`, `Done`, `Rescheduled`, `Cancelled`; dates use `dd/mm/yyyy` and `dd/mm/yyyy hh:mm`. |
| Casis | `id_casis`, `id_sekolah`, `id_presentasi`, `id_periode`, `nama`, `no_handphone`, `gelombang`, `status`, `keterangan`, `tanggal_masuk`, `tanggal_followup`, `created_at`, `updated_at` | Header present; no non-empty records. |
| Siswa | `id_siswa`, `id_casis`, `id_sekolah`, `id_periode`, `nama`, `gelombang`, `status_registrasi`, `tanggal_registrasi`, `biaya_pelatihan`, `biaya_kost`, `total_tagihan`, `total_dibayar`, `sisa_tagihan`, `status_pembayaran` | 17 records; 68 formula cells. `id_casis` and `id_sekolah` are blank in these records; payment totals are formulas and are outside current write modules. Status: `Confirmed`, `Enrolled`, `Cancelled`. Financial columns use Rupiah number formats. |
| Pembayaran | `id_pembayaran`, `id_siswa`, `tanggal`, `jenis_pembayaran`, `tahap`, `nominal`, `bukti_pembayaran`, `keterangan`, `created_at`, `updated_at`, `id_periode` | Header present; no non-empty records. Types: `Pelatihan`, `Kost`, `Lainnya`; `nominal` uses a Rupiah number format. |
| Pemberangkatan | `id_pemberangkatan`, `id_siswa`, `id_periode`, `transportasi`, `tanggal_berangkat`, `titik_pemberangkatan`, `jam_berangkat`, `jam_sampai`, `titik_penjemputan`, `gelombang`, `status`, `keterangan`, `updated_at` | Header present; no non-empty records. Status: `Planned`, `Confirmed`, `Berangkat`, `Tiba`, `Cancelled`; times use `hh:mm`. |
| Kostan | `id_kost`, `id_siswa`, `gender`, `id_pasangan_kost`, `pembayaran_tahap_2`, `biaya_kost_per_3_bulan`, `total_sumber`, `tempat`, `tanggal_masuk`, `status`, `keterangan`, `updated_at`, `id_periode` | Header present; no non-empty records. Status: `Planned`, `Confirmed`, `Ditempati`, `Selesai`, `Cancelled`; payment columns use Rupiah number formats. |
| Akomodasi | `id_pengeluaran`, `id_periode`, `tanggal`, `kategori`, `deskripsi`, `nominal`, `bukti_pembayaran`, `id_sekolah`, `id_aktivitas`, `id_fee`, `wilayah`, `keterangan`, `updated_at` | 24 records; IDs unique. Categories: `Transportasi`, `Akomodasi`, `Fee Guru`, `Konsumsi`, `Promosi`, `Lainnya`; nominal uses a Rupiah number format. |
| Fee Guru | `id_fee`, `id_siswa`, `id_sekolah`, `nama_guru`, `jumlah_fee`, `status`, `tanggal_bayar`, `id_pengeluaran`, `keterangan`, `updated_at`, `id_periode` | Header present; no non-empty records. Status: `Belum Dibayar`, `Dibayar`, `Batal`; amount uses a Rupiah number format. |
| Followup | `id_followup`, `tipe_referensi`, `id_sekolah`, `id_casis`, `tanggal`, `kanal`, `hasil`, `tindak_lanjut`, `tanggal_followup`, `status`, `pic`, `updated_at`, `id_periode` | Header present; no non-empty records. Reference type: `Sekolah`, `Casis`; channels: `WhatsApp`, `Telepon`, `Kunjungan`, `Zoom`, `Lainnya`; status: `Planned`, `Done`, `Pending`, `Cancelled`. |
| Target | `id_target`, `id_periode`, `tanggal_mulai`, `tanggal_selesai`, `indikator`, `satuan`, `target`, `realisasi`, `keterangan`, `pic`, `updated_at` | Header present; no non-empty records. |
| Aktivitas | `id_aktivitas`, `id_periode`, `tanggal`, `kategori`, `judul`, `id_sekolah`, `id_casis`, `id_presentasi`, `pic`, `prioritas`, `deadline`, `status`, `hasil`, `kendala`, `tindak_lanjut`, `dokumentasi`, `created_at`, `updated_at` | Header present; no non-empty records. Priority: `Rendah`, `Normal`, `Tinggi`, `Urgent`; status: `Planned`, `To Do`, `In Progress`, `Pending`, `On Review`, `Completed`, `Cancelled`. |
| Pengguna | `id_pengguna`, `auth_user_id`, `email`, `nama`, `role`, `divisi`, `status`, `updated_at` | Legacy worksheet, empty at inspection. The single-owner application operates independently of this worksheet. |
| Log Aktivitas | `id_log`, `timestamp`, `id_pengguna`, `id_periode`, `aksi`, `entitas`, `id_referensi`, `ringkasan_perubahan`, `request_id` | Header present; no log records. Allowed action values are `CREATE`, `UPDATE`, `DELETE`, `RESTORE`, `LOCK`, `UNLOCK`; timestamps use `dd/mm/yyyy hh:mm:ss`. RADAR writes audit rows with changes. |

The original inspection found formula-driven totals in `Siswa` and counted 25 Tier 1, 26 Tier 2, 14 Tier 3, and 5 schools without a tier. School records and segmentations agreed on those values at inspection. No duplicate school-period segmentation pairs or orphan school/period references were found in the checked modules at that time. The app stores period dates and sheet timestamps as Google Sheets serial dates to honor the existing date and date-time formatting, while displaying dates in Asia/Jakarta.

No migration, worksheet creation, deletion, or source-data edit was performed. Some operational dates are stored as numeric sheet values; the app converts Google Sheets date serials where they fall in the calendar-date range. Rupiah number formats are present on student, payment, lodging, accommodation, and teacher-fee amount fields. Dropdown values are preserved for modules scheduled in later phases.

## Owner access

The owner signs in with email and password. For each operational API request the server sends the access token to Supabase for verification and compares the returned user UUID to `RADAR_OWNER_USER_ID`. The configured owner can manage schools and periods, subject to period locks. New entries in `Log Aktivitas` store this UUID in `id_pengguna`.

Select or create the owner's email/password account in the RADAR project's **Authentication → Users** and copy its **User UID** to the server environment. To close public registration in the Supabase project itself, switch off **Allow new users to sign up**. [Supabase Auth configuration](https://supabase.com/docs/guides/auth/general-configuration)

## Environment setup

For local development, fill in the following settings in `.env.local`. The template for a new installation is `.env.example`.

- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (publishable/anon key only; safe for the browser).
- Optional `SUPABASE_URL` and `SUPABASE_ANON_KEY` aliases for server verification.
- `RADAR_OWNER_USER_ID` with the owner's Supabase Auth UUID.
- `GOOGLE_SPREADSHEET_ID` with the RADAR spreadsheet ID.
- `GOOGLE_SERVICE_ACCOUNT_FILE` if local auto-discovery should be replaced by an explicit key-file path.

For Vercel, set `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_SPREADSHEET_ID`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `RADAR_OWNER_USER_ID` in the server environment. Configure the two `VITE_SUPABASE_*` values at build time. Paste the Google private key with literal `\n` line breaks.

The Google key was used with a read-only scope for the live inspection. A write request against the production sheet was deliberately not made. The service-account read access is verified; its Editor capability still needs confirmation before CRUD is used. If writes return a permissions error, share the spreadsheet with that Service Account as Editor.

## Implemented API

- `GET /api/health` — non-secret setup readiness.
- `GET /api/auth/me` — verifies the session and returns the owner's profile.
- `GET /api/bootstrap?periodId=…` — periods, selected-period summary, agenda, and recent activity.
- `GET /api/periods`, `POST /api/periods`, `PATCH /api/periods/:id`, `POST /api/periods/:id/actions` — period read, create, edit, activate, close, lock, and unlock.
- `GET /api/schools` — search, region/Tier filters, stable sorting, and pagination (`all=true` for filtered CSV export).
- `POST /api/schools`, `PATCH /api/schools/:id` — school master and selected-period segmentation writes in a batched request with an audit row.
- `GET /api/visits`, `GET /api/presentations` — activities for `periodId`, filterable by school `search`, `status`, and the inclusive `from`/`to` date range. Presentations also accept `presentationStatus`. Their date filter uses the final date when available and the initial request date otherwise.
- `POST /api/visits`, `POST /api/presentations`, and `PATCH /api/visits/:id` or `PATCH /api/presentations/:id` — activity creation and edits. Send an `Idempotency-Key` header for retriable writes and `expectedUpdatedAt` for edits. Changes are batched with the audit row. Existing visits with an unlinked school display the recorded name and can be edited or linked.
- `GET /api/calendar?periodId=…&month=YYYY-MM` — Jakarta calendar dates and activity details for the selected month. A presentation appears on its final date, or on its initial request date as tentative. Free-text schedules without a definite date are visible in the presentation list.
- `GET /api/logs?periodId=…` — paginated audit log for the selected period. Omitting the period returns the full log.

### Admissions and payments

Each of `/api/candidates`, `/api/followups`, `/api/students`, and `/api/payments` supports `GET` with `periodId`, search, filters, sorting, and pagination. Use `POST` to create and `PATCH /:id` to edit. Writes require an `Idempotency-Key`; edits also require the record's `expectedVersion`. All routes use the existing owner-only Supabase access check.

| Worksheet | Mapping and behavior |
|---|---|
| Casis | `id_casis`, school and presentation references, period, name, phone, wave, status, notes, entry and follow-up dates, timestamps. School and presentation are optional. |
| Followup | `id_followup`, reference type, school or candidate ID, activity date, channel, result, next action and date, status, PIC, period, updated timestamp. |
| Siswa | `id_siswa`, candidate and school references, period, name, wave, registration status/date, training and lodging costs. The four calculated columns remain controlled by Sheets. |
| Pembayaran | `id_pembayaran`, student and period IDs, date, payment type, stage, amount, proof reference, notes and timestamps. Proof is stored as text or a link in the existing cell. |

Column matching accepts spaces, underscores, and case differences. The observed `Siswa` worksheet has no timestamps, so a version fingerprint of editable fields detects stale edits. Historical missing references stay visible and are never linked by matching names. Registration can start from a candidate or directly. A candidate can only be registered once per period.

The live `Siswa` sheet uses formulas for `total_tagihan`, `total_dibayar`, `sisa_tagihan`, and `status_pembayaran`. New student rows copy each formula from an existing cell using a single Sheets batch with the new record and audit row. Existing formulas and unrelated cells are preserved. Creation stops with a clear error if a template is missing or the target contains non-formula data. Payment changes rely on the sheet formulas to recalculate. No permanent payment deletion is exposed.

Dashboard admissions totals follow the selected period. Follow-up due counts include distinct linked candidates with a pending/planned follow-up or a candidate follow-up date on or before today in Asia/Jakarta. Upcoming agenda entries use the next follow-up date, with the activity date as a fallback for planned/pending follow-ups. Unavailable calculated amounts display a dash.

Writes use fresh reference and version checks, an audit entry, and a batched Sheets request. Sheets has no conditional transaction spanning the preceding reads and write. Separate Vercel instances or direct spreadsheet edits can still race. Strict cross-instance guarantees require a transactional store or external coordination.

School deletion is intentionally not exposed because the school worksheet has references from other modules. Activity logs are append-only in the UI. Every operational write rechecks current IDs and period locks; updates use `updated_at` when available, and create/update calls include an idempotency key in the audit log.

## Deployment

`vercel.json` builds the Vite client into `dist/`, sends `/api/*` to the Express function at `api/index.mjs`, and rewrites client routes to `index.html`. Configure the environment variables above in Vercel before deployment. The local JSON file is not bundled or required for production.

Google Sheets lacks unique constraints and a database transaction boundary. RADAR performs read-before-write checks and submits related rows and the audit entry together, but simultaneous writes across separate serverless instances may still race. Move the persistence layer to PostgreSQL if strict transactional guarantees are required.

## Verification record

- Google Sheets API credential structure: valid; private key not printed.
- Live workbook metadata and seven Phase 1/2 worksheets: read successfully with a read-only scope.
- All 19 live worksheet names and headers: inspected; no RADAR CSV file was found in the project folder.
- Live sheet writes: not run, to keep production records unchanged.
- The configured Supabase project accepted the publishable key and reported email login enabled. The live Sheets read returned 70 schools, 51 presentation requests, and 48 visits in the active 2026/2027 workspace.
- All 19 automated tests passed after the header update. The sheet adapter tests cover old and renamed columns, reordered writes, extra columns, and ambiguous or missing fields. Owner-access tests use simulated Supabase identities.
- The marketing phase added tests for owner access, create and edit, idempotent replay, period isolation and locks, sparse worksheet updates, and Jakarta calendar dates. The three screens were exercised in a browser against test data. A read-only check of the live workbook found 48 sowan visits and 73 presentation requests in the active period.
- The production build succeeded. Local smoke checks confirmed that the built login page loads the configured public client and an anonymous request to `/api/auth/me` returns HTTP 401.

### Phase 4 and 5 verification

- The four admission worksheets, their headers, dropdown choices, and the student formula patterns were inspected read-only. The active period returned 0 candidates, 0 follow-ups, 17 students, and 0 payments at inspection time.
- Automated fixture tests cover creation, editing, registration, duplicate prevention, locked and cross-period data, access control, audit entries, payment recalculation, and formula-preserving batches.
- `npm run test:browser` exercises desktop and mobile routes against an isolated local fixture. It includes registration, follow-up, payment, dashboard, and locked-period flows.
- No write was made to the production spreadsheet during verification. Production writes require the service account's Editor access.
