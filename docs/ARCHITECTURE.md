# Architecture

The project is two separate applications:

- **`frontend/`**: the web app (HTML, CSS, JavaScript ES modules), served as static files on port 8080.
- **`backend/`**: the REST API (Node.js + Express) and its SQLite database, on port 3000. See [BACKEND.md](BACKEND.md).

They share nothing at run time except HTTP: the frontend calls `http://<host>:3000/api/v1/...`.

## 1. Layers and request flow

```
frontend/  (browser)
UI pages (js/modules/*)            what the user sees; no data access, no business decisions
   │  call
Services (js/services/*.js)        one per module; describe *what* to ask for
   │  call
API client (js/services/api/)      the only gateway to data; adds the token, normalises errors
   │  HTTP + JSON, Authorization: Bearer <JWT>
   ▼
backend/   (Node.js)
Express app (src/app.js)           route match → auth guard (JWT + role) → handler, one transaction per write
Route handlers (src/routes/*)      business rules of the SRS
SQLite database (data/hms.sqlite)  ten tables, constraints and indexes from src/db/schema.sql
```

Paths in section 2 are relative to `frontend/` unless they start with `backend/`.

- **Pages are independent of the data source.** They call services such as `appointmentService.book(...)` and get back the JSON described in SRS 8.2. They never build URLs themselves.
- **Business rules live in the backend.** The rules are:
  - slot generation and no double booking
  - the status transition table
  - the 2-hour cancellation limit
  - the 24-hour record edit window
  - one record and one invoice per visit
  - invoice totals
  - role scoping and privacy

  The backend enforces them. The UI only uses the same rule *definitions* (`core/appointmentRules.js`, `core/permissions.js`, `utils/validators.js`) to show the right buttons and to give instant form feedback (C-3).
- **Everything is asynchronous.** Every data call is `async`, and every list shows a loading state, an empty state and an error state with a retry button.
- **Rendering is safe.** All DOM is built with `utils/dom.js` (`createElement` and text nodes). No user or API text ever goes through `innerHTML`.

### Routing and pages

- **Hash routes** (`#/patients/5`) work from any static file server.
- **Route table:** `app.js` lists the 16 pages of SRS 8.1. Each route has an access rule: `public`, `guest`, `auth` or a list of roles.
- **Page loading:** each page is a module exporting `default async function render(ctx)`. It is loaded on demand with `import()`, so only the code for the current page is downloaded.
- **List state** (filters, search text, page number) is kept in the URL query, so the browser's Back button and refresh both work.

## 2. Folder and file reference

For each file: its **purpose**, its main **responsibilities**, **who depends on it**, and **why it exists**.

### frontend/ (top level)

| File | Purpose and responsibilities | Used by | Why it exists |
| --- | --- | --- | --- |
| `index.html` | The single HTML document. Loads `css/main.css` and `js/app.js`, shows a loading message and a `<noscript>` notice. | Browser | A single-page application needs one host page. |
| `package.json` | Scripts: `npm start` (static server), `npm test` (unit tests), `npm run test:e2e` (browser tests). Playwright is a dev-only dependency. | Developers | One standard place for the commands. The frontend has no runtime dependencies. |
| `../README.md` | Setup of both servers, use, test, reset data, decisions and assumptions. | Developers, graders | Deliverable D. |
| `tools/serve.js` | Static file server with no dependencies, guarding against path traversal. | `npm start`, browser tests | ES modules must be served over HTTP. |

### css/

The style is modern and clean: a system font stack (Inter, Segoe UI, SF, Roboto, no web fonts, so it works offline) at 14 px, 8-12 px rounded corners, soft shadows, a slate and navy palette with a blue accent, pill status badges and visible focus rings. Short fades and transitions turn off under reduced motion. All design tokens live in `frontend/css/variables.css`.

