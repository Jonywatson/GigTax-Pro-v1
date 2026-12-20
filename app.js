// UI only. Tax rules are in tax-engine.js, rates in tax-data.js.
'use strict';

const $ = (id) => document.getElementById(id);
const PROFILE_NUMBERS = ['localRate', 'dependents', 'w2Wages', 'w2SsWages', 'fedWithheld', 'stateWithheld', 'w2Tips', 'overtimePremium', 'otherIncome', 'priorYearTax'];
const CATEGORY = { toll: 'Toll', parking: 'Parking', phone: 'Phone bill', supplies: 'Supplies', fees: 'Platform fees', gas: 'Gas', repair: 'Repair', carwash: 'Car wash', insurance: 'Car insurance', other: 'Other' };

let data = Store.load();
const editing = {}; // form id -> record id being edited

const money = (v) => (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const niceDate = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

// Builds elements with textContent, so user text is never treated as HTML.
function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}
const row = (label, value, className) => el('div', 'row', el('span', '', label), el('b', className || '', value));

function persist() {
  if (!Store.save(data)) alert('Could not save. Browser storage may be full or blocked.');
  render();
}

// ---------- calculations ----------
function currentEstimate() {
  const p = data.profile;
  const sum = TaxEngine.summarize(data.records, p);
  const netProfit = sum.income - sum.mileageDeduction - sum.expensesDeductible;
  const paid = (agency) => data.records
    .filter((r) => r.type === 'payment' && r.agency === agency && r.taxYear === TaxData.TAX_YEAR)
    .reduce((t, r) => t + r.amount, 0);
  const est = TaxEngine.estimate(Object.assign({}, p, { netProfit, gigTips: sum.tips, fedPaid: paid('federal'), statePaid: paid('state') }));
  return { sum, netProfit, est, fedPaid: paid('federal'), statePaid: paid('state') };
}

const nextDue = () => TaxData.ESTIMATED_DUE_DATES.find((q) => q.due >= today());

// ---------- backup ----------
const BACKUP_REMINDER_DAYS = 3; // remind when the last backup is older than this

const daysSince = (iso) => Math.round((new Date(today() + 'T12:00:00') - new Date(iso + 'T12:00:00')) / 86400000);

function renderBackupStatus() {
  const last = /^\d{4}-\d{2}-\d{2}$/.test(data.lastBackup) ? data.lastBackup : null;
  const due = data.records.length > 0 && (!last || daysSince(last) > BACKUP_REMINDER_DAYS);
  $('backup-reminder').classList.toggle('hidden', !due);
  $('backup-reminder-text').textContent = last
    ? 'Your last backup was ' + daysSince(last) + ' days ago. Back up so you do not lose records.'
    : 'You have not backed up these records yet. Clearing browser data would delete them.';
  $('last-backup').textContent = last ? 'Last backup: ' + niceDate(last) : 'No backup yet.';
}

function downloadBackup() {
  if (Store.readFailed) { alert('Saved data could not be read, so there is nothing safe to back up.'); return; }
  data.lastBackup = today();
  download('gigtax-backup-' + today() + '.json', 'application/json', JSON.stringify(data, null, 2));
  persist();
}

// ---------- rendering ----------
function render() {
  const { sum, netProfit, est, fedPaid, statePaid } = currentEstimate();
  const hasState = Boolean(data.profile.state);
  $('user-name').textContent = (data.name || 'there') + ' 👋';

  const warnings = [];
  if (Store.readFailed) warnings.push('Saved data could not be read. Nothing new will be saved. Restore a backup or erase all data.');
  if (!hasState) warnings.push('Choose your state on the Taxes tab. State tax is not included yet.');
  if (new Date().getFullYear() > TaxData.TAX_YEAR) warnings.push('This version only calculates ' + TaxData.TAX_YEAR + ' taxes.');
  if (sum.otherYearCount) warnings.push(sum.otherYearCount + ' record(s) from other years are not counted.');
  $('warning').textContent = warnings.join(' ');
  $('warning').classList.toggle('hidden', !warnings.length);

  $('home-tax').textContent = money(est.setAside);
  const due = nextDue();
  $('home-due').textContent = due ? 'Next estimated payment due ' + niceDate(due.due) : '';
  $('home-note').textContent = 'Federal' + (hasState ? ' + state' : ' only') + ', after withholding and payments. Based on records entered so far.';
  $('home-income').textContent = money(sum.income);
  $('home-miles').textContent = sum.miles.toFixed(1);
  $('home-miles-ded').textContent = data.profile.vehicleMethod === 'actual' ? 'actual method' : money(sum.mileageDeduction) + ' deduction';
  $('home-exp').textContent = money(sum.expensesPaid);
  $('home-exp-ded').textContent = money(sum.expensesDeductible) + ' deductible';

  renderResult(sum, netProfit, est, fedPaid, statePaid);
  renderLists();
  renderQuarters();
  renderBackupStatus();
}

