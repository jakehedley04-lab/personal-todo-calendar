// Gym tracker tests: exercises, sets, personal bests, body weight and goals.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createGymStore } = require('../src/gym');
const { cleanSettings } = require('../src/settings');

let gym;
beforeEach(() => { gym = createGymStore(openDb(':memory:')); });
const D1 = '2026-12-01';
const D2 = '2026-12-03';

test('starts with no exercises; add exercises of each kind; names must be unique', () => {
  assert.deepEqual(gym.exercises(), []);
  gym.createExercise({ name: 'Incline bench press', kind: 'weights' });
  gym.createExercise({ name: 'Bicep curl', kind: 'dumbbell', separate_arms: true });
  gym.createExercise({ name: 'Pull-ups', kind: 'bodyweight' });
  gym.createExercise({ name: 'Treadmill', kind: 'cardio' });
  gym.createExercise({ name: 'Plank', kind: 'timed' });
  assert.deepEqual(gym.exercises().map((e) => e.name), ['Incline bench press', 'Bicep curl', 'Pull-ups', 'Treadmill', 'Plank']);
  assert.equal(gym.exercises()[1].separate_arms, true);
  assert.throws(() => gym.createExercise({ name: 'incline BENCH press', kind: 'weights' }), /already have/);
  assert.throws(() => gym.createExercise({ name: 'X', kind: 'yoga' }), /type of exercise/);
  assert.throws(() => gym.createExercise({ name: ' ', kind: 'weights' }), /name/);
});

test('weights: log several sets; validation per kind', () => {
  const ex = gym.createExercise({ name: 'Rope pulls', kind: 'weights' });
  const r = gym.addSets(ex.id, D1, [{ weight_kg: 30, reps: 12 }, { weight_kg: 30, reps: 10 }, { weight_kg: 32.5, reps: 8 }]);
  assert.deepEqual(r.sets.map((s) => [s.set_no, s.weight_kg, s.reps]), [[1, 30, 12], [2, 30, 10], [3, 32.5, 8]]);
  assert.equal(r.new_pb, false); // first time ever isn't a "new" best
  // more sets later the same day continue the numbering
  assert.equal(gym.addSets(ex.id, D1, [{ weight_kg: 25, reps: 15 }]).sets[0].set_no, 4);
  assert.throws(() => gym.addSets(ex.id, D1, [{ weight_kg: 30 }]), /reps/);
  assert.throws(() => gym.addSets(ex.id, D1, [{ reps: 10 }]), /weight/);
  assert.throws(() => gym.addSets(ex.id, D1, [{ weight_kg: -5, reps: 10 }]), /valid weight/);
  assert.throws(() => gym.addSets(ex.id, D1, [{ weight_kg: 20, reps: 2.5 }]), /reps/);
  assert.throws(() => gym.addSets(ex.id, D1, []), /Nothing/);
});

test('dumbbells: weight per dumbbell, both arms or left/right', () => {
  const ex = gym.createExercise({ name: 'Curl', kind: 'dumbbell', separate_arms: true });
  const r = gym.addSets(ex.id, D1, [{ weight_kg: 12, reps: 10, side: 'left' }, { weight_kg: 12, reps: 9, side: 'right' }, { weight_kg: 10, reps: 12 }]);
  assert.deepEqual(r.sets.map((s) => s.side), ['left', 'right', null]);
  assert.throws(() => gym.addSets(ex.id, D1, [{ weight_kg: 12, reps: 10, side: 'middle' }]), /left or right/);
});

test('bodyweight, cardio and timed holds', () => {
  const pu = gym.createExercise({ name: 'Pull-ups', kind: 'bodyweight' });
  assert.equal(gym.addSets(pu.id, D1, [{ reps: 8 }, { reps: 6, weight_kg: 5 }]).sets[1].weight_kg, 5);
  const tm = gym.createExercise({ name: 'Treadmill', kind: 'cardio' });
  const run = gym.addSets(tm.id, D1, [{ duration_sec: 1800, distance_km: 5.2, speed: 10.4, incline: 1, calories: 320 }]).sets[0];
  assert.equal(run.distance_km, 5.2);
  assert.throws(() => gym.addSets(tm.id, D1, [{ speed: 10 }]), /time, distance or calories/);
  const pl = gym.createExercise({ name: 'Plank', kind: 'timed' });
  assert.equal(gym.addSets(pl.id, D1, [{ duration_sec: 60 }]).sets[0].duration_sec, 60);
  assert.throws(() => gym.addSets(pl.id, D1, [{ reps: 3 }]), /how long/);
});

