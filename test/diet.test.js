// Diet tracker tests: foods, macros totals, water, streaks.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createSettings, cleanSettings } = require('../src/settings');
const { createDietStore } = require('../src/diet');

let diet, settings;
beforeEach(() => {
  const db = openDb(':memory:');
  settings = createSettings(db);
  diet = createDietStore(db, { settings });
});
const T = '2026-12-04';
const names = (foods) => foods.map((f) => f.name);

test('every-day foods appear from their start day on; one-day foods only on their day', () => {
  diet.createFood({ name: 'Porridge', everyday: true, date: T, calories: 350, protein: 12, carbs: 55, fat: 8, sat_fat: 1.5, fibre: 7 });
  diet.createFood({ name: 'Birthday cake', everyday: false, date: T, calories: 420 });
  assert.deepEqual(names(diet.foodsOn(T)), ['Porridge', 'Birthday cake']);
  assert.deepEqual(names(diet.foodsOn('2026-12-05')), ['Porridge']);
  assert.deepEqual(names(diet.foodsOn('2026-12-03')), []); // not before it was added
});

test('macros: optional, rounded, validated', () => {
  const f = diet.createFood({ name: 'Shake', everyday: true, date: T, calories: '250', protein: '25.04', carbs: '' });
  assert.equal(f.calories, 250);
  assert.equal(f.protein, 25);
  assert.equal(f.carbs, null);
  assert.throws(() => diet.createFood({ name: 'X', everyday: true, date: T, protein: -3 }), /protein/);
  assert.throws(() => diet.createFood({ name: 'X', everyday: true, date: T, sat_fat: 'lots' }), /sat fat/);
  assert.throws(() => diet.createFood({ name: ' ', everyday: true, date: T }), /food or meal/);
  assert.equal(diet.updateFood(f.id, { carbs: 10, name: 'Protein shake' }).carbs, 10);
  assert.equal(diet.getFood(f.id).protein, 25); // untouched
});

test('ticking foods and the daily totals (eaten vs planned)', () => {
  const a = diet.createFood({ name: 'Porridge', everyday: true, date: T, calories: 350, protein: 12, fibre: 7, sat_fat: 1.5 });
  diet.createFood({ name: 'Chicken & rice', everyday: true, date: T, calories: 600, protein: 45, fibre: 3, sat_fat: 2 });
  diet.setEaten(a.id, T, true);
  const d = diet.day(T, T);
  assert.equal(d.foods[0].eaten, true);
  assert.deepEqual(d.totals.eaten, { calories: 350, protein: 12, carbs: 0, fat: 0, sat_fat: 1.5, fibre: 7 });
  assert.deepEqual(d.totals.planned, { calories: 950, protein: 57, carbs: 0, fat: 0, sat_fat: 3.5, fibre: 10 });
  diet.setEaten(a.id, T, false);
  assert.equal(diet.day(T, T).totals.eaten.calories, 0);
  assert.throws(() => diet.setEaten(a.id, '2026-12-01', true), /isn't on the list/);
});

test('removing an every-day food keeps it in earlier days', () => {
  const a = diet.createFood({ name: 'Porridge', everyday: true, date: '2026-12-01' });
  diet.setEaten(a.id, '2026-12-02', true);
  diet.setEaten(a.id, T, true);
  diet.removeFood(a.id, T);
  assert.deepEqual(names(diet.foodsOn(T)), []);
  assert.deepEqual(names(diet.foodsOn('2026-12-02')), ['Porridge']);
  assert.equal(diet.foodsOn('2026-12-02')[0].eaten, true);
  // removed on the day it was added (or a one-day food): gone completely
  const b = diet.createFood({ name: 'Toast', everyday: true, date: T });
  diet.removeFood(b.id, T);
  assert.equal(diet.getFood(b.id), null);
});

test('water: glasses per day, 0 clears it', () => {
  assert.equal(diet.day(T, T).water.glasses, 0);
  assert.equal(diet.day(T, T).water.target, 8);
  diet.setWater(T, 5);
  assert.equal(diet.waterOn(T), 5);
  diet.setWater(T, 0);
  assert.equal(diet.waterOn(T), 0);
  assert.throws(() => diet.setWater(T, -1), /between/);
  assert.throws(() => diet.setWater(T, 2.5), /between/);
});

test('streaks: days in a row with everything eaten / water target hit', () => {
  const a = diet.createFood({ name: 'Porridge', everyday: true, date: '2026-11-28' });
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) diet.setEaten(a.id, d, true);
  // today not done yet: streak counts up to yesterday
  assert.equal(diet.streaks(T).diet, 3);
  diet.setEaten(a.id, T, true);
  assert.equal(diet.streaks(T).diet, 4);
  // a one-day extra left uneaten breaks that day
  diet.createFood({ name: 'Extra snack', everyday: false, date: '2026-12-02' });
  assert.equal(diet.streaks(T).diet, 2);
  // water, with a custom target
  settings.set('water_target', 4);
  for (const d of ['2026-12-02', '2026-12-03']) diet.setWater(d, 4);
  diet.setWater(T, 3);
  assert.equal(diet.streaks(T).water, 2);
  diet.setWater(T, 6);
  assert.equal(diet.streaks(T).water, 3);
});

test('month summary for the calendar', () => {
  const a = diet.createFood({ name: 'Porridge', everyday: true, date: '2026-12-02', calories: 300 });
  diet.createFood({ name: 'Cake', everyday: false, date: '2026-12-03', calories: 400 });
  diet.setEaten(a.id, '2026-12-03', true);
  diet.setWater('2026-12-01', 8);
  const m = diet.month('2026-12-01', '2026-12-03');
  assert.deepEqual(m['2026-12-01'], { foods: 0, eaten: 0, calories: 0, glasses: 8, water_met: true });
  assert.deepEqual(m['2026-12-03'], { foods: 2, eaten: 1, calories: 300, glasses: 0, water_met: false });
});

test('water settings validation', () => {
  assert.deepEqual(cleanSettings({ water_target: 10, glass_ml: 330 }), { water_target: 10, glass_ml: 330 });
  assert.throws(() => cleanSettings({ water_target: 0 }), /Water target/);
  assert.throws(() => cleanSettings({ glass_ml: 5 }), /Glass size/);
});
