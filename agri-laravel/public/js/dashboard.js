(async function () {
  try {
    const { esc, money, num, fdt, badge, stat, img } = UI;
    const u = await API.init();
    if (!u) return location.replace('/login.html');
    if (u.role === 'Buyer') return location.replace('/marketplace.html');
    const greet = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening';
    const view = await UI.shell('Dashboard', `${greet}, ${u.name.split(' ')[0]}. Here is what is happening today.`);
    const role = u.role, dist = role === 'Distributor';
    view.innerHTML = UI.loading();
    const [sum, ex, recent] = await Promise.all([API.get('/api/reports/summary'), API.get('/api/reports/dashboard'), API.get('/api/orders?limit=6')]);
    const t = sum.data.totals, x = ex.data;
    const cards = dist
      ? [stat('My Orders', t.orders, 'bi-receipt'), stat('Pending Deliveries', t.pending_distributions, 'bi-truck', 1), stat('Completed Deliveries', t.completed_deliveries, 'bi-check2-all')]
      : [stat('Total Products', t.products, 'bi-basket'), stat('Total Orders', t.orders, 'bi-receipt'), stat('Inventory Units', num(t.inventory_units), 'bi-boxes'), stat('Low Stock', t.low_stock, 'bi-exclamation-triangle', 1), stat('Out of Stock', t.out_of_stock, 'bi-x-octagon', 1), stat('Pending Distributions', t.pending_distributions, 'bi-truck', 1), stat('Completed Deliveries', t.completed_deliveries, 'bi-check2-all'), stat('Sales (Delivered)', money(t.sales_total), 'bi-cash-coin')];
    const side = dist ? '' : `<div class="card-x mb-3"><h5>Low-stock alerts</h5>${x.low_stock && x.low_stock.length ? x.low_stock.map((p) => `<div class="d-flex justify-content-between py-2 border-bottom"><div><b>${esc(p.name)}</b><div class="small">Threshold ${num(p.threshold)} ${esc(p.unit)}</div></div><div class="text-end">${num(p.quantity)} ${esc(p.unit)}<br>${badge(p.status)}</div></div>`).join('') : UI.empty('bi-check2-circle', 'All products are sufficiently stocked.')}</div>`;
    const act = role === 'Administrator' ? `<div class="card-x"><h5>Recent activity</h5>${x.activity && x.activity.length ? x.activity.map((a) => `<div class="d-flex gap-2 py-2 border-bottom"><span class="dot"></span><div><b>${esc(a.action)}</b><div class="small">${esc(a.details || '')}</div><div class="small">${fdt(a.created_at)} · ${esc(a.user || 'System')}</div></div></div>`).join('') : UI.empty('bi-clock-history', 'No activity yet.')}</div>` : '';
    view.innerHTML = `<div class="row g-3 row-cols-2 row-cols-lg-4 mb-4">${cards.join('')}</div>
    <div class="row g-3 mb-3"><div class="col-lg-8"><div class="card-x h-100"><h5>${dist ? 'Deliveries' : 'Orders'} per month</h5><div class="chart-box" id="c-month"></div></div></div><div class="col-lg-4"><div class="card-x h-100"><h5>Orders by status</h5><div class="chart-box" id="c-status"></div></div></div></div>
    <div class="row g-3"><div class="col-lg-8"><div class="card-x mb-3"><div class="d-flex justify-content-between"><h5>Recent orders</h5><a href="/page.html?p=orders">View all</a></div>${recent.data.length ? `<div class="table-wrap"><table class="table align-middle"><thead><tr><th>Reference</th><th>Buyer</th><th>Date</th><th>Total</th><th>Status</th></tr></thead><tbody>${recent.data.map((o) => `<tr><td><b>${esc(o.reference)}</b></td><td>${esc(o.buyer)}</td><td>${fdt(o.created_at)}</td><td>${money(o.total_amount)}</td><td>${badge(o.status)}</td></tr>`).join('')}</tbody></table></div>` : UI.empty('bi-receipt', dist ? 'No orders are ready for distribution yet.' : 'No orders yet.')}</div>
    ${dist ? '' : '<div class="card-x"><h5>Stock status</h5><div class="chart-box" id="c-stock"></div></div>'}</div><div class="col-lg-4">${side}${act}</div></div>`;
    Charts.monthly('c-month', sum.data.monthly);
    Charts.doughnut('c-status', sum.data.orders_by_status, 'No orders yet.');
    if (!dist) Charts.doughnut('c-stock', sum.data.stock_status || {}, 'Add products to see stock levels.');
  } catch (e) { if (e.message !== 'redirect') document.getElementById('view') ? (document.getElementById('view').innerHTML = UI.errorBox(e.message)) : (document.body.innerHTML = UI.errorBox(e.message)); }
})();