function renderResult(sum, netProfit, est, fedPaid, statePaid) {
  const f = est.federal, s = est.state, p = data.profile;
  const rows = [
    row('Gig income', money(sum.income)),
    row('Mileage deduction', money(-sum.mileageDeduction), 'green'),
    row('Other deductible expenses', money(-sum.expensesDeductible), 'green'),
    row('Net gig profit', money(netProfit)),
    el('h3', '', 'Federal (all income)'),
    row('Adjusted gross income', money(f.agi)),
    row('Standard deduction', money(-f.standardDeduction), 'green'),
    row('Business income (QBI) deduction', money(-f.qbiDeduction), 'green'),
    f.tipsDeduction ? row('Tips deduction', money(-f.tipsDeduction), 'green') : null,
    f.overtimeDeduction ? row('Overtime deduction', money(-f.overtimeDeduction), 'green') : null,
    row('Taxable income', money(f.taxableIncome)),
    row('Income tax', money(f.incomeTax)),
    row('Self-employment tax', money(f.seTax)),
    f.additionalMedicare ? row('Additional Medicare tax', money(f.additionalMedicare)) : null,
    row('Withheld + paid', money(-((Number(p.fedWithheld) || 0) + fedPaid)), 'green'),
    row(est.fedBalance < 0 ? 'Federal refund' : 'Federal still owed', money(Math.abs(est.fedBalance)), 'orange'),
    el('h3', '', p.state ? TaxData.STATES[p.state].name : 'State (not chosen)'),
    row('State income tax', money(s.stateTax)),
    s.localTax ? row('Local income tax', money(s.localTax)) : null,
    row('Withheld + paid', money(-((Number(p.stateWithheld) || 0) + statePaid)), 'green'),
    row(est.stateBalance < 0 ? 'State refund' : 'State still owed', money(Math.abs(est.stateBalance)), 'orange'),
    ...s.notes.map((n) => el('p', 'grey small', '⚠️ ' + n)),
    el('h3', '', 'Summary'),
    row('Total still to set aside', money(est.setAside), 'orange'),
    row('Tax added by gig work', money(est.gigShare)),
    row('Federal safe harbor still unpaid', money(est.safeHarborShortfall)),
    el('p', 'grey small', 'Safe harbor is the amount that generally avoids a federal underpayment penalty. Late installments can still be penalized.')
  ];
  if (sum.excludedVehicle) rows.push(el('p', 'grey small', money(sum.excludedVehicle) + ' of vehicle costs are covered by the mileage rate and not deducted again.'));
  $('tax-result').replaceChildren(...rows.filter(Boolean));
}

function recordRow(r, label, value, formId) {
  const actions = el('div', 'actions');
  const button = (text, name, handler) => {
    const b = el('button', 'link', text);
    b.type = 'button';
    b.setAttribute('aria-label', name);
    b.addEventListener('click', handler);
    actions.append(b);
  };
  if (r.receiptId) button('📸', 'View receipt', () => showReceipt(r.receiptId));
  if (formId) button('Edit', 'Edit record', () => startEdit(formId, r));
  button('✕', 'Delete record', () => deleteRecord(r));
  return el('div', 'record', el('div', '', el('div', '', label), el('div', 'grey small', niceDate(r.date))), el('b', '', value), actions);
}

