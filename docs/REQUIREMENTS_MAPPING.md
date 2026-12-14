# Requirements-to-implementation mapping

Source: *Hospital Management System – Software Requirements Specification (SRS)*. Every functional requirement is implemented. For non-functional requirements and constraints that belong to the server or the deployment, the table says what the front end does and what remains for the backend.

Frontend paths are relative to `frontend/js/`. Backend paths are relative to `backend/src/` (Node.js + Express + SQLite).

## Functional requirements

### M1 – Authentication & user management

| ID | Requirement (short) | UI | Service / backend | Verified by |
| --- | --- | --- | --- | --- |
| FR-1.1 | Login with email and password; token valid 60 min | `modules/authentication/loginPage.js`, `core/state.js`, `app.js` (expiry timer, 401 handling) | `authService.login`; `routes/auth.js`, `lib/security.js` (JWT, `tokenTtlMinutes`) | unit: login tests; e2e AT-1 |
| FR-1.2 | Patient self-registration | `authentication/registerPage.js` | `POST /auth/register` | unit AT-1; e2e AT-1 |
| FR-1.3 | Admin creates, edits, deactivates staff accounts | `staff/usersPage.js` | `routes/users.js` | unit AT-10; e2e AT-2, AT-10 |
| FR-1.4 | Every page and endpoint restricted by role | `core/router.js` + route `access` in `app.js`; `core/permissions.js` for menus and buttons | Role lists on every route in `routes/*.js`, checked by `app.js` (403) | unit AT-8; e2e AT-8 |
| FR-1.5 | Log out; change own password | Top bar Log out (`components/layout.js`); `authentication/profilePage.js` | `PUT /auth/password` | feature run (password change) |
| FR-1.6 | Disabled accounts blocked with a clear message | Login error message | `routes/auth.js` → 403 "Account disabled…"; sessions revoked on disable | unit AT-10; e2e AT-10 |

### M2 – Patient management

| ID | Requirement (short) | UI | Service / backend | Verified by |
| --- | --- | --- | --- | --- |
| FR-2.1 | Reception/Admin register a patient; account optional | `patients/patientForm.js` (optional login), `patientsPage.js` | `POST /patients` | unit AT-5; e2e AT-5 |
| FR-2.2 | Unique MRN `MRN-000001` | Shown on profiles, lists, records | Generated right after insert; UNIQUE index (`db.js`) | unit AT-1, AT-5 |
| FR-2.3 | Search by name, MRN or phone; 20 per page | `patients/patientsPage.js` (search, pagination) | `GET /patients?q=&page=` | feature run (name and MRN search) |
| FR-2.4 | Staff edit details; patient edits own contact only | `patientForm.js` (staff); `profilePage.js` (patient: phone, address) | `PATCH /patients/{id}` (403 for other fields) | unit FR-2.4 test; feature run |
| FR-2.5 | Profile with demographics, appointments, records, invoices | `patients/patientProfilePage.js` (tabs) | patients, appointments, records, invoices endpoints | page sweep |

### M3 – Doctors, departments & schedules

| ID | Requirement (short) | UI | Service / backend | Verified by |
| --- | --- | --- | --- | --- |
| FR-3.1 | Admin manages departments | `departments/departmentsPage.js` | `routes/departments.js` (delete refused if doctors) | unit UC-11; e2e AT-2 |
| FR-3.2 | Admin creates a doctor profile linked to a user | `doctors/doctorsPage.js` (Add doctor) | `POST /doctors` (user must have the Doctor role; one profile per user) | e2e AT-2 |
| FR-3.3 | Admin defines weekly availability | `doctors/schedulePage.js` | `PUT /doctors/{id}/availability` (overlaps rejected) | unit AT-2, UC-10; e2e AT-2 |
| FR-3.4 | 30-minute slots from availability, minus booked | Booking wizard slot grid; schedule page slot counts | `rules/slots.js`, `GET /doctors/{id}/slots` | unit AT-2, AT-4; e2e AT-2 |
| FR-3.5 | Public list of doctors by department | `authentication/landingPage.js`, `doctors/doctorsPage.js` | `GET /doctors` (public) | page sweep |

### M4 – Appointments

| ID | Requirement (short) | UI | Service / backend | Verified by |
| --- | --- | --- | --- | --- |
| FR-4.1 | Patient books (department, doctor, date, slot, reason) | `appointments/bookingPage.js` | `POST /appointments` | unit AT-3; e2e AT-3 |
| FR-4.2 | Reception books for any patient | Booking wizard patient step; Book links on patient pages | `POST /appointments` with `patient_id` | unit AT-5; e2e AT-5 |
| FR-4.3 | Reject double booking and past slots | 409 → "slot no longer available", slots reload | Partial UNIQUE index (`db.js`); past and outside-hours checks | unit AT-4, FR-4.3; e2e AT-4 |
| FR-4.4 | Pending → Confirmed by Reception or Doctor | `appointments/appointmentActions.js` | `core/appointmentRules.js`, `PATCH /appointments/{id}/status` | unit AT-6 |
| FR-4.5 | Patient cancels more than 2 h before; staff any time | Cancel button with confirmation | Transition rule with `patientCancelCutoffHours` | unit AT-9; feature run |
| FR-4.6 | Doctor marks Completed or No-show | Complete / Mark no-show buttons | Transition rules (own appointment; date and time conditions) | unit AT-6; e2e AT-6 |
| FR-4.7 | List filtered by date, doctor, status; scoped by role | `appointments/appointmentsPage.js` | `GET /appointments` scope filter | unit AT-3; feature run (filters) |

