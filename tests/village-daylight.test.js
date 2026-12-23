import test from 'node:test';
import assert from 'node:assert/strict';
import { daylight, referenceLocation } from '../src/features/learning/village/daylight.js';

test('Taipei daylight follows the time and season, with gradual dawn and dusk', () => {
    const taipei = referenceLocation('Asia/Taipei');
    const at = (time, date = '2026-12-23') => daylight(Date.parse(date + 'T' + time + ':00+08:00'), taipei);
    assert.equal(at('05:35').night, 1);
    assert.ok(at('05:35', '2026-06-21').elevation > 0);
    assert.equal(at('06:32').phase, '黎明');
    assert.equal(at('12:15').day, 1);
    assert.equal(at('17:10').phase, '黃昏');
    assert.ok(at('17:10').night > 0 && at('17:10').night < 1);
    assert.equal(at('23:00').night, 1);
    assert.notEqual(at('08:00').azimuth, at('16:00').azimuth);
});

test('location and timezone fallback use current time independently of village history', () => {
    const noon = new Date(2026, 5, 1, 12).getTime();
    const fallback = referenceLocation('UTC');
    assert.equal(daylight(noon, fallback).day, 1);
    assert.equal(daylight(noon + 43200000, fallback).night, 1);
    const now = Date.UTC(2026, 5, 21, 12);
    assert.equal(daylight(now, { latitude: 0, longitude: 0 }).day, 1);
    assert.equal(daylight(now, { latitude: 0, longitude: 180 }).night, 1);
    assert.equal(daylight(now, { latitude: -89, longitude: 0 }).night, 1);
    assert.equal(daylight(now, { latitude: 89, longitude: 0 }).day, 1);
});
