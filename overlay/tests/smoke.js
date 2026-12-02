// End-to-end API test against a RUNNING server and database.
//   TEST_ADMIN_EMAIL=you@x.com TEST_ADMIN_PASSWORD=... npm test        (BASE_URL defaults to http://localhost:8000)
// It registers throw-away test accounts/products (names start with "ZZ Test") and leaves them in the database.
const BASE = process.env.BASE_URL || 'http://localhost:8000';
const ADMIN = { email: process.env.TEST_ADMIN_EMAIL, password: process.env.TEST_ADMIN_PASSWORD };
if (!ADMIN.email || !ADMIN.password) { console.error('Set TEST_ADMIN_EMAIL and TEST_ADMIN_PASSWORD (an existing administrator).'); process.exit(1); }

let passed = 0, failed = 0;
const ok = (cond, name, extra) => { if (cond) { passed++; console.log('  ✓', name); } else { failed++; console.log('  ✗', name, extra !== undefined ? '→ ' + JSON.stringify(extra) : ''); } };
const section = (t) => console.log('\n' + t);

class Client {
  constructor(label) { this.label = label; this.cookie = ''; this.csrf = ''; }
  async call(method, path, body, { raw, form } = {}) {
    const headers = { 'X-CSRF-Token': this.csrf };
    if (this.cookie) headers.Cookie = this.cookie;
    let payload;
    if (body instanceof FormData) { if (method !== 'POST') { body.append('_method', method); method = 'POST'; } payload = body; } else if (form) payload = form; else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    if (raw) return res;
    let json = null; try { json = await res.json(); } catch (_) { /* not json */ }
    return { status: res.status, body: json || {} };
  }
  async init() { const r = await this.call('GET', '/api/auth/me'); this.csrf = r.body.csrfToken; return this; }
  async login(email, password) { const r = await this.call('POST', '/api/auth/login', { email, password }); if (r.body.csrfToken) this.csrf = r.body.csrfToken; return r; }
}
// Minimal valid 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const productForm = (o, file) => { const f = new FormData(); Object.entries(o).forEach(([k, v]) => f.append(k, String(v))); if (file) f.append('image', new Blob([file.data], { type: file.type }), file.name); return f; };

