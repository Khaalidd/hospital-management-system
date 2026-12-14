/** Dashboard service (M7). */
import { api } from './api/apiClient.js';
import { ENDPOINTS } from './api/endpoints.js';

export const dashboardService = {
  get: () => api.get(ENDPOINTS.dashboard),
};
