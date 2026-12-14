/**
 * Status action buttons for one appointment (Confirm / Cancel / Complete /
 * Mark no-show). Which buttons appear comes from the shared transition table,
 * so the UI and the backend apply the same rules (SRS 6.1).
 */
import { APPOINTMENT_STATUS as S } from '../../core/domain.js';
import { availableTransitions } from '../../core/appointmentRules.js';
import { appointmentService } from '../../services/appointmentService.js';
import { confirmDialog } from '../../components/modal.js';
import { notify } from '../../components/feedback.js';
import { h } from '../../utils/dom.js';
import { formatDateTime } from '../../utils/format.js';

const NEEDS_CONFIRMATION = {
  [S.CANCELLED]: { title: 'Cancel appointment', verb: 'cancel', confirmLabel: 'Cancel appointment', danger: true },
  [S.NO_SHOW]: { title: 'Record no-show', verb: 'mark as no-show', confirmLabel: 'Mark no-show', danger: true },
  [S.COMPLETED]: { title: 'Complete visit', verb: 'mark as completed', confirmLabel: 'Complete visit', danger: false },
};

const DONE_MESSAGE = {
  [S.CONFIRMED]: 'Appointment confirmed.',
  [S.CANCELLED]: 'Appointment cancelled. The time slot is free again.',
  [S.COMPLETED]: 'Visit marked as completed.',
  [S.NO_SHOW]: 'Appointment marked as no-show.',
};

const VARIANT = {
  [S.CONFIRMED]: 'primary', [S.COMPLETED]: 'success', [S.CANCELLED]: 'danger', [S.NO_SHOW]: '',
};

/** Returns a button group, or null when the user has no action on this appointment. */
export function appointmentActions(appointment, user, onChanged, { small = true } = {}) {
  const transitions = availableTransitions(appointment, user);
  if (!transitions.length) return null;
  return h('div', { class: 'btn-group' }, transitions.map((t) => {
    const button = h('button', {
      type: 'button',
      class: `btn ${small ? 'btn-small' : ''} ${VARIANT[t.to] ? `btn-${VARIANT[t.to]}` : ''}`,
      onClick: async () => {
        const ask = NEEDS_CONFIRMATION[t.to];
        if (ask) {
          const yes = await confirmDialog({
            title: ask.title,
            message: `Do you want to ${ask.verb} the appointment of ${appointment.patient.full_name} on ${formatDateTime(appointment.start_at)}?`,
            confirmLabel: ask.confirmLabel,
            cancelLabel: 'Go back',
            danger: ask.danger,
          });
          if (!yes) return;
        }
        button.disabled = true;
        try {
          const updated = await appointmentService.changeStatus(appointment.id, t.to);
          notify(DONE_MESSAGE[updated.status]);
          onChanged(updated);
        } catch (error) {
          notify(error.detail || 'The change could not be saved.', 'error', 7000);
          button.disabled = false;
        }
      },
    }, t.action);
    return button;
  }));
}
