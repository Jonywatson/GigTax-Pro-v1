const test = require('node:test');
const assert = require('node:assert');
const Gps = require('../gps.js');

const MI_PER_DEG = Gps.haversine(40, -73, 41, -73);
const fix = (miles, seconds, accuracy = 5) => ({ lat: 40 + miles / MI_PER_DEG, lon: -73, accuracy, time: seconds * 1000 });

function drive(mph, interval, seconds) {
  const track = Gps.newTrack();
  for (let t = 0; t <= seconds; t += interval) Gps.addFix(track, fix(mph * t / 3600, t));
  return track;
}

test('slow driving with one fix per second is counted', () => {
  for (const mph of [5, 15, 25, 35, 65]) {
    const expected = mph / 6;
    assert.ok(Math.abs(drive(mph, 1, 600).miles - expected) < 0.02, `${mph} mph`);
  }
});

test('parked jitter and vague fixes add nothing', () => {
  const track = Gps.newTrack();
  for (let t = 0; t < 600; t++) Gps.addFix(track, fix((t % 2) * 0.004, t));
  Gps.addFix(track, fix(3, 601, 500));
  assert.strictEqual(track.miles, 0);
});

test('an impossible jump is dropped', () => {
  const track = Gps.newTrack();
  Gps.addFix(track, fix(0, 0));
  Gps.addFix(track, fix(5, 1));
  assert.strictEqual(track.miles, 0);
});

test('a long signal gap is reported, not counted', () => {
  const track = Gps.newTrack();
  Gps.addFix(track, fix(0, 0));
  Gps.addFix(track, fix(4, 600));
  assert.strictEqual(track.miles, 0);
  assert.strictEqual(track.gaps, 1);
});

test('odometer readings give miles, and bad readings are rejected', () => {
  assert.strictEqual(Gps.odometerMiles(12000.4, 12057.9), 57.5);
  assert.strictEqual(Gps.odometerMiles(0, '12.3'), 12.3);
  for (const [start, end] of [[100, 100], [100, 90], [100, ''], ['', 100], [100, 5000], [-5, 10], [100, 'abc']]) {
    assert.strictEqual(Gps.odometerMiles(start, end), null, start + ' to ' + end);
  }
});
