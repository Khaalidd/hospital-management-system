/**
 * Booking wizard (FR-4.1, FR-4.2, UC-03):
 *   [patient (reception only)] -> department -> doctor -> date and free slot -> confirm.
 * If the slot is taken meanwhile, the API answers 409 and the slot list refreshes (AT-4).
 */
import { CONFIG } from '../../core/config.js';
import { ROLES, DAY_NAMES } from '../../core/domain.js';
import { departmentService } from '../../services/departmentService.js';
import { doctorService } from '../../services/doctorService.js';
import { patientService } from '../../services/patientService.js';
import { appointmentService } from '../../services/appointmentService.js';
import { pageHeader, panel, detailList } from '../../components/layout.js';
import {
  notify, alertBox, loadingBlock, emptyBlock, errorBlock,
} from '../../components/feedback.js';
import { h, mount } from '../../utils/dom.js';
import {
  doctorName, formatMoney, formatLongDate, formatPlainDate, ageFrom,
} from '../../utils/format.js';
import { todayIn, addDays, dayOfWeek } from '../../utils/time.js';

const STEP_LABELS = {
  patient: 'Patient', department: 'Department', doctor: 'Doctor', time: 'Date and time', confirm: 'Confirm',
};

function choiceList(items, render, onPick, selectedId) {
  return h('ul', { class: 'choice-list' }, items.map((item) => h('li', {},
    h('button', {
      type: 'button', class: 'choice', 'aria-pressed': String(item.id === selectedId), onClick: () => onPick(item),
    }, render(item)))));
}

