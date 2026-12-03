# Personal To-Do Calendar

A personal, single-user to-do list and calendar. It runs on your Windows PC and you use it from your phone's browser via Tailscale.

**Build progress**

| Stage | What | Status |
|---|---|---|
| 1 | Server, database, login (create account, stay logged in, logout) | ✅ Done |
| 2 | Add-task input, Specific tasks, Today/Tomorrow, tick/edit/delete | ⏳ Next |
| 3 | Routines (fixed + flexible) | |
| 4 | Coming Up / This Week / This Month, early reminders | |
| 5 | Goals | |
| 6 | Evening/morning prompts, settings | |
| 7 | Auto-start on boot, Tailscale guide, backups | |

---

## Running it on Windows 10 (first time)

You only need to do steps 1–3 once.

### 1. Install Node.js
1. Go to <https://nodejs.org> and download the **LTS** version (version 22.13 or newer; 24.x is ideal).
2. Run the installer and click **Next** through it with the default options.
3. Check it worked: press the Windows key, type `cmd`, press Enter, then type:
   ```
   node -v
   ```
   You should see something like `v24.11.0`.

### 2. Get the code
Easiest way (no Git needed):
1. Open <https://github.com/jakehedley04-lab/personal-todo-calendar>.
2. Click the green **Code** button → **Download ZIP**.
3. Unzip it to **`C:\todo-calendar`** (or anywhere in your own user folder).
   - ⚠️ **Not** inside `C:\Program Files`: Windows locks that folder and the app can't install or save data there.
   - Not in Downloads either, so you don't delete it by accident.

If you have Git installed you can instead run `git clone https://github.com/jakehedley04-lab/personal-todo-calendar.git C:\todo-calendar`. This makes updating to later stages easier (`git pull`).

### 3. Start it
Double-click **`start.bat`** in that folder.
- The first time, it installs what it needs (takes ~30 seconds).
- A black window stays open saying **"To-do calendar is running"**. Keep this window open; closing it stops the site.
- If Windows Firewall asks whether to allow Node.js, tick **Private networks** and click **Allow**. (This lets your phone reach it later.)

### 4. Create your account
Open <http://localhost:3000> in a browser on the PC. You'll see **Welcome**: choose a username and password. That's your one and only account; nobody else can create one afterwards.

---

## Testing Stage 1

Please check each of these:

1. **Create account**: the first visit to <http://localhost:3000> shows the Welcome page; after creating the account you land on the home page saying "You're logged in".
2. **Stay logged in**: close the browser completely and reopen <http://localhost:3000>. You should still be logged in (sessions last 90 days and renew whenever you use the site).
3. **Logout**: tap **Log out**. You go to the login page. Try `http://localhost:3000/` again: it sends you back to login.
4. **Wrong password**: type a wrong password: "Wrong username or password." After 5 wrong tries in a row you're locked out for 5 minutes.
5. **Change password**: log in, tap **Settings**, change your password. Log out and back in with the new one.
6. **Restart survives**: close the black window, double-click `start.bat` again. You should still be logged in and your account still exists.

Optional (from your phone on the same Wi-Fi, before Tailscale is set up): find your PC's name (Settings → System → About → *Device name*) and open `http://<device-name>:3000` on your phone. Full Tailscale instructions come in Stage 7.

---

## Useful commands
Run these in a Command Prompt opened in the app folder (in File Explorer, click the address bar, type `cmd`, press Enter):

| Command | What it does |
|---|---|
| `npm start` | Start the site (same as `start.bat`) |
| `npm run set-password` | Forgot your password? Reset it from the PC. Logs out all devices. |
| `npm test` | Run the automated tests |

## Where your data lives
Everything is in one file: **`data\todo.db`**. To back up, copy that file somewhere safe (ideally while the site is stopped). More on backups in Stage 7.

## Security notes
- Passwords are hashed with bcrypt; never stored as plain text.
- Login cookie is HttpOnly and SameSite=Strict, lasting 90 days.
- Every page and API needs login, except the login/setup pages.
- 5 failed logins → 5-minute lockout.
- The site is meant to be reached only through Tailscale (your private network), not the open internet. Don't port-forward it on your router.

## Tech
Node.js + Express, SQLite via Node's built-in `node:sqlite` (one file, nothing to compile), plain HTML/CSS/JS. No Windows-only code, so it can move to a Raspberry Pi later unchanged. Timezone is fixed to Europe/London.
