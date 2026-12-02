/* Loads the module named in ?p= (only if the signed-in role may use it) and runs it inside the app shell. */
(async function () {
  const ALLOW = {
    'Administrator': ['users', 'suppliers', 'products', 'inventory', 'orders', 'deliveries', 'activity'],
    'Farmer/Supplier': ['products', 'inventory', 'orders', 'deliveries'],
    'Distributor': ['orders', 'deliveries']
  };
  try {
    const user = await API.init();
    if (!user) return location.replace('/login.html');
    if (user.role === 'Buyer') return location.replace('/marketplace.html');
    const p = new URLSearchParams(location.search).get('p') || '';
    if (!/^[a-z]+$/.test(p) || !(ALLOW[user.role] || []).includes(p)) return location.replace('/dashboard.html');
    await new Promise((res, rej) => { const s = document.createElement('script'); s.src = '/js/pages/' + p + '.js'; s.onload = res; s.onerror = () => rej(new Error('Page failed to load.')); document.body.appendChild(s); });
    const view = await UI.shell(PAGE.title(user), PAGE.sub(user));
    PAGE.run(view, user);
  } catch (e) { if (e.message !== 'redirect') document.body.innerHTML = UI.errorBox(e.message); }
})();
