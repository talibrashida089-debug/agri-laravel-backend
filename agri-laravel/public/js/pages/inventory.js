window.PAGE = {
  title: () => 'Inventory', sub: () => 'Monitor stock levels and every stock movement',
  async run(view, user) {
    const { $, esc, num, img, badge, modal, toast, stat, fdt } = UI;
    const admin = user.role === 'Administrator';
    const sups = admin ? (await API.get('/api/users/options?role=Farmer/Supplier')).data : [];
    view.innerHTML = `<div class="row g-3 row-cols-2 row-cols-xl-4 mb-4" id="cards"></div><ul class="nav nav-pills mb-3"><li class="nav-item"><button class="nav-link active" data-bs-toggle="pill" data-bs-target="#t1">Stock levels</button></li><li class="nav-item"><button class="nav-link" id="histtab" data-bs-toggle="pill" data-bs-target="#t2">Transaction history</button></li></ul>
    <div class="tab-content"><div class="tab-pane show active" id="t1"><div class="card-x" id="stock"></div></div><div class="tab-pane" id="t2"><div class="card-x"><div id="chip"></div><div id="hist"></div></div></div></div>`;
    const TYPES = { initial: 'Initial stock', stock_in: 'Stock in', stock_out: 'Stock out', adjustment: 'Adjustment', order_deduct: 'Order deducted', order_restore: 'Order restored' };

    const stock = new UI.DataTable({
      el: '#stock', url: '/api/inventory', placeholder: 'Search products…', icon: 'bi-boxes', emptyText: 'No inventory yet. Add products first.',
      filters: [{ key: 'status', label: 'All stock levels', options: ['In Stock', 'Low Stock', 'Out of Stock'] }, ...(admin ? [{ key: 'supplier', label: 'All suppliers', options: sups.map((s) => [s.id, s.name]) }] : [])],
      columns: [
        { label: 'Product', render: (r) => `<div class="d-flex gap-2 align-items-center"><img class="thumb" src="${esc(img(r.image_path))}" alt="" loading="lazy"><div><b>${esc(r.name)}</b><div class="small">${esc(r.category)}</div></div></div>` },
        ...(admin ? [{ label: 'Supplier', key: 'supplier' }] : []),
        { label: 'Quantity', render: (r) => `<b>${num(r.quantity)}</b> ${esc(r.unit)}` },
        { label: 'Threshold', render: (r) => `${num(r.threshold)} ${esc(r.unit)}` },
        { label: 'Status', render: (r) => badge(r.status) },
        { label: 'Updated', render: (r) => fdt(r.updated_at) }
      ],
      actions: () => '<button class="btn btn-sm btn-primary" data-act="adj">Adjust</button> <button class="btn btn-sm btn-light" data-act="hist" title="History"><i class="bi bi-clock-history"></i></button>',
      onData: (res) => { const s = res.summary || {}; $('#cards').innerHTML = stat('Products Tracked', (s['In Stock'] || 0) + (s['Low Stock'] || 0) + (s['Out of Stock'] || 0), 'bi-boxes') + stat('In Stock', s['In Stock'] || 0, 'bi-check2-circle') + stat('Low Stock', s['Low Stock'] || 0, 'bi-exclamation-triangle', 1) + stat('Out of Stock', s['Out of Stock'] || 0, 'bi-x-octagon', 1); },
      onAction(act, r) { if (act === 'adj') adjust(r); else showHistory(r); }
    });
    const hist = new UI.DataTable({
      el: '#hist', url: '/api/inventory/transactions', placeholder: 'Search product or reference…', icon: 'bi-clock-history', emptyText: 'No stock movements recorded yet.', limit: 12,
      filters: [{ key: 'type', label: 'All types', options: Object.entries(TYPES) }],
      columns: [
        { label: 'Date', render: (r) => fdt(r.created_at) }, { label: 'Product', key: 'product' },
        { label: 'Type', render: (r) => `<span class="badge-s b-n">${esc(TYPES[r.type])}</span>` },
        { label: 'Change', render: (r) => `<b class="${r.quantity_change < 0 ? 'text-danger' : 'text-success'}">${r.quantity_change > 0 ? '+' : ''}${num(r.quantity_change)}</b> ${esc(r.unit)}` },
        { label: 'Balance', render: (r) => `${num(r.quantity_after)} ${esc(r.unit)}` },
        { label: 'Reference', render: (r) => esc(r.reference || '—') }, { label: 'By', render: (r) => esc(r.user || 'System') }, { label: 'Note', render: (r) => esc(r.note || '') }
      ]
    });
    function showHistory(r) {
      hist.params.product = r.id; hist.page = 1; hist.load();
      $('#chip').innerHTML = `<div class="mb-3"><span class="badge-s b-g">Showing: ${esc(r.name)}</span> <button class="btn btn-sm btn-link" id="clr">Show all products</button></div>`;
      $('#clr').onclick = () => { delete hist.params.product; $('#chip').innerHTML = ''; hist.load(); };
      bootstrap.Tab.getOrCreateInstance($('#histtab')).show();
    }
    function adjust(r) {
      modal({
        title: 'Adjust stock — ' + r.name, ok: 'Save adjustment',
        body: `<div class="mb-3">Current stock: <b>${num(r.quantity)} ${esc(r.unit)}</b></div><form novalidate>${UI.fields([
          { name: 'type', label: 'Adjustment', type: 'select', options: [['stock_in', 'Add stock (received / harvested)'], ['stock_out', 'Remove stock (spoilage, damage, other)'], ['set', 'Set exact quantity (stock count)']] },
          { name: 'quantity', label: `Quantity (${r.unit})`, type: 'number', required: true },
          { name: 'low_stock_threshold', label: 'Low-stock alert threshold', type: 'number', value: r.threshold },
          { name: 'note', label: 'Note', max: 255, placeholder: 'e.g. New harvest delivered' }])}</form>`,
        onOk: async (el) => {
          const d = UI.read($('form', el));
          const ok = await UI.submit(el, async () => { await API.post(`/api/inventory/${r.id}/adjust`, d); toast('Stock updated.'); });
          if (ok) { stock.load(); hist.load(); }
          return ok;
        }
      });
    }
  }
};
