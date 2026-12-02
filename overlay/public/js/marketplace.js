(async function () {
  const { $, $$, esc, money, num, img, fdt, badge, modal, toast, fail } = UI;
  let user;
  try { user = await API.init(); } catch (e) { return (document.body.innerHTML = UI.errorBox(e.message)); }
  if (!user) return location.replace('/login.html');
  if (user.role !== 'Buyer') return location.replace('/dashboard.html');
  $('#av').textContent = user.name[0].toUpperCase(); $('#uname').textContent = user.name;
  $('#prof').onclick = (e) => { e.preventDefault(); UI.profileModal(); };
  $('#lo').onclick = (e) => { e.preventDefault(); UI.signOut(); };
  UI.bell($('#bellbox'));

  /* ---------- cart (browser only holds what the buyer picked; prices are re-checked by the server) ---------- */
  const KEY = 'agri_cart_' + user.id;
  const loadCart = () => { try { const c = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(c) ? c : []; } catch (e) { return []; } };
  let cart = loadCart();
  const saveCart = () => { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) { /* storage disabled */ } const n = cart.length; $('#cart-n').textContent = n; $('#cart-n').hidden = !n; };
  saveCart();
  function addToCart(p, qty) {
    qty = Math.round(Number(qty) * 100) / 100;
    if (!(qty > 0)) return toast('Enter a quantity greater than 0.', 'error');
    const ex = cart.find((c) => c.id === p.id), total = (ex ? ex.qty : 0) + qty;
    if (total > p.stock) return toast(`Only ${num(p.stock)} ${p.unit} available.`, 'error');
    if (ex) { ex.qty = total; ex.max = p.stock; ex.price = p.price; } else cart.push({ id: p.id, name: p.name, price: p.price, unit: p.unit, image: p.image_path, supplier: p.supplier, max: p.stock, qty });
    saveCart(); toast(`${p.name} added to cart.`);
  }
  function paintCart() {
    const box = $('#cart-body');
    if (!cart.length) { box.innerHTML = UI.empty('bi-cart', 'Your cart is empty.', '<a class="btn btn-primary" href="#shop" data-v="shop" data-bs-dismiss="offcanvas">Browse products</a>'); return; }
    const total = cart.reduce((s, c) => s + c.price * c.qty, 0), suppliers = new Set(cart.map((c) => c.supplier)).size;
    box.innerHTML = `<div class="flex-grow-1 overflow-auto">${cart.map((c, i) => `<div class="cart-row" data-i="${i}"><img src="${esc(img(c.image))}" alt=""><div class="flex-grow-1"><b>${esc(c.name)}</b><div class="small">${esc(c.supplier)} · ${money(c.price)} / ${esc(c.unit)}</div></div><input class="form-control form-control-sm qty" type="number" min="0.01" step="any" max="${c.max}" value="${c.qty}" aria-label="Quantity of ${esc(c.name)}"><button class="btn btn-light btn-sm text-danger" data-rm aria-label="Remove"><i class="bi bi-x-lg"></i></button></div>`).join('')}</div>
    <div class="pt-3"><div class="d-flex justify-content-between fs-5"><span>Total</span><b>${money(total)}</b></div>${suppliers > 1 ? `<div class="small mb-2">Items from ${suppliers} suppliers will be placed as ${suppliers} separate orders.</div>` : ''}<button class="btn btn-primary w-100 mt-2" id="checkout">Checkout</button></div>`;
  }
  $('#cart-btn').onclick = () => { paintCart(); bootstrap.Offcanvas.getOrCreateInstance($('#cart')).show(); };
  $('#cart-body').addEventListener('change', (e) => { const row = e.target.closest('[data-i]'); if (!row || !e.target.matches('input')) return; const c = cart[Number(row.dataset.i)]; const q = Number(e.target.value); if (!(q > 0)) return paintCart(); if (q > c.max) { toast(`Only ${num(c.max)} ${c.unit} available.`, 'error'); } c.qty = Math.min(q, c.max); saveCart(); paintCart(); });
  $('#cart-body').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]'); if (rm) { cart.splice(Number(rm.closest('[data-i]').dataset.i), 1); saveCart(); paintCart(); }
    if (e.target.closest('#checkout')) { bootstrap.Offcanvas.getInstance($('#cart')).hide(); checkout(); }
  });
  function checkout() {
    const total = cart.reduce((s, c) => s + c.price * c.qty, 0);
    modal({
      title: 'Checkout', ok: 'Place order', size: 'modal-lg',
      body: `<div class="table-wrap mb-3"><table class="table table-sm"><tbody>${cart.map((c) => `<tr><td>${esc(c.name)}</td><td class="text-end">${num(c.qty)} ${esc(c.unit)}</td><td class="text-end">${money(c.price * c.qty)}</td></tr>`).join('')}</tbody><tfoot><tr><th colspan="2" class="text-end">Total</th><th class="text-end">${money(total)}</th></tr></tfoot></table></div><form novalidate>${UI.fields([{ name: 'delivery_address', label: 'Delivery address', required: true, max: 255, value: user.address || '' }, { name: 'notes', label: 'Notes for the supplier (optional)', type: 'textarea', max: 500, rows: 2 }])}</form><div class="small mt-2">Payment is arranged directly with the supplier or distributor on delivery.</div>`,
      onOk: async (el) => {
        const ok = await UI.submit(el, async () => {
          const r = await API.post('/api/orders', { ...UI.read($('form', el)), items: cart.map((c) => ({ product_id: c.id, quantity: c.qty })) });
          cart = []; saveCart(); toast(r.message); location.hash = '#orders'; route();
        });
        return ok;
      }
    });
  }

  /* ---------- product cards / detail ---------- */
  const card = (p) => `<div class="col-6 col-md-4 col-xl-3"><div class="card-x pcard h-100 d-flex flex-column" data-p="${p.id}" role="button" tabindex="0"><div class="pimg"><img src="${esc(img(p.image_path))}" alt="${esc(p.name)}" loading="lazy" style="width:100%;height:150px;object-fit:cover;border-radius:10px"></div><div class="small mt-2">${esc(p.category)}</div><b>${esc(p.name)}</b><div class="small">${esc(p.supplier)}</div><div class="mt-auto pt-2 d-flex justify-content-between align-items-end"><div><b style="color:var(--green)">${money(p.price)}</b><span class="small"> / ${esc(p.unit)}</span></div>${p.stock > 0 ? '<span class="badge-s b-g">In stock</span>' : '<span class="badge-s b-r">Sold out</span>'}</div></div></div>`;
  const cache = new Map();
  function detail(p) {
    modal({
      title: p.name, body: `<img src="${esc(img(p.image_path))}" alt="${esc(p.name)}" class="w-100 mb-3" style="max-height:280px;object-fit:cover;border-radius:12px"><div class="d-flex justify-content-between"><div><div class="small">${esc(p.category)} · ${esc(p.supplier)}</div><div class="fs-4"><b style="color:var(--green)">${money(p.price)}</b> <span class="small">/ ${esc(p.unit)}</span></div></div><div>${p.stock > 0 ? `<span class="badge-s b-g">${num(p.stock)} ${esc(p.unit)} available</span>` : '<span class="badge-s b-r">Out of stock</span>'}</div></div><p class="mt-3">${esc(p.description || 'No description provided.')}</p>${p.stock > 0 ? `<div class="d-flex gap-2 align-items-center"><label class="lbl m-0" for="dq">Quantity (${esc(p.unit)})</label><input id="dq" class="form-control qty" type="number" min="0.01" step="any" max="${p.stock}" value="1"></div>` : ''}`,
      ok: p.stock > 0 ? 'Add to cart' : null, onOk: (el) => { const q = $('#dq', el).value; addToCart(p, q); }
    });
  }
  document.addEventListener('click', (e) => { const c = e.target.closest('[data-p]'); if (c && cache.has(Number(c.dataset.p))) detail(cache.get(Number(c.dataset.p))); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const c = e.target.closest && e.target.closest('[data-p]'); if (c && cache.has(Number(c.dataset.p))) detail(cache.get(Number(c.dataset.p))); } });
  const remember = (list) => list.forEach((p) => cache.set(p.id, p));

  /* ---------- views ---------- */
  const view = $('#view');
  async function home() {
    view.innerHTML = `<div class="l-hero rounded-4 mb-4" style="padding:48px 28px"><h1>Fresh from the farm, ${esc(user.name.split(' ')[0])}</h1><p class="mt-2 mb-3">Order directly from local farmers and suppliers.</p><form class="d-flex gap-2" style="max-width:520px" id="hs"><input class="form-control form-control-lg" placeholder="Search rice, vegetables, fruits…" aria-label="Search products"><button class="btn btn-warning btn-lg">Search</button></form></div><div id="cats" class="d-flex flex-wrap gap-2 mb-4"></div><h4 class="mb-3">Latest products</h4><div class="row g-3" id="feat">${UI.loading()}</div>`;
    $('#hs').onsubmit = (e) => { e.preventDefault(); sessionStorage.setItem('agri_q', $('input', e.target).value); location.hash = '#shop'; };
    try {
      const [c, p] = await Promise.all([API.get('/api/public/categories'), API.get('/api/public/products?limit=8')]);
      $('#cats').innerHTML = c.data.map((x) => `<a class="btn btn-outline-primary btn-sm" href="#shop" data-cat="${x.id}">${esc(x.name)}</a>`).join('');
      remember(p.data); $('#feat').innerHTML = p.data.length ? p.data.map(card).join('') : `<div class="col-12">${UI.empty('bi-basket', 'No products are available yet. Please check back soon.')}</div>`;
    } catch (e) { $('#feat').innerHTML = `<div class="col-12">${UI.errorBox(e.message)}</div>`; }
  }
  document.addEventListener('click', (e) => { const c = e.target.closest('[data-cat]'); if (c) sessionStorage.setItem('agri_cat', c.dataset.cat); });

  async function shop() {
    const cats = (await API.get('/api/public/categories').catch(() => ({ data: [] }))).data;
    view.innerHTML = `<div class="d-flex flex-wrap justify-content-between gap-2 mb-3"><h3 class="m-0">Shop products</h3></div><div class="row g-2 mb-3"><div class="col-md-6"><div class="input-group"><span class="input-group-text bg-white"><i class="bi bi-search"></i></span><input class="form-control" id="q" placeholder="Search products or suppliers" aria-label="Search"></div></div><div class="col-md-4"><select class="form-select" id="cat" aria-label="Category"><option value="">All categories</option>${cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div></div><div class="row g-3" id="grid"></div><div id="pg" class="mt-4 d-flex justify-content-center"></div>`;
    $('#q').value = sessionStorage.getItem('agri_q') || ''; $('#cat').value = sessionStorage.getItem('agri_cat') || '';
    sessionStorage.removeItem('agri_q'); sessionStorage.removeItem('agri_cat');
    let page = 1, timer, seq = 0;
    const load = async () => {
      const id = ++seq; $('#grid').innerHTML = `<div class="col-12">${UI.loading()}</div>`;
      try {
        const r = await API.get('/api/public/products' + API.qs({ q: $('#q').value.trim(), category: $('#cat').value, page, limit: 12 }));
        if (id !== seq) return; remember(r.data);
        $('#grid').innerHTML = r.data.length ? r.data.map(card).join('') : `<div class="col-12">${UI.empty('bi-search', 'No products match your search.')}</div>`;
        $('#pg').innerHTML = r.pages > 1 ? `<ul class="pagination">${Array.from({ length: r.pages }, (_, i) => `<li class="page-item ${i + 1 === r.page ? 'active' : ''}"><a class="page-link" href="#" data-pg="${i + 1}">${i + 1}</a></li>`).join('')}</ul>` : '';
      } catch (e) { $('#grid').innerHTML = `<div class="col-12">${UI.errorBox(e.message)}</div>`; }
    };
    $('#q').oninput = () => { clearTimeout(timer); timer = setTimeout(() => { page = 1; load(); }, 300); };
    $('#cat').onchange = () => { page = 1; load(); };
    $('#pg').onclick = (e) => { const a = e.target.closest('[data-pg]'); if (a) { e.preventDefault(); page = Number(a.dataset.pg); load(); scrollTo({ top: 0, behavior: 'smooth' }); } };
    $('#grid').onclick = (e) => { if (e.target.closest('[data-retry]')) load(); };
    load();
  }

  function orders() {
    view.innerHTML = '<h3 class="mb-3">My orders</h3><div class="card-x" id="tbl"></div>';
    new UI.DataTable({
      el: '#tbl', url: '/api/orders', dates: true, placeholder: 'Search reference or supplier…', icon: 'bi-receipt', emptyText: 'You have not placed any orders yet.', emptyExtra: '<a class="btn btn-primary" href="#shop" data-v="shop">Start shopping</a>',
      filters: [{ key: 'status', label: 'All statuses', options: ['Pending', 'Confirmed', 'Processing', 'Ready for Distribution', 'In Transit', 'Delivered', 'Cancelled'] }],
      columns: [{ label: 'Reference', render: (r) => `<b>${esc(r.reference)}</b>` }, { label: 'Supplier', key: 'supplier' }, { label: 'Date', render: (r) => fdt(r.created_at) }, { label: 'Total', render: (r) => money(r.total_amount) }, { label: 'Status', render: (r) => badge(r.status) }],
      actions: () => '<button class="btn btn-sm btn-primary" data-act="view"><i class="bi bi-geo-alt"></i> Track / View</button>',
      onAction(act, r, t) { OrderView.open(r.id, () => t.load()); }
    });
  }

  function route() {
    const h = (location.hash || '#home').slice(1);
    $$('.navbar-nav .nav-link').forEach((a) => a.classList.toggle('active', a.dataset.v === h));
    ({ shop, orders, home }[h] || home)();
  }
  window.addEventListener('hashchange', route);
  route();
})();
