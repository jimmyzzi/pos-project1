// Wrapper around fetch() that automatically attaches the JSON Web Token.
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

// ---- Session storage helpers ----
export function getToken() {
  return localStorage.getItem('dekutes_token');
}
export function getUser() {
  const u = localStorage.getItem('dekutes_user');
  return u ? JSON.parse(u) : null;
}
export function setSession(token, user) {
  localStorage.setItem('dekutes_token', token);
  localStorage.setItem('dekutes_user', JSON.stringify(user));
}
export function clearSession() {
  localStorage.removeItem('dekutes_token');
  localStorage.removeItem('dekutes_user');
}

// ---- Authenticated fetch ----
// Adds Content-Type and Authorization headers, throws on HTTP error.
async function authFetch(path, opts = {}) {
  const token = getToken();
  const res = await fetch(`${API_URL}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

// Every backend call is defined here, so the rest of the app never
// constructs URLs or headers by hand.
export const api = {
  login: (username, password) =>
    fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }).then((r) => {
      if (!r.ok) throw new Error('Login failed');
      return r.json();
    }),

  products: (branch_id) =>
    authFetch(`/api/products${branch_id ? `?branch_id=${branch_id}` : ''}`),
  createSale: (sale) =>
    authFetch('/api/sales', { method: 'POST', body: JSON.stringify(sale) }),
  syncBatch: (sales) =>
    authFetch('/api/sales/sync-batch', { method: 'POST', body: JSON.stringify({ sales }) }),
  dailyReport: (date) =>
    authFetch(`/api/reports/daily${date ? `?date=${date}` : ''}`),

  getBranches: () => authFetch('/api/branches'),
  createBranch: (data) =>
    authFetch('/api/branches', { method: 'POST', body: JSON.stringify(data) }),
  deleteBranch: (id) => authFetch(`/api/branches/${id}`, { method: 'DELETE' }),

  createProduct: (data) =>
    authFetch('/api/products', { method: 'POST', body: JSON.stringify(data) }),
  updateStock: (data) =>
    authFetch('/api/products/stock', { method: 'PATCH', body: JSON.stringify(data) }),

  mpesaPush: (data) =>
    authFetch('/api/mpesa/stk-push', { method: 'POST', body: JSON.stringify(data) }),
  mpesaStatus: (id) => authFetch(`/api/mpesa/status/${id}`),

  getUsers: () => authFetch('/api/users'),
  createUser: (data) =>
    authFetch('/api/users', { method: 'POST', body: JSON.stringify(data) }),
  deleteUser: (id) => authFetch(`/api/users/${id}`, { method: 'DELETE' }),
};