| File | Purpose and responsibilities | Used by | Why it exists |
| --- | --- | --- | --- |
| `main.css` | Entry point; `@import`s the files below in order. | `index.html` | One link tag; a clear load order. |
| `variables.css` | Design tokens: palette (white, greys, navy, muted blue/green/amber/red), font, sizes, spacing, sidebar width. | All CSS files | Change the look in one place. |
| `base.css` | Element defaults, focus outline, `.sr-only`, skip link. | Every page | Consistent typography and accessibility basics. |
| `layout.css` | Top bar, sidebar menu, content area, footer, page header, grids. | Shell and pages | The fixed, predictable frame of the application. |
| `components.css` | Buttons, panels, stat panels, forms, filter bar, bordered data tables, pagination, badges, tabs, alerts, empty/loading/error states, toasts, modal, booking-wizard and prescription styles. | All modules | Reusable components look the same everywhere. |
| `utilities.css` | A few single-purpose helpers (margins, text alignment, `hidden`). | Pages | Avoids one-off inline styles. |
| `responsive.css` | Below 1000 px, columns stack. Below 800 px, the sidebar slides in from a Menu button. Below 560 px, tables become labelled stacked rows. | All pages | Desktop, tablet and phone support (NFR-11). |
| `print.css` | Hides the frame when printing, so a prescription prints cleanly. | Record page | FR-5.5. |

### js/app.js

| Purpose and responsibilities | Used by | Why it exists |
| --- | --- | --- |
| Entry point. Holds the route table for the 16 pages. Picks the public or signed-in frame, loads and renders the page, ignores stale renders, and shows the "Access denied" and "Page not found" pages. Sends the user to the login page when the token expires (a 401, or the 60-minute timer). | `index.html` | Keeps the start-up and navigation logic out of the pages. |

### js/core/

| File | Purpose and responsibilities | Used by | Why it exists |
| --- | --- | --- | --- |
| `config.js` | Settings: `apiBaseUrl` (the backend: the `hms-api-origin` meta tag of index.html when set, otherwise port 3000 on the same host), token lifetime, slot length, page size, time zone, cancellation and edit windows, currency, the test accounts shown on the login page. | Most layers | One place for the backend address and the SRS values. |
| `domain.js` | Enumerations matching the data dictionary (roles, appointment and invoice statuses, payment methods, genders, day names) and display labels. | UI, services (the backend keeps a copy) | One vocabulary; no misspelled status strings. |
| `permissions.js` | Role matrix (`users.manage`, `appointments.book`, `records.view`, ...) and `can(user, permission)`. | Pages, menu | Shows only the actions a role may take (FR-1.4). The server still checks (C-3). |
| `appointmentRules.js` | The SRS 6.1 transition table (from → to, who, conditions), `evaluateTransition` and `availableTransitions`. | Action buttons (displays); the backend's copy enforces | The SRS asks for the rules to "live in one place". |
| `router.js` | Hash router: path patterns, query parsing, access guards (guest/auth/roles), redirect to login with `next`, `navigate` and `refresh`. | `app.js` | Navigation between all sections with no server rewrites. |
| `state.js` | Session store: token, expiry and current user, kept in `localStorage` so a refresh keeps the user signed in, with change subscribers. No application data is stored in the browser. | API client, router, auth service, app | One source of truth for "who is signed in". |

### js/services/

