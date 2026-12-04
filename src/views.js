// Builds the lists shown in each tab.
const { occursOn, isActive, describeRule } = require('./recurrence');

/** Turn a stored specific task into a list item for the browser. */
function taskItem(t) {
  return {
    key: `task-${t.id}`,
    kind: 'task',
    id: t.id,
    type: t.type,
    title: t.title,
    date: t.due_date,
    notes: t.notes,
    remind_days_before: t.remind_days_before,
    category: t.category,
    event: !!t.category, // a one-off event (concert etc.): shown with an icon, not ticked
    done: t.done,
  };
}

/** A dated goal step as a list item (labelled with its goal). */
function stepItem(s) {
  return {
    key: `step-${s.id}`,
    kind: 'step',
    id: s.id,
    type: 'step',
    title: s.title,
    date: s.due_date,
    notes: s.notes,
    goal_id: s.parent_goal_id,
    goal_title: s.goal_title,
    remind_days_before: null,
    done: s.done,
  };
}

/** A goal's deadline as a list item. Ticking it completes the goal. */
function deadlineItem(g) {
  return {
    key: `goal-${g.id}`,
    kind: 'goal',
    id: g.id,
    type: 'goal',
    title: g.title,
    date: g.deadline,
    notes: g.notes,
    remind_days_before: g.remind_days_before,
    steps_done: g.steps_done,
    steps_total: g.steps_total,
    done: g.done,
  };
}

/** One routine occurrence as a list item. */
function routineItem({ task, rule }, date, done, extra = {}) {
  return {
    key: `routine-${task.id}-${date}`,
    kind: 'routine',
    id: task.id,
    type: 'routine',
    title: task.title,
    date,
    notes: task.notes,
    remind_days_before: task.remind_days_before,
    done,
    mode: rule.mode,
    frequency: rule.frequency,
    rule_text: describeRule(rule),
    yearly: rule.frequency === 'yearly',
    category: task.category,
    ...extra,
  };
}

/** Routine items for one day: fixed routines scheduled that day, and flexible ones
 *  not yet done enough times that week. Missed days are never carried over. */
function routineItemsOn(store, date) {
  const routines = store.allRoutines();
  const completed = store.completionsBetween(date, date);
  const items = [];
  for (const r of routines) {
    const doneToday = completed.has(`${r.task.id}|${date}`);
    if (r.rule.mode === 'fixed') {
      if (occursOn(r.rule, date)) items.push(routineItem(r, date, doneToday));
    } else if (isActive(r.rule, date)) {
      const count = store.weekCount(r.task.id, date);
      const target = r.rule.times_per_week;
      // Hidden for the rest of the week once the target is reached (unless one was done today).
      if (doneToday || count < target) {
        items.push(routineItem(r, date, doneToday, { week_count: count, week_target: target }));
      }
    }
  }
  return items;
}

/** Everything for one day (Today and Tomorrow). Open items first, done items separate. */
function dayView(store, date) {
  const items = [
    ...store.specificsDueOn(date).map(taskItem),
    ...store.stepsBetween(date, date).map(stepItem),
    ...store.goalDeadlinesBetween(date, date).map(deadlineItem),
    ...routineItemsOn(store, date),
  ];
  return {
    date,
    items: items.filter((i) => !i.done),
    done: items.filter((i) => i.done),
  };
}

/** All routines, for the "Manage routines" list. */
function routineList(store) {
  return store.allRoutines().map(({ task, rule }) => ({
    id: task.id,
    title: task.title,
    rule_text: describeRule(rule),
    mode: rule.mode,
    start_date: rule.start_date,
    end_date: rule.end_date,
  }));
}

module.exports = { dayView, taskItem, stepItem, deadlineItem, routineItem, routineItemsOn, routineList };

// ---------------------------------------------------------------------------
// Stage 4: date-range views (Coming Up, This Week, This Month)
// ---------------------------------------------------------------------------
const { addDays, daysBetween, startOfWeek, daysInMonth, todayISO } = require('./dates');
const { occurrencesBetween, isDaily, nextYearlyOccurrence } = require('./recurrence');

const KIND_ORDER = { task: 0, step: 1, goal: 2, routine: 3 };

function sortItems(items) {
  return items.sort((a, b) =>
    (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
    (KIND_ORDER[a.kind] - KIND_ORDER[b.kind]) ||
    (a.id - b.id));
}

/** Specific tasks and fixed-routine occurrences between two dates (inclusive), sorted by date.
 *  Daily routines are left out by default (they'd swamp the week/month views). */
function itemsBetween(store, from, to, { excludeDaily = true, deadlines = true } = {}) {
  const items = [
    ...store.specificsBetween(from, to).map(taskItem),
    ...store.stepsBetween(from, to).map(stepItem),
    ...(deadlines ? store.goalDeadlinesBetween(from, to).map(deadlineItem) : []),
  ];
  const done = store.completionsBetween(from, to);
  for (const r of store.allRoutines()) {
    if (r.rule.mode !== 'fixed') continue;
    if (excludeDaily && isDaily(r.rule)) continue;
    for (const d of occurrencesBetween(r.rule, from, to)) {
      items.push(routineItem(r, d, done.has(`${r.task.id}|${d}`)));
    }
  }
  return sortItems(items);
}

const shortDate = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "Today", "Tomorrow", "In 3 days", or "Sat 13 Dec" for a week or more away. */
function countdownLabel(today, date) {
  const n = daysBetween(today, date);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n >= 2 && n <= 6) return `In ${n} days`;
  return shortDate.format(new Date(date + 'T00:00:00Z'));
}

