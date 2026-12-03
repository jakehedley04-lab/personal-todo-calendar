# Personal To-Do Calendar

A personal, single-user to-do list and calendar. It runs on your Windows PC and you use it from your phone's browser via Tailscale.

**Build progress**

| Stage | What | Status |
|---|---|---|
| 1 | Server, database, login (create account, stay logged in, logout) | ✅ Done |
| 2 | Add-task input, Specific tasks, Today/Tomorrow, tick/edit/delete | ✅ Done |
| 3 | Routines (fixed + flexible) | ✅ Done |
| 4 | Coming Up / This Week / This Month, early reminders | ⏳ Next |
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

## Testing Stage 3: routines

To add a routine: type its name, tap **Routine**, choose its pattern, tap **Add**.

1. **Every day**: e.g. "Walk". Shows in Today and Tomorrow, marked "↻ Every day".
2. **Days of the week**: e.g. "Bins" on Tue + Sat. Only appears on those days.
3. **Every few weeks**: e.g. "Clean car" every 2 weeks on Sunday. It counts from the week of the start date (under **Start and end dates**).
4. **Dates in the month**: e.g. "Pay rent" on the 1st. Pick 31, and in shorter months it shows on the last day.
5. **Once a year**: e.g. a birthday. Pick day + month. It gets a **Yearly** tag, and "Remind me early" defaults to 7 days (that takes effect in Coming Up, Stage 4). 29 Feb shows on 28 Feb in non-leap years.
6. **Flexible**: e.g. "Gym", 4 times per week. Shows in Today every day with a "0/4 this week" counter. Tick it, and it moves to Done with "1/4". Once you hit 4 it disappears until Monday, when the counter resets.
7. **Ticking a routine only completes that day.** Tomorrow it's back. Days you miss are not carried over and don't pile up.
8. **Editing**: tap a routine's name to change its name, pattern or dates, or delete it. To find a routine that isn't showing today (e.g. a birthday months away): ⚙ Settings → **All routines**.

Still to come: the Coming Up / This Week / This Month tabs (Stage 4), Goals (Stage 5), and the unfinished-task prompts (Stage 6).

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
