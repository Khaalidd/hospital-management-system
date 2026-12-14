/** Staff account service (FR-1.3). */
import { api } from './api/apiClient.js';
import { ENDPOINTS } from './api/endpoints.js';

export const userService = {
  list: (params) => api.get(ENDPOINTS.users.list, params),
  create: (data) => api.post(ENDPOINTS.users.list, data),
  update: (id, data) => api.patch(ENDPOINTS.users.one(id), data),
};
