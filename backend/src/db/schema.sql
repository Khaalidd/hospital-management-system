-- Hospital Management System database (SRS 7.1 - 7.4), SQLite dialect.
-- Ten tables with INTEGER ids, audit columns (NFR-15), UNIQUE and partial
-- UNIQUE indexes, foreign keys and ON DELETE CASCADE for child rows.
-- Instants (start_at, created_at, paid_at, ...) are UTC ISO-8601 strings.
-- Applied on every start; IF NOT EXISTS makes it safe to run again.

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT    NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL CHECK (role IN ('admin', 'doctor', 'receptionist', 'patient')),
  full_name     TEXT    NOT NULL,
  phone         TEXT,
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at    TEXT    NOT NULL,
  updated_at    TEXT    NOT NULL,
  created_by    INTEGER,
  updated_by    INTEGER
);

CREATE TABLE IF NOT EXISTS patients (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER UNIQUE REFERENCES users (id),
  mrn           TEXT    UNIQUE,
  full_name     TEXT    NOT NULL,
  date_of_birth TEXT    NOT NULL,
  gender        TEXT    NOT NULL CHECK (gender IN ('male', 'female')),
  phone         TEXT    NOT NULL,
  address       TEXT,
  created_at    TEXT    NOT NULL,
  updated_at    TEXT    NOT NULL,
  created_by    INTEGER,
  updated_by    INTEGER
);

CREATE TABLE IF NOT EXISTS departments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL COLLATE NOCASE UNIQUE,
  description TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  created_by  INTEGER,
  updated_by  INTEGER
);

CREATE TABLE IF NOT EXISTS doctors (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL UNIQUE REFERENCES users (id),
  department_id    INTEGER NOT NULL REFERENCES departments (id),
  specialization   TEXT,
  consultation_fee REAL    NOT NULL CHECK (consultation_fee >= 0),
  created_at       TEXT    NOT NULL,
  updated_at       TEXT    NOT NULL,
  created_by       INTEGER,
  updated_by       INTEGER
);

CREATE TABLE IF NOT EXISTS doctor_availability (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  doctor_id   INTEGER NOT NULL REFERENCES doctors (id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),  -- 0 = Sunday
  start_time  TEXT    NOT NULL,                                       -- 'HH:MM' local time
  end_time    TEXT    NOT NULL,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL,
  created_by  INTEGER,
  updated_by  INTEGER
);

CREATE TABLE IF NOT EXISTS appointments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL REFERENCES patients (id),
  doctor_id  INTEGER NOT NULL REFERENCES doctors (id),
  start_at   TEXT    NOT NULL,
  end_at     TEXT    NOT NULL,
  status     TEXT    NOT NULL CHECK (status IN ('pending', 'confirmed', 'cancelled', 'completed', 'no_show')),
  reason     TEXT,
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL,
  created_by INTEGER REFERENCES users (id),
  updated_by INTEGER
);

-- SRS 7.4 / NFR-9: one active booking per doctor and start time. Cancelled
-- appointments do not count, so a cancelled slot can be booked again.
CREATE UNIQUE INDEX IF NOT EXISTS ux_appointments_doctor_slot
  ON appointments (doctor_id, start_at) WHERE status <> 'cancelled';
CREATE INDEX IF NOT EXISTS ix_appointments_start ON appointments (start_at);
CREATE INDEX IF NOT EXISTS ix_appointments_patient ON appointments (patient_id);

CREATE TABLE IF NOT EXISTS medical_records (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  appointment_id INTEGER NOT NULL UNIQUE REFERENCES appointments (id),
  symptoms       TEXT,
  diagnosis      TEXT    NOT NULL,
  notes          TEXT,
  created_at     TEXT    NOT NULL,
  updated_at     TEXT    NOT NULL,
  created_by     INTEGER,
  updated_by     INTEGER
);

CREATE TABLE IF NOT EXISTS prescription_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id  INTEGER NOT NULL REFERENCES medical_records (id) ON DELETE CASCADE,
  medicine   TEXT    NOT NULL,
  dosage     TEXT    NOT NULL,
  frequency  TEXT    NOT NULL,
  duration   TEXT    NOT NULL,
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL,
  created_by INTEGER,
  updated_by INTEGER
);

CREATE TABLE IF NOT EXISTS invoices (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  appointment_id INTEGER NOT NULL UNIQUE REFERENCES appointments (id),
  total          REAL    NOT NULL CHECK (total >= 0),
  status         TEXT    NOT NULL CHECK (status IN ('unpaid', 'paid')),
  payment_method TEXT    CHECK (payment_method IN ('cash', 'card')),
  paid_at        TEXT,
  created_at     TEXT    NOT NULL,
  updated_at     TEXT    NOT NULL,
  created_by     INTEGER,
  updated_by     INTEGER
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id  INTEGER NOT NULL REFERENCES invoices (id) ON DELETE CASCADE,
  description TEXT    NOT NULL,
  amount      REAL    NOT NULL CHECK (amount >= 0),
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL,
  created_by  INTEGER,
  updated_by  INTEGER
);
