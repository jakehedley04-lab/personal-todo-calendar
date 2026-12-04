# Personal To-Do Calendar

A personal, single-user to-do list and calendar. It runs on your Windows PC and you use it from your phone's browser via Tailscale.

**Build progress**

| Stage | What | Status |
|---|---|---|
| 1 | Server, database, login (create account, stay logged in, logout) | ✅ Done |
| 2 | Add-task input, Specific tasks, Today/Tomorrow, tick/edit/delete | ✅ Done |
| 3 | Routines (fixed + flexible) | ✅ Done |
| 4 | Coming Up / This Week / This Month, early reminders | ✅ Done |
| 5 | Goals | ✅ Done |
| 6 | Evening/morning prompts, settings | ✅ Done |
| 7 | Auto-start on boot, Tailscale guide, backups | ⏳ Next |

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

## Testing Stage 6: unfinished-task prompts and settings

These apply to one-off tasks and dated goal steps only (never routines, birthdays or other events).

1. **Morning prompt ☀️**: when you first open the site on a new day and there are unfinished tasks from earlier days, a sheet asks **"Add these to today?"** with every task ticked. Tap the red button to bring them into Today.
2. **Untick a task** to choose something else for it: **Leave it**, **New date** (opens the wheel), or **Delete**.
3. **Evening prompt 🌙**: open the site after your end-of-day time (21:00 by default) with unfinished tasks due today, and it asks **"Move these to tomorrow?"**, with the same options.
4. **Once a day**: each prompt shows at most once a day. This is remembered on the PC, so seeing it on your phone means it won't pop up again on your computer. **Not now** closes it without changes.
5. **Review banner**: if you skip the morning prompt, Today shows "N unfinished from earlier days · **Review**", which reopens it whenever you like.
6. **Settings (⚙)**: set the **End-of-day prompt** time and the default **early reminder for yearly dates** (or Off). Changes save straight away. Also here: All routines, Change password, Log out.

Tip for testing the evening prompt now: set the end-of-day time to a few minutes from now, add a task for today, wait, then refresh.

## Testing Stage 5: goals

1. **Add a goal**: type e.g. "Run a half marathon", tap **Goal**. Optionally pick a **deadline** (wheel, with "No deadline" to clear), a **Remind me early** for the deadline, **steps** (type one and press Enter or Add; each can have its own date), and a **description**. Tap **Add**.
2. **Goals tab**: each goal is a card showing a progress bar, "1 of 4 steps", and a countdown ("10 days left" / "Due today" / "Overdue by 2 days" in red). Goals with the soonest deadline come first. Tap **Steps** to expand the list, tick steps, or add more at the bottom.
3. **No steps?** The goal gets its own tick circle, so you can complete it directly. When every step is ticked, a **complete goal 🎉** button appears. Completed goals move to a collapsed **Completed** section.
4. **Dated steps** show up in Today / Tomorrow / This Week / This Month / Coming Up like normal tasks, labelled "🎯 goal name".
5. **Deadlines** show in Today (on the day), Coming Up (tagged "Goal deadline", and early if you set a reminder) and This Month (red dots). Ticking a deadline in Today completes the goal.
6. **Edit**: tap a goal's name to change its name, deadline, reminder or description, or to delete it (its steps go too). Tap a step to rename it, change or clear its date.

## Testing Stage 4: views, early reminders, wheel date picker

1. **Wheel date picker**: tap **Pick date** when adding a task. An iPhone-style sheet slides up with day / month / year wheels. Spin them and tap **Done**. **Today** jumps back to today. Pick 31 and then February: it snaps to the last real day. Editing a task's due date, routine start/end dates, and yearly dates (day + month only) all use the same wheels.
2. **Coming Up**: everything from tomorrow to 7 days ahead, soonest first, with "Tomorrow" / "In 3 days" / "Mon 14 Dec" on the right. Daily and flexible routines are left out. Tap a row to edit it (no ticking here).
3. **Early reminders**: add a task 10 days away with "Remind me early: 14 days". It appears at the bottom of Coming Up with a blue **Reminder** tag. A birthday shows up 7 days early by default (or whatever you chose). Early reminders never appear in Today.
4. **This Week**: the next 7 days starting today, grouped by day. Flexible routines (e.g. Gym 1/4) appear once at the top. "Every day" routines are left out. You can tick things here.
5. **This Month**: a calendar grid like the iPhone's. Today is in a red circle, and dots show what's on each day (blue = tasks, orange = dates & events, green = routines). Use ‹ › to change month (the month name shows between the arrows; **Today** jumps back). On a computer you can also drag the date wheels with the mouse.
6. **Day pop-up**: tap any day in the month. A sheet slides up listing everything on that day under **Dates & events**, **Tasks** and **Routines**. You can tick tasks there, and tapping an item edits it and then brings you back to the sheet.
7. **＋ in the day pop-up**: add something to that day. Choose 🎂 Birthday, 💍 Anniversary, 🎄 Holiday, 🎵 Concert, 📅 Event or ✅ Task, type a name, and tap **Add**.
   - Every kind has a **Repeats every year** switch. It starts on for birthdays and anniversaries and off for the rest; flip it to choose annual or one-off.
   - **Hold down** any of those six buttons (or right-click on a computer) to choose a different emoji for it. Your choice is used everywhere. **Reset** goes back to the original.
   - In an item's edit screen, the same switch turns a one-off into an annual date or the other way round. A one-off lands on the date shown.
   - Dates and events show their icon instead of a tick box (they're not jobs to tick off), and get a 7-day early reminder in Coming Up by default.
   - You can change an item's kind later in its edit screen.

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
