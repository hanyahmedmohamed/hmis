import axios from 'axios';

const BASE = 'http://localhost:3000';
export const api = axios.create({ baseURL: BASE });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

function clearSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('user');
}

let refreshing: Promise<string> | null = null;

api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const original = error.config;
    const url: string = original?.url ?? '';
    if (
      error.response?.status !== 401 ||
      original._retry ||
      url.includes('/auth/login') ||
      url.includes('/auth/refresh')
    ) {
      return Promise.reject(error);
    }
    original._retry = true;

    const rt = localStorage.getItem('refreshToken');
    if (!rt) {
      clearSession();
      window.location.href = '/login';
      return Promise.reject(error);
    }

    try {
      refreshing ??= axios
        .post(`${BASE}/auth/refresh`, { refreshToken: rt })
        .then((res) => {
          localStorage.setItem('token', res.data.accessToken);
          localStorage.setItem('refreshToken', res.data.refreshToken);
          return res.data.accessToken as string;
        })
        .finally(() => {
          refreshing = null;
        });
      const newToken = await refreshing;
      original.headers.Authorization = `Bearer ${newToken}`;
      return api(original);
    } catch {
      clearSession();
      window.location.href = '/login';
      return Promise.reject(error);
    }
  },
);