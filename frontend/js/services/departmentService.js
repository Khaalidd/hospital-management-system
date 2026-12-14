/** Department service (FR-3.1). */
import { api } from './api/apiClient.js';
import { ENDPOINTS } from './api/endpoints.js';

export const departmentService = {
  list: () => api.get(ENDPOINTS.departments.list),
  create: (data) => api.post(ENDPOINTS.departments.list, data),
  update: (id, data) => api.patch(ENDPOINTS.departments.one(id), data),
  remove: (id) => api.delete(ENDPOINTS.departments.one(id)),
};
