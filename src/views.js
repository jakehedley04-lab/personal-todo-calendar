// Builds the lists shown in each tab. Later stages add routines, goals, etc. here.

/** Turn a stored task into a list item for the browser. */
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

/** Everything for one day (used by Today and Tomorrow). Open items first, done items separate. */
function dayView(store, date) {
  const items = store.specificsDueOn(date).map(taskItem);
  return {
    date,
    items: items.filter((i) => !i.done),
    done: items.filter((i) => i.done),
  };
}

module.exports = { dayView, taskItem };