export default async function render({ container, query, user, navigate }) {
  const isReception = user.role === ROLES.RECEPTIONIST;
  const tz = CONFIG.timeZone;
  const today = todayIn(tz);
  const [departments, doctors] = await Promise.all([departmentService.list(), doctorService.list()]);

  const state = {
    patient: null, departmentId: null, doctor: null, availability: [], date: '', slot: null, reason: '', timeDone: false, notice: null,
  };
  if (isReception && query.patient_id) {
    state.patient = await patientService.get(query.patient_id).catch(() => null);
  }
  const preDoctor = doctors.find((d) => String(d.id) === String(query.doctor_id));
  if (preDoctor) {
    state.departmentId = preDoctor.department_id;
    state.doctor = preDoctor;
  } else if (departments.some((d) => String(d.id) === String(query.department_id))) {
    state.departmentId = Number(query.department_id);
  }

  const steps = isReception ? ['patient', 'department', 'doctor', 'time', 'confirm'] : ['department', 'doctor', 'time', 'confirm'];
  const done = {
    patient: () => Boolean(state.patient),
    department: () => Boolean(state.departmentId),
    doctor: () => Boolean(state.doctor),
    time: () => Boolean(state.slot) && state.timeDone,
    confirm: () => false,
  };
  const currentStep = () => steps.find((s) => !done[s]());

  const stepper = h('ol', { class: 'steps', 'aria-label': 'Booking steps' });
  const body = h('div', { class: 'stack' });
  mount(container,
    pageHeader('Book appointment', { subtitle: `Appointments are ${CONFIG.slotMinutes}-minute slots. Times are ${tz.replace('_', ' ')} time.` }),
    stepper,
    body);

  /** Clears a step and every later step, then redraws. */
  function reset(step) {
    const from = steps.indexOf(step);
    for (const s of steps.slice(from)) {
      if (s === 'patient') state.patient = null;
      if (s === 'department') state.departmentId = null;
      if (s === 'doctor') { state.doctor = null; state.availability = []; }
      if (s === 'time') { state.slot = null; state.timeDone = false; }
    }
    draw();
  }

  function summaryRow(step, text) {
    return h('div', { class: 'panel' }, h('div', { class: 'panel-header' },
      h('h2', { class: 'panel-title' }, `${STEP_LABELS[step]}: `, h('span', { style: { fontWeight: 'normal' } }, text)),
      h('button', { type: 'button', class: 'btn btn-small', onClick: () => reset(step) }, 'Change')));
  }

  function patientStep() {
    const results = h('div', { class: 'mt-1' });
    const input = h('input', { type: 'search', placeholder: 'Name, MRN or phone', 'aria-label': 'Find patient' });
    const search = async () => {
      mount(results, loadingBlock('Searching...'));
      try {
        const data = await patientService.list({ q: input.value.trim(), page_size: 10 });
        mount(results, data.items.length
          ? choiceList(data.items, (p) => [h('span', {}, h('strong', {}, p.full_name), ` · ${p.mrn}`),
            h('span', { class: 'muted' }, `${p.phone} · age ${ageFrom(p.date_of_birth)}`)], (p) => { state.patient = p; draw(); })
          : emptyBlock('No patient found. Register the patient first.'));
      } catch (error) {
        mount(results, errorBlock(error, search));
      }
    };
    const form = h('form', {
      class: 'filters', role: 'search', onSubmit: (e) => { e.preventDefault(); search(); },
    },
    h('div', { class: 'form-row grow' }, h('label', {}, 'Find the patient'), input),
    h('button', { type: 'submit', class: 'btn btn-primary' }, 'Search'),
    h('button', {
      type: 'button',
      class: 'btn',
      onClick: async () => {
        const { openPatientForm } = await import('../patients/patientForm.js');
        openPatientForm({ onSaved: (p) => { state.patient = p; draw(); } });
      },
    }, 'Register new patient'));
    setTimeout(() => input.focus(), 0);
    return panel('1. Select the patient', h('div', {}, form, results));
  }

  function departmentStep(number) {
    const withDoctors = departments.filter((d) => doctors.some((doc) => doc.department_id === d.id));
    return panel(`${number}. Choose a department`, withDoctors.length
      ? choiceList(withDoctors, (d) => [h('strong', {}, d.name), h('span', { class: 'muted' }, d.description || '')],
        (d) => { state.departmentId = d.id; draw(); }, state.departmentId)
      : emptyBlock('No departments with doctors are available.'));
  }

  function doctorStep(number) {
    const list = doctors.filter((d) => d.department_id === state.departmentId);
    return panel(`${number}. Choose a doctor`, list.length
      ? choiceList(list, (d) => [h('span', {}, h('strong', {}, doctorName(d.full_name)), ` · ${d.specialization || 'General'}`),
        h('span', {}, `Consultation ${formatMoney(d.consultation_fee)}`)], (d) => { state.doctor = d; draw(); })
      : emptyBlock('No doctors in this department.'));
  }

  function timeStep(number) {
    const slotsBox = h('div', { class: 'mt-1' });
    const availabilityText = h('span', { class: 'small muted' }, 'Loading working hours...');
    const dateInput = h('input', {
      type: 'date', id: 'booking-date', min: today, value: state.date, 'aria-describedby': 'booking-hours',
    });
    const reason = h('textarea', {
      id: 'booking-reason', rows: 2, maxlength: 255, placeholder: 'Optional, e.g. follow-up visit',
    }, state.reason);
    const next = h('button', { type: 'button', class: 'btn btn-primary', disabled: !state.slot }, 'Continue');
    next.addEventListener('click', () => {
      state.reason = reason.value.trim();
      state.timeDone = true;
      draw();
    });

    async function loadSlots() {
      state.date = dateInput.value;
      state.slot = null;
      next.disabled = true;
      if (!state.date) {
        mount(slotsBox, emptyBlock('Choose a date to see the free times.'));
        return;
      }
      if (state.date < today) {
        mount(slotsBox, alertBox('Choose today or a later date.'));
        return;
      }
      mount(slotsBox, loadingBlock('Loading free times...'));
      try {
        const { slots } = await doctorService.getFreeSlots(state.doctor.id, state.date);
        if (!slots.length) {
          mount(slotsBox, emptyBlock(`No free times on ${formatLongDate(state.date)}. Try another date.`));
          return;
        }
        const buttons = slots.map((s) => h('button', {
          type: 'button',
          class: 'btn slot',
          'aria-pressed': 'false',
          onClick: (e) => {
            buttons.forEach((b) => b.setAttribute('aria-pressed', 'false'));
            e.currentTarget.setAttribute('aria-pressed', 'true');
            state.slot = s;
            next.disabled = false;
          },
        }, s.time));
        mount(slotsBox, h('div', {},
          h('p', { class: 'small' }, `${slots.length} free time(s) on ${formatLongDate(state.date)}:`),
          h('div', { class: 'slot-grid', role: 'group', 'aria-label': 'Free times' }, buttons)));
      } catch (error) {
        mount(slotsBox, errorBlock(error, loadSlots));
      }
    }

    dateInput.addEventListener('change', loadSlots);

    (async () => {
      try {
        state.availability = await doctorService.getAvailability(state.doctor.id);
        const days = [...new Set(state.availability.map((a) => a.day_of_week))];
        availabilityText.textContent = state.availability.length
          ? `Working hours: ${state.availability.map((a) => `${DAY_NAMES[a.day_of_week]} ${a.start_time}–${a.end_time}`).join(', ')}.`
          : 'This doctor has no working hours set yet.';
        if (!state.date && days.length) {
          // Suggest the first working day in the next two weeks that still has a free time.
          mount(slotsBox, loadingBlock('Finding the next free time...'));
          let suggestion = null;
          for (let i = 0, d = today; i < 14 && !suggestion; i += 1, d = addDays(d, 1)) {
            if (!days.includes(dayOfWeek(d))) continue;
            const { slots } = await doctorService.getFreeSlots(state.doctor.id, d);
            if (slots.length) suggestion = d;
          }
          dateInput.value = suggestion || today;
        }
        await loadSlots();
      } catch (error) {
        availabilityText.textContent = error.detail || 'Could not load working hours.';
      }
    })();

    return panel(`${number}. Choose the date and time`, h('div', {},
      state.notice ? alertBox(state.notice, 'warning') : null,
      h('p', { id: 'booking-hours' }, `${doctorName(state.doctor.full_name)} — `, availabilityText),
      h('div', { class: 'form-grid' },
        h('div', { class: 'form-row' }, h('label', { for: 'booking-date' }, 'Date'), dateInput),
        h('div', { class: 'form-row' }, h('label', { for: 'booking-reason' }, 'Reason for visit'), reason)),
      slotsBox,
      h('div', { class: 'form-actions' }, next)));
  }

  function confirmStep(number) {
    const button = h('button', { type: 'button', class: 'btn btn-success' }, 'Confirm booking');
    const message = h('div');
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = 'Booking...';
      try {
        const appt = await appointmentService.book({
          doctor_id: state.doctor.id,
          start_at: state.slot.start_at,
          reason: state.reason,
          patient_id: isReception ? state.patient.id : undefined,
        });
        notify('Appointment booked. It is pending confirmation by the hospital.');
        navigate(`/appointments/${appt.id}`);
      } catch (error) {
        if (error.status === 409) {
          // AT-4: someone else took the slot; go back to the time step with fresh slots.
          state.notice = 'Sorry, that slot is no longer available. Please choose another time.';
          state.slot = null;
          state.timeDone = false;
          draw();
          return;
        }
        mount(message, alertBox(error.detail || 'The appointment could not be booked.'));
        button.disabled = false;
        button.textContent = 'Confirm booking';
      }
    });
    return panel(`${number}. Check and confirm`, h('div', {},
      message,
      detailList([
        isReception ? ['Patient', `${state.patient.full_name} (${state.patient.mrn})`] : ['Patient', user.full_name],
        ['Department', state.doctor.department_name],
        ['Doctor', `${doctorName(state.doctor.full_name)} · ${state.doctor.specialization || 'General'}`],
        ['Date', formatPlainDate(state.date)],
        ['Time', `${state.slot.time} (${CONFIG.slotMinutes} minutes)`],
        ['Reason', state.reason],
        ['Consultation fee', formatMoney(state.doctor.consultation_fee)],
      ]),
      h('div', { class: 'form-actions' }, button, h('button', { type: 'button', class: 'btn', onClick: () => reset('time') }, 'Back'))));
  }

  function draw() {
    const current = currentStep();
    mount(stepper, steps.map((s) => h('li', {
      class: s === current ? 'current' : (done[s]() ? 'done' : ''),
      'aria-current': s === current ? 'step' : null,
    }, `${steps.indexOf(s) + 1}. ${STEP_LABELS[s]}`)));

    const sections = [];
    for (const [i, step] of steps.entries()) {
      const n = i + 1;
      if (step !== current && done[step]()) {
        if (step === 'patient') sections.push(summaryRow(step, `${state.patient.full_name} (${state.patient.mrn})`));
        if (step === 'department') sections.push(summaryRow(step, departments.find((d) => d.id === state.departmentId)?.name || ''));
        if (step === 'doctor') sections.push(summaryRow(step, doctorName(state.doctor.full_name)));
        if (step === 'time') sections.push(summaryRow(step, `${formatPlainDate(state.date)} at ${state.slot.time}`));
        continue;
      }
      if (step === current) {
        if (step === 'patient') sections.push(patientStep());
        if (step === 'department') sections.push(departmentStep(n));
        if (step === 'doctor') sections.push(doctorStep(n));
        if (step === 'time') sections.push(timeStep(n));
        if (step === 'confirm') sections.push(confirmStep(n));
      }
      if (step === current) break;
    }
    mount(body, sections);
    if (current !== 'time') state.notice = null;
  }

  draw();
}
