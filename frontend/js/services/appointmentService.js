/** Appointment service (M4) including writing the visit's medical record (FR-5.1). */
import { api } from './api/apiClient.js';
import { ENDPOINTS } from './api/endpoints.js';

export const appointmentService = {
  list: (params) => api.get(ENDPOINTS.appointments.list, params),
  get: (id) => api.get(ENDPOINTS.appointments.one(id)),
  book: (data) => api.post(ENDPOINTS.appointments.list, data),
  changeStatus: (id, status) => api.patch(ENDPOINTS.appointments.status(id), { status }),
  writeRecord: (id, data) => api.post(ENDPOINTS.appointments.record(id), data),
};
