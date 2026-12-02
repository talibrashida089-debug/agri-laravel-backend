window.PAGE = {
  title: (u) => (u.role === 'Distributor' ? 'My Deliveries' : 'Distribution'),
  sub: () => 'Track every delivery from assignment to the buyer’s door',
  async run(view, user) {
    const { $, esc, badge, fdt, modal, toast, stat } = UI;
    const admin = user.role === 'Administrator', canAct = admin || user.role === 'Distributor';
    const dists = admin ? (await API.get('/api/users/options?role=Distributor')).data : [];
    const NEXT = { 'Assigned': ['In Transit', 'Returned'], 'In Transit': ['Delivered', 'Failed'], 'Failed': ['In Transit', 'Returned'] };
    view.innerHTML = '<div class="row g-3 row-cols-2 row-cols-xl-5 mb-4" id="cards"></div><div class="card-x" id="tbl"></div>';
    if (canAct) $('#head-actions').innerHTML = '<button class="btn btn-primary" id="assign"><i class="bi bi-plus-lg"></i> Assign Delivery</button>';
    const table = new UI.DataTable({
      el: '#tbl', url: '/api/distributions', dates: true, placeholder: 'Search delivery, order, buyer, address…', icon: 'bi-truck', emptyText: 'No deliveries yet. Orders appear here once they are assigned to a distributor.',
      filters: [{ key: 'status', label: 'All statuses', options: ['Assigned', 'In Transit', 'Delivered', 'Failed', 'Returned'] }, ...(admin ? [{ key: 'distributor', label: 'All distributors', options: dists.map((d) => [d.id, d.name]) }] : [])],
      columns: [
        { label: 'Delivery', render: (r) => `<b>${esc(r.reference)}</b><div class="small">${esc(r.order_ref)}</div>` }, { label: 'Buyer', key: 'buyer' },
        { label: 'Destination', render: (r) => esc(r.destination) }, { label: 'Distributor', key: 'distributor' },
        { label: 'Assigned', render: (r) => fdt(r.assigned_at) }, { label: 'Delivered', render: (r) => (r.delivered_at ? fdt(r.delivered_at) : '—') }, { label: 'Status', render: (r) => badge(r.status) }
      ],
      actions: (r) => `<button class="btn btn-sm btn-light" data-act="track" title="Tracking details"><i class="bi bi-geo-alt"></i> Track</button>${canAct && NEXT[r.status] ? ' <button class="btn btn-sm btn-primary" data-act="status">Update</button>' : ''}${admin && r.status === 'Assigned' ? ' <button class="btn btn-sm btn-light" data-act="re" title="Reassign"><i class="bi bi-person-gear"></i></button>' : ''}`,
      onData: (res) => { const s = res.summary || {}; $('#cards').innerHTML = [['Assigned', 'bi-person-check'], ['In Transit', 'bi-truck'], ['Delivered', 'bi-check2-all'], ['Failed', 'bi-exclamation-triangle', 1], ['Returned', 'bi-arrow-return-left', 1]].map(([k, i, w]) => stat(k, s[k] || 0, i, w)).join(''); },
      onAction(act, r) {
        if (act === 'track') OrderView.open(r.order_id, () => table.load());
        else if (act === 'status') status(r); else reassign(r);
      }
    });
    function status(r) {
      modal({
        title: `Update ${r.reference}`, ok: 'Update status',
        body: `<form>${UI.fields([{ name: 'status', label: 'New status', type: 'select', options: NEXT[r.status] }, { name: 'note', label: 'Note (optional)', max: 255, placeholder: 'e.g. Left the hub at 9:00 AM' }])}</form><div class="small mt-3">“Returned” cancels the order and puts the goods back in stock.</div>`,
        onOk: async (el) => { const ok = await UI.submit(el, async () => { await API.patch(`/api/distributions/${r.id}/status`, UI.read($('form', el))); toast('Delivery updated.'); }); if (ok) table.load(); return ok; }
      });
    }
    function reassign(r) {
      modal({
        title: 'Reassign ' + r.reference, ok: 'Save',
        body: `<form>${UI.fields([{ name: 'distributor_id', label: 'Distributor', type: 'select', options: dists.map((d) => [d.id, d.name]), value: r.distributor_id }])}</form>`,
        onOk: async (el) => { const ok = await UI.submit(el, async () => { await API.put('/api/distributions/' + r.id, UI.read($('form', el))); toast('Distributor updated.'); }); if (ok) table.load(); return ok; }
      });
    }
    if (canAct) $('#assign').onclick = async () => {
      let ready;
      try { ready = (await API.get('/api/orders?status=Ready for Distribution&limit=100')).data.filter((o) => !o.distribution_id); } catch (e) { return UI.fail(e); }
      if (!ready.length) return toast('No orders are waiting for a distributor.', 'error');
      modal({
        title: 'Assign delivery', ok: 'Assign',
        body: `<form>${UI.fields([{ name: 'order_id', label: 'Order', type: 'select', placeholder: 'Choose an order', options: ready.map((o) => [o.id, `${o.reference} — ${o.buyer} (${o.delivery_address})`]) }, ...(admin ? [{ name: 'distributor_id', label: 'Distributor', type: 'select', placeholder: dists.length ? 'Choose a distributor' : 'No distributors registered', options: dists.map((d) => [d.id, d.name]) }] : [])])}</form>`,
        onOk: async (el) => { const d = UI.read($('form', el)); const ok = await UI.submit(el, async () => { await API.post('/api/distributions', { order_id: Number(d.order_id) || undefined, distributor_id: Number(d.distributor_id) || undefined }); toast('Delivery assigned.'); }); if (ok) table.load(); return ok; }
      });
    };
  }
};
