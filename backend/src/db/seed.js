/**
 * Test data (SRS 7.5): one Admin, one Receptionist, 5 departments, 8 doctors
 * with Sunday-Thursday 09:00-13:00 availability, 30 patients and about 40
 * appointments around today in all five statuses, with records and invoices
 * for completed visits. Dates are relative to "today" so the data stays fresh.
 * A fixed random seed keeps the data the same on every reset.
 *
 * Runs automatically when the server starts with an empty database, and
 * again with `npm run db:reset`.
 */
import { CONFIG } from '../config.js';
import { todayIn, addDays, dayOfWeek, zonedToUtc } from '../shared/time.js';
import { hashPassword } from '../lib/security.js';
import { sql, insert, update } from './database.js';
import { mrnFor } from '../routes/auth.js';

// Login accounts (also listed on the frontend's login page and in the README):
//   admin@hms.local / Admin@123, reception@hms.local / Reception@123,
//   doctor1..8@hms.local / Doctor@123, patient1..5@hms.local / Patient@123

const DEPARTMENTS = [
  ['Cardiology', 'Heart and blood vessel conditions, ECG and cardiac follow-up.'],
  ['Pediatrics', 'Medical care for infants, children and adolescents.'],
  ['Orthopedics', 'Bones, joints, fractures and sports injuries.'],
  ['Dermatology', 'Skin, hair and nail conditions.'],
  ['Internal Medicine', 'Adult general medicine, diabetes and digestive disorders.'],
];

const DOCTORS = [
  ['Ahmed Mansour', 0, 'Interventional Cardiology', 500],
  ['Mona Fathy', 0, 'Cardiac Imaging', 450],
  ['Karim Adel', 1, 'General Pediatrics', 350],
  ['Salma Hassan', 1, 'Neonatology', 400],
  ['Omar Nabil', 2, 'Sports Injuries', 450],
  ['Hana Youssef', 3, 'Clinical Dermatology', 300],
  ['Tarek Samir', 4, 'Diabetes and Endocrinology', 350],
  ['Laila Ibrahim', 4, 'Gastroenterology', 400],
];

const PATIENTS = [
  ['Mohamed Abdelrahman', 'male', '1988-03-14'], ['Fatma Ali', 'female', '1992-07-02'],
  ['Youssef Hamdy', 'male', '1979-11-23'], ['Aya Mostafa', 'female', '2001-01-30'],
  ['Mahmoud Sayed', 'male', '1965-05-18'], ['Nada Kamal', 'female', '1995-09-09'],
  ['Hassan Farouk', 'male', '1958-12-01'], ['Mariam Adel', 'female', '2015-04-21'],
  ['Ali Gamal', 'male', '1983-08-15'], ['Rana Samy', 'female', '1990-02-27'],
  ['Omar Khaled', 'male', '2010-06-12'], ['Heba Magdy', 'female', '1987-10-05'],
  ['Mostafa Ezzat', 'male', '1972-03-03'], ['Dina Wael', 'female', '1999-12-19'],
  ['Amr Fawzy', 'male', '1994-07-25'], ['Sara Nabil', 'female', '2004-05-11'],
  ['Ibrahim Lotfy', 'male', '1961-01-08'], ['Yasmin Tarek', 'female', '1985-06-17'],
  ['Khaled Reda', 'male', '1977-09-29'], ['Noha Salah', 'female', '1993-03-22'],
  ['Hossam Emad', 'male', '2012-11-02'], ['Reem Ashraf', 'female', '1998-08-08'],
  ['Sherif Anwar', 'male', '1969-04-14'], ['Laila Hany', 'female', '2018-02-06'],
  ['Tamer Fouad', 'male', '1986-12-30'], ['Salma Osama', 'female', '1991-10-13'],
  ['Walid Mounir', 'male', '1975-07-07'], ['Habiba Yasser', 'female', '2007-09-16'],
  ['Adel Shawky', 'male', '1955-02-25'], ['Menna Hesham', 'female', '2000-04-04'],
];

const STREETS = ['Tahrir St, Dokki, Giza', 'Abbas El Akkad St, Nasr City, Cairo', 'El Haram St, Giza',
  '26th of July Corridor, 6th of October City', 'Makram Ebeid St, Nasr City, Cairo', 'Gameat El Dewal St, Mohandessin, Giza'];

