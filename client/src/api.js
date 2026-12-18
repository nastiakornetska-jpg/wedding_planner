// Спільний модуль обміну даними із сервером
const KEY = 'token';
let token = null;
try { token = localStorage.getItem(KEY); } catch { /* сховище недоступне */ }
let onExpired = () => {};

export const hasToken = () => Boolean(token);
export function setToken(value) {
  token = value;
  try {
    if (value) localStorage.setItem(KEY, value);
    else localStorage.removeItem(KEY);
  } catch { /* сховище недоступне: сеанс діє до закриття вкладки */ }
}
export function onSessionExpired(handler) { onExpired = handler; }

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Немає зв'язку із сервером. Перевірте, чи він запущений");
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token && path !== '/auth/login') onExpired();
    throw Object.assign(new Error(data?.error ?? 'Сервер не відповів як слід. Спробуйте ще раз'), { status: res.status });
  }
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body = {}) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  patch: (path, body) => request('PATCH', path, body),
  delete: (path) => request('DELETE', path),
};
