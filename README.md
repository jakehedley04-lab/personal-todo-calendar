# Personal To-Do Calendar

A personal, single-user to-do list and calendar. It runs on your Windows PC and you use it from your phone's browser via Tailscale.

**Build progress**

| Stage | What | Status |
|---|---|---|
| 1 | Server, database, login (create account, stay logged in, logout) | ✅ Done |
| 2 | Add-task input, Specific tasks, Today/Tomorrow, tick/edit/delete | ✅ Done |
| 3 | Routines (fixed + flexible) | ⏳ Next |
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

## Updating to a new stage

Your tasks are stored in `data\todo.db`, which is **not** in the download, so updating never touches your data.

1. Close the black server window.
2. Download the ZIP again from GitHub (**Code → Download ZIP**).
3. Open the ZIP, go into the `personal-todo-calendar-main` folder inside it, select everything, and copy it into `C:\todo-calendar`. When Windows asks, choose **Replace the files in the destination**.
4. Double-click `start.bat` again.
5. On your phone or browser, refresh the page.

(If you used `git clone`, just run `git pull` in the folder instead of steps 2–3.)

---

## Testing Stage 2

1. **Add**: tap "What needs doing?", and the Specific / Routine / Goal buttons and the date options appear. Type a task and tap **Add** (or press Enter/Go on the keyboard). It appears in Today and the box clears, ready for the next one.
2. **Tomorrow / pick a date**: add one with **Tomorrow**, and one with **Pick date** (e.g. next week). You'll see a short "Added for…" message. Check the Tomorrow tab.
3. **Default day follows the tab**: on the Tomorrow tab, new tasks default to Tomorrow.
4. **Tick**: tap the circle. The task moves to a collapsed **Done** section at the bottom. Open Done and tap the tick again to untick it.
5. **Edit**: tap a task's name. Change its name, date, early reminder or notes and Save. Moving its date to tomorrow moves it to the Tomorrow tab.
6. **Delete**: tap a task → **Delete** → confirm.
7. **Survives restart**: close and restart `start.bat`. Everything's still there.
8. **Dark mode**: switch your phone to dark mode; the site follows it.

Not yet working (by design, coming later):
- Routine and Goal buttons (Stages 3 and 5). Coming Up / This Week / This Month / Goals tabs (Stages 4–5).
- "Remind me early" is saved but has no effect until Coming Up exists (Stage 4).
- A task you don't finish stays on its original date and won't show in Today the next day. The "Add these to today?" prompts that deal with this arrive in Stage 6. Until then, open the task and change its date.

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
