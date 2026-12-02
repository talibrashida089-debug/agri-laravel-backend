(async function () {
  const { $ } = UI, token = new URLSearchParams(location.search).get('token') || '';
  await API.init();
  const msg = (t, ok) => { const m = $('#msg'); m.textContent = t; m.className = 'alert py-2 ' + (ok ? 'alert-success' : 'alert-danger'); };
  if (!token) { msg('This reset link is missing its token. Request a new link from the sign-in page.'); $('#f').hidden = true; return; }
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault(); UI.showErrors($('#f'), {});
    if ($('#pw').value !== $('#pw2').value) return UI.showErrors($('#f'), { password: 'Passwords do not match.' });
    const b = $('#b'); b.disabled = true;
    try { await API.post('/api/auth/reset', { token, password: $('#pw').value }); msg('Password updated. Redirecting to sign in…', true); $('#f').hidden = true; setTimeout(() => { location.href = '/login.html'; }, 1800); }
    catch (x) { if (x.errors) UI.showErrors($('#f'), x.errors); else msg(x.message); b.disabled = false; }
  });
})();