function fillList(id, type, build) {
  const records = data.records.filter((r) => r.type === type).sort((a, b) => b.date.localeCompare(a.date));
  $(id).replaceChildren(...(records.length ? records.map(build) : [el('p', 'grey small', 'Nothing recorded yet.')]));
}

function odometerNote(r) {
  if (r.odoStart != null) return ' • odometer ' + r.odoStart + ' → ' + r.odoEnd;
  const dash = Gps.odometerMiles(r.checkStart, r.checkEnd);
  if (dash !== null) return ' • odometer ' + r.checkStart + ' → ' + r.checkEnd + ': dash ' + dash + ' mi, GPS ' + r.gpsMiles + ' mi';
  if (r.checkStart != null) return ' • odometer start ' + r.checkStart;
  return r.checkEnd != null ? ' • odometer end ' + r.checkEnd : '';
}

function renderLists() {
  fillList('trip-list', 'trip', (r) => recordRow(r, (r.purpose || 'Trip') + odometerNote(r), r.miles.toFixed(2) + ' mi', 'trip-form'));
  fillList('income-list', 'income', (r) => recordRow(r, r.source + (r.isTip ? ' (tips)' : ''), money(r.amount), 'income-form'));
  fillList('expense-list', 'expense', (r) => recordRow(r, (CATEGORY[r.category] || r.category) + (r.note ? ' – ' + r.note : ''), money(r.amount), 'expense-form'));
  fillList('payment-list', 'payment', (r) => recordRow(r, r.quarter + ' ' + r.agency + ' payment', money(r.amount)));
}

function renderQuarters() {
  $('quarter-list').replaceChildren(...TaxData.ESTIMATED_DUE_DATES.map((q) => {
    const paid = data.records.filter((r) => r.type === 'payment' && r.quarter === q.label && r.taxYear === TaxData.TAX_YEAR).reduce((t, r) => t + r.amount, 0);
    const state = paid ? money(paid) + ' recorded' : q.due < today() ? 'Date passed, none recorded' : 'Upcoming';
    return row(q.label + ' • due ' + niceDate(q.due), state, paid ? 'green' : 'grey');
  }));
}

// ---------- navigation and theme ----------
function showPage(page) {
  document.querySelectorAll('main > section').forEach((s) => s.classList.toggle('hidden', s.id !== 'page-' + page));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.page === page));
  $('tabbar').classList.toggle('hidden', page === 'welcome');
  refreshDates();
  window.scrollTo(0, 0);
}

function toggleTheme() {
  const light = document.body.classList.toggle('light-mode');
  localStorage.setItem('gigtax_theme', light ? 'light' : 'dark');
}

// ---------- receipt photo waiting to be saved ----------
let pendingPhoto = null;

function setPendingPhoto(file) {
  const box = $('photo-preview');
  const img = box.querySelector('img');
  if (img.src) URL.revokeObjectURL(img.src);
  pendingPhoto = file || null;
  if (pendingPhoto) img.src = URL.createObjectURL(pendingPhoto);
  else img.removeAttribute('src');
  box.classList.toggle('hidden', !pendingPhoto);
}

function bindPhotoInputs() {
  for (const id of ['photo-camera', 'photo-pick']) {
    $(id).addEventListener('change', (e) => {
      if (e.target.files[0]) setPendingPhoto(e.target.files[0]);
      e.target.value = ''; // lets the same picture be chosen again
    });
  }
  $('expense-form').addEventListener('reset', () => setPendingPhoto(null));
}

// ---------- records ----------
function startEdit(formId, r) {
  const form = $(formId);
  editing[formId] = r.id;
  if (formId === 'expense-form') setPendingPhoto(null);
  for (const field of form.elements) {
    if (!field.name || field.type === 'file') continue;
    if (field.type === 'checkbox') field.checked = Boolean(r[field.name]);
    else field.value = r[field.name] ?? '';
  }
  form.querySelector('.btn').textContent = 'Save changes';
  form.scrollIntoView();
}

function resetForm(form) {
  delete editing[form.id];
  form.reset();
  form.elements.date.value = today();
  form.dataset.defaultDate = today();
  const button = form.querySelector('.btn');
  if (button.dataset.label) button.textContent = button.dataset.label;
}

