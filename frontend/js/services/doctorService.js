/** Doctor, availability and slot service (M3). */
import { api } from './api/apiClient.js';
import { ENDPOINTS } from './api/endpoints.js';

export const doctorService = {
  list: (params) => api.get(ENDPOINTS.doctors.list, params),
  get: (id) => api.get(ENDPOINTS.doctors.one(id)),
  create: (data) => api.post(ENDPOINTS.doctors.list, data),
  update: (id, data) => api.patch(ENDPOINTS.doctors.one(id), data),
  getAvailability: (id) => api.get(ENDPOINTS.doctors.availability(id)),
  saveAvailability: (id, availability) => api.put(ENDPOINTS.doctors.availability(id), { availability }),
  getFreeSlots: (id, date) => api.get(ENDPOINTS.doctors.slots(id), { date }),
};
