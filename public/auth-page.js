// Shared script for the login and first-run setup pages.
(function () {
  const form = document.getElementById('auth-form');
  const errorEl = document.getElementById('error');
  const button = form.querySelector('button[type=submit]');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.textContent = '';
    const data = Object.fromEntries(new FormData(form));
    if ('confirm' in data && data.confirm !== data.password) {
      errorEl.textContent = 'Passwords do not match.';
      return;
    }
    button.disabled = true;
    try {
      const res = await fetch(form.dataset.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: data.username, password: data.password }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        location.replace('/');
        return;
      }
      errorEl.textContent = body.error || 'Something went wrong.';
    } catch {
      errorEl.textContent = 'Could not reach the server. Is the PC on?';
    }
    button.disabled = false;
  });
})();