// Moves untouched dates forward when the day changes while the app stays open.
// Dates the user picked, and records being edited, are left alone.
function refreshDates() {
  for (const id of ['trip-form', 'income-form', 'expense-form', 'payment-form']) {
    const form = $(id);
    const field = form.elements.date;
    if (editing[id] || (field.value && field.value !== form.dataset.defaultDate)) continue;
    field.value = today();
    form.dataset.defaultDate = today();
  }
}

function deleteRecord(r) {
  if (!confirm('Delete this record?')) return;
  data.records = data.records.filter((x) => x.id !== r.id);
  if (r.receiptId) Store.deletePhoto(r.receiptId).catch(() => {});
  persist();
}

function upsert(record) {
  const i = data.records.findIndex((r) => r.id === record.id);
  if (i >= 0) data.records[i] = record; else data.records.push(record);
  persist();
}

function onRecordForm(formId, type, read) {
  const form = $(formId);
  form.querySelector('.btn').dataset.label = form.querySelector('.btn').textContent;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const old = data.records.find((r) => r.id === editing[formId]);
    const record = Object.assign({}, old, { id: old ? old.id : Store.newId(), type, date: form.elements.date.value }, read(form.elements));
    const value = type === 'trip' ? record.miles : record.amount;
    // Hand-edited miles no longer match the stored odometer readings.
    if (type === 'trip' && record.odoStart != null && Gps.odometerMiles(record.odoStart, record.odoEnd) !== record.miles) {
      delete record.odoStart;
      delete record.odoEnd;
    }
    if (!(value > 0) || !record.date) { alert('Enter a date and a number greater than zero.'); return; }
    if (record.date > today()) { alert('The date cannot be in the future.'); return; }

    const photo = formId === 'expense-form' ? pendingPhoto : null;
    const button = form.querySelector('.btn');
    button.disabled = true; // stops double-tap duplicates
    if (photo) {
      try {
        record.receiptId = record.receiptId || Store.newId();
        await Store.savePhoto(record.receiptId, photo);
      } catch (e) {
        delete record.receiptId;
        alert('The expense will be saved, but the photo could not be stored.');
      }
    }
    upsert(record);
    resetForm(form);
    button.disabled = false;
  });
  resetForm(form);
}

async function showReceipt(id) {
  const blob = await Store.getPhoto(id).catch(() => null);
  if (!blob) { alert('Receipt photo not found on this device.'); return; }
  const overlay = el('div', 'overlay');
  const img = el('img');
  img.src = URL.createObjectURL(blob);
  img.alt = 'Receipt';
  overlay.append(img, el('p', '', 'Tap to close'));
  overlay.addEventListener('click', () => { URL.revokeObjectURL(img.src); overlay.remove(); });
  document.body.append(overlay);
}

// ---------- GPS shift ----------
const SHIFT_KEY = 'gigtax_shift';
let shift = null, watchId = null, timer = null, wakeLock = null;

const elapsedMs = () => shift ? shift.elapsed + (shift.runningSince ? Date.now() - shift.runningSince : 0) : 0;

function saveShift() {
  if (shift) localStorage.setItem(SHIFT_KEY, JSON.stringify({ date: shift.date, platform: shift.platform, miles: shift.track.miles, gaps: shift.track.gaps, elapsed: elapsedMs(), running: Boolean(shift.runningSince), interrupted: shift.interrupted, checkStart: shift.checkStart, checkEnd: shift.checkEnd }));
  else localStorage.removeItem(SHIFT_KEY);
}

function restoreShift() {
  try {
    const s = JSON.parse(localStorage.getItem(SHIFT_KEY));
    if (!s) return;
    shift = { date: s.date, platform: s.platform, elapsed: s.elapsed, runningSince: null, track: Gps.newTrack(s.miles) };
    shift.track.gaps = s.gaps;
    // Still "running" when saved means the app was closed in the middle of tracking.
    shift.interrupted = Boolean(s.interrupted || s.running || s.gaps);
    $('shift-platform').value = s.platform;
    shift.checkStart = s.checkStart;
    shift.checkEnd = s.checkEnd;
    $('check-start').value = s.checkStart ?? '';
    $('check-end').value = s.checkEnd ?? '';
    drawShift('GPS: paused. Tap Start to resume.');
  } catch (e) { localStorage.removeItem(SHIFT_KEY); }
}

