# Backend and database

The backend in `backend/` is a Node.js REST API (Express) with a SQLite database. It answers the API of SRS 8.2 under `/api/v1`, which the frontend in `frontend/` calls over HTTP. The two are separate applications: they run as two servers and share no code at run time.

## 1. Running it

```bash
cd backend
npm install          # once
npm start            # http://localhost:3000/api/v1
```

- **First start:** the database file `backend/data/hms.sqlite` is created and filled with the test data (section 5).
- **Later starts:** the data is kept between restarts.
- **Reset:** `npm run db:reset` deletes all data and loads the test data again. It works while the server is running. Dates in the test data are relative to today, so a reset also brings them up to date.
- **Auto-restart while editing:** `npm run dev`.
- **Tests:** `npm test` runs 20 API tests on an in-memory database (section 7).

### Settings (environment variables)

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Port of the API. If you change it, put the new address in the `hms-api-origin` meta tag of `frontend/index.html`. |
| `DB_FILE` | `backend/data/hms.sqlite` | SQLite database file. |
| `JWT_SECRET` | a development secret (the server warns) | Key that signs the access tokens. Set your own outside local development. Required when `NODE_ENV=production`: the server will not start without it. |
| `NODE_ENV` | (unset) | Set to `production` when deployed. |
| `CORS_ORIGIN` | `*` | Browser origins allowed to call the API, comma-separated, for example `https://hms.onrender.com,http://localhost:8080`. Set it to the frontend's address when deployed. |
| `BCRYPT_ROUNDS` | `10` | bcrypt cost factor. |

## 2. Files

| File | Purpose |
| --- | --- |
| `package.json` | Scripts (`start`, `dev`, `db:reset`, `test`) and dependencies: `express`, `better-sqlite3`, `bcryptjs`, `jsonwebtoken`, `cors`. |
| `src/server.js` | Entry point. Opens the database, loads the test data when the database is empty, starts the HTTP server. |
| `src/app.js` | Express app. CORS and JSON body parsing; for each route: auth guard (JWT → active user, else 401), role guard (403), handler. Every write runs in one SQLite transaction, so a failed request leaves no partial changes. Errors become `{ detail, code, fields }`. |
| `src/config.js` | Port, database file, CORS, JWT secret, bcrypt cost, and the SRS values (token lifetime, slot length, page size, time zone, cancellation and edit windows). |
| `src/db/schema.sql` | The ten tables, their constraints and indexes (section 3). Applied on every start with `IF NOT EXISTS`. |
| `src/db/database.js` | Opens SQLite with foreign keys on, caches prepared statements, and provides `get`, `insert`, `update` and `remove`. These fill the audit columns and turn constraint errors into API errors (UNIQUE → 409, for example `slot_taken`; foreign key → 400). |
| `src/db/seed.js` | The test data of SRS 7.5 (section 5). |
| `src/db/reset.js` | `npm run db:reset`: drops the tables, creates them again and loads the test data. |
| `src/lib/security.js` | bcrypt password hashing (NFR-3), JWT signing and checking (FR-1.1, C-2). |
| `src/lib/serializers.js` | SQL joins and response shapes for users, doctors, patients, appointments, records and invoices; paginated lists `{ items, total, page, page_size }`. Password hashes are never returned. |
| `src/lib/httpError.js` | `HttpError` (400, 401, 403, 404, 409) and `assertValid` (field errors). |
| `src/rules/slots.js` | 30-minute slots from a doctor's weekly availability, minus booked and past slots (FR-3.4); checks that a booking time is a real slot (FR-4.3). |
| `src/routes/*.js` | One file per module: `auth`, `users`, `patients`, `departments`, `doctors`, `appointments`, `records`, `invoices`, `dashboard`. Each route lists its path, the roles allowed and the handler with the SRS rules. |
| `src/shared/*.js` | Copies of four frontend files: `time.js` (Cairo time zone), `validators.js`, `domain.js` (enumerations) and `appointmentRules.js` (the SRS 6.1 transition table). The frontend uses them to show the right buttons and give instant feedback; the backend uses them to enforce the rules. Change both copies together. |
| `tests/businessRules.test.js`, `tests/helpers.js` | API tests (section 6). |
| `data/` | The database file. Created on first start; not part of the source. |

## 3. Database

`src/db/schema.sql` follows the database design of SRS 7.1 to 7.4:

| Table | Main columns | Constraints |
| --- | --- | --- |
| `users` | `email`, `password_hash`, `role`, `full_name`, `phone`, `is_active` | `email` unique (case-insensitive); `role` in admin, doctor, receptionist, patient |
| `patients` | `user_id` (optional login), `mrn`, `full_name`, `date_of_birth`, `gender`, `phone`, `address` | `mrn` and `user_id` unique |
| `departments` | `name`, `description` | `name` unique (case-insensitive) |
| `doctors` | `user_id`, `department_id`, `specialization`, `consultation_fee` | `user_id` unique; fee ≥ 0 |
| `doctor_availability` | `doctor_id`, `day_of_week` (0 = Sunday), `start_time`, `end_time` | deleted with the doctor |
| `appointments` | `patient_id`, `doctor_id`, `start_at`, `end_at`, `status`, `reason` | partial unique index on (`doctor_id`, `start_at`) where status is not cancelled (NFR-9) |
| `medical_records` | `appointment_id`, `symptoms`, `diagnosis`, `notes` | one per appointment |
| `prescription_items` | `record_id`, `medicine`, `dosage`, `frequency`, `duration` | deleted with the record |
| `invoices` | `appointment_id`, `total`, `status`, `payment_method`, `paid_at` | one per appointment |
| `invoice_items` | `invoice_id`, `description`, `amount` | deleted with the invoice |

