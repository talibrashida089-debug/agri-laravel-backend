window.PAGE = {
  title: () => 'Users', sub: () => 'Manage accounts, roles and access',
  run(view, me) {
    const { $, esc, badge, fdt, modal, toast, stat } = UI;
    const ROLES = ['Administrator', 'Farmer/Supplier', 'Distributor', 'Buyer'];
    view.innerHTML = '<div class="row g-3 row-cols-2 row-cols-xl-4 mb-4" id="cards"></div><div class="card-x" id="tbl"></div>';
    $('#head-actions').innerHTML = '<button class="btn btn-primary" id="add"><i class="bi bi-person-plus"></i> Add User</button>';
    const table = new UI.DataTable({
      el: '#tbl', url: '/api/users', placeholder: 'Search name, email, contact…', icon: 'bi-people',
      filters: [{ key: 'role', label: 'All roles', options: ROLES }, { key: 'status', label: 'All statuses', options: ['Active', 'Inactive'] }],
      columns: [
        { label: 'User', render: (r) => `<div class="d-flex gap-2 align-items-center"><span class="avatar">${esc(r.name[0]).toUpperCase()}</span><div><b>${esc(r.name)}</b><div class="small">${esc(r.email)}</div></div></div>` },
        { label: 'Role', key: 'role' }, { label: 'Contact', render: (r) => esc(r.contact || '—') }, { label: 'Last login', render: (r) => (r.last_login ? fdt(r.last_login) : 'Never') }, { label: 'Status', render: (r) => badge(r.status) }
      ],
      actions: () => '<button class="btn btn-sm btn-light" data-act="view" title="View"><i class="bi bi-eye"></i></button> <button class="btn btn-sm btn-light" data-act="edit" title="Edit"><i class="bi bi-pencil"></i></button>',
      onData: (res) => { const s = res.summary || {}; $('#cards').innerHTML = ROLES.map((r, i) => stat(r === 'Farmer/Supplier' ? 'Suppliers' : r + 's', s[r] || 0, ['bi-shield-check', 'bi-flower1', 'bi-truck', 'bi-bag'][i])).join(''); },
      onAction(act, r) { act === 'view' ? view_(r) : form(r); }
    });
    function view_(r) {
      modal({ title: r.name, body: `<div class="row g-3"><div class="col-6"><div class="lbl">Email</div>${esc(r.email)}</div><div class="col-6"><div class="lbl">Role</div>${esc(r.role)}</div><div class="col-6"><div class="lbl">Contact</div>${esc(r.contact || '—')}</div><div class="col-6"><div class="lbl">Status</div>${badge(r.status)}</div><div class="col-12"><div class="lbl">Address</div>${esc(r.address || '—')}</div><div class="col-6"><div class="lbl">Registered</div>${fdt(r.created_at)}</div><div class="col-6"><div class="lbl">Last login</div>${r.last_login ? fdt(r.last_login) : 'Never'}</div></div>` });
    }
    function form(u) {
      const isNew = !u, self = u && u.id === me.id; u = u || { role: 'Buyer', status: 'Active' };
      modal({
        title: isNew ? 'Add User' : 'Edit User', ok: isNew ? 'Create user' : 'Save changes', size: 'modal-lg',
        body: `<form novalidate>${UI.fields([
          { name: 'name', label: 'Full name', required: true, max: 100, col: 6 },
          isNew ? { name: 'email', label: 'Email', type: 'email', required: true, col: 6 } : { name: 'email', label: 'Email (cannot be changed)', col: 6, value: u.email },
          { name: 'contact', label: 'Contact number', max: 30, col: 6 }, { name: 'address', label: 'Address', max: 255, col: 6 },
          { name: 'role', label: 'Role', type: 'select', options: ROLES, col: 6 },
          ...(isNew ? [] : [{ name: 'status', label: 'Account status', type: 'select', options: ['Active', 'Inactive'], col: 6 }]),
          { name: 'password', label: isNew ? 'Temporary password' : 'Set a new password (optional)', type: 'password', required: isNew, col: 12, hint: 'At least 8 characters with letters and numbers.', autocomplete: 'new-password' }], u)}</form>${self ? '<div class="small mt-2">You cannot change your own role or deactivate your own account.</div>' : ''}`,
        onShown: (el) => { if (!isNew) { $('[name=email]', el).disabled = true; } if (self) { $('[name=role]', el).disabled = true; $('[name=status]', el).disabled = true; } },
        onOk: async (el) => {
          const d = UI.read($('form', el));
          if (self) { d.role = u.role; d.status = 'Active'; }
          if (!isNew && !d.password) delete d.password;
          const ok = await UI.submit(el, async () => { isNew ? await API.post('/api/users', d) : await API.put('/api/users/' + u.id, d); toast(isNew ? 'User created.' : 'User updated.'); });
          if (ok) table.load();
          return ok;
        }
      });
    }
    $('#add').onclick = () => form();
  }
};
