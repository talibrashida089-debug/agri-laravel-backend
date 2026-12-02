(async function () {
  const { $, $$ } = UI;
  try { const u = await API.init(); if (u) return location.replace(u.role === 'Buyer' ? '/marketplace.html' : '/dashboard.html'); } catch (e) { /* show form anyway */ }
  const show = (v) => { ['login', 'register', 'forgot'].forEach((n) => { $('#v-' + n).hidden = n !== v; }); history.replaceState(null, '', '#' + v); };
  show(['register', 'forgot'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'login');
  document.addEventListener('click', (e) => { const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); show(g.dataset.go); } });
  $('[data-eye]').onclick = () => { const i = $('#l-pw'); i.type = i.type === 'password' ? 'text' : 'password'; };
  const alertBox = (id, text, ok) => { const a = $('#e-' + id); a.textContent = text; a.className = 'alert py-2 ' + (ok ? 'alert-success' : 'alert-danger'); };
  const busy = (btn, on, label) => { btn.disabled = on; btn.textContent = on ? 'Please wait…' : label; };

  $('#f-login').addEventListener('submit', async (e) => {
    e.preventDefault(); const b = $('#b-login'); $('#e-login').classList.add('d-none'); busy(b, true);
    try {
      const f = e.target, r = await API.post('/api/auth/login', { email: f.email.value, password: f.password.value, remember: f.remember.checked });
      API.csrf = r.csrfToken; location.href = r.user.role === 'Buyer' ? '/marketplace.html' : '/dashboard.html';
    } catch (x) { alertBox('login', x.message); busy(b, false, 'Sign in'); }
  });
  $('#f-register').addEventListener('submit', async (e) => {
    e.preventDefault(); const b = $('#b-register'); $('#e-register').classList.add('d-none'); UI.showErrors(e.target, {}); busy(b, true);
    try {
      await API.post('/api/auth/register', UI.read(e.target));
      e.target.reset(); show('login'); alertBox('login', 'Account created. You can sign in now.', true);
    } catch (x) { if (x.errors) { UI.showErrors(e.target, x.errors); } else alertBox('register', x.message); }
    busy(b, false, 'Create account');
  });
  $('#f-forgot').addEventListener('submit', async (e) => {
    e.preventDefault(); const b = $('#b-forgot'); busy(b, true);
    try { const r = await API.post('/api/auth/forgot', { email: e.target.email.value }); alertBox('forgot', r.message, true); } catch (x) { alertBox('forgot', x.message); }
    busy(b, false, 'Send reset link');
  });
})();