function drawShift(status) {
  const secs = Math.floor(elapsedMs() / 1000);
  $('shift-time').textContent = [Math.floor(secs / 3600), Math.floor(secs / 60) % 60, secs % 60].map((n) => String(n).padStart(2, '0')).join(':');
  $('shift-miles').textContent = (shift ? shift.track.miles : 0).toFixed(2) + ' mi';
  if (status) $('gps-status').textContent = status;
  $('gps-warning').classList.toggle('hidden', !(shift && shift.interrupted));
  const tracking = watchId !== null;
  $('gps-start').disabled = tracking;
  $('gps-start').textContent = tracking ? '📡 Tracking…' : shift ? '▶ Resume tracking' : '📍 Start tracking';
}

async function keepAwake() {
  try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* optional */ }
}

function startGPS() {
  if (!navigator.geolocation) { alert('GPS is not supported on this device.'); return; }
  if (watchId !== null) return; // already tracking
  if (odometer) { alert('An odometer shift is in progress. Finish or cancel it first, so miles are not counted twice.'); return; }
  if (!shift) shift = { date: today(), platform: $('shift-platform').value, elapsed: 0, runningSince: null, track: Gps.newTrack() };
  shift.runningSince = Date.now();
  readCheckFields();
  shift.track.anchor = null; // do not count distance travelled while paused
  shift.track.lastSeen = null;
  watchId = navigator.geolocation.watchPosition((pos) => {
    const c = pos.coords;
    Gps.addFix(shift.track, { lat: c.latitude, lon: c.longitude, accuracy: c.accuracy, time: pos.timestamp });
    if (shift.track.gaps) shift.interrupted = true;
    saveShift();
    const gaps = shift.track.gaps ? ' • ' + shift.track.gaps + ' gap(s) not counted' : '';
    drawShift('GPS: tracking (±' + Math.round(c.accuracy) + ' m)' + gaps);
  }, (err) => {
    if (err.code === err.PERMISSION_DENIED) { pauseGPS(); alert('Location permission was denied.'); }
    else drawShift('GPS: waiting for signal…');
  }, { enableHighAccuracy: true, maximumAge: 0 });
  timer = setInterval(() => { drawShift(); saveShift(); }, 1000);
  keepAwake();
  drawShift('GPS: finding your location…');
}

function pauseGPS() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  clearInterval(timer);
  if (wakeLock) wakeLock.release().catch(() => {});
  wakeLock = null;
  if (!shift) return;
  shift.elapsed = elapsedMs();
  shift.runningSince = null;
  saveShift();
  drawShift('GPS: paused');
}

// Optional dash readings, stored beside the GPS miles as a check.
function readCheckFields() {
  if (!shift) return;
  for (const [id, key] of [['check-start', 'checkStart'], ['check-end', 'checkEnd']]) {
    const value = $(id).value;
    shift[key] = value !== '' && Number(value) >= 0 ? Number(value) : undefined;
  }
  saveShift();
}

function endShift() {
  if (!shift) { alert('No shift in progress.'); return; }
  readCheckFields();
  const { checkStart, checkEnd } = shift;
  const dash = Gps.odometerMiles(checkStart, checkEnd);
  if (checkStart !== undefined && checkEnd !== undefined && dash === null) {
    alert('Check the odometer readings: the end must be higher than the start, by no more than 2,000 miles. Or clear the end reading.');
    return;
  }
  pauseGPS();
  const miles = Math.round(shift.track.miles * 100) / 100;
  const caution = shift.interrupted ? 'Tracking was interrupted, so miles are probably missing. ' : '';
  const compare = dash === null ? '' : ' (Dash odometer: ' + dash + ' miles.)';
  if (!confirm(caution + (miles > 0 ? 'End shift and save ' + miles + ' miles?' : 'No miles were recorded. Discard this shift?') + compare)) return;
  const finished = shift;
  shift = null;
  saveShift();
  $('check-start').value = '';
  $('check-end').value = '';
  drawShift('GPS: not started');
  if (miles > 0) upsert({ id: Store.newId(), type: 'trip', date: finished.date, miles, purpose: finished.platform + ' shift (GPS)', gpsMiles: miles, checkStart, checkEnd });
}

