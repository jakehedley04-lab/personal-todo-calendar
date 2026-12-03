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
    done: t.done,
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
  const items = [...store.specificsDueOn(date).map(taskItem), ...routineItemsOn(store, date)];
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

module.exports = { dayView, taskItem, routineItem, routineItemsOn, routineList };
