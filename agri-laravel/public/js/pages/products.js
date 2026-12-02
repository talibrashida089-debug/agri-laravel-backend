window.PAGE = {
  title: (u) => (u.role === 'Administrator' ? 'Products' : 'My Products'),
  sub: () => 'Manage the agricultural product catalog',
  async run(view, user) {
    const { $, esc, money, num, img, badge, modal, toast, fail, stat } = UI;
    const admin = user.role === 'Administrator';
    const [cats, units, sups] = await Promise.all([API.get('/api/categories'), API.get('/api/units'), admin ? API.get('/api/users/options?role=Farmer/Supplier') : { data: [] }]);
    const preset = new URLSearchParams(location.search).get('supplier') || '';
    view.innerHTML = '<div class="row g-3 row-cols-2 row-cols-xl-4 mb-4" id="cards"></div><div class="card-x" id="tbl"></div>';
    $('#head-actions').innerHTML = `${admin ? '<button class="btn btn-outline-primary" id="cat"><i class="bi bi-tags"></i> Categories</button>' : ''}<button class="btn btn-primary" id="add"><i class="bi bi-plus-lg"></i> Add Product</button>`;

    const table = new UI.DataTable({
      el: '#tbl', url: '/api/products', placeholder: 'Search products, categories…', icon: 'bi-basket', emptyText: 'No products yet. Use “Add Product” to create the first one.',
      filters: [{ key: 'category', label: 'All categories', options: cats.data.map((c) => [c.id, c.name]) }, { key: 'status', label: 'All statuses', options: ['In Stock', 'Low Stock', 'Out of Stock', 'Unavailable'] }, ...(admin ? [{ key: 'supplier', label: 'All suppliers', options: sups.data.map((s) => [s.id, s.name]) }] : [])],
      columns: [
        { label: 'Product', render: (r) => `<div class="d-flex gap-2 align-items-center"><img class="thumb" src="${esc(img(r.image_path))}" alt="" loading="lazy"><div><b>${esc(r.name)}</b><div class="small">${esc(r.category)}</div></div></div>` },
        ...(admin ? [{ label: 'Supplier', key: 'supplier' }] : []),
        { label: 'Price', render: (r) => `${money(r.price)} <span class="small">/ ${esc(r.unit)}</span>` },
        { label: 'Stock', render: (r) => `${num(r.stock)} ${esc(r.unit)}` },
        { label: 'Status', render: (r) => badge(r.status) }
      ],
      actions: () => '<button class="btn btn-sm btn-light" data-act="view" title="View"><i class="bi bi-eye"></i></button> <button class="btn btn-sm btn-light" data-act="edit" title="Edit"><i class="bi bi-pencil"></i></button> <button class="btn btn-sm btn-light text-danger" data-act="del" title="Delete"><i class="bi bi-trash"></i></button>',
      onData: (res) => { const s = res.summary || {}; $('#cards').innerHTML = stat('Total Products', s.total || 0, 'bi-basket') + stat('Available', s.available || 0, 'bi-check2-circle') + stat('Low Stock', s.low || 0, 'bi-exclamation-triangle', 1) + stat('Unavailable', s.unavailable || 0, 'bi-eye-slash'); },
      onAction(act, r) { if (act === 'view') viewProduct(r); else if (act === 'edit') form(r); else remove(r); }
    });
    if (preset && admin) { const sel = $('[data-f="supplier"]', $('#tbl')); if (sel) { sel.value = preset; table.page = 1; table.load(); } }

    function viewProduct(r) {
      modal({ title: r.name, body: `<img src="${esc(img(r.image_path))}" alt="${esc(r.name)}" class="w-100 mb-3" style="max-height:260px;object-fit:cover;border-radius:12px"><div class="row g-3"><div class="col-6"><div class="lbl">Category</div>${esc(r.category)}</div><div class="col-6"><div class="lbl">Supplier</div>${esc(r.supplier)}</div><div class="col-6"><div class="lbl">Price</div><b>${money(r.price)}</b> / ${esc(r.unit)}</div><div class="col-6"><div class="lbl">Status</div>${badge(r.status)}</div><div class="col-6"><div class="lbl">Stock</div>${num(r.stock)} ${esc(r.unit)}</div><div class="col-6"><div class="lbl">Low-stock threshold</div>${num(r.threshold)} ${esc(r.unit)}</div><div class="col-12"><div class="lbl">Description</div>${esc(r.description || '—')}</div></div>` });
    }

    function form(p) {
      const isNew = !p; p = p || { is_available: true, low_stock_threshold: 10 };
      const f = [
        { name: 'name', label: 'Product name', required: true, max: 120 },
        { name: 'category_id', label: 'Category', type: 'select', options: cats.data.map((c) => [c.id, c.name]), placeholder: 'Select category', required: true, col: 6 },
        { name: 'unit', label: 'Unit', type: 'select', options: units.data, required: true, col: 6, value: p.unit || 'kg' },
        { name: 'price', label: 'Price (₱)', type: 'number', step: '0.01', required: true, col: 6 },
        { name: 'low_stock_threshold', label: 'Low-stock threshold', type: 'number', col: 6 }
      ];
      if (admin && isNew) f.splice(1, 0, { name: 'supplier_id', label: 'Supplier', type: 'select', options: sups.data.map((s) => [s.id, s.name]), placeholder: sups.data.length ? 'Select supplier' : 'No suppliers registered yet', required: true });
      if (isNew) f.push({ name: 'initial_stock', label: 'Initial stock', type: 'number', col: 6, value: 0 });
      f.push({ name: 'description', label: 'Description', type: 'textarea' }, { name: 'is_available', label: 'Available for ordering', type: 'checkbox', value: !!p.is_available });
      let removeFlag = false;
      modal({
        title: isNew ? 'Add Product' : 'Edit Product', ok: isNew ? 'Create product' : 'Save changes', size: 'modal-lg',
        body: `<form novalidate>${UI.fields(f, p)}<div class="mt-3"><label class="form-label lbl">Product image</label><div class="upload-box"><img data-prev src="${esc(img(p.image_path))}" alt="Preview"><div><input type="file" class="form-control form-control-sm" accept="image/png,image/jpeg,image/webp" data-file><div class="small mt-1">JPG, PNG or WEBP · max 3 MB</div><button type="button" class="btn btn-sm btn-light mt-2" data-rm ${p.image_path ? '' : 'hidden'}>Remove image</button></div></div><div class="invalid-feedback" data-for="image"></div></div></form>`,
        onShown(el) {
          const file = $('[data-file]', el), prev = $('[data-prev]', el), rm = $('[data-rm]', el);
          file.addEventListener('change', () => {
            const f0 = file.files[0]; UI.showErrors(el, {}); if (!f0) return;
            if (!['image/png', 'image/jpeg', 'image/webp'].includes(f0.type)) { file.value = ''; return UI.showErrors(el, { image: 'Only JPG, PNG or WEBP images are allowed.' }); }
            if (f0.size > 3 * 1024 * 1024) { file.value = ''; return UI.showErrors(el, { image: 'Image must be 3 MB or smaller.' }); }
            prev.src = URL.createObjectURL(f0); removeFlag = false; rm.hidden = false;
          });
          rm.addEventListener('click', () => { file.value = ''; prev.src = '/img/placeholder.svg'; removeFlag = true; rm.hidden = true; });
        },
        onOk: async (el) => {
          const fd = new FormData(), d = UI.read($('form', el));
          Object.entries(d).forEach(([k, v]) => fd.append(k, v));
          const file = $('[data-file]', el).files[0]; if (file) fd.append('image', file);
          if (removeFlag && !file) fd.append('remove_image', 'true');
          const ok = await UI.submit(el, async () => { await API.upload(isNew ? 'POST' : 'PUT', isNew ? '/api/products' : '/api/products/' + p.id, fd); toast(isNew ? 'Product created.' : 'Product updated.'); });
          if (ok) table.load();
          return ok;
        }
      });
    }
    function remove(r) {
      UI.confirm('Delete product', `Delete <b>${esc(r.name)}</b>? This also removes its stock records and image.`, async () => {
        try { await API.del('/api/products/' + r.id); toast('Product deleted.'); table.load(); } catch (e) { fail(e); }
      }, 'Delete', true);
    }
    function categories() {
      const m = modal({ title: 'Product categories', size: 'modal-lg', body: '<div data-cats></div>', onShown: () => paint() });
      const paint = async () => {
        const box = $('[data-cats]', m.el);
        const { data } = await API.get('/api/categories');
        box.innerHTML = `<form class="row g-2 mb-3" data-new><div class="col"><input class="form-control" name="name" placeholder="New category name" maxlength="80"><div class="invalid-feedback" data-for="name"></div></div><div class="col-auto"><button class="btn btn-primary">Add</button></div></form>${data.map((c) => `<div class="d-flex gap-2 align-items-center mb-2" data-id="${c.id}"><input class="form-control" value="${esc(c.name)}" maxlength="80" aria-label="Category name"><span class="small text-nowrap">${c.products} product(s)</span><button class="btn btn-light" data-save title="Save"><i class="bi bi-check2"></i></button><button class="btn btn-light text-danger" data-del title="Delete"><i class="bi bi-trash"></i></button></div>`).join('')}`;
      };
      m.el.addEventListener('submit', async (e) => { e.preventDefault(); try { await UI.submit(m.el, async () => { await API.post('/api/categories', UI.read(e.target)); toast('Category added.'); await paint(); }); } catch (x) { fail(x); } });
      m.el.addEventListener('click', async (e) => {
        const row = e.target.closest('[data-id]'); if (!row) return;
        try {
          if (e.target.closest('[data-save]')) { await API.put('/api/categories/' + row.dataset.id, { name: $('input', row).value }); toast('Category saved.'); }
          else if (e.target.closest('[data-del]')) { await API.del('/api/categories/' + row.dataset.id); toast('Category deleted.'); await paint(); }
        } catch (x) { fail(x); }
      });
    }
    $('#add').onclick = () => form();
    if (admin) $('#cat').onclick = categories;
  }
};
