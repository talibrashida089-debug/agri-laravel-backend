/* Chart.js helpers: consistent palette, empty states and cleanup. */
(function () {
  const PALETTE = ['#2E8055', '#F2B544', '#174C38', '#8fc7a4', '#c9a15a', '#6b8f71', '#d97b66'];
  const STATUS_COLORS = { 'Pending': '#F2B544', 'Confirmed': '#8fc7a4', 'Processing': '#6b8f71', 'Ready for Distribution': '#c9a15a', 'In Transit': '#2E8055', 'Delivered': '#174C38', 'Cancelled': '#d97b66', 'Assigned': '#F2B544', 'Failed': '#d97b66', 'Returned': '#a3322a', 'In Stock': '#2E8055', 'Low Stock': '#F2B544', 'Out of Stock': '#d97b66' };
  const live = new Map();
  function mount(id, build, hasData, emptyMsg) {
    const box = document.getElementById(id); if (!box) return;
    if (live.has(id)) { live.get(id).destroy(); live.delete(id); }
    if (!hasData) { box.innerHTML = UI.empty('bi-bar-chart', emptyMsg || 'No data yet.'); return; }
    box.innerHTML = '<canvas></canvas>';
    const chart = new Chart(box.querySelector('canvas'), build());
    live.set(id, chart);
  }
  const doughnut = (id, map, msg) => {
    const labels = Object.keys(map).filter((k) => map[k] > 0);
    mount(id, () => ({ type: 'doughnut', data: { labels, datasets: [{ data: labels.map((k) => map[k]), backgroundColor: labels.map((k, i) => STATUS_COLORS[k] || PALETTE[i % PALETTE.length]), borderWidth: 0 }] }, options: { maintainAspectRatio: false, cutout: '62%', plugins: { legend: { position: 'bottom' } } } }), labels.length > 0, msg);
  };
  const monthly = (id, rows) => mount(id, () => ({
    data: { labels: rows.map((r) => r.month), datasets: [{ type: 'bar', label: 'Order value (₱)', data: rows.map((r) => r.amount), backgroundColor: '#2E8055', borderRadius: 6, yAxisID: 'y' }, { type: 'line', label: 'Orders', data: rows.map((r) => r.orders), borderColor: '#F2B544', backgroundColor: '#F2B544', tension: .3, yAxisID: 'y1' }] },
    options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { callback: (v) => '₱' + Number(v).toLocaleString() } }, y1: { beginAtZero: true, position: 'right', grid: { drawOnChartArea: false }, ticks: { precision: 0 } } }, plugins: { legend: { position: 'bottom' } } }
  }), rows.length > 0, 'No orders in this period yet.');
  const hbar = (id, rows, label) => mount(id, () => ({ type: 'bar', data: { labels: rows.map((r) => r.category), datasets: [{ label, data: rows.map((r) => r.amount), backgroundColor: PALETTE, borderRadius: 6 }] }, options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { callback: (v) => '₱' + Number(v).toLocaleString() } } } } }), rows.length > 0, 'No sales recorded in this period.');
  window.Charts = { doughnut, monthly, hbar };
})();
