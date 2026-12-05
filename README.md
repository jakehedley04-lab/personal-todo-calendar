# Personal To-Do Calendar

A personal, single-user to-do list and calendar. It runs on your Windows PC and you use it from your phone's browser, from anywhere, via Tailscale.

**Build progress: all 11 stages done ✅**

| Stage | What | Status |
|---|---|---|
| 1 | Server, database, login (create account, stay logged in, logout) | ✅ Done |
| 2 | Add-task input, Specific tasks, Today/Tomorrow, tick/edit/delete | ✅ Done |
| 3 | Routines (fixed + flexible) | ✅ Done |
| 4 | Coming Up / This Week / This Month, early reminders | ✅ Done |
| 5 | Goals | ✅ Done |
| 6 | Unfinished-task banners, settings | ✅ Done |
| 7 | Auto-start on boot, Tailscale guide, backups | ✅ Done |
| 8 | Gym tracker: exercises, sets, personal bests, kg/lb, rest timer | ✅ Done |
| 9 | Body weight & goal progress bars | ✅ Done |
| 10 | Diet tracker: foods & macros, water, streaks | ✅ Done |
| 11 | Quick notes & calendar modes (All / Gym / Diet / Notes) | ✅ Done |

**Contents:** [First-time setup](#part-1-first-time-setup) · [Always on, from your phone](#part-2-always-on-from-your-phone) · [Backups](#backups) · [Updating](#updating-the-app) · [Troubleshooting](#troubleshooting) · [Feature guide](#feature-guide)

---

## Part 1: First-time setup

You only need to do this once.

### 1. Install Node.js
1. Go to <https://nodejs.org> and download the **LTS** version (version 22.13 or newer).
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
3. Unzip it to **`C:\todo-calendar`**.
   - ⚠️ **Not** inside `C:\Program Files`: Windows locks that folder and the app can't install or save data there.
   - Not in Downloads either, so you don't delete it by accident.

If you have Git installed you can instead run `git clone https://github.com/jakehedley04-lab/personal-todo-calendar.git C:\todo-calendar`. This makes updating easier (`git pull`).

### 3. Try it in a window
Double-click **`start.bat`** in that folder.
- The first time, it installs what it needs (takes ~30 seconds).
- A black window stays open saying **"To-do calendar is running"**. Closing it stops the site.

### 4. Create your account
Open <http://localhost:3000> in a browser on the PC. You'll see **Welcome**: choose a username and password. That's your one and only account; nobody else can create one afterwards.

---

## Part 2: Always on, from your phone

Do these four steps once. After that, the app runs in the background whenever the PC is on, and your phone can reach it from anywhere.

### A. Stop the PC from sleeping
The site only works while the PC is awake.
1. Open **Settings → System → Power & sleep**.
2. Under **Sleep**, set **When plugged in, PC goes to sleep after** to **Never**.
3. The screen turning off is fine; only *sleep* stops the app.

(Laptop? Also check **Control Panel → Power Options → Choose what closing the lid does** → *Do nothing* when plugged in, if you keep the lid closed.)

### B. Start automatically with Windows
1. **Close the black `start.bat` window** if it's open (only one copy can run at a time).
2. Open the **`windows`** folder inside `C:\todo-calendar` and double-click **`install-autostart.bat`**.
3. Windows asks *"Do you want to allow this app to make changes?"*. Click **Yes**.
4. Wait for **"All done!"**, then press any key.

That's it. The app now runs in the background (no window) every time Windows starts, even before you log in, and restarts itself within a minute if it ever stops. It also adds a firewall rule that lets **only your Tailscale devices** reach it.

Other tools in the `windows` folder:

| Double-click | What it does |
|---|---|
| `restart-server.bat` | Restart the background app (do this after updating) |
| `open-log.bat` | See what the background app has been doing (start-ups, backups, errors) |
| `open-backups-folder.bat` | Open the folder with the daily backups |
| `uninstall-autostart.bat` | Turn the automatic start off (your data is kept). Then use `start.bat` instead. |

### C. Set up Tailscale (your private network)
Tailscale links your phone and PC securely, as if they were on the same Wi-Fi, from anywhere. It's free for personal use. Nothing is opened up to the public internet.

**On the PC**
1. Go to <https://tailscale.com/download/windows>, download and install it.
2. Click the Tailscale icon by the clock → **Log in**. Sign in with Google, Microsoft or Apple (use the **same** one on your phone).
3. Right-click the Tailscale icon → **Preferences** → turn on **Run unattended**. This keeps it connected after a restart, even before anyone logs in.
4. Note your PC's Tailscale name and address: they're shown in the Tailscale menu (and in the Tailscale app on your phone). The name is usually your PC's name in lower case (e.g. `desktop-abc123`); the address starts with `100.`.

**On your iPhone**
1. Install **Tailscale** from the App Store.
2. Open it, sign in with the **same** account as on the PC, and allow the VPN configuration when asked.
3. Make sure the switch at the top is **on (Connected)**. You'll see your PC listed.

(Android: same steps with Tailscale from the Play Store.)

### D. Open it on your phone
1. In Safari, go to **`http://<your-pc-name>:3000`**, e.g. `http://desktop-abc123:3000`.
   - If the name doesn't work, use the PC's Tailscale IP address instead (it starts with `100.`; shown in the Tailscale app next to the PC), e.g. `http://100.101.102.103:3000`.
2. Log in. You stay logged in for 90 days (renewed every time you use it).
3. **Add it to your Home Screen:** tap the **Share** button → **Add to Home Screen** → **Add**. It gets a blue to-do icon and opens full-screen like an app.

Tailscale needs to be connected on your phone for the app to load. If it won't open, check the Tailscale app first.

---

## Backups

**Automatic:** every day the app saves a complete copy of your data to **`C:\todo-calendar\data\backups`** (`todo-2026-12-04.db`, …). It keeps the last **14 days** and deletes older ones. The first backup is made when the app starts, then once a day.

**Download one any time:** ⚙ Settings → **Download a backup** (works from your phone too; on iPhone it saves to the Files app).

**Keep a copy off the PC:** if the PC's drive died, backups on that same drive would go with it. Every so often, copy the newest file from `data\backups` to OneDrive, Google Drive or a USB stick (`windows\open-backups-folder.bat` opens the folder). Even simpler: put the downloaded backup in iCloud Drive from your phone.

**To restore a backup:**
1. Stop the app: `windows\uninstall-autostart.bat` (or close the `start.bat` window).
2. In `C:\todo-calendar\data`, rename `todo.db` to `todo-old.db` (keep it in case you change your mind), and delete `todo.db-wal` / `todo.db-shm` if they're there.
3. Copy the backup you want into `data` and rename it to `todo.db`.
4. Start the app again: `windows\install-autostart.bat` (or `start.bat`).

---

## Updating the app

Your data is in `data\todo.db`, which is **not** in the download, so updating never touches it.

1. Download the ZIP again from GitHub (**Code → Download ZIP**).
2. Open the ZIP, go into the `personal-todo-calendar-main` folder inside it, select everything, and copy it into `C:\todo-calendar`. Choose **Replace the files in the destination**.
3. Restart the app:
   - With automatic start: double-click **`windows\restart-server.bat`**.
   - Without: close the black window and double-click `start.bat`.
4. Refresh the page on your phone.

(If you used `git clone`, run `git pull` instead of steps 1–2.)

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Phone says it can't connect | Is the PC on and awake? Is Tailscale **Connected** on both phone and PC? Try the `100.x.x.x` address instead of the name. |
| Works on the PC, not the phone | Run `windows\install-autostart.bat` again (it re-adds the firewall rule). |
| "Port 3000 is already in use" in the black window | The background app is already running. Just open <http://localhost:3000>; you don't need `start.bat`. |
| Site stopped working after an update | Double-click `windows\open-log.bat` and look at the last lines; then `windows\restart-server.bat`. |
| Forgot your password | On the PC, open a Command Prompt in `C:\todo-calendar` and run `npm run set-password`. |
| Everything else | `windows\open-log.bat` shows what the app has been doing, including any errors. |

---

## Feature guide

### The basics
- **Add**: type in "What needs doing?" and tap the blue **＋** (or press Enter). That's a one-off **Task for tomorrow**. To change it, tap the **⚙ adjust** icon on the right of the box: choose **Task** (Today / Tomorrow / Pick date, early reminder) or **Routine** (repeating). Whatever you choose **stays chosen** for the next tasks too, even when you switch tabs or open the gym/diet/habits/sleep pages (the options just fold away). It only goes back to "Tomorrow task" when you open the app again or refresh the page.
- **Tick** the circle to complete something; done items go to a collapsed **Done** section. Tap an item's name to edit or delete it.
- **Tabs**: Yesterday, Today, Tomorrow, Coming Up, This Week, This Month, Events, Goals. **Yesterday** shows yesterday's list (done and not done), so you can tick off something you forgot.
- **No zooming**: the site never zooms in, so tapping buttons quickly won't zoom the page.
- **Routines**: set days (every day, days of the week, every few weeks, dates in the month, once a year) or **Flexible** (X times per week, with a counter that resets on Monday). Ticking a routine only completes that day; missed days never pile up. ⚙ → **All routines** lists them all.
- **Month calendar**: tap a day for a pop-up of everything on it; its **＋** adds birthdays, anniversaries, holidays, concerts, events or tasks (each can repeat every year or happen once). Hold down a kind's button to change its icon.

### Banners on Today, and settings

Banners appear at the top of **Today** (nothing pops up over the screen by itself). Each has a **✕** on the right: tap it to hide that banner for the rest of the day. Tapping a banner's button (e.g. **Log it**) also hides it for the day. This is remembered on the PC, so hiding one on your phone hides it on your iPad too.

1. **How did you sleep last night?** shows from **5:30am to 11am** until you log your sleep. **Log it** opens the sleep tracker. After 11am it goes away, and you can still log it yourself on the sleep page.
2. **Move unfinished tasks on**: from your end-of-day time (**9pm** by default) until **11am the next morning**, Today shows "N tasks left today · **Move to tomorrow**" (in the evening) or "N tasks from yesterday · **Move to today**" (in the morning). The button opens a list with every task ticked; untick one to **Leave it**, give it a **New date**, or **Delete** it.
3. **Older tasks**: "N unfinished from earlier days · **Review**" lists anything older that's still not done.
4. **Settings (⚙)**: set the **End-of-day prompt** time and the default **early reminder for yearly dates** (or Off). Changes save straight away. Also here: Appearance (Dark/Light), All routines, Change password, Log out.

These apply to one-off tasks and dated goal steps only (never routines, birthdays or other events).

## Feature guide

### The basics
- **Add**: type in "What needs doing?" and tap the blue **＋** (or press Enter). That's a one-off **Task for tomorrow**. To change it, tap the **⚙ adjust** icon on the right of the box: choose **Task** (Today / Tomorrow / Pick date, early reminder) or **Routine** (repeating). Whatever you choose **stays chosen** for the next tasks too, even when you switch tabs or open the gym/diet/habits/sleep pages (the options just fold away). It only goes back to "Tomorrow task" when you open the app again or refresh the page.
- **Tick** the circle to complete something; done items go to a collapsed **Done** section. Tap an item's name to edit or delete it.
- **Tabs**: Yesterday, Today, Tomorrow, Coming Up, This Week, This Month, Events, Goals. **Yesterday** shows yesterday's list (done and not done), so you can tick off something you forgot.
- **No zooming**: the site never zooms in, so tapping buttons quickly won't zoom the page.
- **Routines**: set days (every day, days of the week, every few weeks, dates in the month, once a year) or **Flexible** (X times per week, with a counter that resets on Monday). Ticking a routine only completes that day; missed days never pile up. ⚙ → **All routines** lists them all.
- **Month calendar**: tap a day for a pop-up of everything on it; its **＋** adds birthdays, anniversaries, holidays, concerts, events or tasks (each can repeat every year or happen once). Hold down a kind's button to change its icon.

### Unfinished-task prompts and settings

These apply to one-off tasks and dated goal steps only (never routines, birthdays or other events).

1. **Morning prompt ☀️**: when you first open the site on a new day and there are unfinished tasks from earlier days, a sheet asks **"Add these to today?"** with every task ticked. Tap the blue button to bring them into Today.
2. **Untick a task** to choose something else for it: **Leave it**, **New date** (opens the wheel), or **Delete**.
3. **Evening prompt 🌙**: open the site after your end-of-day time (21:00 by default) with unfinished tasks due today, and it asks **"Move these to tomorrow?"**, with the same options.
4. **Once a day**: each prompt shows at most once a day. This is remembered on the PC, so seeing it on your phone means it won't pop up again on your computer. **Not now** closes it without changes.
5. **Review banner**: if you skip the morning prompt, Today shows "N unfinished from earlier days · **Review**", which reopens it whenever you like.
6. **Settings (⚙)**: set the **End-of-day prompt** time and the default **early reminder for yearly dates** (or Off). Changes save straight away. Also here: All routines, Change password, Log out.

Tip for testing the evening prompt now: set the end-of-day time to a few minutes from now, add a task for today, wait, then refresh.

### Goals

1. **Add a goal**: on the **Goals** tab, tap **＋ New goal** and name it (e.g. "Run a half marathon"). Optionally pick a **deadline** (wheel, with "No deadline" to clear), a **Remind me early** for the deadline, **steps** (type one and press Enter or Add; each can have its own date), and a **description**. Tap **Add**.
2. **Goals tab**: each goal is a card showing a progress bar, "1 of 4 steps", and a countdown ("10 days left" / "Due today" / "Overdue by 2 days" in red). Goals with the soonest deadline come first. Tap **Steps** to expand the list, tick steps, or add more at the bottom.
3. **No steps?** The goal gets its own tick circle, so you can complete it directly. When every step is ticked, a **complete goal 🎉** button appears. Completed goals move to a collapsed **Completed** section.
4. **Dated steps** show up in Today / Tomorrow / This Week / This Month / Coming Up like normal tasks, labelled "🎯 goal name".
5. **Deadlines** show in Today (on the day), Coming Up (tagged "Goal deadline", and early if you set a reminder) and This Month (red dots). Ticking a deadline in Today completes the goal.
6. **Edit**: tap a goal's name to change its name, deadline, reminder or description, or to delete it (its steps go too). Tap a step to rename it, change or clear its date.

### Coming Up, This Week, This Month, events and the date wheel

1. **Wheel date picker**: tap **Pick date** when adding a task. An iPhone-style sheet slides up with day / month / year wheels. Spin them and tap **Done**. **Today** jumps back to today. Pick 31 and then February: it snaps to the last real day. Editing a task's due date, routine start/end dates, and yearly dates (day + month only) all use the same wheels.
2. **Coming Up**: everything from tomorrow to 7 days ahead, soonest first, with "Tomorrow" / "In 3 days" / "Mon 14 Dec" on the right. Daily and flexible routines are left out. Tap a row to edit it (no ticking here).
3. **Early reminders**: add a task 10 days away with "Remind me early: 14 days". It appears at the bottom of Coming Up with a blue **Reminder** tag. A birthday shows up 7 days early by default (or whatever you chose). Early reminders never appear in Today.
4. **This Week**: the next 7 days starting today, grouped by day. Flexible routines (e.g. Gym 1/4) appear once at the top. "Every day" routines are left out. You can tick things here.
5. **This Month**: a calendar grid like the iPhone's. Today is in a blue circle, and dots show what's on each day (blue = tasks, orange = dates & events, green = routines). Use ‹ › to change month (the month name shows between the arrows; **Today** jumps back). On a computer you can also drag the date wheels with the mouse.
6. **Day pop-up**: tap any day in the month. A sheet slides up listing everything on that day under **Dates & events**, **Tasks** and **Routines**. You can tick tasks there, and tapping an item edits it and then brings you back to the sheet.
7. **＋ in the day pop-up**: add something to that day. Choose 🎂 Birthday, 💍 Anniversary, 🎄 Holiday, 🎵 Concert, 📅 Event or ✅ Task, type a name, and tap **Add**.
   - Every kind has a **Repeats every year** switch. It starts on for birthdays and anniversaries and off for the rest; flip it to choose annual or one-off.
   - **Hold down** any of those six buttons (or right-click on a computer) to choose a different emoji for it. Your choice is used everywhere. **Reset** goes back to the original.
   - In an item's edit screen, the same switch turns a one-off into an annual date or the other way round. A one-off lands on the date shown.
   - Dates and events show their icon instead of a tick box (they're not jobs to tick off), and get a 7-day early reminder in Coming Up by default.
   - You can change an item's kind later in its edit screen.

---

## Gym tracker 🏋️

Tap the 🏋️ circle at the top left (tap it again to go back).

1. **Add exercises**: your list starts empty. Tap **＋ Add exercise**, give it a name and pick a type:
   - **Weights** (barbell, machine, cable such as rope pulls): weight × reps.
   - **Dumbbells**: weight *per dumbbell*. Switch on **Log each arm separately** to enter left and right reps.
   - **Bodyweight** (pull-ups, dips): reps, plus optional added weight.
   - **Cardio** (treadmill, bike, rower): minutes, distance, speed, incline, calories (fill in what you know).
   - **Timed hold** (plank): seconds.
2. **Log it**: tap an exercise, enter the numbers, choose how many sets with − / +, and tap **Add**. It fills in what you did last time, so usually you just tap Add.
3. You'll see **Last time** (e.g. "55 kg × 10, 9") and your **🏆 Best**. Beat it and you get a "New personal best!" message.
4. Tap ✕ on a set to remove it. **Edit** renames an exercise (or deletes it with its history).
5. **‹ ›** at the top lets you log a workout for an earlier day.
6. **⏱️ Rest timer**: green **GO** while you do the set. Tap anywhere when you finish and it turns blue and counts down your rest (−15s / +15s / Skip). When it hits zero it beeps and goes green again. The screen stays on while it's open.
7. **⚙ Settings → Gym**: kg or lb, and the rest time.
10. **Workouts (e.g. 🦵 Leg day)**: tap **＋ New workout**, name it, pick an icon, and tap your exercises in the order you do them. At the gym, tap the workout: every exercise is laid out with last time's numbers already filled in, so you just adjust and tap **Add** for each. Its tile shows "✓ 2 of 4 done". Tap **Edit** in the workout to change or delete it (your exercises and history stay).
8. **Body weight**: tap **⚖️ Log this week's weight** (it reminds you until you've weighed in this week, Monday–Sunday). You'll see your latest weight, the change since last time, a small trend line, and your history.
9. **Goals**: tap **＋ Add goal**. Choose **Body weight** (e.g. get to 75 kg, or gain to 90 kg) or an **Exercise** (e.g. bench 100 kg; for bodyweight exercises it's reps, cardio is distance, holds are seconds). Each goal gets a bar that fills from left to right and changes from **red** through purple to **light blue** as you get closer. Tap a goal to change its target or starting point, or delete it.

## Diet tracker 🥗

Tap the 🥗 circle at the top left (tap it again to go back).

1. **Add food**: tap **＋ Add food**, type the meal or item, and choose **🔁 Every day** (stays on your daily list) or **1️⃣ Just today**. Fill in any of **calories, protein, carbs, fat, sat fat, fibre** (leave blank what you don't know).
2. **Tick** each food as you eat it. The **totals at the bottom** show what you've eaten so far, and what your full list adds up to.
3. **Water**: tap **+** for each glass (or tap a glass directly; tap the last full one to undo). Set your goal and glass size in **⚙ Settings → Diet**.
4. **Streaks**: 🔥 counts days in a row you ate everything on your list; 💧 counts days in a row you hit your water goal. Today only counts once it's done, so an unfinished today doesn't break your streak.
5. Tap a food to change its macros, or remove it. Removing an every-day food takes it off from that day on; earlier days keep their history.
6. **‹ ›** at the top lets you fill in an earlier day.

## Events tab 🎉

**Events** (between This Month and Goals) lists everything coming up: concerts, trips, holidays, birthdays, anniversaries and other yearly dates, soonest first, grouped by month, each with a big countdown ("Today", "5 days", "40 days"). Anything within a week is highlighted in orange. Birthdays and other yearly dates show their next date; one-off events show however far ahead they are. Tap one to edit it.

## Showing or hiding routines

**Dark or light**: the app starts in **dark mode**. To change it, tap the **⚙ settings** button → **Appearance** → **Dark** / **Light**. It switches straight away and is remembered on all your devices (the login page remembers the last look used on that device).

On **Today** and **Tomorrow**, the **↻ Show daily routines** switch at the top of the list shows or hides your repeating routines (e.g. Walk, Gym 0/3), so you can see just your one-off tasks. Birthdays and other dates always stay visible. The choice is remembered on all your devices.

## Goal deadline colours

On the **Goals** tab, each goal's bar still fills as you tick off steps, and its colour shows the deadline: **light blue** when you've just set it, turning purple and then **red** as the deadline gets close (and red once it's overdue). Goals with no deadline stay green.

## Habit tracker ✅

Tap the ✅ circle at the top left. Tap **＋ New habit**, name it (e.g. "Read 10 pages") and pick an icon. Each habit has a big tick circle for today, a 🔥 streak (today counts once you've ticked it), your best streak, how often you've done it this month, and a 5-week grid (Monday to Sunday). Tap a square to fill in a day you forgot to log. Tap a habit's name to rename, change the icon, or delete it.

## Sleep tracker & dream journal 🌙

Tap the 🌙 circle at the top left. Each morning, enter when you **went to bed** and **woke up** (it works out the hours, even if you went to bed after midnight), tap a face for **how you felt waking up** (Awful to Great), and write your **dream** in the dream journal. It remembers your usual times so most mornings it's just a check and Save. Below: your weekly averages, a 14-night chart (bar height = hours, colour = how you felt), and all your dreams. Use **‹** to log an earlier night. Until you've logged it, Today shows a "How did you sleep last night?" banner from 5:30am to 11am.

On **This Month**, the **🌙 Dreams** calendar mode shows nights you logged (green = woke feeling good, orange = OK, red = poor) and a purple dot for nights with a dream. Tap a day to read that night's sleep and dream.

## Quick notes 📝

- **✏️ Quick note** (just above "What needs doing?"): tap it, type your idea, **Save**. It's filed under today's date.
- **📝** (top right): all your notes, newest first, grouped by day, with a **search** box. Tap a note to edit or delete it; **＋** writes a new one.

## Calendar modes

On **This Month**, the bar above the calendar switches what the dots show:

| Mode | Dots | Tap a day to see |
|---|---|---|
| **All** | 🔵 tasks · 🟠 dates & events · 🟢 routines · 🔴 goals | everything that day; **＋** adds a birthday, event or task |
| **🏋️ Gym** | 🟢 one per exercise done · light blue = weighed in | that workout and your weight; button opens the gym tracker on that day |
| **🥗 Diet** | 🟢 full list eaten · 🟠 part eaten · light blue = water goal hit | what you ate, totals and water; button opens the diet tracker on that day |
| **📝 Notes** | 🟡 one per note | that day's notes; **＋** adds a note to that day |
| **🌙 Dreams** | 🟢 / 🟠 / 🔴 how you woke · 🟣 dream written | that night's sleep and dream; button opens the sleep tracker on that day |

Your choice of mode is remembered on each device.

## Useful commands
Run these in a Command Prompt opened in the app folder (in File Explorer, click the address bar, type `cmd`, press Enter):

| Command | What it does |
|---|---|
| `npm start` | Start the site in this window (same as `start.bat`) |
| `npm run set-password` | Forgot your password? Reset it from the PC. Logs out all devices. |
| `npm test` | Run the automated tests |

## Where your data lives
- **`data\todo.db`**: everything (tasks, routines, events, goals, ticks, settings, your login). One SQLite file.
- **`data\backups\`**: the automatic daily backups.
- **`data\server.log`**: what the background app has been doing.

None of these are ever uploaded to GitHub.

## Security notes
- Passwords are hashed with bcrypt; never stored as plain text.
- Login cookie is HttpOnly and SameSite=Strict, lasting 90 days.
- Every page and API needs login, except the login/setup pages.
- 5 failed logins → 5-minute lockout.
- The firewall rule only lets Tailscale devices in, and Tailscale encrypts everything between your phone and the PC. Don't port-forward the app on your router.

## Tech
Node.js + Express, SQLite via Node's built-in `node:sqlite` (one file, nothing to compile), plain HTML/CSS/JS. Timezone is fixed to Europe/London, and dates never shift with the clock changes.

**Moving to a Raspberry Pi / Linux later:** nothing in the app is Windows-only. Copy the folder (including `data`), install Node.js 22+, run `npm install --omit=dev`, then `npm start`. To start it at boot there, a systemd service like this works (adjust the paths and user):

```ini
[Unit]
Description=To-do calendar
After=network-online.target

[Service]
WorkingDirectory=/home/pi/todo-calendar
ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning src/server.js --log-file=data/server.log
Restart=always
User=pi

[Install]
WantedBy=multi-user.target
```
