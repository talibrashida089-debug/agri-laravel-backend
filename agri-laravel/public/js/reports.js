(async function () {
  try {
    const { $, esc, money, num, fdt, badge, stat } = UI;
    const u = await API.init();
    if (!u) return location.replace('/login.html');
    if (u.role === 'Buyer') return location.replace('/marketplace.html');
    const view = await UI.shell('Reports & Analytics', 'Live figures from the database, filtered by date');
    const dist = u.role === 'Distributor';
    $('#head-actions').innerHTML = `<div class="dropdown"><button class="btn btn-outline-primary dropdown-toggle" data-bs-toggle="dropdown"><i class="bi bi-download"></i> Export CSV</button><ul class="dropdown-menu dropdown-menu-end"><li><a class="dropdown-item" data-x="orders" href="#">Orders</a></li>${dist ? '' : '<li><a class="dropdown-item" data-x="inventory" href="#">Inventory</a></li>'}<li><a class="dropdown-item" data-x="distributions" href="#">Deliveries</a></li></ul></div><button class="btn btn-primary" id="pr"><i class="bi bi-printer"></i> Print</button>`;
    view.innerHTML = `<div class="card-x mb-3 filters"><div class="row g-2 align-items-end"><div class="col-6 col-md-3"><label class="lbl" for="rf">From</label><input type="date" id="rf" class="form-control"></div><div class="col-6 col-md-3"><label class="lbl" for="rt">To</label><input type="date" id="rt" class="form-control"></div><div class="col-auto"><button class="btn btn-primary" id="ap">Apply</button> <button class="btn btn-light" id="cl">Clear</button></div></div></div>
    <div id="body">${UI.loading()}</div>`;
    const range = () => ({ from: $('#rf').value, to: $('#rt').value });
    async function load() {
      const body = $('#body'); body.innerHTML = UI.loading();
      try {
        const r = range(), s = (await API.get('/api/reports/summary' + API.qs(r))).data, t = s.totals;
        const cards = dist ? [stat('Orders', t.orders, 'bi-receipt'), stat('Pending Deliveries', t.pending_distributions, 'bi-truck', 1), stat('Completed Deliveries', t.completed_deliveries, 'bi-check2-all')]
          : [stat('Total Products', t.products, 'bi-basket'), stat('Total Orders', t.orders, 'bi-receipt'), stat('Available Inventory', num(t.inventory_units), 'bi-boxes'), stat('Low-stock Products', t.low_stock, 'bi-exclamation-triangle', 1), stat('Out-of-stock Products', t.out_of_stock, 'bi-x-octagon', 1), stat('Pending Distributions', t.pending_distributions, 'bi-truck', 1), stat('Completed Deliveries', t.completed_deliveries, 'bi-check2-all'), stat('Sales (Delivered)', money(t.sales_total), 'bi-cash-coin'), stat('Ordered Value', money(t.ordered_value), 'bi-bag-check')];
        body.innerHTML = `<div class="row g-3 row-cols-2 row-cols-lg-3 row-cols-xl-5 mb-3">${cards.join('')}</div>
        <div class="row g-3 mb-3"><div class="col-lg-8"><div class="card-x h-100"><h5>Order value and count by month</h5><div class="chart-box" id="r-month"></div></div></div><div class="col-lg-4"><div class="card-x h-100"><h5>Orders by status</h5><div class="chart-box" id="r-status"></div></div></div></div>
        <div class="row g-3 mb-3"><div class="col-lg-4"><div class="card-x h-100"><h5>Deliveries by status</h5><div class="chart-box" id="r-dist"></div></div></div>${dist ? '' : '<div class="col-lg-4"><div class="card-x h-100"><h5>Stock status</h5><div class="chart-box" id="r-stock"></div></div></div>'}<div class="col-lg-${dist ? 8 : 4}"><div class="card-x h-100"><h5>Sales by category</h5><div class="chart-box" id="r-cat"></div></div></div></div>
        <div class="card-x mb-3"><h5>Top products by value</h5>${s.top_products.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Product</th><th class="text-end">Quantity sold</th><th class="text-end">Value</th></tr></thead><tbody>${s.top_products.map((p) => `<tr><td>${esc(p.name)}</td><td class="text-end">${num(p.qty)} ${esc(p.unit)}</td><td class="text-end">${money(p.amount)}</td></tr>`).join('')}</tbody></table></div>` : UI.empty('bi-trophy', 'No product sales in this period yet.')}</div>
        <div class="card-x"><h5>Order details</h5><div id="r-orders"></div></div>`;
        Charts.monthly('r-month', s.monthly); Charts.doughnut('r-status', s.orders_by_status, 'No orders in this period.'); Charts.doughnut('r-dist', s.distributions_by_status, 'No deliveries in this period.');
        if (!dist) Charts.doughnut('r-stock', s.stock_status || {}, 'No products yet.'); Charts.hbar('r-cat', s.sales_by_category, 'Sales');
        new UI.DataTable({ el: '#r-orders', url: '/api/orders', params: r, placeholder: 'Search orders…', icon: 'bi-receipt', emptyText: 'No orders in this period.', columns: [{ label: 'Reference', render: (o) => `<b>${esc(o.reference)}</b>` }, { label: 'Buyer', key: 'buyer' }, { label: 'Supplier', key: 'supplier' }, { label: 'Date', render: (o) => fdt(o.created_at) }, { label: 'Total', render: (o) => money(o.total_amount) }, { label: 'Status', render: (o) => badge(o.status) }] });
      } catch (e) { body.innerHTML = UI.errorBox(e.message); }
    }
    view.addEventListener('click', (e) => { if (e.target.closest('[data-retry]') && !e.target.closest('.table-wrap')) load(); });
    $('#ap').onclick = load; $('#cl').onclick = () => { $('#rf').value = ''; $('#rt').value = ''; load(); };
    $('#pr').onclick = () => window.print();
    document.addEventListener('click', (e) => { const a = e.target.closest('[data-x]'); if (a) { e.preventDefault(); location.href = '/api/reports/export' + API.qs({ type: a.dataset.x, ...range() }); } });
    load();
  } catch (e) { if (e.message !== 'redirect') document.body.innerHTML = UI.errorBox(e.message); }
})();
