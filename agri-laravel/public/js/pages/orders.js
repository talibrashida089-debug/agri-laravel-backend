window.PAGE = {
  title: (u) => (u.role === 'Distributor' ? 'Orders for Distribution' : 'Orders'),
  sub: (u) => (u.role === 'Distributor' ? 'Orders ready to be delivered and your assigned orders' : 'Review, confirm and process orders'),
  async run(view, user) {
    const { $, esc, money, badge, fdt, stat } = UI;
    const admin = user.role === 'Administrator';
    const sups = admin ? (await API.get('/api/users/options?role=Farmer/Supplier')).data : [];
    view.innerHTML = '<div class="row g-3 row-cols-2 row-cols-xl-6 mb-4" id="cards"></div><div class="card-x" id="tbl"></div>';
    new UI.DataTable({
      el: '#tbl', url: '/api/orders', dates: true, placeholder: 'Search reference, buyer or supplier…', icon: 'bi-receipt', emptyText: user.role === 'Distributor' ? 'No orders are ready for distribution right now.' : 'No orders yet.',
      filters: [{ key: 'status', label: 'All statuses', options: ['Pending', 'Confirmed', 'Processing', 'Ready for Distribution', 'In Transit', 'Delivered', 'Cancelled'] }, ...(admin ? [{ key: 'supplier', label: 'All suppliers', options: sups.map((s) => [s.id, s.name]) }] : [])],
      columns: [
        { label: 'Reference', render: (r) => `<b>${esc(r.reference)}</b>` }, { label: 'Buyer', key: 'buyer' }, { label: 'Supplier', key: 'supplier' },
        { label: 'Date', render: (r) => fdt(r.created_at) }, { label: 'Total', render: (r) => money(r.total_amount) }, { label: 'Status', render: (r) => badge(r.status) }
      ],
      actions: () => '<button class="btn btn-sm btn-primary" data-act="view">View</button>',
      onData: (res) => { const s = res.summary || {}; $('#cards').innerHTML = [['Pending', 'bi-hourglass-split', 1], ['Confirmed', 'bi-check2'], ['Processing', 'bi-gear'], ['Ready for Distribution', 'bi-box-seam'], ['In Transit', 'bi-truck'], ['Delivered', 'bi-check2-all']].map(([k, i, w]) => stat(k, s[k] || 0, i, w)).join(''); },
      onAction(act, r, t) { OrderView.open(r.id, () => t.load()); }
    });
  }
};
