/** Billing service (M6). */
import { api } from './api/apiClient.js';
import { ENDPOINTS } from './api/endpoints.js';

export const invoiceService = {
  list: (params) => api.get(ENDPOINTS.invoices.list, params),
  create: (data) => api.post(ENDPOINTS.invoices.list, data),
  pay: (id, data) => api.patch(ENDPOINTS.invoices.pay(id), data),
};
