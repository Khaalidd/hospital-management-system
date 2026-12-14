/** Landing page (route "/"): hospital introduction, departments and doctors (FR-3.5). */
import { CONFIG } from '../../core/config.js';
import { departmentService } from '../../services/departmentService.js';
import { doctorService } from '../../services/doctorService.js';
import { panel } from '../../components/layout.js';
import { withLoading, emptyBlock } from '../../components/feedback.js';
import { h, mount, link } from '../../utils/dom.js';
import { doctorName, formatMoney } from '../../utils/format.js';

export default async function render({ container, user }) {
  const directory = h('div');
  mount(container,
    h('div', { class: 'landing-hero' },
      h('h1', {}, CONFIG.appName),
      h('p', {}, 'Book appointments with our doctors, view your medical records and prescriptions, and check your invoices online. '
        + 'Hospital staff use the same system to manage patients, schedules and billing.'),
      h('div', { class: 'btn-group' }, user
        ? [link('/dashboard', 'Go to dashboard', { class: 'btn btn-primary' })]
        : [
          link('/login', 'Log in', { class: 'btn btn-primary' }),
          link('/register', 'Register as a new patient', { class: 'btn' }),
        ])),
    h('h2', {}, 'Departments and doctors'),
    directory);

  await withLoading(directory,
    () => Promise.all([departmentService.list(), doctorService.list()]),
    ([departments, doctors]) => {
      if (!departments.length) return emptyBlock('No departments have been set up yet.');
      return h('div', { class: 'dept-list' }, departments.map((dept) => {
        const list = doctors.filter((d) => d.department_id === dept.id);
        return panel(dept.name, h('div', { class: 'dept-item' },
          h('p', { class: 'muted' }, dept.description || ''),
          list.length
            ? h('ul', {}, list.map((d) => h('li', {},
              h('strong', {}, doctorName(d.full_name)), ` — ${d.specialization || 'General'}`,
              h('span', { class: 'muted small' }, ` (consultation ${formatMoney(d.consultation_fee)})`))))
            : h('p', { class: 'muted small' }, 'No doctors listed yet.')));
      }));
    });
}
