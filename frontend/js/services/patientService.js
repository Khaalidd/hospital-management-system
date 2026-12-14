/** Patient service (M2). */
import { api } from './api/apiClient.js';
import { ENDPOINTS } from './api/endpoints.js';

export const patientService = {
  list: (params) => api.get(ENDPOINTS.patients.list, params),
  get: (id) => api.get(ENDPOINTS.patients.one(id)),
  create: (data) => api.post(ENDPOINTS.patients.list, data),
  update: (id, data) => api.patch(ENDPOINTS.patients.one(id), data),
};
