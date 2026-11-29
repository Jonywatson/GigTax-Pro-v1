// Distance filtering for GPS fixes. Pure functions, so they can be tested.
(function (root) {
  'use strict';
  const MAX_ACCURACY_M = 50;   // ignore vague fixes
  const MIN_SEGMENT_MI = 0.01; // below this it may be jitter
  const MAX_SPEED_MPH = 110;   // faster than this is a GPS jump
  const GAP_SECONDS = 120;     // signal lost or app in background
  const GAP_MILES = 0.5;

  function haversine(lat1, lon1, lat2, lon2) {
    const R = 3958.8, rad = Math.PI / 180;
    const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  const newTrack = (miles) => ({ miles: miles || 0, gaps: 0, anchor: null, lastSeen: null });

  // fix: { lat, lon, accuracy (metres), time (ms) }
  function addFix(track, fix) {
    if (fix.accuracy > MAX_ACCURACY_M) return track;
    const quiet = track.lastSeen === null ? 0 : (fix.time - track.lastSeen) / 1000;
    track.lastSeen = fix.time;
    if (!track.anchor) { track.anchor = fix; return track; }

    const miles = haversine(track.anchor.lat, track.anchor.lon, fix.lat, fix.lon);
    // Keep the anchor until real movement builds up, so slow driving still counts.
    const threshold = Math.max(MIN_SEGMENT_MI, (fix.accuracy || 0) / 1609.34 / 2);
    if (miles < threshold) return track;

    const hours = (fix.time - track.anchor.time) / 3600000;
    if (quiet > GAP_SECONDS && miles > GAP_MILES) track.gaps++;
    else if (hours > 0 && miles / hours <= MAX_SPEED_MPH) track.miles += miles;
    track.anchor = fix;
    return track;
  }

  // Miles between two odometer readings, or null if they cannot be right.
  function odometerMiles(start, end) {
    if (start === '' || end === '' || start == null || end == null) return null;
    const miles = Math.round((Number(end) - Number(start)) * 100) / 100;
    return Number(start) >= 0 && miles > 0 && miles <= 2000 ? miles : null;
  }

  const api = { haversine, newTrack, addFix, odometerMiles };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Gps = api;
})(this);