### M5 – Medical records & prescriptions

| ID | Requirement (short) | UI | Service / backend | Verified by |
| --- | --- | --- | --- | --- |
| FR-5.1 | Treating doctor writes one record per completed visit | `appointmentDetailPage.js` + `records/recordForm.js` | `POST /appointments/{id}/record` (completed, own, UNIQUE) | unit AT-6; e2e AT-6 |
| FR-5.2 | Prescription items (medicine, dosage, frequency, duration) | `components/itemsEditor.js` in `recordForm.js` | Item validation in `routes/appointments.js` | unit AT-6; e2e AT-6 |
| FR-5.3 | Records in date order for doctors and the patient; not reception | `profilePage.js` (My medical records), `patientProfilePage.js` (doctor tab) | `GET /records` (Doctor, Patient only; newest first) | unit AT-8; e2e AT-6 |
| FR-5.4 | Author edits within 24 h, then read-only | `records/recordPage.js` (Edit button and notice) | `PATCH /records/{id}` (author check, 24 h → 409) | unit FR-5.4 test |
| FR-5.5 | Printable prescription | `records/recordPage.js` + `css/print.css` | — | e2e AT-6 (Print); print preview check |

### M6 – Billing

| ID | Requirement (short) | UI | Service / backend | Verified by |
| --- | --- | --- | --- | --- |
| FR-6.1 | Invoice for a completed visit, fee pre-filled, extra lines | `billing/invoiceForm.js`, Create invoice on the appointment and invoices pages | `POST /invoices` (completed only; one per visit) | unit AT-7; e2e AT-7 |
| FR-6.2 | Total from lines; status Unpaid/Paid | Live total in the dialog; badges | Total computed on the server | unit AT-7 |
| FR-6.3 | Mark paid with method and date | `openPaymentForm` in `invoiceForm.js` | `PATCH /invoices/{id}/pay` (already paid → 409) | unit AT-7; e2e AT-7 |
| FR-6.4 | Patient views own invoices | `billing/invoicesPage.js` (My invoices) | `GET /invoices` forced to own `patient_id` | e2e AT-7 |

### M7 – Dashboards

| ID | Requirement (short) | UI | Service / backend | Verified by |
| --- | --- | --- | --- | --- |
| FR-7.1 | Admin: patients, doctors, today's appointments, unpaid total | `dashboard/dashboardPage.js` | `GET /dashboard` | unit seed test, AT-7; e2e AT-7 |
| FR-7.2 | Doctor: today's appointments in time order | same | same (plus earlier confirmed visits still open) | page sweep |
| FR-7.3 | Reception: today's appointments + quick patient search | same | same | page sweep |
| FR-7.4 | Patient: upcoming appointments + Book button | same | same | e2e AT-1 |

## Use cases (SRS 4.1)

| UC | Implemented in |
| --- | --- |
| UC-01 Register account | `registerPage.js` → login with "account created" message |
| UC-02 Log in | `loginPage.js` (wrong credentials or disabled account → message, no token) |
| UC-03 Book appointment | `bookingPage.js` (409 → slot list refreshes) |
| UC-04 Cancel appointment | `appointmentActions.js` (2-hour rule from `appointmentRules.js`) |
| UC-05 Confirm appointment | `appointmentActions.js` (button only while Pending) |
| UC-06 Complete visit and write record | `appointmentDetailPage.js`, `recordForm.js` (No-show instead when absent) |
| UC-07 View medical history | `profilePage.js` (My medical records), `patientProfilePage.js` (doctors); reception → 403 |
| UC-08 Register patient | `patientForm.js` (duplicate phone → warning, may continue) |
| UC-09 Create and pay invoice | `invoiceForm.js`, `invoicesPage.js` (not completed → refused) |
| UC-10 Manage doctor and schedule | `usersPage.js` → `doctorsPage.js` → `schedulePage.js` (overlap → error) |
| UC-11 Manage departments | `departmentsPage.js` (department with doctors → delete refused) |

## User interface (SRS 8.1): the 16 routes

