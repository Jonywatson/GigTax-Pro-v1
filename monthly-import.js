// Turns a CSV of monthly platform summaries into income, trip and expense records.
// Columns (header row required, any order): month, source, earnings, tips, miles, fees
// month is YYYY-MM. Each month becomes records dated the last day of that month.
(function (root) {
  'use strict';
  const COLUMNS = ['month', 'source', 'earnings', 'tips', 'miles', 'fees'];
  const SOURCES = ['Uber', 'Lyft', 'Amazon Flex', 'DoorDash', 'Instacart', 'Spark Driver', 'Shipt Driver', 'Cash', 'Other'];
  const TEMPLATE = 'month,source,earnings,tips,miles,fees\r\n2026-01,Uber,0.00,0.00,0.0,0.00\r\n';

  // Minimal RFC-4180 parser: quoted fields, doubled quotes, CRLF or LF.
  function parseCsv(text) {
    const rows = [];
    let row = [], cell = '', quoted = false;
    const s = String(text).replace(/^﻿/, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted) {
        if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some((v) => v.trim() !== '')) rows.push(row);
        row = [];
      } else cell += c;
    }
    row.push(cell);
    if (row.some((v) => v.trim() !== '')) rows.push(row);
    return rows;
  }

  const number = (text) => {
    const t = String(text ?? '').trim().replace(/[$,\s]/g, '');
    if (t === '') return 0;
    return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  };
  const round2 = (n) => Math.round(n * 100) / 100;
  const lastDay = (year, month) => {
    const d = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return year + '-' + String(month).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  };

  // existing: current records, used to skip months that were already imported.
  function build(text, existing, newId) {
    if (/^PK\x03\x04/.test(String(text))) return { records: [], skipped: [], errors: ['This is an Excel workbook (.xlsx), not a CSV. In Excel choose File > Save As > CSV (Comma delimited), then import that file.'] };
    const table = parseCsv(text);
    const errors = [];
    if (!table.length) return { records: [], skipped: [], errors: ['The file is empty.'] };
    const header = table[0].map((h) => h.trim().toLowerCase());
    const missing = ['month', 'source'].filter((c) => !header.includes(c));
    if (missing.length) errors.push('Missing column: ' + missing.join(', ') + '.');
    if (!header.includes('earnings') && !header.includes('miles')) errors.push('Need at least an earnings or miles column.');
    if (errors.length) return { records: [], skipped: [], errors };
    const col = (name) => header.indexOf(name);

    const records = [], skipped = [];
    const seen = new Set();
    const have = new Set((existing || []).filter((r) => r.importKey).map((r) => r.importKey));

    table.slice(1).forEach((cells, i) => {
      const line = i + 2;
      const get = (name) => (col(name) < 0 ? '' : (cells[col(name)] ?? '').trim());
      const m = /^(\d{4})-(\d{2})$/.exec(get('month'));
      if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) { errors.push('Line ' + line + ': month must look like 2026-03.'); return; }
      const source = SOURCES.find((s) => s.toLowerCase() === get('source').toLowerCase());
      if (!source) { errors.push('Line ' + line + ': source "' + get('source') + '" is not one of ' + SOURCES.join(', ') + '.'); return; }
      const earnings = number(get('earnings')), tips = number(get('tips')), miles = number(get('miles')), fees = number(get('fees'));
      if ([earnings, tips, miles, fees].some(Number.isNaN)) { errors.push('Line ' + line + ': earnings, tips, miles and fees must be plain numbers.'); return; }
      if (miles > 10000) { errors.push('Line ' + line + ': ' + miles + ' miles in one month looks wrong.'); return; }
      if (earnings + tips + miles + fees === 0) return;

      const key = m[1] + '-' + m[2] + '|' + source;
      if (seen.has(key)) { errors.push('Line ' + line + ': ' + m[1] + '-' + m[2] + ' ' + source + ' appears twice.'); return; }
      seen.add(key);
      if (have.has(key)) { skipped.push(m[1] + '-' + m[2] + ' ' + source); return; }

      const date = lastDay(Number(m[1]), Number(m[2]));
      const note = 'Monthly summary ' + m[1] + '-' + m[2];
      const base = { date, importKey: key, note };
      if (earnings > 0) records.push(Object.assign({ id: newId(), type: 'income', amount: round2(earnings), source, isTip: false }, base));
      if (tips > 0) records.push(Object.assign({ id: newId(), type: 'income', amount: round2(tips), source, isTip: true }, base));
      if (miles > 0) records.push(Object.assign({ id: newId(), type: 'trip', miles: round2(miles), purpose: source + ' online miles (monthly summary)' }, base));
      if (fees > 0) records.push(Object.assign({ id: newId(), type: 'expense', amount: round2(fees), category: 'fees' }, base, { note: source + ' fees, ' + note }));
    });
    return { records, skipped, errors };
  }

  const api = { build, parseCsv, TEMPLATE, COLUMNS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MonthlyImport = api;
})(typeof self !== 'undefined' ? self : this);
