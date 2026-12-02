/* API client: JSON + multipart requests with CSRF header and uniform error handling. */
(function () {
  class ApiError extends Error {
    constructor(status, message, errors) { super(message); this.status = status; this.errors = errors || null; }
  }
  const API = {
    csrf: '', user: null,
    async request(method, url, body, isForm) {
      const opts = { method, headers: { 'X-CSRF-Token': API.csrf }, credentials: 'same-origin' };
      if (body !== undefined) {
        if (isForm) opts.body = body; else { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
      }
      let res;
      try { res = await fetch(url, opts); } catch (e) { throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.'); }
      let data = null;
      if ((res.headers.get('content-type') || '').includes('json')) data = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 401 && API.user) { location.href = '/login.html'; }
        throw new ApiError(res.status, (data && data.error) || 'Request failed (' + res.status + ').', data && data.errors);
      }
      return data;
    },
    get: (u) => API.request('GET', u),
    post: (u, b) => API.request('POST', u, b || {}),
    put: (u, b) => API.request('PUT', u, b || {}),
    patch: (u, b) => API.request('PATCH', u, b || {}),
    del: (u) => API.request('DELETE', u),
    upload: (method, u, form) => { if (method !== 'POST') { form.append('_method', method); method = 'POST'; } return API.request(method, u, form, true); },
    qs(obj) {
      const p = new URLSearchParams();
      Object.entries(obj || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, v); });
      const s = p.toString();
      return s ? '?' + s : '';
    },
    async init() {
      const d = await API.get('/api/auth/me');
      API.csrf = d.csrfToken; API.user = d.user;
      return d.user;
    }
  };
  window.API = API; window.ApiError = ApiError;
})();
