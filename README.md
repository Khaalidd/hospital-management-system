# Hospital Management System

A working hospital management web application built from the project's SRS (*Hospital Management System – Software Requirements Specification*). It covers all **7 modules, 36 functional requirements and 16 pages** in the SRS, for four roles: Admin, Receptionist, Doctor and Patient.

The project is two separate applications that talk over HTTP:

| Folder | What it is | Runs on |
| --- | --- | --- |
| [`frontend/`](frontend/) | The web app: plain **HTML5, CSS3 and JavaScript (ES modules)**, no framework, modern clean style | http://localhost:8080/ |
| [`backend/`](backend/) | The REST API of SRS 8.2 (**Node.js + Express**) and its **SQLite** database, with test data | http://localhost:3000/api/v1 |

| Document | What it covers |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Layers and request flow, and every frontend folder and file |
| [docs/BACKEND.md](docs/BACKEND.md) | The backend: files, database tables, API contract, test data, authentication, settings |
| [docs/REQUIREMENTS_MAPPING.md](docs/REQUIREMENTS_MAPPING.md) | Each FR, NFR, use case and acceptance test, with the files that implement it |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Putting the app online for free (Render), step by step |

---

## 1. Requirements

- **Node.js 20 or later** (Node.js 22 LTS recommended), with npm.
- **A modern browser:** Chrome, Edge, Firefox or Safari (latest versions).

The backend uses `better-sqlite3`, which downloads a ready-made build for Windows, macOS and Linux during `npm install`. If no build exists for your Node.js version, npm compiles it, which needs Python and a C++ compiler (on Windows: "Desktop development with C++" from Visual Studio Build Tools). Using a Node.js LTS version avoids this.

## 2. Install and run

Open two terminals.

**Terminal 1: backend (API + database)**

```bash
cd hospital-management-system/backend
npm install              # once
npm start                # API at http://localhost:3000/api/v1
```

On the first start it creates the database file `backend/data/hms.sqlite` and fills it with the test data. Leave it running.

**Terminal 2: frontend**

```bash
cd hospital-management-system/frontend
npm start                # app at http://localhost:8080/
```

The frontend needs no `npm install` to run. `npm start` runs `tools/serve.js`, a small static server with no dependencies; for another port, run `node tools/serve.js 5500`. Any other static server also works, for example `python3 -m http.server 8080` or VS Code Live Server. ES modules must be served over `http://`: opening `index.html` directly from disk (`file://`) does not work.

Then open **http://localhost:8080/** and start testing.

