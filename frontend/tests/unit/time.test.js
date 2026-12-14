import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  zonedToUtc, localDateOf, localTimeOf, dayOfWeek, addDays, isValidDateString,
} from '../../js/utils/time.js';

test('Cairo winter time is UTC+2', () => {
  assert.equal(zonedToUtc('2026-12-13', '09:00', 'Africa/Cairo').toISOString(), '2026-12-13T07:00:00.000Z');
});

test('Cairo summer (daylight saving) time is UTC+3', () => {
  assert.equal(zonedToUtc('2026-07-01', '09:00', 'Africa/Cairo').toISOString(), '2026-07-01T06:00:00.000Z');
});

test('round trip between UTC instant and local date/time', () => {
  const iso = '2026-12-13T22:30:00.000Z'; // 00:30 next day in Cairo
  assert.equal(localDateOf(iso, 'Africa/Cairo'), '2026-12-14');
  assert.equal(localTimeOf(iso, 'Africa/Cairo'), '00:30');
});

test('day of week uses 0 = Sunday', () => {
  assert.equal(dayOfWeek('2026-12-13'), 0);
  assert.equal(dayOfWeek('2026-12-19'), 6);
});

test('calendar arithmetic and date validation', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(isValidDateString('2026-02-30'), false);
  assert.equal(isValidDateString('2026-02-28'), true);
});