// ---------- odometer shift ----------
// Only the starting reading is needed while driving, so the app can safely be closed.
const ODOMETER_KEY = 'gigtax_odometer';
let odometer = null;

function restoreOdometer() {
  try { odometer = JSON.parse(localStorage.getItem(ODOMETER_KEY)); } catch (e) { odometer = null; }
  drawOdometer();
}

function setOdometer(value) {
  odometer = value;
  try {
    if (value) localStorage.setItem(ODOMETER_KEY, JSON.stringify(value));
    else localStorage.removeItem(ODOMETER_KEY);
  } catch (e) { alert('Could not save the starting reading. Write it down.'); }
  $('odometer-form').reset();
  drawOdometer();
}

function drawOdometer() {
  const active = Boolean(odometer);
  $('odo-status').textContent = active ? odometer.platform + ' shift started ' + niceDate(odometer.date) + ' at ' + odometer.start : '';
  $('odo-status').classList.toggle('hidden', !active);
  $('odo-start-label').classList.toggle('hidden', active);
  $('odo-end-label').classList.toggle('hidden', !active);
  $('odo-cancel').classList.toggle('hidden', !active);
  $('odo-submit').textContent = active ? 'End shift and save miles' : 'Start odometer shift';
}

function submitOdometer(event) {
  event.preventDefault();
  const fields = event.target.elements;
  if (!odometer) {
    if (shift) { alert('A GPS shift is in progress. End it first, so miles are not counted twice.'); return; }
    const start = fields.start.value;
    if (start === '' || !(Number(start) >= 0)) { alert('Enter the starting odometer reading.'); return; }
    setOdometer({ date: today(), platform: $('shift-platform').value, start: Number(start) });
    return;
  }
  const end = fields.end.value;
  const miles = Gps.odometerMiles(odometer.start, end);
  if (miles === null) { alert('The ending reading must be higher than ' + odometer.start + ', by no more than 2,000 miles.'); return; }
  if (!confirm('Save ' + miles + ' business miles?')) return;
  const finished = odometer;
  setOdometer(null);
  upsert({ id: Store.newId(), type: 'trip', date: finished.date, miles, purpose: finished.platform + ' shift (odometer)', odoStart: finished.start, odoEnd: Number(end) });
}

function cancelOdometer() {
  if (confirm('Discard this odometer shift? No miles will be saved.')) setOdometer(null);
}

// ---------- exports ----------
function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  let text = String(value ?? '');
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(text)) text = "'" + text; // spreadsheet formula injection
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function exportCSV() {
  const rows = [['Date', 'Type', 'Detail', 'Note', 'Miles', 'Amount', 'Deductible', 'Odometer start', 'Odometer end', 'GPS miles']];
  [...data.records].sort((a, b) => a.date.localeCompare(b.date)).forEach((r) => {
    let deductible = '';
    if (r.type === 'expense') deductible = TaxEngine.deductibleAmount(r, Object.assign({ vehicleMethod: 'standard', businessUsePct: 100, phonePct: 50 }, cleanSettings())).toFixed(2);
    if (r.type === 'trip' && data.profile.vehicleMethod !== 'actual' && TaxEngine.mileageRate(r.date)) deductible = (r.miles * TaxEngine.mileageRate(r.date)).toFixed(2);
    const detail = r.source || CATEGORY[r.category] || r.purpose || [r.quarter, r.agency].join(' ');
    rows.push([r.date, r.type + (r.isTip ? ' (tip)' : ''), detail, r.note || '', r.miles ?? '', r.amount ?? '', deductible, r.odoStart ?? r.checkStart ?? '', r.odoEnd ?? r.checkEnd ?? '', r.gpsMiles ?? '']);
  });
  download('gigtax-records.csv', 'text/csv', rows.map((r) => r.map(csvCell).join(',')).join('\r\n'));
}