- **Audit columns (NFR-15):** every table has `created_at`, `updated_at`, `created_by` and `updated_by`.
- **Times (C-4):** instants are stored as UTC ISO-8601 strings, for example `2026-12-14T07:00:00.000Z`. Dates are `YYYY-MM-DD`, times of day `HH:MM` in hospital time (Africa/Cairo). A filter such as `?date=2026-12-14` is turned into the UTC range of that Cairo day.
- **No double booking:** booking does not check first; the partial unique index decides, so two people clicking at the same moment cannot both win. The losing request gets `409 slot_taken`.

To inspect the data, open `backend/data/hms.sqlite` with any SQLite tool, for example DB Browser for SQLite or `sqlite3 backend/data/hms.sqlite`.

## 4. API contract

- **Base URL and format:** `http://localhost:3000/api/v1`, JSON only.
- **Times:** ISO 8601 UTC instants (`2026-12-14T07:00:00.000Z`).
- **Calendar values:** dates are `YYYY-MM-DD`; times of day are `HH:MM` in hospital local time.
- **Pagination:** paginated lists return `{ "items": [...], "total": 95, "page": 2, "page_size": 20 }`. The query takes `page` and `page_size`.
- **Errors:**

```json
{ "detail": "This slot is no longer available. Please choose another time.", "code": "slot_taken" }
{ "detail": "Email is required", "code": "validation_error", "fields": { "email": "Email is required" } }
```

The `code` values the UI reacts to:

| Code | Meaning |
| --- | --- |
| `slot_taken` | 409 when booking a slot that was just taken |
| `duplicate_phone` | 409 when creating a patient: the UI asks, then resends with `confirm_duplicate_phone: true` |
| `validation_error` | 400 with `fields` |
| `invalid_transition` | 409 on a status change the rules don't allow |

### Endpoints, roles and payloads

| Method and path | Roles | Request body / query | Response |
| --- | --- | --- | --- |
| `POST /auth/register` | public | `{full_name, email, password, phone, date_of_birth, gender, address?}` | `201 {user}` |
| `POST /auth/login` | public | `{email, password}` | `200 {access_token, token_type:"bearer", expires_at, user}`; 401 wrong credentials; 403 disabled |
| `GET /auth/me` | any | — | `{id, email, role, full_name, phone, is_active, patient_id, doctor_id, ...}` |
| `PUT /auth/password` | any | `{current_password, new_password}` | `200` |
| `GET /users` | admin | `?role=staff\|admin\|doctor\|receptionist\|patient\|all&status=active\|inactive&q=&page=` | page of users (never password fields) |
| `POST /users` | admin | `{full_name, email, phone?, role, password}` | `201 user` |
| `PATCH /users/{id}` | admin | any of `{full_name, email, phone, role, is_active, password}` | `200 user` |
| `GET /patients` | admin, receptionist, doctor | `?q=&page=` | page of patients (`has_account`, `email`) |
| `POST /patients` | admin, receptionist | `{full_name, date_of_birth, gender, phone, address?, account_email?, account_password?, confirm_duplicate_phone?}` | `201 patient` (with `mrn`) |
| `GET /patients/{id}` | staff; patient (own) | — | patient |
| `PATCH /patients/{id}` | admin, receptionist (all fields); patient (own `phone`, `address`) | fields | patient |
| `GET /departments` | public | — | `[{id, name, description, doctor_count, active_doctor_count}]` |
| `POST /departments`, `PATCH /departments/{id}` | admin | `{name, description?}` | department |
| `DELETE /departments/{id}` | admin | — | `204`; `409` if it has doctors |
| `GET /doctors` | public | `?department_id=&include_inactive=true` (admin only) | `[{id, user_id, full_name, department_id, department_name, specialization, consultation_fee, is_active, email?, phone?}]` (contact details for staff only) |
| `GET /doctors/{id}` | public | — | doctor |
| `POST /doctors` | admin | `{user_id, department_id, specialization?, consultation_fee}` | `201 doctor` |
| `PATCH /doctors/{id}` | admin | `{department_id?, specialization?, consultation_fee?}` | doctor |
| `GET /doctors/{id}/availability` | any | — | `[{id, day_of_week, start_time, end_time}]` |
| `PUT /doctors/{id}/availability` | admin | `{availability:[{day_of_week, start_time, end_time}]}` (replaces all; 400 on overlap) | list |
| `GET /doctors/{id}/slots` | any | `?date=YYYY-MM-DD` | `{doctor_id, date, slots:[{start_at, end_at, time, available:true}]}` |
| `GET /appointments` | any (patient: own; doctor: own) | `?date=&from_date=&to_date=&doctor_id=&patient_id=&status=a,b&upcoming=true&sort=asc\|desc&page=` | page of appointments with `patient{id, full_name, mrn, phone}`, `doctor{id, full_name, department_name, specialization, consultation_fee}`, `record_id`, `invoice_id`, `invoice_status` |
| `POST /appointments` | patient, receptionist | `{doctor_id, start_at, reason?, patient_id}` (`patient_id` for reception) | `201 appointment` (`pending`); 400 past or outside hours; 409 `slot_taken` |
| `GET /appointments/{id}` | any (scoped) | — | appointment |
| `PATCH /appointments/{id}/status` | per SRS 6.1 | `{status}` | appointment; 403 wrong role or not own; 409 not allowed |
| `POST /appointments/{id}/record` | doctor (treating) | `{symptoms?, diagnosis, notes?, items:[{medicine, dosage, frequency, duration}]}` | `201 record` |
| `GET /records` | doctor (`?patient_id=` required); patient (own) | — | records, newest first, each with `items`, `appointment`, `patient`, `doctor`, `author_name`, `editable_until` |
| `GET /records/{id}` | doctor; patient (own) | — | record |
| `PATCH /records/{id}` | doctor (author, within 24 h) | `{symptoms?, diagnosis?, notes?, items?}` | record; 403 not author; 409 after 24 h |
| `GET /invoices` | admin, receptionist; patient (own) | `?status=&q=&patient_id=&appointment_id=&page=` | page of invoices with `items`, `appointment`, `patient`, `doctor` |
| `POST /invoices` | admin, receptionist | `{appointment_id, items:[{description, amount}]}` (empty → consultation fee line) | `201 invoice` (`unpaid`, `total` computed); 409 if not completed or already invoiced |
| `PATCH /invoices/{id}/pay` | admin, receptionist | `{payment_method:"cash"\|"card", paid_at?}` | invoice; 409 already paid |
| `GET /dashboard` | any | — | `{role, today, counts{...}, today_appointments \| upcoming_appointments \| open_past_appointments}` |

