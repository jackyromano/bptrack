import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createStore,
  formatLocalISO,
  fromDatetimeLocalValue,
  parseCsv,
  readingsToCsv,
  sanitizeDigits,
  shouldAutoAdvance,
  toDatetimeLocalValue,
  validateReading,
} from '../core.js';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test('sanitizeDigits strips non-digits and caps length', () => {
  assert.equal(sanitizeDigits('12a0b'), '120');
  assert.equal(sanitizeDigits('12345', 3), '123');
  assert.equal(sanitizeDigits(null), '');
});

test('shouldAutoAdvance handles 2-digit and 3-digit BP and pulse ranges', () => {
  // Systolic: 30-99 advances at 2 digits; 100-299 advances at 3 digits
  assert.equal(shouldAutoAdvance('systolic', '1'), false);
  assert.equal(shouldAutoAdvance('systolic', '12'), false);
  assert.equal(shouldAutoAdvance('systolic', '120'), true);
  assert.equal(shouldAutoAdvance('systolic', '21'), false);
  assert.equal(shouldAutoAdvance('systolic', '210'), true);
  assert.equal(shouldAutoAdvance('systolic', '95'), true);

  // Diastolic: 20-99 advances at 2 digits; 100-199 advances at 3 digits
  assert.equal(shouldAutoAdvance('diastolic', '10'), false);
  assert.equal(shouldAutoAdvance('diastolic', '105'), true);
  assert.equal(shouldAutoAdvance('diastolic', '80'), true);
  assert.equal(shouldAutoAdvance('diastolic', '45'), true);

  // Pulse: 30-99 advances at 2 digits; 100-299 advances at 3 digits
  assert.equal(shouldAutoAdvance('pulse', '11'), false);
  assert.equal(shouldAutoAdvance('pulse', '112'), true);
  assert.equal(shouldAutoAdvance('pulse', '72'), true);
});

test('validateReading checks bounds and systolic > diastolic', () => {
  const ok = validateReading({
    systolic: '120',
    diastolic: '80',
    pulse: '72',
    timestamp: '2026-12-14T16:30:00+02:00',
  });
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.reading, {
    timestamp: '2026-12-14T16:30:00+02:00',
    systolic: 120,
    diastolic: 80,
    pulse: 72,
  });

  const inverted = validateReading({ systolic: '80', diastolic: '90', pulse: '70' });
  assert.equal(inverted.valid, false);
  assert.match(inverted.errors.diastolic, /lower than systolic/i);

  const outOfRange = validateReading({ systolic: '350', diastolic: '80', pulse: '70' });
  assert.equal(outOfRange.valid, false);
  assert.ok(outOfRange.errors.systolic);
});

test('timestamp conversion round-trips datetime-local cleanly', () => {
  const iso = formatLocalISO(new Date(2026, 11, 14, 16, 45, 0));
  assert.match(iso, /^2026-12-14T16:45:00[+-]\d{2}:\d{2}$/);
  const dtLocal = toDatetimeLocalValue(iso);
  assert.equal(dtLocal, '2026-12-14T16:45');
  const back = fromDatetimeLocalValue(dtLocal);
  assert.equal(back, iso);
});

test('CSV export sorts chronologically and parseCsv round-trips', () => {
  const readings = [
    { id: '2', timestamp: '2026-12-14T20:00:00+02:00', systolic: 125, diastolic: 82, pulse: 74 },
    { id: '1', timestamp: '2026-12-14T08:00:00+02:00', systolic: 118, diastolic: 76, pulse: 65 },
  ];
  const csv = readingsToCsv(readings);
  assert.equal(
    csv,
    'timestamp,systolic,diastolic,pulse\n' +
      '2026-12-14T08:00:00+02:00,118,76,65\n' +
      '2026-12-14T20:00:00+02:00,125,82,74\n'
  );

  const parsed = parseCsv(csv);
  assert.equal(parsed.skipped, 0);
  assert.equal(parsed.imported.length, 2);
  assert.equal(parsed.imported[0].systolic, 118);
  assert.equal(parsed.imported[1].systolic, 125);
});

test('store supports add, update, remove, and deduplicated CSV import', () => {
  const store = createStore(makeMemoryStorage());
  assert.deepEqual(store.load(), []);

  const r1 = store.add({
    systolic: '122',
    diastolic: '79',
    pulse: '68',
    timestamp: '2026-12-14T09:00:00+02:00',
  });
  assert.equal(r1.valid, true);

  const r2 = store.add({
    systolic: '130',
    diastolic: '85',
    pulse: '75',
    timestamp: '2026-12-14T18:00:00+02:00',
  });
  assert.equal(r2.valid, true);
  // Newest-first ordering
  assert.equal(r2.readings[0].systolic, 130);
  assert.equal(r2.readings[1].systolic, 122);

  const upd = store.update(r1.entry.id, {
    systolic: '121',
    diastolic: '78',
    pulse: '67',
    timestamp: '2026-12-14T09:00:00+02:00',
  });
  assert.equal(upd.valid, true);
  assert.equal(store.load()[1].systolic, 121);

  const { imported } = parseCsv(
    'timestamp,systolic,diastolic,pulse\n' +
      '2026-12-14T09:00:00+02:00,121,78,67\n' +
      '2026-12-15T08:00:00+02:00,119,75,64\n'
  );
  const imp = store.importEntries(imported);
  assert.equal(imp.added, 1);
  assert.equal(imp.duplicates, 1);
  assert.equal(imp.readings.length, 3);

  const afterRemove = store.remove(r2.entry.id);
  assert.equal(afterRemove.length, 2);
});