// Only the settings the user actually filled in, so defaults still apply.
const cleanSettings = () => Object.fromEntries(Object.entries(data.profile).filter(([, v]) => v !== '' && v !== undefined));

function printReport() {
  render();
  $('report').replaceChildren(
    el('h1', '', 'GigTax Pro – ' + TaxData.TAX_YEAR + ' tax estimate'),
    el('p', '', 'Prepared for ' + (data.name || 'user') + ' on ' + niceDate(today())),
    ...[...$('tax-result').childNodes].map((n) => n.cloneNode(true)),
    el('p', 'small', 'Estimate only, not tax advice.')
  );
  window.print();
}

function downloadCalendar() {
  const events = TaxData.ESTIMATED_DUE_DATES.filter((q) => q.due >= today()).map((q) => [
    'BEGIN:VEVENT', 'UID:' + q.due + '@gigtax', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d{3}/g, ''),
    'DTSTART;VALUE=DATE:' + q.due.replace(/-/g, ''), 'SUMMARY:' + q.label + ' estimated tax payment due',
    'BEGIN:VALARM', 'TRIGGER:-P7D', 'ACTION:DISPLAY', 'DESCRIPTION:Estimated tax due in one week', 'END:VALARM', 'END:VEVENT'
  ].join('\r\n'));
  if (!events.length) { alert('No upcoming due dates for ' + TaxData.TAX_YEAR + '.'); return; }
  download('estimated-tax-dates.ics', 'text/calendar', ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GigTax Pro//EN', ...events, 'END:VCALENDAR'].join('\r\n'));
}

async function importMonthly(file) {
  try {
    const result = MonthlyImport.build(await file.text(), data.records, Store.newId);
    if (result.errors.length) { alert('Nothing was imported.\n\n' + result.errors.slice(0, 8).join('\n')); return; }
    const skipNote = result.skipped.length ? '\n\nSkipped (already imported): ' + result.skipped.join(', ') : '';
    if (!result.records.length) { alert('Nothing new to import.' + skipNote); return; }
    const sum = (type, tip) => result.records.filter((r) => r.type === type && Boolean(r.isTip) === tip).reduce((t, r) => t + (r.amount ?? r.miles), 0);
    const message = 'Add ' + result.records.length + ' records?\n\nEarnings ' + money(sum('income', false)) + '\nTips ' + money(sum('income', true))
      + '\nMiles ' + sum('trip', false).toFixed(1) + '\nFees ' + money(sum('expense', false)) + skipNote;
    if (!confirm(message)) return;
    data.records.push(...result.records);
    persist();
  } catch (e) { alert('Import failed: ' + e.message); }
}

async function restoreBackup(file) {
  try {
    const restored = Store.parse(await file.text());
    if (!confirm('Replace everything on this device with this backup?')) return;
    if (!Store.replace(restored)) throw new Error('Browser storage is full or blocked.');
    location.reload();
  } catch (e) { alert('Restore failed: ' + e.message); }
}

// ---------- settings forms ----------
function bindSettingsForm(formId) {
  const form = $(formId);
  for (const field of form.elements) {
    if (!field.name) continue;
    if (field.type === 'checkbox') field.checked = Boolean(data.profile[field.name]);
    else if (data.profile[field.name] !== undefined) field.value = data.profile[field.name];
  }
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', (e) => {
    const field = e.target;
    let value = field.type === 'checkbox' ? field.checked : field.value;
    if (field.type === 'number' && value !== '') value = Math.max(0, Number(value) || 0);
    if (value === '' && (PROFILE_NUMBERS.includes(field.name) || field.type === 'number')) delete data.profile[field.name];
    else data.profile[field.name] = value;
    persist();
  });
}

