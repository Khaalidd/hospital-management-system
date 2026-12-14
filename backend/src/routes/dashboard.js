/** Role-specific dashboard data (M7: FR-7.1 - FR-7.4). */
import { CONFIG } from '../config.js';
import { ROLES } from '../shared/domain.js';
import { todayIn, zonedToUtc, addDays } from '../shared/time.js';
import { sql } from '../db/database.js';
import { appointmentView, APPOINTMENT_SELECT } from '../lib/serializers.js';
import { ok, toMoney } from './common.js';

const count = (db, text, ...params) => sql(db, `SELECT COUNT(*) AS n ${text}`).get(...params).n;

export const dashboardRoutes = [
  {
    method: 'GET',
    path: '/dashboard',
    auth: 'any',
    handler({ db, user, now }) {
      const tz = CONFIG.timeZone;
      const today = todayIn(tz, now);
      // Today in the hospital's zone, as a UTC range [dayStart, dayEnd).
      const dayStart = zonedToUtc(today, '00:00', tz).toISOString();
      const dayEnd = zonedToUtc(addDays(today, 1), '00:00', tz).toISOString();
      const nowIso = now.toISOString();
      const unpaid = sql(db, "SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS total FROM invoices WHERE status = 'unpaid'").get();
      const result = { role: user.role, today };

      const appointments = (where, ...params) => sql(db, `${APPOINTMENT_SELECT} WHERE ${where} ORDER BY a.start_at, a.id`)
        .all(...params).map(appointmentView);
      const todayWhere = 'a.start_at >= ? AND a.start_at < ?';
      const countToday = (extra, ...params) => count(db,
        `FROM appointments a WHERE ${todayWhere} ${extra}`, dayStart, dayEnd, ...params);

      if (user.role === ROLES.ADMIN) {
        result.counts = {
          patients: count(db, 'FROM patients'),
          doctors: count(db, 'FROM doctors d JOIN users u ON u.id = d.user_id WHERE u.is_active = 1'),
          appointments_today: countToday("AND a.status <> 'cancelled'"),
          unpaid_invoices: unpaid.n,
          unpaid_total: toMoney(unpaid.total),
          staff_accounts: count(db, "FROM users WHERE role <> 'patient' AND is_active = 1"),
        };
        result.today_appointments = appointments(todayWhere, dayStart, dayEnd);
      } else if (user.role === ROLES.RECEPTIONIST) {
        result.counts = {
          appointments_today: countToday("AND a.status <> 'cancelled'"),
          pending_today: countToday("AND a.status = 'pending'"),
          unpaid_invoices: unpaid.n,
          unpaid_total: toMoney(unpaid.total),
        };
        result.today_appointments = appointments(todayWhere, dayStart, dayEnd);
      } else if (user.role === ROLES.DOCTOR) {
        const own = 'AND a.doctor_id = ?';
        // Confirmed visits from earlier days that the doctor has not closed yet.
        const openWhere = "a.doctor_id = ? AND a.status = 'confirmed' AND a.start_at < ?";
        result.counts = {
          appointments_today: countToday(`${own} AND a.status <> 'cancelled'`, user.doctor_id),
          pending_today: countToday(`${own} AND a.status = 'pending'`, user.doctor_id),
          completed_today: countToday(`${own} AND a.status = 'completed'`, user.doctor_id),
          open_past: count(db, `FROM appointments a WHERE ${openWhere}`, user.doctor_id, dayStart),
        };
        result.today_appointments = appointments(`${todayWhere} ${own}`, dayStart, dayEnd, user.doctor_id);
        result.open_past_appointments = appointments(openWhere, user.doctor_id, dayStart);
      } else {
        const upcomingWhere = "a.patient_id = ? AND a.status IN ('pending', 'confirmed') AND a.start_at >= ?";
        result.counts = {
          upcoming: count(db, `FROM appointments a WHERE ${upcomingWhere}`, user.patient_id, nowIso),
          records: count(db, 'FROM medical_records r JOIN appointments a ON a.id = r.appointment_id WHERE a.patient_id = ?', user.patient_id),
          unpaid_invoices: count(db, "FROM invoices i JOIN appointments a ON a.id = i.appointment_id WHERE i.status = 'unpaid' AND a.patient_id = ?", user.patient_id),
        };
        result.upcoming_appointments = appointments(upcomingWhere, user.patient_id, nowIso);
      }
      return ok(result);
    },
  },
];
