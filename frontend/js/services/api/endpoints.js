/**
 * Every REST endpoint path in one place (SRS 8.2, base URL /api/v1).
 * Services build URLs only through this map.
 */
export const ENDPOINTS = Object.freeze({
  auth: {
    register: '/auth/register',
    login: '/auth/login',
    me: '/auth/me',
    password: '/auth/password',
  },
  users: {
    list: '/users',
    one: (id) => `/users/${id}`,
  },
  patients: {
    list: '/patients',
    one: (id) => `/patients/${id}`,
  },
  departments: {
    list: '/departments',
    one: (id) => `/departments/${id}`,
  },
  doctors: {
    list: '/doctors',
    one: (id) => `/doctors/${id}`,
    availability: (id) => `/doctors/${id}/availability`,
    slots: (id) => `/doctors/${id}/slots`,
  },
  appointments: {
    list: '/appointments',
    one: (id) => `/appointments/${id}`,
    status: (id) => `/appointments/${id}/status`,
    record: (id) => `/appointments/${id}/record`,
  },
  records: {
    list: '/records',
    one: (id) => `/records/${id}`,
  },
  invoices: {
    list: '/invoices',
    pay: (id) => `/invoices/${id}/pay`,
  },
  dashboard: '/dashboard',
});
