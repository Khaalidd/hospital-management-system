/** Medical record service (M5). */
import { api } from './api/apiClient.js';
import { ENDPOINTS } from './api/endpoints.js';

export const recordService = {
  listForPatient: (patientId) => api.get(ENDPOINTS.records.list, patientId ? { patient_id: patientId } : {}),
  get: (id) => api.get(ENDPOINTS.records.one(id)),
  update: (id, data) => api.patch(ENDPOINTS.records.one(id), data),
};