- The frontend calls the API on port 3000 of the same host name it was opened from (`localhost`, `127.0.0.1` or a LAN address). To use a backend elsewhere (for example once deployed), put its address in the `hms-api-origin` meta tag of `frontend/index.html`.
- If the backend is not running, pages show "Cannot reach the server".
- Backend settings (port, database file, JWT secret, allowed origins) are environment variables. See [docs/BACKEND.md](docs/BACKEND.md#settings-environment-variables).
- To put the app online for free, follow [docs/DEPLOY.md](docs/DEPLOY.md).

## 3. Test data

The backend loads this data on its first start (SRS 7.5). Dates are relative to the day you load it:

- 1 admin and 1 receptionist
- 5 departments
- 8 doctors, available Sunday–Thursday 09:00–13:00
- 30 patients
- 40 appointments around today, in all five statuses, with medical records and invoices for the completed visits

The login page lists the sample accounts with a **Use** button that fills in the form:

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@hms.local | Admin@123 |
| Receptionist | reception@hms.local | Reception@123 |
| Doctor | doctor1@hms.local … doctor8@hms.local | Doctor@123 |
| Patient | patient1@hms.local … patient5@hms.local | Patient@123 |

The other 25 patients were registered at reception and have no login.

### Resetting the data

```bash
cd backend
npm run db:reset         # deletes all data and loads the test data again
```

It works while the server is running. Because the test data is relative to today, reset it when you come back to the project after a few days. You can also stop the backend and delete the `backend/data/` folder; the next start creates it again.

## 4. Using the application

### What each role can do

- **Patient**
  - Register, then book an appointment (department → doctor → date → free 30-minute slot).
  - Cancel up to 2 hours before the start.
  - See upcoming appointments.
  - Read and print medical records and prescriptions.
  - View invoices and update own phone and address.
- **Receptionist**
  - Register walk-in patients (a login account is optional; a duplicate phone number triggers a warning).
  - Search patients and book for any patient.
  - Confirm or cancel appointments.
  - Create invoices for completed visits and mark them paid.
- **Doctor**
  - See today's appointments in time order.
  - Confirm, complete or mark no-show on own appointments.
  - Write the medical record and prescription for a completed visit, and edit it within 24 hours.
  - View patients' medical histories.
- **Admin**
  - Manage staff accounts (create, edit, disable, enable).
  - Manage departments and doctor profiles.
  - Edit each doctor's weekly availability.
  - See every appointment and the billing figures.
  - Admins don't see clinical content (NFR-7).

### Suggested walkthrough (matches SRS 6.2 and AT-1 to AT-10)

1. Register a new patient on **Register**, log in and book a slot → the appointment is **Pending**.
2. Log in as the receptionist and **Confirm** it from the dashboard or the appointment page.
3. Log in as the doctor. On the appointment page, choose **Complete**, then write the record with prescription lines.
4. Log in as the receptionist. Open the appointment, **Create invoice**, then **Mark paid** on the Invoices page.
5. Log in as the patient. **My medical records** shows the prescription (with **Print**); **My invoices** shows *Paid*.

### Suggested walkthrough (matches SRS 6.2 and AT-1 to AT-10)

1. Register a new patient on **Register**, log in and book a slot → the appointment is **Pending**.
2. Log in as the receptionist and **Confirm** it from the dashboard or the appointment page.
3. Log in as the doctor. On the appointment page, choose **Complete**, then write the record with prescription lines.
4. Log in as the receptionist. Open the appointment, **Create invoice**, then **Mark paid** on the Invoices page.
5. Log in as the patient. **My medical records** shows the prescription (with **Print**); **My invoices** shows *Paid*.

Everything is saved in the backend's database, so the data is the same in every browser and stays after a restart.

## 5. Tests

**Backend API tests** (no browser, no running server needed):

```bash
cd backend
npm test                 # 20 tests, Node's built-in test runner
```

They start the API on a free port with an in-memory database and send real HTTP requests. They cover registration and login, slot generation and double-booking prevention, the status transition table and the 2-hour cancellation limit, the 24-hour record edit window, invoice totals and payments, role and privacy checks, disabled accounts, and AT-1 to AT-10.

**Frontend unit tests:**

```bash
cd frontend
npm test                 # 5 time-zone tests, including Cairo daylight saving time
```

**Browser acceptance tests** (AT-1 to AT-8 and AT-10 through the user interface):

```bash
cd backend && npm run db:reset && npm start      # terminal 1: fresh test data
cd frontend && npm start                         # terminal 2
cd frontend
npm install                                      # once: installs Playwright
npx playwright install chromium                  # once (or set CHROME_PATH to an installed Chrome)
npm run test:e2e                                 # terminal 3
```

The run adds data (for example a "Neurology" department), so reset the database before running it again. AT-9 depends on the clock, so it is covered by the backend tests.

## 6. Project structure

```
hospital-management-system/
├── README.md
├── docs/                       architecture, backend, requirements mapping, deployment
├── frontend/                   the web app (served on port 8080)
│   ├── index.html              single HTML page; loads css/main.css and js/app.js
│   ├── css/                    stylesheet split by purpose (tokens, base, layout, components, responsive, print)
│   ├── js/
│   │   ├── app.js              routes for the 16 pages, page rendering, session expiry handling
│   │   ├── core/               config (API address), router, session state, roles/permissions, domain enums, status rules
│   │   ├── services/           one service per module + api/ (the single API client and endpoint map)
│   │   ├── components/         shell and menu, tables, forms, dialogs, notifications, line-item editor
│   │   ├── modules/            the pages, grouped by module (authentication, dashboard, patients, ...)
│   │   └── utils/              safe DOM building, formatting, time-zone helpers, validators
│   ├── tests/                  unit tests (node:test) and browser acceptance tests (Playwright)
│   └── tools/serve.js          static development server
└── backend/                    the REST API and database (port 3000)
    ├── src/
    │   ├── server.js           entry point: open database, load test data if empty, listen
    │   ├── app.js              Express app: auth guard (JWT + role), routes, transactions, errors
    │   ├── config.js           port, database file, JWT secret, CORS, SRS settings
    │   ├── db/                 schema.sql, connection helpers, test data (seed.js), reset script
    │   ├── lib/                bcrypt and JWT, response shapes, HTTP errors
    │   ├── routes/             one file per module (auth, users, patients, doctors, appointments, ...)
    │   ├── rules/              slot generation
    │   └── shared/             rule files shared with the frontend (time zone, validators, status rules)
    ├── tests/                  API tests (node:test)
    └── data/                   hms.sqlite, created on first start
```

## 7. Decisions and assumptions

- **Front end in vanilla JavaScript, API as in the SRS.** The SRS names React. This front end uses vanilla JavaScript, as requested for this implementation, and calls the REST API of SRS section 8.2.
- **Two small additions to the SRS's endpoint list:**
  - `GET /doctors/{id}`, used by the availability page.
  - Optional query filters on list endpoints, for example `GET /invoices?appointment_id=`.
- **Backend in Node.js + Express with SQLite.** The SRS names FastAPI and PostgreSQL. This backend keeps the SRS's REST contract and database design, but uses Node.js (the same language as the frontend) and SQLite (a single file, nothing to install). See [docs/BACKEND.md](docs/BACKEND.md) for moving to another database.
- **Security.** Passwords are hashed with bcrypt (NFR-3), access tokens are signed JWTs (C-2), and the backend checks the token and the role on every request (C-3). Set `JWT_SECRET` before using it anywhere other than your own machine.
- **What the browser stores.** Only the session (the access token and the signed-in user), so a page refresh keeps you logged in until the token expires. All application data lives in the backend's database.
- **Currency** is Egyptian pounds (EGP), set in `frontend/js/core/config.js`. The SRS doesn't name a currency.
- **Times** are stored in UTC and shown in `Africa/Cairo` time (C-4), with Egypt's daylight-saving changes handled.
- **Logging out** discards the token on the device, as with stateless JWTs. The SRS has no logout endpoint.
- **No "Reports" module.** The SRS defines dashboards (M7) but no separate reports, so none was added.
- **Duplicate phone (UC-08).** The API answers `409` with `code: "duplicate_phone"`. The UI then asks the user to confirm and resends the request with `confirm_duplicate_phone: true`.
- **Patients can't edit their own name or date of birth.** FR-2.4 limits patients to contact details, so the API rejects other fields with `403`.
