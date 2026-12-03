// Main app script (runs after login).
(function () {
  async function api(path, options = {}) {
    const res = await fetch(path, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    if (res.status === 401) {
      location.replace('/login');
      throw new Error('Not logged in');
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Something went wrong');
    return body;
  }

  api('/api/me').then((me) => {
    document.getElementById('who').textContent = ', ' + me.username;
  }).catch(() => {});

  document.getElementById('logout-btn').addEventListener('click', async () => {
    await api('/api/logout', { method: 'POST', body: '{}' }).catch(() => {});
    location.replace('/login');
  });

  document.getElementById('settings-btn').addEventListener('click', () => {
    document.getElementById('settings').classList.toggle('hidden');
  });

  const pwForm = document.getElementById('password-form');
  const pwMsg = document.getElementById('pw-msg');
  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    pwMsg.className = '';
    pwMsg.textContent = '';
    try {
      await api('/api/password', {
        method: 'POST',
        body: JSON.stringify({
          current: document.getElementById('current').value,
          next: document.getElementById('new').value,
        }),
      });
      pwForm.reset();
      pwMsg.className = 'success';
      pwMsg.textContent = 'Password changed. Other devices have been logged out.';
    } catch (err) {
      pwMsg.className = 'error';
      pwMsg.textContent = err.message;
    }
  });
})();