const MAX_REMIND_DAYS = 14;

/** Coming Up: tomorrow to 7 days from today, plus anything further away whose
 *  "remind me early" window has started. Not done, no daily/flexible routines. */
function comingUpView(store, today) {
  const near = itemsBetween(store, addDays(today, 1), addDays(today, 7)).filter((i) => !i.done);
  const far = itemsBetween(store, addDays(today, 8), addDays(today, MAX_REMIND_DAYS))
    .filter((i) => !i.done && i.remind_days_before && daysBetween(today, i.date) <= i.remind_days_before)
    .map((i) => ({ ...i, early: true }));
  const items = sortItems([...near, ...far]).map((i) => ({
    ...i,
    days_away: daysBetween(today, i.date),
    label: countdownLabel(today, i.date),
  }));
  return { items };
}

/** This Week: 7 days starting today, grouped by day. Flexible routines appear once as a
 *  summary (their counters still follow the Monday-Sunday week). */
function weekView(store, today) {
  const end = addDays(today, 6);
  const items = itemsBetween(store, today, end, { deadlines: false });
  const days = [];
  for (let d = today; d <= end; d = addDays(d, 1)) {
    days.push({ date: d, label: countdownLabel(today, d), items: items.filter((i) => i.date === d) });
  }
  const doneToday = store.completionsBetween(today, today);
  const flexible = store.allRoutines()
    .filter((r) => r.rule.mode === 'flexible' && isActive(r.rule, today))
    .map((r) => routineItem(r, today, doneToday.has(`${r.task.id}|${today}`), {
      week_count: store.weekCount(r.task.id, today),
      week_target: r.rule.times_per_week,
    }));
  return { start: today, end, days, flexible };
}

/** This Month: every date in a calendar month with its items. month = 'YYYY-MM'. */
function monthView(store, month) {
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const last = `${month}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
  const items = itemsBetween(store, first, last);
  const days = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    days.push({ date: d, items: items.filter((i) => i.date === d) });
  }
  return { month, first, last, days };
}

/** "12 days left", "1 day left", "Due today", "Overdue by 2 days". */
function deadlineLabel(today, deadline) {
  const n = daysBetween(today, deadline);
  if (n === 0) return 'Due today';
  if (n > 0) return `${n} day${n === 1 ? '' : 's'} left`;
  return `Overdue by ${-n} day${n === -1 ? '' : 's'}`;
}

/** How much of the time to a goal's deadline has gone, 0 (just set) to 1 (deadline day or later).
 *  null when there's no deadline. */
function timeUsed(goal, today) {
  if (!goal.deadline) return null;
  const created = todayISO(Date.parse(goal.created_at));
  const total = daysBetween(created, goal.deadline);
  if (total <= 0) return 1;
  return Math.max(0, Math.min(1, daysBetween(created, today) / total));
}

/** Events tab: upcoming one-off events (concerts, trips...) and the next date of every
 *  yearly item (birthdays, anniversaries...) in the coming year, soonest first. */
function eventsView(store, today) {
  const horizon = addDays(today, 365);
  const items = [];
  for (const t of store.specificsBetween(today, '9999-12-31')) {
    if (t.category) items.push(taskItem(t));
  }
  for (const r of store.allRoutines()) {
    if (r.rule.mode !== 'fixed' || r.rule.frequency !== 'yearly') continue;
    const d = nextYearlyOccurrence(r.rule, today);
    if (d && d <= horizon) items.push(routineItem(r, d, false));
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  return { items: items.map((i) => ({ ...i, days_away: daysBetween(today, i.date), label: countdownLabel(today, i.date) })) };
}

/** Goals tab: active goals (soonest deadline first, then no deadline) and completed ones. */
function goalsView(store, today) {
  const out = store.allGoals().map(({ goal, steps }) => ({
    id: goal.id,
    title: goal.title,
    notes: goal.notes,
    deadline: goal.deadline,
    remind_days_before: goal.remind_days_before,
    done: goal.done,
    completed_at: goal.completed_at,
    deadline_label: goal.deadline ? deadlineLabel(today, goal.deadline) : null,
    time_used: timeUsed(goal, today),
    overdue: !!goal.deadline && !goal.done && goal.deadline < today,
    steps_total: steps.length,
    steps_done: steps.filter((s) => s.done).length,
    steps: steps.map((s) => ({ ...stepItem({ ...s, goal_title: goal.title }), date: s.due_date })),
  }));
  const active = out.filter((g) => !g.done).sort((a, b) =>
    (a.deadline ? 0 : 1) - (b.deadline ? 0 : 1) || (a.deadline || '').localeCompare(b.deadline || '') || a.id - b.id);
  const completed = out.filter((g) => g.done).sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''));
  return { active, completed };
}

module.exports.itemsBetween = itemsBetween;
module.exports.deadlineLabel = deadlineLabel;
module.exports.goalsView = goalsView;
module.exports.eventsView = eventsView;
module.exports.countdownLabel = countdownLabel;
module.exports.comingUpView = comingUpView;
module.exports.weekView = weekView;
module.exports.monthView = monthView;
