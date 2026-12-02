/* Shared UI helpers: formatting, toasts, modals, forms, data tables, app shell. */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const parse = (s) => (s ? new Date(String(s).replace(' ', 'T')) : null);
  const money = (n) => '₱' + Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = (n) => Number(n || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 });
  const fdate = (s) => { const d = parse(s); return d && !isNaN(d) ? `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}` : '—'; };
  const fdt = (s) => { const d = parse(s); if (!d || isNaN(d)) return '—'; let h = d.getHours(); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${fdate(s)}, ${h}:${String(d.getMinutes()).padStart(2, '0')} ${ap}`; };
  const img = (p) => p || '/img/placeholder.svg';
  const GREEN = ['Active', 'In Stock', 'Delivered', 'Confirmed', 'Available'];
  const YELLOW = ['Low Stock', 'Pending', 'In Transit', 'Assigned', 'Processing', 'Ready for Distribution'];
  const RED = ['Out of Stock', 'Failed', 'Cancelled', 'Inactive', 'Returned', 'Unavailable'];
  const badge = (s) => `<span class="badge-s ${GREEN.includes(s) ? 'b-g' : YELLOW.includes(s) ? 'b-y' : RED.includes(s) ? 'b-r' : 'b-n'}">${esc(s)}</span>`;
  const loading = (t = 'Loading…') => `<div class="empty"><div class="spinner-border text-success" role="status"></div><div class="mt-2">${esc(t)}</div></div>`;
  const empty = (icon, text, extra = '') => `<div class="empty"><i class="bi ${icon}"></i><div class="mt-2">${text}</div>${extra}</div>`;
  const errorBox = (msg) => `<div class="empty"><i class="bi bi-exclamation-octagon"></i><div class="my-2">${esc(msg || 'Something went wrong while loading data.')}</div><button class="btn btn-primary" data-retry>Try again</button></div>`;

  function toast(msg, type = 'success') {
    let c = $('#toasts');
    if (!c) { c = document.createElement('div'); c.id = 'toasts'; c.className = 'toast-container position-fixed bottom-0 end-0 p-3'; c.style.zIndex = 2000; document.body.appendChild(c); }
    const e = document.createElement('div');
    e.className = `toast align-items-center text-bg-${type === 'error' ? 'danger' : 'success'} border-0`;
    e.setAttribute('role', 'alert');
    e.innerHTML = `<div class="d-flex"><div class="toast-body">${esc(msg)}</div><button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button></div>`;
    c.appendChild(e);
    const t = new bootstrap.Toast(e, { delay: type === 'error' ? 5000 : 2800 }); t.show();
    e.addEventListener('hidden.bs.toast', () => e.remove());
  }
  const fail = (e) => toast(e && e.message ? e.message : 'Something went wrong.', 'error');

  /* Modal: onOk may be async; returning false keeps it open. */
  function modal({ title, body, ok, okClass = 'btn-primary', onOk, size = '', onShown, closeLabel = 'Close' }) {
    const el = document.createElement('div');
    el.className = 'modal fade'; el.tabIndex = -1;
    el.innerHTML = `<div class="modal-dialog modal-dialog-centered modal-dialog-scrollable ${size}"><div class="modal-content"><div class="modal-header"><h5 class="m-0">${esc(title)}</h5><button class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button></div><div class="modal-body">${body}</div><div class="modal-footer"><button class="btn btn-light" data-bs-dismiss="modal">${closeLabel}</button>${ok ? `<button class="btn ${okClass}" data-ok>${esc(ok)}</button>` : ''}</div></div></div>`;
    document.body.appendChild(el);
    const m = new bootstrap.Modal(el);
    el.addEventListener('hidden.bs.modal', () => { m.dispose(); el.remove(); });
    if (ok) {
      const btn = $('[data-ok]', el);
      btn.addEventListener('click', async () => {
        btn.disabled = true; const label = btn.textContent; btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Please wait…';
        try { const r = await onOk(el); if (r !== false) m.hide(); } catch (e) { fail(e); } finally { btn.disabled = false; btn.textContent = label; }
      });
    }
    m.show();
    if (onShown) el.addEventListener('shown.bs.modal', () => onShown(el), { once: true });
    return { el, close: () => m.hide() };
  }
  const confirmBox = (title, msg, onOk, label = 'Confirm', danger = false) => modal({ title, body: `<p class="m-0">${msg}</p>`, ok: label, okClass: danger ? 'btn-danger' : 'btn-primary', onOk });

  /* ---------- forms ---------- */
  function field(f, v = {}) {
    const val = f.value !== undefined ? f.value : v[f.name];
    const id = 'f_' + f.name, req = f.required ? ' <span class="text-danger">*</span>' : '';
    let input;
    if (f.type === 'select') {
      input = `<select class="form-select" id="${id}" name="${f.name}">${f.placeholder ? `<option value="">${esc(f.placeholder)}</option>` : ''}${(f.options || []).map((o) => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(ov)}" ${String(val) === String(ov) ? 'selected' : ''}>${esc(ol)}</option>`; }).join('')}</select>`;
    } else if (f.type === 'textarea') {
      input = `<textarea class="form-control" id="${id}" name="${f.name}" rows="${f.rows || 3}" maxlength="${f.max || 2000}">${esc(val)}</textarea>`;
    } else if (f.type === 'checkbox') {
      return `<div class="col-md-${f.col || 12}"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="${id}" name="${f.name}" ${val ? 'checked' : ''}><label class="form-check-label" for="${id}">${esc(f.label)}</label></div></div>`;
    } else {
      input = `<input class="form-control" id="${id}" type="${f.type || 'text'}" name="${f.name}" value="${esc(val)}" ${f.type === 'number' ? `step="${f.step || 'any'}" min="${f.min ?? 0}"` : ''} ${f.max && f.type !== 'number' ? `maxlength="${f.max}"` : ''} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} ${f.autocomplete ? `autocomplete="${f.autocomplete}"` : ''}>`;
    }
    return `<div class="col-md-${f.col || 12}"><label class="form-label lbl" for="${id}">${esc(f.label)}${req}</label>${input}<div class="invalid-feedback" data-for="${f.name}"></div>${f.hint ? `<div class="small mt-1">${esc(f.hint)}</div>` : ''}</div>`;
  }
  const fields = (list, v) => `<div class="row g-3">${list.map((f) => field(f, v)).join('')}</div>`;
  function read(root) {
    const out = {};
    $$('[name]', root).forEach((i) => { if (i.type === 'file') return; out[i.name] = i.type === 'checkbox' ? i.checked : i.value; });
    return out;
  }
  function showErrors(root, errors) {
    $$('.is-invalid', root).forEach((i) => i.classList.remove('is-invalid'));
    $$('[data-for]', root).forEach((d) => { d.textContent = ''; });
    let first = null;
    Object.entries(errors || {}).forEach(([k, m]) => {
      const i = $(`[name="${k}"]`, root), d = $(`[data-for="${k}"]`, root);
      if (i) { i.classList.add('is-invalid'); first = first || i; }
      if (d) d.textContent = m;
    });
    if (first) first.focus();
  }
  // Run an async save inside a form modal: shows per-field server errors and keeps the modal open on 422.
  async function submit(root, fn) {
    try { await fn(); return true; } catch (e) {
      if (e.errors) { showErrors(root, e.errors); toast(e.message, 'error'); return false; }
      throw e;
    }
  }

  /* ---------- data table ---------- */
  class DataTable {
    constructor(o) {
      Object.assign(this, { page: 1, limit: 10, params: {}, filters: [], search: true, dates: false, state: {} }, o);
      this.seq = 0; this.rows = [];
      this.root = typeof o.el === 'string' ? $(o.el) : o.el;
      const f = this.filters.map((x) => `<div class="col-6 col-md"><select class="form-select" data-f="${x.key}"><option value="">${esc(x.label)}</option>${(x.options || []).map((op) => { const [v, l] = Array.isArray(op) ? op : [op, op]; return `<option value="${esc(v)}">${esc(l)}</option>`; }).join('')}</select></div>`).join('');
      this.root.innerHTML = `<div class="row g-2 mb-3 filters">${this.search ? `<div class="col-12 col-md-4"><div class="input-group"><span class="input-group-text bg-white"><i class="bi bi-search"></i></span><input class="form-control" data-q placeholder="${esc(this.placeholder || 'Search…')}" aria-label="Search"></div></div>` : ''}${f}${this.dates ? '<div class="col-6 col-md-2"><input type="date" class="form-control" data-from title="From date" aria-label="From date"></div><div class="col-6 col-md-2"><input type="date" class="form-control" data-to title="To date" aria-label="To date"></div>' : ''}${this.search || f || this.dates ? '<div class="col-auto"><button class="btn btn-light" data-reset title="Reset filters"><i class="bi bi-arrow-counterclockwise"></i></button></div>' : ''}</div><div class="table-wrap" data-t></div><div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3" data-p></div>`;
      let timer;
      const reload = () => { this.page = 1; this.load(); };
      this.root.addEventListener('input', (e) => { if (e.target.matches('[data-q]')) { clearTimeout(timer); timer = setTimeout(reload, 300); } });
      this.root.addEventListener('change', (e) => { if (e.target.matches('[data-f],[data-from],[data-to]')) reload(); });
      this.root.addEventListener('click', (e) => {
        const reset = e.target.closest('[data-reset]'); if (reset) { $$('input,select', this.root).forEach((i) => { i.value = ''; }); reload(); return; }
        if (e.target.closest('[data-retry]')) { this.load(); return; }
        const pg = e.target.closest('[data-pg]'); if (pg) { e.preventDefault(); this.page = Number(pg.dataset.pg); this.load(); return; }
        const a = e.target.closest('[data-act]'); if (a) { const tr = a.closest('tr'); const row = this.rows[Number(tr.dataset.i)]; if (row && this.onAction) this.onAction(a.dataset.act, row, this); }
      });
      this.load();
    }
    query() {
      const p = { ...this.params, page: this.page, limit: this.limit };
      const q = $('[data-q]', this.root); if (q && q.value.trim()) p.q = q.value.trim();
      $$('[data-f]', this.root).forEach((s) => { if (s.value) p[s.dataset.f] = s.value; });
      const f = $('[data-from]', this.root), t = $('[data-to]', this.root);
      if (f && f.value) p.from = f.value; if (t && t.value) p.to = t.value;
      return p;
    }
    async load() {
      const id = ++this.seq, box = $('[data-t]', this.root);
      box.innerHTML = loading();
      try {
        const res = await API.get(this.url + API.qs(this.query()));
        if (id !== this.seq) return;
        this.rows = res.data; this.total = res.total;
        if (this.onData) this.onData(res);
        this.render(res);
      } catch (e) { if (id === this.seq) box.innerHTML = errorBox(e.message); }
    }
    render(res) {
      const box = $('[data-t]', this.root), pg = $('[data-p]', this.root);
      if (!res.data.length) {
        const filtered = Object.keys(this.query()).some((k) => !['page', 'limit'].includes(k) && !(k in this.params));
        box.innerHTML = empty(this.icon || 'bi-inbox', filtered ? 'No results match your search or filters.' : (this.emptyText || 'No records yet.'), this.emptyExtra || '');
        pg.innerHTML = ''; return;
      }
      const cols = this.columns;
      box.innerHTML = `<table class="table align-middle fade-in"><thead><tr>${cols.map((c) => `<th>${esc(c.label)}</th>`).join('')}${this.actions ? '<th class="text-end">Actions</th>' : ''}</tr></thead><tbody>${res.data.map((r, i) => `<tr data-i="${i}">${cols.map((c) => `<td>${c.render ? c.render(r) : esc(r[c.key])}</td>`).join('')}${this.actions ? `<td class="text-end text-nowrap">${this.actions(r)}</td>` : ''}</tr>`).join('')}</tbody></table>`;
      const from = (res.page - 1) * this.limit + 1, to = from + res.data.length - 1;
      let pages = '';
      if (res.pages > 1) {
        const set = new Set([1, res.pages, res.page - 1, res.page, res.page + 1].filter((n) => n >= 1 && n <= res.pages));
        let prev = 0;
        pages = `<ul class="pagination pagination-sm m-0"><li class="page-item ${res.page === 1 ? 'disabled' : ''}"><a class="page-link" href="#" data-pg="${res.page - 1}">Prev</a></li>${[...set].sort((a, b) => a - b).map((n) => { const gap = prev && n - prev > 1 ? '<li class="page-item disabled"><span class="page-link">…</span></li>' : ''; prev = n; return `${gap}<li class="page-item ${n === res.page ? 'active' : ''}"><a class="page-link" href="#" data-pg="${n}">${n}</a></li>`; }).join('')}<li class="page-item ${res.page === res.pages ? 'disabled' : ''}"><a class="page-link" href="#" data-pg="${res.page + 1}">Next</a></li></ul>`;
      }
      pg.innerHTML = `<div class="small">Showing ${from}–${to} of ${res.total}</div>${pages}`;
    }
  }

  const stat = (label, value, icon, warn) => `<div class="col"><div class="card-x stat"><div class="ic ${warn ? 'warn' : ''}"><i class="bi ${icon}"></i></div><div><div class="lbl">${esc(label)}</div><div class="v">${value}</div></div></div></div>`;

  /* ---------- app shell (sidebar / topbar / notifications / profile) ---------- */
  const NAV = {
    'Administrator': [['Dashboard', 'bi-grid', 'dashboard.html'], ['Users', 'bi-people', 'page.html?p=users'], ['Suppliers', 'bi-flower1', 'page.html?p=suppliers'], ['Products', 'bi-basket', 'page.html?p=products'], ['Inventory', 'bi-boxes', 'page.html?p=inventory'], ['Orders', 'bi-receipt', 'page.html?p=orders'], ['Distribution', 'bi-truck', 'page.html?p=deliveries'], ['Reports', 'bi-bar-chart', 'reports.html'], ['Activity Logs', 'bi-clock-history', 'page.html?p=activity']],
    'Farmer/Supplier': [['Dashboard', 'bi-grid', 'dashboard.html'], ['My Products', 'bi-basket', 'page.html?p=products'], ['Inventory', 'bi-boxes', 'page.html?p=inventory'], ['Orders', 'bi-receipt', 'page.html?p=orders'], ['Distribution', 'bi-truck', 'page.html?p=deliveries'], ['Reports', 'bi-bar-chart', 'reports.html']],
    'Distributor': [['Dashboard', 'bi-grid', 'dashboard.html'], ['Orders', 'bi-receipt', 'page.html?p=orders'], ['My Deliveries', 'bi-truck', 'page.html?p=deliveries'], ['Reports', 'bi-bar-chart', 'reports.html']]
  };

  async function signOut() { try { await API.post('/api/auth/logout'); } catch (e) { /* ignore */ } location.href = '/login.html'; }

  function profileModal() {
    const u = API.user;
    const m = modal({
      title: 'My Profile', size: 'modal-lg',
      body: `<ul class="nav nav-pills mb-3"><li class="nav-item"><button class="nav-link active" data-bs-toggle="pill" data-bs-target="#pf1">Details</button></li><li class="nav-item"><button class="nav-link" data-bs-toggle="pill" data-bs-target="#pf2">Change password</button></li></ul>
      <div class="tab-content"><div class="tab-pane show active" id="pf1"><form id="pform">${fields([{ name: 'name', label: 'Full name', required: true, max: 100 }, { name: 'contact', label: 'Contact number', max: 30, col: 6 }, { name: 'address', label: 'Address', max: 255, col: 6 }], u)}<div class="small mt-3">Email: <b>${esc(u.email)}</b> · Role: <b>${esc(u.role)}</b></div><button class="btn btn-primary mt-3" type="submit">Save changes</button></form></div>
      <div class="tab-pane" id="pf2"><form id="pwform">${fields([{ name: 'current', label: 'Current password', type: 'password', autocomplete: 'current-password' }, { name: 'password', label: 'New password', type: 'password', hint: 'At least 8 characters with letters and numbers.', autocomplete: 'new-password' }])}<button class="btn btn-primary mt-3" type="submit">Update password</button></form></div></div>`,
      onShown: (el) => {
        $('#pform', el).addEventListener('submit', async (e) => {
          e.preventDefault();
          try { await submit(el, async () => { const r = await API.put('/api/auth/profile', read(e.target)); API.user = r.user; toast('Profile updated.'); }); } catch (x) { fail(x); }
        });
        $('#pwform', el).addEventListener('submit', async (e) => {
          e.preventDefault();
          try { const ok = await submit(el, async () => { await API.put('/api/auth/password', read(e.target)); toast('Password changed.'); }); if (ok) e.target.reset(); } catch (x) { fail(x); }
        });
      }
    });
    return m;
  }

  async function bell(box, mode) {
    box.innerHTML = `<button class="btn btn-light position-relative" data-bs-toggle="dropdown" data-bs-auto-close="outside" aria-label="Notifications"><i class="bi bi-bell"></i><span class="badge bg-danger position-absolute top-0 start-100 translate-middle rounded-pill" data-nb hidden></span></button><div class="dropdown-menu dropdown-menu-end p-0" style="width:320px"><div class="p-3 border-bottom"><b>Notifications</b></div><div data-nl style="max-height:360px;overflow:auto"><div class="small text-center text-muted py-4">Loading…</div></div></div>`;
    try {
      const { data } = await API.get('/api/notifications');
      const nb = $('[data-nb]', box); nb.textContent = data.length; nb.hidden = !data.length;
      $('[data-nl]', box).innerHTML = data.length ? data.map((n) => `<a class="d-block p-3 border-bottom text-decoration-none" style="color:inherit" href="/${esc(n.link)}"><b>${esc(n.title)}</b><div class="small">${esc(n.text)}${n.time ? ' · ' + fdate(n.time) : ''}</div></a>`).join('') : '<div class="small text-center text-muted py-4">You are all caught up</div>';
    } catch (e) { $('[data-nl]', box).innerHTML = '<div class="small text-center text-muted py-4">Could not load notifications</div>'; }
  }

  // Builds the staff layout and returns the content container. Redirects when signed out.
  async function shell(title, sub) {
    const u = API.user || await API.init();
    if (!u) { location.replace('/login.html'); throw new Error('redirect'); }
    if (u.role === 'Buyer') { location.replace('/marketplace.html'); throw new Error('redirect'); }
    const nav = NAV[u.role] || [], here = location.pathname.split('/').pop() + location.search;
    document.title = title + ' · AgriDistribute';
    document.body.insertAdjacentHTML('afterbegin', `<div class="backdrop" id="bd"></div><aside class="sidebar" aria-label="Main navigation"><div class="brand"><i class="bi bi-flower2"></i><b>AgriDistribute</b></div><nav>${nav.map(([l, i, h]) => `<a href="/${h}" class="${here === h ? 'active' : ''}"><i class="bi ${i}"></i><span>${l}</span></a>`).join('')}</nav><div class="side-user"><b class="text-white">${esc(u.name)}</b><br>${esc(u.role)}</div></aside>
    <div class="main"><header class="topbar"><button class="btn btn-light" id="tg" aria-label="Toggle menu"><i class="bi bi-list"></i></button><div class="me-auto small d-none d-sm-block">Home / ${esc(title)}</div><div class="dropdown" id="bellbox"></div>
    <div class="dropdown"><button class="btn btn-light d-flex gap-2 align-items-center" data-bs-toggle="dropdown"><span class="avatar">${esc(u.name[0]).toUpperCase()}</span><span class="d-none d-md-inline text-start lh-sm">${esc(u.name)}<br><span class="small">${esc(u.role)}</span></span></button><ul class="dropdown-menu dropdown-menu-end"><li><a class="dropdown-item" href="#" id="prof">My Profile</a></li><li><a class="dropdown-item" href="#" id="lo">Logout</a></li></ul></div></header>
    <main class="content"><div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-4"><div><h1 class="m-0">${esc(title)}</h1><div class="small">${esc(sub || '')}</div></div><div id="head-actions" class="d-flex gap-2"></div></div><div id="view"></div></main></div>`);
    $('#bd').onclick = () => document.body.classList.remove('open');
    $('#tg').onclick = () => (innerWidth < 992 ? document.body.classList.toggle('open') : document.body.classList.toggle('collapsed'));
    $('#prof').onclick = (e) => { e.preventDefault(); profileModal(); };
    $('#lo').onclick = (e) => { e.preventDefault(); signOut(); };
    bell($('#bellbox'));
    return $('#view');
  }

  window.UI = { $, $$, esc, money, num, fdate, fdt, img, badge, loading, empty, errorBox, toast, fail, modal, confirm: confirmBox, field, fields, read, showErrors, submit, DataTable, stat, shell, signOut, profileModal, bell, NAV };
})();