(async () => {
  const stamp = Date.now().toString(36);
  const pw = 'Passw0rd' + stamp;
  const emails = { sup: `zz.sup.${stamp}@test.local`, sup2: `zz.sup2.${stamp}@test.local`, dist: `zz.dist.${stamp}@test.local`, buyer: `zz.buyer.${stamp}@test.local` };

  section('Security basics');
  const anon = await new Client().init();
  ok((await anon.call('GET', '/api/orders')).status === 401, 'API rejects signed-out requests (401)');
  ok((await anon.call('GET', '/api/users')).status === 401, 'Users API rejects signed-out requests');
  const noCsrf = new Client(); noCsrf.cookie = anon.cookie; noCsrf.csrf = 'bad';
  ok((await noCsrf.call('POST', '/api/auth/login', { email: 'a@b.co', password: 'x' })).status === 403, 'POST with bad CSRF token is blocked (403)');
  const page = await anon.call('GET', '/dashboard.html', undefined, { raw: true });
  ok(page.status === 302 && (page.headers.get('location') || '').endsWith('/login.html'), 'Dashboard page redirects to login when signed out');
  ok((await (await fetch(BASE + '/api/public/stats')).headers.get('content-security-policy') || '').includes("script-src 'self'"), 'CSP header present');

  section('Registration & login');
  let r = await anon.call('POST', '/api/auth/register', { name: 'ZZ Test Supplier', email: emails.sup, role: 'Farmer/Supplier', password: pw, contact: '09170000000' });
  ok(r.status === 201, 'Supplier registers', r.body);
  r = await anon.call('POST', '/api/auth/register', { name: 'ZZ Test Dup', email: emails.sup, role: 'Buyer', password: pw });
  ok(r.status === 422 && r.body.errors?.email, 'Duplicate email rejected', r.body);
  r = await anon.call('POST', '/api/auth/register', { name: 'ZZ Test Admin', email: `zz.admin.${stamp}@test.local`, role: 'Administrator', password: pw });
  ok(r.status === 422, 'Cannot self-register as Administrator', r.body);
  r = await anon.call('POST', '/api/auth/register', { name: 'ZZ', email: 'bad', role: 'Buyer', password: '123' });
  ok(r.status === 422 && r.body.errors?.password && r.body.errors?.email, 'Weak password / bad email rejected (server-side)', r.body);
  for (const [k, role, name] of [['sup2', 'Farmer/Supplier', 'ZZ Test Supplier Two'], ['dist', 'Distributor', 'ZZ Test Distributor'], ['buyer', 'Buyer', 'ZZ Test Buyer']]) {
    r = await anon.call('POST', '/api/auth/register', { name, email: emails[k], role, password: pw, address: 'Purok 1, Iligan City' });
    ok(r.status === 201, `${role} registers`, r.body);
  }
  const bad = await new Client().init();
  ok((await bad.login(emails.buyer, 'WrongPass1')).status === 401, 'Wrong password rejected');
  const admin = await new Client().init(); r = await admin.login(ADMIN.email, ADMIN.password);
  ok(r.status === 200 && r.body.user.role === 'Administrator', 'Administrator signs in', r.body);
  ok(!JSON.stringify(r.body).includes('password'), 'Login response exposes no password data');
  const sup = await new Client().init(); ok((await sup.login(emails.sup, pw)).status === 200, 'Supplier signs in');
  const sup2 = await new Client().init(); await sup2.login(emails.sup2, pw);
  const dist = await new Client().init(); await dist.login(emails.dist, pw);
  const buyer = await new Client().init(); ok((await buyer.login(emails.buyer, pw)).status === 200, 'Buyer signs in');
  r = await buyer.call('GET', '/dashboard.html', undefined, { raw: true });
  ok(r.status === 302 && (r.headers.get('location') || '').endsWith('/marketplace.html'), 'Buyer is redirected away from staff dashboard');

  section('Role-based access control');
  ok((await buyer.call('GET', '/api/users')).status === 403, 'Buyer cannot list users');
  ok((await sup.call('GET', '/api/users')).status === 403, 'Supplier cannot list users');
  ok((await dist.call('POST', '/api/products', {})).status === 403, 'Distributor cannot create products');
  ok((await buyer.call('GET', '/api/inventory')).status === 403, 'Buyer cannot view inventory');
  ok((await sup.call('GET', '/api/activity')).status === 403, 'Supplier cannot view activity logs');
  ok((await admin.call('GET', '/api/users')).status === 200, 'Admin can list users');

  section('Categories');
  r = await admin.call('GET', '/api/categories'); const cat = r.body.data[0];
  ok(r.status === 200 && r.body.data.length >= 5, 'Categories load', r.body);
  r = await admin.call('POST', '/api/categories', { name: 'ZZ Test Category ' + stamp });
  ok(r.status === 201, 'Admin creates category'); const tmpCat = r.body.data.id;
  ok((await sup.call('POST', '/api/categories', { name: 'Nope' })).status === 403, 'Supplier cannot create category');
  ok((await admin.call('DELETE', '/api/categories/' + tmpCat)).status === 200, 'Admin deletes unused category');

  section('Products & image upload');
  r = await sup.call('POST', '/api/products', productForm({ name: 'ZZ Test Rice', category_id: cat.id, price: 50, unit: 'kg', initial_stock: 100, low_stock_threshold: 20, description: 'Test' }, { data: PNG, type: 'image/png', name: 'x.png' }));
  ok(r.status === 201 && /^\/uploads\/products\/[a-f0-9]{32}\.png$/.test(r.body.data?.image_path || ''), 'Product created with image', r.body);
  const prod = r.body.data;
  ok((await fetch(BASE + prod.image_path)).status === 200, 'Uploaded image is served');
  r = await sup.call('POST', '/api/products', productForm({ name: 'ZZ Test Fake', category_id: cat.id, price: 5, unit: 'kg' }, { data: Buffer.from('<?php echo 1; ?>'), type: 'image/png', name: 'evil.png' }));
  ok(r.status === 422, 'Non-image disguised as PNG is rejected', r.body);
  r = await sup.call('POST', '/api/products', productForm({ name: 'ZZ Test Big', category_id: cat.id, price: 5, unit: 'kg' }, { data: Buffer.concat([PNG, Buffer.alloc(3.5 * 1024 * 1024)]), type: 'image/png', name: 'big.png' }));
  ok(r.status === 422, 'Oversized image rejected', r.body);
  r = await sup.call('POST', '/api/products', productForm({ name: 'ZZ Test NoImg', category_id: cat.id, price: -5, unit: 'kg' }));
  ok(r.status === 422 && r.body.errors?.price, 'Negative price rejected', r.body);
  r = await sup.call('PUT', '/api/products/' + prod.id, productForm({ name: 'ZZ Test Rice', category_id: cat.id, price: 55, unit: 'kg', low_stock_threshold: 20, is_available: 'true' }, { data: PNG, type: 'image/png', name: 'new.png' }));
  ok(r.status === 200 && r.body.data.image_path !== prod.image_path && r.body.data.price === 55, 'Image replaced + price edited', r.body);
  ok((await fetch(BASE + prod.image_path)).status === 404, 'Old image file deleted after replacement');
  const img2 = r.body.data.image_path;
  r = await sup.call('PUT', '/api/products/' + prod.id, productForm({ name: 'ZZ Test Rice', category_id: cat.id, price: 55, unit: 'kg', low_stock_threshold: 20, is_available: 'true', remove_image: 'true' }));
  ok(r.status === 200 && r.body.data.image_path === null, 'Image removed (placeholder used)');
  ok((await fetch(BASE + img2)).status === 404, 'Removed image file deleted from disk');
  ok((await sup2.call('PUT', '/api/products/' + prod.id, productForm({ name: 'Hijack', category_id: cat.id, price: 1, unit: 'kg' }))).status === 404, "Another supplier cannot edit this supplier's product");
  r = await sup.call('GET', '/api/products?q=ZZ Test Rice'); ok(r.body.total >= 1 && r.body.data.every((p) => p.supplier_id === prod.supplier_id), 'Supplier list is scoped + search works');
  r = await sup2.call('POST', '/api/products', productForm({ name: 'ZZ Test Corn', category_id: cat.id, price: 30, unit: 'kg', initial_stock: 5, low_stock_threshold: 10 }));
  const prod2 = r.body.data; ok(r.status === 201 && prod2.status === 'Low Stock', 'Second supplier product (low stock status)', r.body);
  r = await sup.call('GET', '/api/public/products?q=ZZ Test'); ok(r.status === 200 && r.body.data.length >= 2, 'Public catalog lists products');

  section('Inventory');
  r = await sup.call('POST', `/api/inventory/${prod.id}/adjust`, { type: 'stock_in', quantity: 20, note: 'Harvest' });
  ok(r.status === 200 && r.body.data.quantity === 120, 'Stock in (+20 → 120)', r.body);
  r = await sup.call('POST', `/api/inventory/${prod.id}/adjust`, { type: 'stock_out', quantity: 500 });
  ok(r.status === 409, 'Cannot deduct more than available (no negative stock)', r.body);
  r = await sup.call('POST', `/api/inventory/${prod.id}/adjust`, { type: 'stock_out', quantity: 20 }); ok(r.body.data?.quantity === 100, 'Stock out (−20 → 100)');
  ok((await sup.call('POST', `/api/inventory/${prod2.id}/adjust`, { type: 'stock_in', quantity: 1 })).status === 404, "Cannot adjust another supplier's stock");
  r = await sup.call('GET', '/api/inventory/transactions?product=' + prod.id); ok(r.body.total === 3, 'Transaction history recorded (initial, in, out)', r.body.total);

  section('Orders & stock synchronization');
  r = await buyer.call('POST', '/api/orders', { delivery_address: 'Purok 1, Iligan City', items: [{ product_id: prod.id, quantity: 999 }] });
  ok(r.status === 409, 'Order exceeding stock rejected', r.body);
  r = await buyer.call('POST', '/api/orders', { delivery_address: 'Purok 1, Iligan City', items: [] });
  ok(r.status === 422, 'Empty order rejected');
  r = await buyer.call('POST', '/api/orders', { delivery_address: 'Purok 1, Iligan City', notes: 'Call first', items: [{ product_id: prod.id, quantity: 10 }, { product_id: prod2.id, quantity: 2 }] });
  ok(r.status === 201 && r.body.data.length === 2, 'Mixed-supplier cart is split into 2 orders', r.body);
  const [o1, o2] = r.body.data; const ordA = r.body.data.find((o) => o.total_amount === 550) || o1;
  ok(/^ORD-\d{8}-[A-Z0-9]{5}$/.test(ordA.reference), 'Unique reference number generated', ordA.reference);
  ok(ordA.total_amount === 550, 'Total auto-calculated (10 × ₱55 = 550)', ordA.total_amount);
  r = await buyer.call('GET', '/api/orders/' + ordA.id); ok(r.body.data.status === 'Pending' && r.body.data.items.length === 1, 'Order detail loads');
  r = await buyer.call('PUT', '/api/orders/' + ordA.id, { delivery_address: 'New address, Iligan', items: [{ product_id: prod.id, quantity: 12 }] });
  ok(r.status === 200 && r.body.data.total_amount === 660, 'Pending order edited (12 × 55 = 660)', r.body);
  r = await sup.call('GET', '/api/inventory?q=ZZ Test Rice'); ok(r.body.data[0].quantity === 100, 'Stock unchanged while order is Pending');
  ok((await sup2.call('GET', '/api/orders/' + ordA.id)).status === 404, "Other supplier cannot see this supplier's order");
  ok((await buyer.call('PATCH', `/api/orders/${ordA.id}/status`, { status: 'Confirmed' })).status === 403, 'Buyer cannot confirm own order');
  r = await sup.call('PATCH', `/api/orders/${ordA.id}/status`, { status: 'Processing' }); ok(r.status === 409, 'Cannot skip Pending → Processing');
  r = await sup.call('PATCH', `/api/orders/${ordA.id}/status`, { status: 'Confirmed' }); ok(r.status === 200 && r.body.data.status === 'Confirmed', 'Supplier confirms order');
  r = await sup.call('GET', '/api/inventory?q=ZZ Test Rice'); ok(r.body.data[0].quantity === 88, 'Stock auto-deducted on confirmation (100 → 88)', r.body.data[0].quantity);
  r = await buyer.call('PUT', '/api/orders/' + ordA.id, { delivery_address: 'x y z q w' }); ok(r.status === 409, 'Confirmed order can no longer be edited');
  r = await sup.call('PATCH', `/api/orders/${ordA.id}/status`, { status: 'Cancelled', note: 'Test cancel' });
  ok(r.status === 200, 'Supplier cancels confirmed order');
  r = await sup.call('GET', '/api/inventory?q=ZZ Test Rice'); ok(r.body.data[0].quantity === 100, 'Stock restored on cancellation (→ 100)', r.body.data[0].quantity);

  // Full lifecycle with a fresh order
  r = await buyer.call('POST', '/api/orders', { delivery_address: 'Purok 5, Iligan City', items: [{ product_id: prod.id, quantity: 40 }] });
  const ord = r.body.data[0];
  for (const s of ['Confirmed', 'Processing', 'Ready for Distribution']) { r = await sup.call('PATCH', `/api/orders/${ord.id}/status`, { status: s }); ok(r.status === 200 && r.body.data.status === s, `Order → ${s}`, r.body); }
  r = await sup.call('PATCH', `/api/orders/${ord.id}/status`, { status: 'In Transit' }); ok(r.status === 409, 'In Transit cannot be set manually');
  r = await sup.call('GET', '/api/inventory?q=ZZ Test Rice'); ok(r.body.data[0].quantity === 60, 'Stock 100 − 40 = 60 after confirmed order');

  section('Distribution tracking');
  r = await dist.call('GET', '/api/orders?status=Ready for Distribution'); ok(r.body.data.some((o) => o.id === ord.id), 'Distributor sees orders ready for distribution');
  ok((await buyer.call('POST', '/api/distributions', { order_id: ord.id })).status === 403, 'Buyer cannot assign distributions');
  r = await dist.call('POST', '/api/distributions', { order_id: ord.id }); ok(r.status === 201, 'Distributor claims the delivery', r.body);
  r = await dist.call('POST', '/api/distributions', { order_id: ord.id }); ok(r.status === 409, 'Order cannot be assigned twice');
  r = await dist.call('GET', '/api/distributions'); const dl = r.body.data.find((d) => d.order_id === ord.id); ok(!!dl && dl.status === 'Assigned', 'Delivery listed as Assigned');
  r = await dist.call('PATCH', `/api/distributions/${dl.id}/status`, { status: 'Delivered' }); ok(r.status === 409, 'Cannot jump Assigned → Delivered');
  r = await dist.call('PATCH', `/api/distributions/${dl.id}/status`, { status: 'In Transit', note: 'Left warehouse' }); ok(r.status === 200, 'Delivery → In Transit');
  r = await buyer.call('GET', '/api/orders/' + ord.id); ok(r.body.data.status === 'In Transit', 'Order status followed the delivery (In Transit)');
  r = await dist.call('PATCH', `/api/distributions/${dl.id}/status`, { status: 'Delivered', note: 'Received by buyer' }); ok(r.status === 200, 'Delivery → Delivered');
  r = await buyer.call('GET', '/api/orders/' + ord.id);
  ok(r.body.data.status === 'Delivered' && !!r.body.data.delivered_at, 'Order Delivered with delivery date recorded');
  ok(r.body.data.history.length >= 5 && r.body.data.tracking.length === 3, 'Order history + tracking timeline recorded', [r.body.data.history.length, r.body.data.tracking?.length]);
  ok((await sup2.call('PATCH', `/api/distributions/${dl.id}/status`, { status: 'Returned' })).status === 403, 'Supplier cannot change delivery status');

  // Return flow restores stock (admin assigns a distributor)
  r = await buyer.call('POST', '/api/orders', { delivery_address: 'Purok 9, Iligan City', items: [{ product_id: prod.id, quantity: 10 }] }); const ord3 = r.body.data[0];
  for (const s of ['Confirmed', 'Processing', 'Ready for Distribution']) await sup.call('PATCH', `/api/orders/${ord3.id}/status`, { status: s });
  const distId = (await admin.call('GET', '/api/users/options?role=Distributor')).body.data.find((u) => u.name === 'ZZ Test Distributor').id;
  r = await admin.call('POST', '/api/distributions', { order_id: ord3.id, distributor_id: distId }); ok(r.status === 201, 'Admin assigns a distributor');
  const dl3 = (await dist.call('GET', '/api/distributions?q=' + ord3.reference)).body.data[0];
  await dist.call('PATCH', `/api/distributions/${dl3.id}/status`, { status: 'In Transit' });
  r = await dist.call('PATCH', `/api/distributions/${dl3.id}/status`, { status: 'Failed', note: 'Nobody home' }); ok(r.status === 200, 'Delivery marked Failed');
  r = await dist.call('PATCH', `/api/distributions/${dl3.id}/status`, { status: 'Returned', note: 'Returned to supplier' }); ok(r.status === 200, 'Delivery marked Returned');
  r = await sup.call('GET', '/api/inventory?q=ZZ Test Rice'); ok(r.body.data[0].quantity === 60, 'Returned goods restored to stock (50 → 60)', r.body.data[0].quantity);
  r = await buyer.call('GET', '/api/orders/' + ord3.id); ok(r.body.data.status === 'Cancelled', 'Returned order is Cancelled');

  section('Concurrency (no overselling)');
  r = await buyer.call('POST', '/api/orders', { delivery_address: 'Purok 2, Iligan City', items: [{ product_id: prod2.id, quantity: 4 }] }); const c1 = r.body.data[0];
  r = await buyer.call('POST', '/api/orders', { delivery_address: 'Purok 2, Iligan City', items: [{ product_id: prod2.id, quantity: 4 }] }); const c2 = r.body.data[0];
  const both = await Promise.all([c1, c2].map((o) => sup2.call('PATCH', `/api/orders/${o.id}/status`, { status: 'Confirmed' })));
  ok(both.filter((x) => x.status === 200).length === 1 && both.filter((x) => x.status === 409).length === 1, 'Two simultaneous confirmations of 4+4 on stock of 5: exactly one succeeds', both.map((x) => x.status));
  r = await sup2.call('GET', '/api/inventory?q=ZZ Test Corn'); ok(r.body.data[0].quantity === 1, 'Stock never negative (5 − 4 = 1)', r.body.data[0].quantity);

  section('Reports & export');
  r = await admin.call('GET', '/api/reports/summary'); const t = r.body.data?.totals;
  ok(r.status === 200 && t.orders >= 5 && t.completed_deliveries >= 1 && t.products >= 2, 'Admin summary has real totals', t);
  r = await sup.call('GET', '/api/reports/summary'); ok(r.body.data.totals.products === 1 && r.body.data.totals.sales_total === 2200, "Supplier summary is scoped to own data (sales ₱2,200)", r.body.data.totals);
  r = await admin.call('GET', '/api/reports/summary?from=2000-01-01&to=2000-01-02'); ok(r.body.data.totals.orders === 0, 'Date filter works (empty historic range)');
  r = await admin.call('GET', '/api/reports/export?type=orders', undefined, { raw: true });
  const csv = await r.text(); ok(r.status === 200 && (r.headers.get('content-type') || '').includes('text/csv') && csv.includes(ord.reference), 'CSV export works');
  r = await buyer.call('GET', '/api/reports/summary'); ok(r.status === 403, 'Buyer cannot open reports');
  r = await admin.call('GET', '/api/reports/dashboard'); ok(r.body.data.activity?.length > 0, 'Activity log recorded');

  section('User management');
  r = await admin.call('GET', '/api/users?q=ZZ Test&role=Buyer'); const bu = r.body.data[0]; ok(r.status === 200 && bu?.role === 'Buyer', 'Search + filter users');
  r = await admin.call('PUT', '/api/users/' + bu.id, { name: 'ZZ Test Buyer', role: 'Buyer', status: 'Inactive' }); ok(r.status === 200 && r.body.data.status === 'Inactive', 'Admin deactivates account');
  ok((await buyer.call('GET', '/api/orders')).status === 401, 'Deactivated user is signed out immediately');
  ok((await new Client().init().then((c) => c.login(emails.buyer, pw))).status === 403, 'Deactivated user cannot sign in');
  const me = (await admin.call('GET', '/api/auth/me')).body.user;
  r = await admin.call('PUT', '/api/users/' + me.id, { name: me.name, role: 'Buyer', status: 'Active' }); ok(r.status === 422, 'Admin cannot demote themselves');

  section('Password reset');
  r = await anon.call('POST', '/api/auth/forgot', { email: 'nobody@nowhere.test' }); ok(r.status === 200, 'Forgot-password gives same response for unknown email');
  r = await anon.call('POST', '/api/auth/reset', { token: 'deadbeef', password: 'Newpass123' }); ok(r.status === 400, 'Invalid reset token rejected');

  section('Logout');
  r = await sup.call('POST', '/api/auth/logout'); ok(r.status === 200, 'Logout');
  ok((await sup.call('GET', '/api/products')).status === 401, 'Session ended after logout');

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('Test crashed:', e); process.exit(1); });