test('"last time" shows the most recent earlier session', () => {
  const ex = gym.createExercise({ name: 'Bench', kind: 'weights' });
  gym.addSets(ex.id, '2026-11-25', [{ weight_kg: 55, reps: 10 }]);
  gym.addSets(ex.id, D1, [{ weight_kg: 60, reps: 10 }, { weight_kg: 60, reps: 8 }]);
  const day = gym.day(D2).find((e) => e.id === ex.id);
  assert.equal(day.last.date, D1);
  assert.deepEqual(day.last.sets.map((s) => s.reps), [10, 8]);
  assert.deepEqual(day.sets, []);
  assert.equal(gym.day(D1).find((e) => e.id === ex.id).last.date, '2026-11-25');
});

test('personal bests: heavier weight, or more reps at the same weight', () => {
  const ex = gym.createExercise({ name: 'Bench', kind: 'weights' });
  gym.addSets(ex.id, D1, [{ weight_kg: 60, reps: 8 }]);
  assert.equal(gym.addSets(ex.id, D2, [{ weight_kg: 55, reps: 12 }]).new_pb, false);
  assert.equal(gym.addSets(ex.id, D2, [{ weight_kg: 60, reps: 9 }]).new_pb, true);
  const r = gym.addSets(ex.id, D2, [{ weight_kg: 62.5, reps: 5 }]);
  assert.equal(r.new_pb, true);
  assert.equal(r.best.weight_kg, 62.5);
  // bodyweight: most reps; cardio: longest distance; timed: longest hold
  const pu = gym.createExercise({ name: 'Pull-ups', kind: 'bodyweight' });
  gym.addSets(pu.id, D1, [{ reps: 8 }]);
  assert.equal(gym.addSets(pu.id, D2, [{ reps: 10 }]).new_pb, true);
  const tm = gym.createExercise({ name: 'Run', kind: 'cardio' });
  gym.addSets(tm.id, D1, [{ distance_km: 5 }]);
  assert.equal(gym.addSets(tm.id, D2, [{ distance_km: 4, duration_sec: 3000 }]).new_pb, false);
  assert.equal(gym.best(tm.id).distance_km, 5);
  const pl = gym.createExercise({ name: 'Plank', kind: 'timed' });
  gym.addSets(pl.id, D1, [{ duration_sec: 60 }]);
  assert.equal(gym.addSets(pl.id, D2, [{ duration_sec: 75 }]).new_pb, true);
});

test('edit and delete sets; deleting an exercise removes its history', () => {
  const ex = gym.createExercise({ name: 'Bench', kind: 'weights' });
  const [s] = gym.addSets(ex.id, D1, [{ weight_kg: 60, reps: 8 }]).sets;
  assert.equal(gym.updateSet(s.id, { reps: 10 }).reps, 10);
  assert.throws(() => gym.updateSet(s.id, { reps: 0 }), /reps/);
  assert.equal(gym.deleteSet(s.id), true);
  gym.addSets(ex.id, D1, [{ weight_kg: 60, reps: 8 }]);
  assert.equal(gym.updateExercise(ex.id, { name: 'Flat bench' }).name, 'Flat bench');
  gym.removeExercise(ex.id);
  assert.deepEqual(gym.exercises(), []);
  assert.deepEqual(gym.month('2026-12-01', '2026-12-31'), {});
});

test('body weight: one entry per date (re-logging replaces it)', () => {
  gym.setWeight('2026-11-24', 82.4);
  gym.setWeight('2026-12-01', 81.9);
  gym.setWeight('2026-12-01', 81.6);
  assert.deepEqual(gym.weights(), [{ date: '2026-12-01', weight_kg: 81.6 }, { date: '2026-11-24', weight_kg: 82.4 }]);
  assert.throws(() => gym.setWeight(D1, 5), /body weight/);
  assert.equal(gym.deleteWeight('2026-11-24'), true);
});

test('goals: lift goal progress goes from where you started to the target', () => {
  const ex = gym.createExercise({ name: 'Bench', kind: 'weights' });
  gym.addSets(ex.id, D1, [{ weight_kg: 60, reps: 8 }]);
  const g = gym.createGoal({ kind: 'exercise', exercise_id: ex.id, target_value: 100 });
  assert.equal(g.start_value, 60);
  assert.equal(g.progress, 0);
  assert.equal(g.exercise_name, 'Bench');
  gym.addSets(ex.id, D2, [{ weight_kg: 80, reps: 5 }]);
  assert.equal(gym.goals()[0].progress, 0.5);
  gym.addSets(ex.id, D2, [{ weight_kg: 102.5, reps: 1 }]);
  assert.equal(gym.goals()[0].progress, 1);
  assert.equal(gym.goals()[0].reached, true);
  assert.throws(() => gym.createGoal({ kind: 'exercise', exercise_id: ex.id, target_value: 120 }), /already has a goal/);
});