const MEDICINES = [
  ['Paracetamol 500 mg', '1 tablet', 'Every 8 hours', '5 days'],
  ['Amoxicillin 500 mg', '1 capsule', 'Every 8 hours', '7 days'],
  ['Omeprazole 20 mg', '1 capsule', 'Once daily before breakfast', '14 days'],
  ['Ibuprofen 400 mg', '1 tablet', 'Every 12 hours after meals', '5 days'],
  ['Metformin 500 mg', '1 tablet', 'Twice daily with meals', '30 days'],
  ['Cetirizine 10 mg', '1 tablet', 'Once daily at night', '10 days'],
  ['Hydrocortisone cream 1%', 'Thin layer', 'Twice daily', '7 days'],
  ['Bisoprolol 5 mg', '1 tablet', 'Once daily', '30 days'],
];

const DIAGNOSES = [
  ['Fever and sore throat', 'Acute pharyngitis', 'Advised rest and fluids.'],
  ['Chest discomfort on exertion', 'Stable angina, follow-up ECG requested', 'Avoid heavy exertion until review.'],
  ['Knee pain after football', 'Mild knee sprain', 'Ice, rest and elevation for one week.'],
  ['Itchy rash on forearms', 'Contact dermatitis', 'Avoid the suspected detergent.'],
  ['Heartburn after meals', 'Gastro-oesophageal reflux', 'Smaller meals; avoid late dinners.'],
  ['High blood sugar readings', 'Type 2 diabetes, poorly controlled', 'Diet plan given; repeat HbA1c in 3 months.'],
  ['Persistent cough', 'Upper respiratory tract infection', 'Return if fever persists over 3 days.'],
];

const REASONS = ['Follow-up visit', 'New complaint', 'Routine check-up', 'Review of test results', 'Persistent pain', ''];