| File | Purpose and responsibilities | Used by | Why it exists |
| --- | --- | --- | --- |
| `api/apiClient.js` | `api.get/post/put/patch/delete`. Sends the request to `CONFIG.apiBaseUrl` with `fetch` and `Authorization: Bearer`. Turns error bodies into `ApiError(status, detail, code, fields)` (also accepts FastAPI's 422 list). Reports a 401 to the app; a network failure becomes "Cannot reach the server". | All services | The single place that talks to the backend. |
| `api/endpoints.js` | Every endpoint path of SRS 8.2 in one map. | All services | No URL strings scattered through the code. |
| `authService.js` | Login (starts the session), register, logout, refresh the current user, change password. | Login, register, profile pages, app | M1 operations. |
| `userService.js` | List, create and update staff accounts. | Staff accounts page, doctor form | FR-1.3. |
| `patientService.js` | List/search, get, create, update patients. | Patient pages, booking, profile | M2. |
| `departmentService.js` | List, create, update, delete departments. | Departments page, landing, doctors, booking | FR-3.1. |
| `doctorService.js` | Doctors, weekly availability (get/replace), free slots for a date. | Doctors, schedule, booking, landing, filters | M3. |
| `appointmentService.js` | List, get, book, change status, write the visit's record. | Appointment pages, actions, invoices, patient profile | M4 and FR-5.1. |
| `recordService.js` | A patient's records, one record, edit. | Record page, profile, patient profile | M5. |
| `invoiceService.js` | List, create, pay. | Invoices page and dialogs, patient profile | M6. |
| `dashboardService.js` | Role-specific dashboard data. | Dashboard | M7. |

### backend/ (REST API and SQLite database)

The backend is described file by file in [BACKEND.md](BACKEND.md). In short: `src/app.js` matches the route, checks the JWT and the role, and runs the handler in a transaction; `src/routes/*.js` hold the business rules for each module; `src/db/` holds the schema, the connection helpers, the test data and the reset script; `src/shared/` holds copies of the rule files the frontend also uses (`time.js`, `validators.js`, `domain.js`, `appointmentRules.js`).

### js/components/

| File | Purpose and responsibilities | Used by | Why it exists |
| --- | --- | --- | --- |
| `layout.js` | Signed-in frame (top bar with name, role and Log out; side menu by role; active item), public frame, `pageHeader`, `panel`, `detailList`. | `app.js`, all pages | SRS 8.1: shared top bar and role-based side menu. |
| `tables.js` | Bordered `dataTable` (with mobile labels and empty state), `pagination`, `statusBadge`. | List pages | Professional, consistent tables (8.1: 20 rows per page, coloured badges). |
| `forms.js` | `field` builder (labels, required marks, hints, error slots), `formGrid`, `readForm`, `validateForm`, `showErrors`, `applyApiError`, `formAlert`, `setBusy`, `toOptions`. | All forms | Inline validation errors (8.1) without repeated code. |
| `itemsEditor.js` | Editable list of lines with add and remove, validation and change events. | Prescription and invoice forms | Shared by FR-5.2 and FR-6.1. |
| `modal.js` | `openModal` (focus handling, Esc, click outside) and `confirmDialog` (returns a Promise). | Forms, destructive actions | Confirmation before cancel, delete, disable or no-show (8.1). |
| `feedback.js` | Toasts (`notify`), loading, empty and error blocks, `alertBox`, and `withLoading(container, load, render)`. | `app.js`, every page | Every data view handles loading, empty and error states. |

### js/modules/ (pages)

Each page lives in its module folder and exports `render(ctx)`.

| File | Route / purpose | Requirements |
| --- | --- | --- |
| `authentication/landingPage.js` | `/`: introduction, departments and doctors, login and register buttons. | FR-3.5 |
| `authentication/loginPage.js` | `/login`: login form, expired and registered messages, sample accounts from the backend's test data (`CONFIG.showSeedAccounts`). | FR-1.1, FR-1.6, UC-02 |
| `authentication/registerPage.js` | `/register`: patient self-registration with validation. | FR-1.2, UC-01 |
| `authentication/profilePage.js` | `/profile`: own details, patient contact edit, change password, *My medical records* tab. | FR-1.5, FR-2.4, FR-5.3 |
| `dashboard/dashboardPage.js` | `/dashboard`: role-specific stat panels and today's or upcoming lists with actions. | FR-7.1–7.4 |
| `patients/patientsPage.js` | `/patients`: search, paginated list, Add patient. | FR-2.1, FR-2.3 |
| `patients/patientProfilePage.js` | `/patients/:id`: details, appointments, records (doctors), invoices (staff). | FR-2.5, NFR-7 |
| `patients/patientForm.js` | Add or edit patient dialog, optional login account, duplicate-phone confirmation. | FR-2.1, FR-2.2, FR-2.4, UC-08 |
| `doctors/doctorsPage.js` | `/doctors`: list by department, Book link, Admin add and edit profile. | FR-3.2, FR-3.5, UC-10 |
| `doctors/schedulePage.js` | `/doctors/:id/schedule`: weekly availability editor with week overview and slot counts. | FR-3.3, FR-3.4 |
| `departments/departmentsPage.js` | `/departments`: department create, edit and delete with confirmation. | FR-3.1, UC-11 |
| `appointments/appointmentsPage.js` | `/appointments`: filters (date, doctor, status, order), paginated list, actions. | FR-4.7 |
| `appointments/bookingPage.js` | `/appointments/new`: wizard (patient → department → doctor → date and free slot → confirm), 409 handling. | FR-4.1–4.3, UC-03, AT-4 |
| `appointments/appointmentDetailPage.js` | `/appointments/:id`: details, actions, write record (doctor), create invoice (reception). | UC-05, UC-06, UC-09 |
| `appointments/appointmentActions.js` | Confirm, Cancel, Complete and Mark no-show buttons from the transition table, with confirmations. | FR-4.4–4.6 |
| `records/recordPage.js` | `/records/:id`: printable record and prescription; Edit within 24 h for the author. | FR-5.3–5.5 |
| `records/recordForm.js` | Record form with prescription lines (create and edit). | FR-5.1, FR-5.2, FR-5.4 |
| `billing/invoicesPage.js` | `/invoices`: filters, list, view, Mark paid, Create invoice (choose a completed visit). | FR-6.1–6.4 |
| `billing/invoiceForm.js` | Create invoice dialog (consultation fee pre-filled, live total) and payment dialog. | FR-6.1–6.3 |
| `staff/usersPage.js` | `/users`: accounts list with filters; create, edit, disable and enable. | FR-1.3, FR-1.6 |

### js/utils/

| File | Purpose and responsibilities | Used by | Why it exists |
| --- | --- | --- | --- |
| `dom.js` | `h()` element builder (attributes, events, text children), `mount`, `link`. | All UI code | Safe rendering with no innerHTML; short, readable view code. |
| `format.js` | Dates and times in Cairo time, plain dates, money, `Dr.` prefix, age. | Pages | Consistent display (C-4). |
| `time.js` | Time-zone conversion (local date and time ↔ UTC, including daylight saving), today, weekday, date arithmetic, date and time validation. | Rules, forms, tests (the backend keeps a copy) | Correct slot times all year round. |
| `validators.js` | Rule functions (`required`, `email`, `phone`, `minLength`, `date`, `number`, `oneOf`, `matches`, ...) and `validate()`. | Forms (instant feedback); the backend's copy is authoritative | One definition of valid input on both sides. |

### tests/

| File | Purpose |
| --- | --- |
| `unit/time.test.js` | 5 time-zone and date tests, including Cairo daylight saving time. |
| `integration/acceptance.e2e.js` | Playwright run of AT-1 to AT-8 and AT-10 through the UI against the running backend, failing on any JavaScript error. |
| `backend/tests/businessRules.test.js` | 20 tests of the business rules and AT-1 to AT-10, sent over HTTP to the real API with an in-memory SQLite database. |

## 3. Design choices

- **Hash routing** works on any static host with no server rewrite rules.
- **Pages load on demand** with `import()`, so start-up stays fast as modules grow.
- **Frontend and backend are separate applications.** They are served on different ports and talk only through the REST API of SRS 8.2, so either side can be replaced (for example by the FastAPI backend the SRS names) without touching the other.
- **Writes run in transactions with rollback.** A failed request never leaves half-saved data; for example, a patient account is never created without its profile.
- **A unique index, not a pre-check, prevents double booking.** This matches SRS 6.3 and NFR-9, and AT-4 proves it with two tabs.