test('goals: weight-loss goal (target below start) fills as weight drops', () => {
  assert.throws(() => gym.createGoal({ kind: 'body_weight', target_value: 75 }), /Log your weight first/);
  gym.setWeight('2026-11-24', 85);
  const g = gym.createGoal({ kind: 'body_weight', target_value: 75 });
  assert.equal(g.start_value, 85);
  gym.setWeight('2026-12-01', 80);
  assert.equal(gym.goals()[0].progress, 0.5);
  gym.setWeight('2026-12-08', 88); // went the wrong way: bar stays empty, not negative
  assert.equal(gym.goals()[0].progress, 0);
  assert.equal(gym.updateGoal(g.id, { target_value: 80, start_value: 90 }).progress, 0.2);
  assert.equal(gym.removeGoal(g.id), true);
});

test('calendar month summary: exercises, sets and body weight per day', () => {
  const a = gym.createExercise({ name: 'Bench', kind: 'weights' });
  const b = gym.createExercise({ name: 'Plank', kind: 'timed' });
  gym.addSets(a.id, D1, [{ weight_kg: 60, reps: 8 }, { weight_kg: 60, reps: 8 }]);
  gym.addSets(b.id, D1, [{ duration_sec: 60 }]);
  gym.setWeight(D2, 80);
  assert.deepEqual(gym.month('2026-12-01', '2026-12-31'), {
    [D1]: { exercises: ['Bench', 'Plank'], sets: 3, weight_kg: null },
    [D2]: { exercises: [], sets: 0, weight_kg: 80 },
  });
});

test('settings: kg or lb, rest timer length', () => {
  assert.deepEqual(cleanSettings({ weight_unit: 'lb', rest_seconds: 120 }), { weight_unit: 'lb', rest_seconds: 120 });
  assert.throws(() => cleanSettings({ weight_unit: 'stone' }), /kg or lb/);
  assert.throws(() => cleanSettings({ rest_seconds: 5 }), /Rest time/);
});

test('settings: dark (default) or light theme', () => {
  const { DEFAULTS } = require('../src/settings');
  assert.equal(DEFAULTS.theme, 'dark');
  assert.deepEqual(cleanSettings({ theme: 'light' }), { theme: 'light' });
  assert.throws(() => cleanSettings({ theme: 'blue' }), /dark or light/);
});

test('workouts: a named, ordered list of exercises', () => {
  const sq = gym.createExercise({ name: 'Squat', kind: 'weights' });
  const lp = gym.createExercise({ name: 'Leg press', kind: 'weights' });
  const lc = gym.createExercise({ name: 'Calf raise', kind: 'weights' });
  const w = gym.createWorkout({ name: 'Leg day', emoji: '🦵', exercise_ids: [lp.id, sq.id, lp.id, lc.id] });
  assert.deepEqual(w, { id: w.id, name: 'Leg day', emoji: '🦵', exercise_ids: [lp.id, sq.id, lc.id] }); // duplicates dropped, order kept
  assert.throws(() => gym.createWorkout({ name: 'leg DAY', exercise_ids: [sq.id] }), /already have/);
  assert.throws(() => gym.createWorkout({ name: 'Empty', exercise_ids: [] }), /at least one/);
  assert.throws(() => gym.createWorkout({ name: 'Bad', exercise_ids: [999] }), /no longer exists/);
  assert.throws(() => gym.createWorkout({ name: 'Odd', emoji: '🍕', exercise_ids: [sq.id] }), /emojis/);
  const u = gym.updateWorkout(w.id, { exercise_ids: [sq.id, lc.id], name: 'Legs' });
  assert.deepEqual(u.exercise_ids, [sq.id, lc.id]);
  assert.equal(u.emoji, '🦵');
  // deleting an exercise takes it out of workouts
  gym.removeExercise(lc.id);
  assert.deepEqual(gym.workouts()[0].exercise_ids, [sq.id]);
  assert.equal(gym.removeWorkout(w.id), true);
  assert.deepEqual(gym.workouts(), []);
  assert.equal(gym.exercises().length, 2); // exercises themselves stay
});

test('summary: volume over the last 7 days and training days', () => {
  const b = gym.createExercise({ name: 'Bench', kind: 'weights' });
  const c = gym.createExercise({ name: 'Curl', kind: 'dumbbell', separate_arms: true });
  const p = gym.createExercise({ name: 'Plank', kind: 'timed' });
  gym.addSets(b.id, '2026-12-04', [{ weight_kg: 60, reps: 10 }, { weight_kg: 60, reps: 8 }]); // 1080
  gym.addSets(c.id, '2026-12-02', [{ weight_kg: 10, reps: 10 }, { weight_kg: 10, reps: 10, side: 'left' }]); // 200 + 100
  gym.addSets(p.id, '2026-12-01', [{ duration_sec: 60 }]); // no weight
  gym.addSets(b.id, '2026-11-20', [{ weight_kg: 50, reps: 10 }]); // too old for the 7 days
  const s = gym.summary('2026-12-04');
  assert.equal(s.volume_7d_kg, 1380);
  assert.equal(s.days_7d, 3);
  assert.deepEqual(s.trained, ['2026-11-20', '2026-12-01', '2026-12-02', '2026-12-04']);
});