All are in the `ROUTES` table in `app.js`, with the roles from 8.1: `/`, `/login`, `/register`, `/dashboard`, `/profile`, `/patients`, `/patients/:id`, `/doctors`, `/doctors/:id/schedule`, `/departments`, `/appointments`, `/appointments/new`, `/appointments/:id`, `/records/:id`, `/invoices`, `/users`.

The 8.1 UI rules:

| Rule | Where |
| --- | --- |
| Inline validation errors | `components/forms.js` |
| Confirmation before destructive actions | `components/modal.js` `confirmDialog`: cancel, delete, disable, no-show, complete |
| Tables paginate at 20 rows | `CONFIG.pageSize`, `components/tables.js` `pagination` |
| Statuses shown as coloured badges | `statusBadge` + `css/components.css` |

## Software interface (SRS 8.2)

- **Endpoints:** every endpoint is in `services/api/endpoints.js` and implemented by the backend's `routes/*.js`, with the same paths, methods, roles and status codes (400, 401, 403, 404, 409, plus 201 and 204).
- **Additions:** `GET /doctors/{id}`, and optional list filters (`department_id`, `include_inactive`, `patient_id`, `appointment_id`, `status`, `q`, `page_size`, `from_date`, `to_date`, `upcoming`, `sort`).
- **Error body:** `{ "detail": ... }`, plus optional `code` and `fields`.

## Non-functional requirements

| ID | Front end | Backend (Node.js + SQLite) |
| --- | --- | --- |
| NFR-1 performance | Pages load on demand; small pages; no framework | Load test (Locust) against the real API |
| NFR-2 page under 3 s | No build step, about 7,000 lines of source in total, CSS with no frameworks | Measure with Lighthouse on the deployed site |
| NFR-3 bcrypt | Never stores or logs plain passwords | bcrypt hashing in `lib/security.js` |
| NFR-4 server checks JWT and role | Router and UI hide what a role can't do; 401 → login | Enforced on every endpoint by `app.js` (JWT check, then role) |
| NFR-5 validation, safe SQL | Same validation rules client-side (`utils/validators.js`) | Same rules server-side (`shared/validators.js`); parameterised SQL only |
| NFR-6 CORS, secrets | No secrets in front-end code; API base URL in config | `CORS_ORIGIN` and `JWT_SECRET` environment variables (`config.js`) |
| NFR-7 clinical privacy | Records hidden from reception and admin in menus and pages | The backend enforces it (403) |
| NFR-8 backups | — | Copy `backend/data/hms.sqlite` (not set up) |
| NFR-9 no double booking by DB constraint | UI handles 409 cleanly | Partial unique index `ux_appointments_doctor_slot` in `db/schema.sql` |
| NFR-10 booking in 5 clicks or fewer | Wizard: department → doctor → slot → Continue → Confirm = 5 clicks (date pre-selected) | — |
| NFR-11 360–1920 px | `css/responsive.css` (slide-in menu, stacked tables) | — |
| NFR-12 accessibility | Labels on all inputs, `aria-invalid`, focus outlines, keyboard dialogs (Esc, focus return), skip link, live regions, sufficient contrast | Lighthouse audit at deployment |
| NFR-13 layered structure | Pages → services → API client → backend; 5 unit tests | Routes → rules → database; 20 API tests on the rules |
| NFR-14 one-command start | `npm start` | `npm start` (creates and fills the database on first run) |
| NFR-15 audit fields | The UI shows record authors and times | `created_at`, `updated_at`, `created_by`, `updated_by` on every table, filled by `db/database.js` |

## Constraints

| ID | Status |
| --- | --- |
| C-1 JSON over HTTPS REST only | The API client and the backend exchange JSON only, with `fetch` to `apiBaseUrl` (plain HTTP on localhost; put HTTPS in front when deployed) |
| C-2 JWT, bcrypt | The backend signs HS256 JWTs (60 minutes) and hashes passwords with bcrypt (`lib/security.js`) |
| C-3 server-side authorization | The backend checks every request; the UI never relies on hiding alone |
| C-4 UTC storage, Cairo display | UTC ISO strings in SQLite; `utils/time.js`, `utils/format.js` |
| C-5 English, ready for Arabic | Enum labels are central (`domain.js` `labelOf`) and no text is baked into images. Adding Arabic means moving page strings into a label map and adding `dir="rtl"` styles; no data or API changes are needed |
| C-6 single repository | One folder with `frontend/` and `backend/` |

## Acceptance scenarios (SRS 10.1)

| AT | API test (`backend/tests/businessRules.test.js`) | Browser test (`frontend/tests/integration/acceptance.e2e.js`) |
| --- | --- | --- |
| AT-1 | yes | yes |
| AT-2 | yes | yes |
| AT-3 | yes | yes |
| AT-4 | yes | yes (two tabs, same slot) |
| AT-5 | yes | yes |
| AT-6 | yes | yes |
| AT-7 | yes | yes |
| AT-8 | yes | yes |
| AT-9 | yes (injected clock) | — (depends on the time of day) |
| AT-10 | yes | yes |
