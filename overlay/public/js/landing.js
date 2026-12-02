(async function () {
  const { $, esc, money, num, img, empty } = UI;
  $('#yr').textContent = new Date().getFullYear();
  try {
    const user = await API.init();
    $('#auth-links').innerHTML = user
      ? `<a class="btn btn-primary" href="${user.role === 'Buyer' ? '/marketplace.html' : '/dashboard.html'}">${user.role === 'Buyer' ? 'Go to marketplace' : 'Open dashboard'}</a>`
      : '<a class="btn btn-outline-primary me-2" href="/login.html">Sign in</a><a class="btn btn-primary" href="/login.html#register">Register</a>';
  } catch (e) { $('#auth-links').innerHTML = '<a class="btn btn-primary" href="/login.html">Sign in</a>'; }
  try {
    const s = (await API.get('/api/public/stats')).data;
    $('#s-prod').textContent = s.products; $('#s-sup').textContent = s.suppliers; $('#s-del').textContent = s.deliveries;
  } catch (e) { /* leave placeholders */ }
  try {
    const { data } = await API.get('/api/public/products?limit=8');
    $('#featured').innerHTML = data.length ? data.map((p) => `<div class="col-6 col-md-4 col-lg-3"><div class="card-x pcard h-100"><div class="pimg"><img src="${esc(img(p.image_path))}" alt="${esc(p.name)}" loading="lazy"></div><div class="small mt-2">${esc(p.category)}</div><b>${esc(p.name)}</b><div class="small">${esc(p.supplier)}</div><div class="mt-1"><b style="color:var(--green)">${money(p.price)}</b> / ${esc(p.unit)}</div><div class="small">${p.stock > 0 ? num(p.stock) + ' ' + esc(p.unit) + ' available' : 'Out of stock'}</div></div></div>`).join('') : `<div class="col-12">${empty('bi-basket', 'Products will appear here as soon as suppliers publish them.')}</div>`;
  } catch (e) { $('#featured').innerHTML = `<div class="col-12">${UI.errorBox(e.message)}</div>`; }
})();