The responses are built in `backend/src/lib/serializers.js`. Use that file as the reference for field names. `GET /api/v1/health` answers `{ "status": "ok" }` and needs no token.

## 5. Test data

Loaded on the first start and by `npm run db:reset` (SRS 7.5). A fixed random seed makes it the same each time, with dates around today:

- 1 admin and 1 receptionist
- 5 departments
- 8 doctors, available Sunday–Thursday 09:00–13:00
- 30 patients, the first 5 with a login
- 40 appointments from 12 days ago to 8 days ahead, in all five statuses, including some for today on working days. Completed visits have a medical record with prescriptions and an invoice (about 70% paid).

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@hms.local | Admin@123 |
| Receptionist | reception@hms.local | Reception@123 |
| Doctor | doctor1@hms.local … doctor8@hms.local | Doctor@123 |
| Patient | patient1@hms.local … patient5@hms.local | Patient@123 |

## 6. Authentication and authorization

- **Login:** `POST /auth/login` checks the bcrypt hash and returns an HS256 JWT holding the user id and role, valid for 60 minutes (FR-1.1), with `expires_at`. The frontend stores it and sends `Authorization: Bearer <token>`.
- **Every request:** the token's signature and expiry are checked and the user is read from the database. A missing, invalid or expired token, or a disabled account, gets `401`; a disabled account loses access at once (FR-1.6). Then the route's role list is checked: a wrong role gets `403` (C-3, NFR-4).
- **Scoping (FR-4.7):** patients see only their own patient record, appointments, records and invoices; doctors see only their own appointments.
- **Clinical data (NFR-7):** `/records` is for doctors and the owning patient only.
- **Logout:** the frontend discards the token (stateless JWTs; the SRS has no logout endpoint).

## 7. Tests

`npm test` starts the API in the test process on a free port with an in-memory database, loads the test data before each test, and sends real HTTP requests. The 20 tests cover registration and login, slots and double booking, the status transitions, the 2-hour cancellation limit and the 24-hour edit window, invoices, roles and privacy, disabled accounts and tokens, and AT-1 to AT-10.

Rules that depend on the clock (AT-9, FR-5.4) need a fixed time. Only in tests, the app is created with `testClock: true`, which lets a request set the time with an `X-Test-Now` header. The normal server never reads that header.

## 8. Moving to another database

All SQL is in `src/db/` and the route files, and it uses only standard features (joins, partial unique index, `ON DELETE CASCADE`). To move to PostgreSQL or MySQL, translate `schema.sql` (for example `INTEGER PRIMARY KEY AUTOINCREMENT` → `SERIAL`, `COLLATE NOCASE` → `CITEXT` or a lower-case unique index), replace `better-sqlite3` in `database.js` with the new driver, and map that driver's constraint error codes in `translateConstraintError`. The frontend does not change.