// ---------- init ----------
function init() {
  if (localStorage.getItem('gigtax_theme') === 'light') document.body.classList.add('light-mode');

  const stateSelect = $('profile-form').elements.state;
  Object.entries(TaxData.STATES).sort((a, b) => a[1].name.localeCompare(b[1].name))
    .forEach(([code, s]) => stateSelect.add(new Option(s.name, code)));

  const quarterSelect = $('payment-form').elements.quarter;
  TaxData.ESTIMATED_DUE_DATES.forEach((q) => quarterSelect.add(new Option(q.label + ' – due ' + niceDate(q.due), q.label)));
  const next = nextDue();
  if (next) [...quarterSelect.options].forEach((o) => { o.defaultSelected = o.value === next.label; });

  bindSettingsForm('profile-form');
  bindSettingsForm('vehicle-form');
  bindPhotoInputs();

  onRecordForm('trip-form', 'trip', (f) => ({ miles: Number(f.miles.value), purpose: f.purpose.value.trim() }));
  onRecordForm('income-form', 'income', (f) => ({ amount: Number(f.amount.value), source: f.source.value, isTip: f.isTip.checked }));
  onRecordForm('expense-form', 'expense', (f) => ({ amount: Number(f.amount.value), category: f.category.value, note: f.note.value.trim() }));
  onRecordForm('payment-form', 'payment', (f) => ({ amount: Number(f.amount.value), agency: f.agency.value, quarter: f.quarter.value, taxYear: TaxData.TAX_YEAR }));

  $('welcome-form').addEventListener('submit', (e) => {
    e.preventDefault();
    data.name = $('welcome-name').value.trim();
    data.started = true;
    persist();
    showPage('home');
  });

  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; $('install-card').classList.remove('hidden'); });

  const actions = {
    theme: toggleTheme,
    'gps-start': startGPS,
    'gps-pause': pauseGPS,
    'gps-end': endShift,
    'odo-cancel': cancelOdometer,
    'photo-camera': () => $('photo-camera').click(),
    'photo-pick': () => $('photo-pick').click(),
    'photo-remove': () => setPendingPhoto(null),
    report: printReport,
    csv: exportCSV,
    calendar: downloadCalendar,
    install: () => { if (installPrompt) installPrompt.prompt(); installPrompt = null; $('install-card').classList.add('hidden'); },
    backup: downloadBackup,
    restore: () => $('restore-file').click(),
    'import-csv': () => $('import-file').click(),
    'import-template': () => download('gigtax-monthly-template.csv', 'text/csv', MonthlyImport.TEMPLATE),
    erase: async () => {
      if (!confirm('Permanently erase all records and receipts on this device?')) return;
      pauseGPS();
      localStorage.removeItem(SHIFT_KEY);
      localStorage.removeItem(ODOMETER_KEY);
      localStorage.removeItem('gigtax_platform');
      await Store.erase();
      location.reload();
    }
  };
  document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-action], [data-page]');
    if (!target) return;
    if (target.dataset.page) showPage(target.dataset.page);
    else actions[target.dataset.action]();
  });
  $('restore-file').addEventListener('change', (e) => { if (e.target.files[0]) restoreBackup(e.target.files[0]); e.target.value = ''; });
  $('import-file').addEventListener('change', (e) => { if (e.target.files[0]) importMonthly(e.target.files[0]); e.target.value = ''; });

  $('odometer-form').addEventListener('submit', submitOdometer);
  $('check-start').addEventListener('input', readCheckFields);
  $('check-end').addEventListener('input', readCheckFields);

  // Hidden for more than 30 seconds while tracking counts as an interruption.
  // The screen wake lock is also released whenever the app is hidden.
  let hiddenAt = null;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); if (shift) saveShift(); return; }
    refreshDates();
    render(); // due dates and warnings also depend on today
    if (watchId === null) return;
    if (hiddenAt && Date.now() - hiddenAt > 30000) { shift.interrupted = true; saveShift(); drawShift(); }
    keepAwake();
  });

  // Remember the last platform chosen. A shift in progress overrides it below.
  const platform = $('shift-platform');
  const lastPlatform = localStorage.getItem('gigtax_platform');
  if ([...platform.options].some((o) => o.value === lastPlatform)) platform.value = lastPlatform;
  platform.addEventListener('change', () => localStorage.setItem('gigtax_platform', platform.value));

  setInterval(refreshDates, 60000);

  restoreShift();
  restoreOdometer();
  render();
  showPage(data.started ? 'home' : 'welcome');

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker failed', e));
}

init();
