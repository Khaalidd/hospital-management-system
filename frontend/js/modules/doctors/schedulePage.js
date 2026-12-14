/** Weekly availability editor (FR-3.3, UC-10). Slots of 30 minutes are generated from these periods (FR-3.4). */
import { CONFIG } from '../../core/config.js';
import { DAY_NAMES } from '../../core/domain.js';
import { doctorService } from '../../services/doctorService.js';
import { pageHeader, panel } from '../../components/layout.js';
import { notify, alertBox } from '../../components/feedback.js';
import { h, mount } from '../../utils/dom.js';
import { doctorName } from '../../utils/format.js';
import { isValidTimeString, timeToMinutes } from '../../utils/time.js';

function slotCount(start, end) {
  if (!isValidTimeString(start) || !isValidTimeString(end)) return 0;
  return Math.max(Math.floor((timeToMinutes(end) - timeToMinutes(start)) / CONFIG.slotMinutes), 0);
}

export default async function render({ container, params }) {
  const doctor = await doctorService.get(params.id);
  const availability = await doctorService.getAvailability(params.id);

  const tbody = h('tbody');
  const message = h('div');
  const summary = h('div');

  function updateSummary() {
    const rows = [...tbody.querySelectorAll('tr')].map(readRow);
    const perDay = DAY_NAMES.map((name, day) => {
      const periods = rows.filter((r) => r.day_of_week === day);
      const slots = periods.reduce((s, r) => s + slotCount(r.start_time, r.end_time), 0);
      return { name, periods, slots };
    });
    mount(summary, h('table', { class: 'detail-table' }, h('tbody', {}, perDay.map((d) => h('tr', {},
      h('th', { scope: 'row' }, d.name),
      h('td', {}, d.periods.length
        ? `${d.periods.map((p) => `${p.start_time}–${p.end_time}`).join(', ')} · ${d.slots} slot(s)`
        : h('span', { class: 'muted' }, 'Not available')))))));
  }

  function readRow(tr) {
    return {
      day_of_week: Number(tr.querySelector('select').value),
      start_time: tr.querySelector('input[name="start_time"]').value,
      end_time: tr.querySelector('input[name="end_time"]').value,
    };
  }

  function addRow(values = { day_of_week: 0, start_time: '09:00', end_time: '13:00' }) {
    const tr = h('tr', {},
      h('td', { 'data-label': 'Day' }, h('select', { 'aria-label': 'Day', onChange: updateSummary },
        DAY_NAMES.map((name, i) => h('option', { value: i, selected: i === Number(values.day_of_week) }, name)))),
      h('td', { 'data-label': 'From' }, h('input', {
        type: 'time', name: 'start_time', value: values.start_time, step: 1800, 'aria-label': 'From', onInput: updateSummary,
      })),
      h('td', { 'data-label': 'To' }, h('input', {
        type: 'time', name: 'end_time', value: values.end_time, step: 1800, 'aria-label': 'To', onInput: updateSummary,
      })),
      h('td', { class: 'actions' }, h('button', {
        type: 'button', class: 'btn btn-small', onClick: () => { tr.remove(); updateSummary(); },
      }, 'Remove')));
    tbody.append(tr);
    updateSummary();
  }

  availability.forEach((a) => addRow(a));

  const save = h('button', { type: 'button', class: 'btn btn-primary' }, 'Save availability');
  save.addEventListener('click', async () => {
    const rows = [...tbody.querySelectorAll('tr')].map(readRow);
    const bad = rows.find((r) => !isValidTimeString(r.start_time) || !isValidTimeString(r.end_time));
    if (bad) {
      mount(message, alertBox(`${DAY_NAMES[bad.day_of_week]}: enter both times as HH:MM.`));
      return;
    }
    save.disabled = true;
    try {
      const saved = await doctorService.saveAvailability(doctor.id, rows);
      mount(message, alertBox(`Availability saved: ${saved.length} period(s) per week.`, 'success'));
      notify('Weekly availability saved.');
    } catch (error) {
      mount(message, alertBox(error.detail || 'Could not save the availability.'));
    } finally {
      save.disabled = false;
    }
  });

  mount(container,
    pageHeader(`Weekly availability — ${doctorName(doctor.full_name)}`, {
      subtitle: `${doctor.department_name} · appointments are ${CONFIG.slotMinutes}-minute slots generated from these periods`,
      back: { path: '/doctors', label: 'Doctors' },
    }),
    message,
    h('div', { class: 'grid-main-side' },
      panel('Working periods', h('div', {},
        h('div', { class: 'table-wrap' }, h('table', { class: 'data-table items-table' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Day'), h('th', {}, 'From'), h('th', {}, 'To'), h('th', {}, ''))),
          tbody)),
        h('div', { class: 'form-actions' },
          h('button', { type: 'button', class: 'btn', onClick: () => addRow() }, '+ Add period'),
          save),
        h('p', { class: 'small muted mt-1' },
          'Saving replaces the whole weekly schedule. Existing appointments are kept. Periods on the same day must not overlap.'))),
      panel('Week overview', summary)));
}
