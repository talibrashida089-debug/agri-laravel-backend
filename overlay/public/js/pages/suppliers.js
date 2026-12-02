window.PAGE = {
  title: () => 'Suppliers', sub: () => 'Farmers and suppliers who provide products',
  run(view) {
    const { esc, badge, fdate } = UI;
    view.innerHTML = '<div class="card-x" id="tbl"></div>';
    new UI.DataTable({
      el: '#tbl', url: '/api/users', params: { role: 'Farmer/Supplier' }, placeholder: 'Search suppliers…', icon: 'bi-flower1', emptyText: 'No suppliers have registered yet.',
      filters: [{ key: 'status', label: 'All statuses', options: ['Active', 'Inactive'] }],
      columns: [{ label: 'Supplier', render: (r) => `<b>${esc(r.name)}</b><div class="small">${esc(r.email)}</div>` }, { label: 'Contact', render: (r) => esc(r.contact || '—') }, { label: 'Address', render: (r) => esc(r.address || '—') }, { label: 'Joined', render: (r) => fdate(r.created_at) }, { label: 'Status', render: (r) => badge(r.status) }],
      actions: () => '<button class="btn btn-sm btn-light" data-act="prod"><i class="bi bi-basket"></i> Products</button> <button class="btn btn-sm btn-light" data-act="ord"><i class="bi bi-receipt"></i> Orders</button>',
      onAction(act, r) { location.href = act === 'prod' ? '/page.html?p=products&supplier=' + r.id : '/page.html?p=orders'; }
    });
  }
};