/** Small deterministic PRNG (mulberry32). */
function createRandom(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORKING_DAYS = [0, 1, 2, 3, 4]; // Sunday-Thursday
const SLOT_TIMES = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30'];

function nearestWorkingDay(date, direction) {
  let d = date;
  while (!WORKING_DAYS.includes(dayOfWeek(d))) d = addDays(d, direction);
  return d;
}

/** Fills an empty database with the test data, in one transaction. */
export function seedDatabase(db, now = new Date()) {
  db.transaction(() => seed(db, now))();
}

function seed(db, now) {
  const rand = createRandom(20261213);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const tz = CONFIG.timeZone;
  const today = todayIn(tz, now);
  const setTimes = (table, row, iso) => sql(db, `UPDATE ${table} SET created_at = ?, updated_at = ? WHERE id = ?`).run(iso, iso, row.id);

  // Staff accounts
  const admin = insert(db, 'users', {
    email: 'admin@hms.local', role: 'admin', full_name: 'Hany Abdelaziz', phone: '+20 100 000 0001',
    is_active: true, password_hash: hashPassword('Admin@123'),
  });
  const reception = insert(db, 'users', {
    email: 'reception@hms.local', role: 'receptionist', full_name: 'Nour Saleh', phone: '+20 100 000 0002',
    is_active: true, password_hash: hashPassword('Reception@123'),
  }, admin.id);

  const departments = DEPARTMENTS.map(([name, description]) => insert(db, 'departments', { name, description }, admin.id));

  const doctorPassword = hashPassword('Doctor@123');
  const doctors = DOCTORS.map(([name, deptIndex, specialization, fee], i) => {
    const user = insert(db, 'users', {
      email: `doctor${i + 1}@hms.local`, role: 'doctor', full_name: name,
      phone: `+20 101 000 00${String(i + 10)}`, is_active: true, password_hash: doctorPassword,
    }, admin.id);
    const doctor = insert(db, 'doctors', {
      user_id: user.id, department_id: departments[deptIndex].id, specialization, consultation_fee: fee,
    }, admin.id);
    for (const day of WORKING_DAYS) {
      insert(db, 'doctor_availability', {
        doctor_id: doctor.id, day_of_week: day, start_time: '09:00', end_time: '13:00',
      }, admin.id);
    }
    return { ...doctor, userId: user.id, fee };
  });

  // Patients: the first five can log in (patient1..5@hms.local)
  const patientPassword = hashPassword('Patient@123');
  const patients = [];
  for (const [i, [name, gender, dob]] of PATIENTS.entries()) {
    let userId = null;
    const phone = `+20 1${i % 3} ${String(10000000 + i * 104729).slice(-8)}`;
    if (i < 5) {
      const user = insert(db, 'users', {
        email: `patient${i + 1}@hms.local`, role: 'patient', full_name: name, phone,
        is_active: true, password_hash: patientPassword,
      });
      userId = user.id;
    }
    const patient = insert(db, 'patients', {
      user_id: userId, mrn: null, full_name: name, date_of_birth: dob, gender, phone,
      address: `${10 + i} ${STREETS[i % STREETS.length]}`,
    }, admin.id);
    patients.push(update(db, 'patients', patient.id, { mrn: mrnFor(patient.id) }, admin.id));
  }

  const used = new Set();
  const book = (patient, doctor, date, time, status) => {
    const key = `${doctor.id}|${date}|${time}`;
    if (used.has(key)) return null;
    used.add(key);
    const start = zonedToUtc(date, time, tz);
    const appt = insert(db, 'appointments', {
      patient_id: patient.id, doctor_id: doctor.id, start_at: start.toISOString(),
      end_at: new Date(start.getTime() + CONFIG.slotMinutes * 60000).toISOString(),
      status, reason: pick(REASONS), created_by: patient.user_id || reception.id,
    }, patient.user_id || reception.id);
    setTimes('appointments', appt, new Date(start.getTime() - 3 * 86400000).toISOString());
    if (status === 'completed') addRecordAndInvoice(appt, doctor, start);
    return appt;
  };

  const addRecordAndInvoice = (appt, doctor, start) => {
    const [symptoms, diagnosis, notes] = pick(DIAGNOSES);
    const record = insert(db, 'medical_records', {
      appointment_id: appt.id, symptoms, diagnosis, notes,
    }, doctor.userId);
    setTimes('medical_records', record, new Date(start.getTime() + 25 * 60000).toISOString());
    const itemCount = 1 + Math.floor(rand() * 2);
    for (let k = 0; k < itemCount; k += 1) {
      const [medicine, dosage, frequency, duration] = pick(MEDICINES);
      insert(db, 'prescription_items', { record_id: record.id, medicine, dosage, frequency, duration }, doctor.userId);
    }
    const items = [{ description: 'Consultation fee', amount: doctor.fee }];
    if (rand() < 0.3) items.push({ description: 'ECG', amount: 150 });
    const total = items.reduce((s, it) => s + it.amount, 0);
    const paid = rand() < 0.7;
    const invoice = insert(db, 'invoices', {
      appointment_id: appt.id, total, status: paid ? 'paid' : 'unpaid',
      payment_method: paid ? pick(['cash', 'card']) : null,
      paid_at: paid ? new Date(start.getTime() + 60 * 60000).toISOString() : null,
    }, reception.id);
    setTimes('invoices', invoice, new Date(start.getTime() + 40 * 60000).toISOString());
    for (const item of items) insert(db, 'invoice_items', { invoice_id: invoice.id, ...item }, reception.id);
  };

  // Fixed scenarios for the sample accounts, so every status is present.
  const [p1, p2] = patients;
  const [d1] = doctors;
  const lastWorkday = nearestWorkingDay(addDays(today, -1), -1);
  const prevWorkday = nearestWorkingDay(addDays(lastWorkday, -5), -1);
  const nextWorkday = nearestWorkingDay(addDays(today, 1), 1);
  const laterWorkday = nearestWorkingDay(addDays(nextWorkday, 4), 1);
  book(p1, d1, prevWorkday, '09:00', 'completed');
  book(p1, doctors[6], prevWorkday, '11:00', 'completed');
  book(p1, doctors[2], lastWorkday, '10:00', 'no_show');
  book(p1, doctors[5], lastWorkday, '12:00', 'cancelled');
  book(p1, d1, laterWorkday, '10:30', 'confirmed');
  book(p1, doctors[4], nextWorkday, '09:30', 'pending');
  book(p2, d1, lastWorkday, '11:30', 'confirmed'); // left open: Dr. Ahmed can still complete it
  if (WORKING_DAYS.includes(dayOfWeek(today))) {
    book(patients[2], d1, today, '09:00', 'confirmed');
    book(patients[3], d1, today, '09:30', 'pending');
    book(patients[4], d1, today, '11:00', 'confirmed');
    book(patients[5], doctors[2], today, '10:00', 'confirmed');
    book(patients[6], doctors[6], today, '12:00', 'pending');
  }

  // Random appointments around today until there are about 40.
  const countAppointments = () => sql(db, 'SELECT COUNT(*) AS n FROM appointments').get().n;
  let guard = 0;
  while (countAppointments() < 40 && guard < 500) {
    guard += 1;
    const offset = Math.floor(rand() * 21) - 12; // 12 days back to 8 days ahead
    const date = addDays(today, offset);
    if (!WORKING_DAYS.includes(dayOfWeek(date)) || date === today) continue;
    const r = rand();
    let status;
    if (date < today) status = r < 0.6 ? 'completed' : r < 0.8 ? 'cancelled' : 'no_show';
    else status = r < 0.5 ? 'pending' : r < 0.9 ? 'confirmed' : 'cancelled';
    book(pick(patients.slice(1)), pick(doctors), date, pick(SLOT_TIMES), status);
  }
}
