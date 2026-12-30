// ============================================================
// APP CCAF — Cliente da API REST (/api/v1)
// ============================================================
const API = '/api/v1';

let token = localStorage.getItem('ccaf_token') || null;

export function getToken() { return token; }
export function setToken(t) {
  token = t;
  if (t) localStorage.setItem('ccaf_token', t);
  else localStorage.removeItem('ccaf_token');
}

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

async function req(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(API + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError(0, 'sem_conexao', 'Sem conexão com o servidor. Verifique sua internet.');
  }
  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) data = await res.json().catch(() => null);

  if (res.status === 401) {
    setToken(null);
    if (!location.hash.startsWith('#/login')) location.hash = '#/login';
    throw new ApiError(401, data?.error || 'nao_autenticado', data?.message || 'Sessão expirada. Faça login novamente.');
  }
  if (!res.ok) throw new ApiError(res.status, data?.error || 'erro', data?.message || `Erro ${res.status}`);
  return data;
}

export const api = {
  get: (p) => req('GET', p),
  post: (p, b) => req('POST', p, b ?? {}),
  patch: (p, b) => req('PATCH', p, b ?? {}),
  del: (p) => req('DELETE', p),
  uploadUrl: (p) => API + p,

  // Anexo -> data_base64 para mensagens
  fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => {
        const s = String(r.result);
        resolve({ name: file.name, mime: file.type, data_base64: s.slice(s.indexOf(',') + 1) });
      };
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  },
};
