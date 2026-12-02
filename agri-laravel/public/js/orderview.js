/* Order detail modal: status tracker, items, history, delivery timeline and role-based actions. */
(function () {
  const { $, $$, esc, money, num, fdt, badge, modal, toast, fail } = UI;
  const STEPS = ['Pending', 'Confirmed', 'Processing', 'Ready for Distribution', 'In Transit', 'Delivered'];
  const ICON = { 'Pending': 'bi-hourglass-split', 'Confirmed': 'bi-check2', 'Processing': 'bi-gear', 'Ready for Distribution': 'bi-box-seam', 'In Transit': 'bi-truck', 'Delivered': 'bi-check2-all' };
  const NEXT = { 'Pending': ['Confirmed', 'Confirm order'], 'Confirmed': ['Processing', 'Start processing'], 'Processing': ['Ready for Distribution', 'Mark ready for distribution'] };
  const DNEXT = { 'Assigned': [['In Transit', 'Start delivery', 'btn-primary'], ['Returned', 'Cancel delivery', 'btn-outline-danger', 1]], 'In Transit': [['Delivered', 'Mark delivered', 'btn-primary'], ['Failed', 'Mark failed', 'btn-outline-danger', 1]], 'Failed': [['In Transit', 'Retry delivery', 'btn-primary'], ['Returned', 'Return to supplier', 'btn-outline-danger', 1]] };

  const stepper = (o) => {
    if (o.status === 'Cancelled') return '<div class="alert alert-danger py-2"><i class="bi bi-x-octagon"></i> This order was cancelled.</div>';
    const cur = STEPS.indexOf(o.status);
    return `<div class="stepper">${STEPS.map((s, i) => `<div class="st ${i < cur || o.status === 'Delivered' ? 'done' : i === cur ? 'cur' : ''}"><i class="bi ${i < cur || o.status === 'Delivered' ? 'bi-check-lg' : ICON[s]}"></i>${esc(s)}</div>`).join('')}</div>`;
  };
  const timeline = (title, list) => !list || !list.length ? '' : `<h6 class="mt-4">${title}</h6><ul class="tl">${list.map((h, i) => `<li class="${i === list.length - 1 ? 'cur' : 'done'}">${esc(h.status)}${h.note ? ' — ' + esc(h.note) : ''}<div class="small">${fdt(h.created_at)}${h.user ? ' · ' + esc(h.user) : ''}</div></li>`).join('')}</ul>`;

  function actions(o) {
    const role = API.user.role, a = [];
    const own = role === 'Administrator' || (role === 'Farmer/Supplier' && o.supplier_id === API.user.id);
    if (own && NEXT[o.status]) a.push(`<button class="btn btn-primary" data-os="${NEXT[o.status][0]}">${NEXT[o.status][1]}</button>`);
    if (own && ['Pending', 'Confirmed', 'Processing', 'Ready for Distribution'].includes(o.status) && !o.distribution_id) a.push('<button class="btn btn-outline-danger" data-os="Cancelled" data-confirm>Cancel order</button>');
    if (role === 'Buyer' && o.status === 'Pending') a.push('<button class="btn btn-outline-primary" data-edit>Edit order</button>', '<button class="btn btn-outline-danger" data-os="Cancelled" data-confirm>Cancel order</button>');
    if (o.status === 'Ready for Distribution' && !o.distribution_id) {
      if (role === 'Distributor') a.push('<button class="btn btn-primary" data-take>Take this delivery</button>');
      if (role === 'Administrator') a.push('<select class="form-select w-auto" data-dsel aria-label="Distributor"><option value="">Choose distributor…</option></select><button class="btn btn-primary" data-assign>Assign distributor</button>');
    }
    if (o.distribution_id && (role === 'Distributor' || role === 'Administrator')) (DNEXT[o.distribution_status] || []).forEach(([s, l, c, conf]) => a.push(`<button class="btn ${c}" data-ds="${s}" ${conf ? 'data-confirm' : ''}>${l}</button>`));
    return a.length ? `<div class="card-x mt-3"><div class="lbl mb-2">Actions</div><input class="form-control mb-2" data-note maxlength="255" placeholder="Optional note (saved in the history)"><div class="d-flex flex-wrap gap-2 align-items-center">${a.join('')}</div></div>` : '';
  }

  function render(o) {
    return `${stepper(o)}
    <div class="row g-3 mb-3"><div class="col-md-6"><div class="lbl">Buyer</div><b>${esc(o.buyer)}</b></div><div class="col-md-6"><div class="lbl">Supplier</div><b>${esc(o.supplier)}</b></div>
    <div class="col-md-6"><div class="lbl">Order date</div>${fdt(o.created_at)}</div><div class="col-md-6"><div class="lbl">Delivered</div>${o.delivered_at ? fdt(o.delivered_at) : '—'}</div>
    <div class="col-md-6"><div class="lbl">Delivery address</div>${esc(o.delivery_address)}</div><div class="col-md-6"><div class="lbl">Distributor</div>${o.distributor ? esc(o.distributor) + ' ' + badge(o.distribution_status) : '<span class="text-muted">Not assigned yet</span>'}</div>
    ${o.notes ? `<div class="col-12"><div class="lbl">Buyer notes</div>${esc(o.notes)}</div>` : ''}</div>
    <div class="table-wrap"><table class="table table-sm align-middle"><thead><tr><th>Product</th><th class="text-end">Price</th><th class="text-end">Qty</th><th class="text-end">Subtotal</th></tr></thead><tbody>${o.items.map((i) => `<tr><td>${esc(i.product_name)}</td><td class="text-end">${money(i.unit_price)} / ${esc(i.unit)}</td><td class="text-end">${num(i.quantity)} ${esc(i.unit)}</td><td class="text-end">${money(i.subtotal)}</td></tr>`).join('')}</tbody><tfoot><tr><th colspan="3" class="text-end">Total</th><th class="text-end">${money(o.total_amount)}</th></tr></tfoot></table></div>
    ${actions(o)}${timeline('Order history', o.history)}${timeline('Delivery tracking', o.tracking)}`;
  }

  async function open(id, onChange) {
    let o;
    try { o = (await API.get('/api/orders/' + id)).data; } catch (e) { return fail(e); }
    const m = modal({ title: 'Order ' + o.reference, size: 'modal-lg', body: '<div data-ov></div>' });
    const box = $('[data-ov]', m.el);
    const paint = async () => {
      box.innerHTML = render(o);
      const sel = $('[data-dsel]', box);
      if (sel) { try { (await API.get('/api/users/options?role=Distributor')).data.forEach((d) => sel.insertAdjacentHTML('beforeend', `<option value="${d.id}">${esc(d.name)}</option>`)); } catch (e) { /* ignore */ } }
    };
    const reload = async () => { o = (await API.get('/api/orders/' + id)).data; await paint(); if (onChange) onChange(o); };
    const run = async (btn, fn) => {
      if (btn.hasAttribute('data-confirm') && !btn.dataset.armed) { btn.dataset.armed = '1'; const t = btn.textContent; btn.textContent = 'Click again to confirm'; setTimeout(() => { btn.dataset.armed = ''; btn.textContent = t; }, 4000); return; }
      btn.disabled = true;
      try { await fn(); await reload(); } catch (e) { fail(e); btn.disabled = false; }
    };
    box.addEventListener('click', (e) => {
      const note = () => ($('[data-note]', box) || {}).value || undefined;
      const os = e.target.closest('[data-os]'), ds = e.target.closest('[data-ds]');
      if (os) run(os, async () => { await API.patch(`/api/orders/${id}/status`, { status: os.dataset.os, note: note() }); toast('Order updated.'); });
      else if (ds) run(ds, async () => { await API.patch(`/api/distributions/${o.distribution_id}/status`, { status: ds.dataset.ds, note: note() }); toast('Delivery updated.'); });
      else if (e.target.closest('[data-take]')) run(e.target.closest('[data-take]'), async () => { await API.post('/api/distributions', { order_id: id }); toast('Delivery assigned to you.'); });
      else if (e.target.closest('[data-assign]')) { const v = $('[data-dsel]', box).value; if (!v) return toast('Choose a distributor first.', 'error'); run(e.target.closest('[data-assign]'), async () => { await API.post('/api/distributions', { order_id: id, distributor_id: Number(v) }); toast('Distributor assigned.'); }); }
      else if (e.target.closest('[data-edit]')) { m.close(); setTimeout(() => editOrder(o, () => { if (onChange) onChange(o); open(id, onChange); }), 300); }
    });
    paint();
  }

  // Buyer can change address, notes and quantities (or drop lines) while the order is still Pending.
  function editOrder(o, done) {
    modal({
      title: 'Edit order ' + o.reference, ok: 'Save changes', size: 'modal-lg',
      body: `<form>${UI.fields([{ name: 'delivery_address', label: 'Delivery address', required: true, max: 255 }, { name: 'notes', label: 'Notes for the supplier', type: 'textarea', max: 500, rows: 2 }], o)}
      <div class="lbl mt-3 mb-1">Items (set quantity to 0 to remove)</div>${o.items.map((i) => `<div class="d-flex gap-2 align-items-center mb-2"><div class="flex-grow-1">${esc(i.product_name)} <span class="small">(${money(i.unit_price)} / ${esc(i.unit)})</span></div><input class="form-control qty" type="number" min="0" step="any" data-pid="${i.product_id}" value="${i.quantity}" aria-label="Quantity of ${esc(i.product_name)}"><span class="small">${esc(i.unit)}</span></div>`).join('')}</form>`,
      onOk: async (el) => {
        const items = $$('[data-pid]', el).map((x) => ({ product_id: Number(x.dataset.pid), quantity: Number(x.value) })).filter((x) => x.quantity > 0);
        if (!items.length) { toast('An order needs at least one item. Cancel the order instead.', 'error'); return false; }
        const ok = await UI.submit(el, async () => { await API.put('/api/orders/' + o.id, { ...UI.read($('form', el)), items }); toast('Order updated.'); });
        if (ok) done();
        return ok;
      }
    });
  }
  window.OrderView = { open, editOrder };
})();
