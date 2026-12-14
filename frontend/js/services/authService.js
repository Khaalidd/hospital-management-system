/** Authentication service (M1): login, register, logout, profile, password. */
import { api } from './api/apiClient.js';
import { ENDPOINTS } from './api/endpoints.js';
import { session } from '../core/state.js';

export const authService = {
  async login(email, password) {
    const result = await api.post(ENDPOINTS.auth.login, { email, password });
    session.start(result);
    return result.user;
  },

  register(data) {
    return api.post(ENDPOINTS.auth.register, data);
  },

  /** Tokens are stateless: signing out discards the token on this device. */
  logout() {
    session.clear();
  },

  async refreshCurrentUser() {
    const user = await api.get(ENDPOINTS.auth.me);
    session.updateUser(user);
    return user;
  },

  changePassword(currentPassword, newPassword) {
    return api.put(ENDPOINTS.auth.password, { current_password: currentPassword, new_password: newPassword });
  },
};
