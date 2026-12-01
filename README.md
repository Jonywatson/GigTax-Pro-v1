# GigTax Pro

A web app for people with gig work and W-2 jobs. It logs miles, income and expenses, and estimates 2026 federal and state income tax.

**Estimate only. This is not tax advice.**

## Features

- Dated records for trips, income, expenses (with receipt photos) and estimated payments
- GPS mileage tracking while the app is open, with a warning if it is interrupted
- Odometer mode (start and end readings) for shifts spent in other apps
- Optional dash readings on GPS shifts, to compare against GPS miles
- Federal estimate: self-employment tax, W-2 income, withholding, QBI, tips and overtime deductions, safe harbor
- State estimate for all 50 states and DC, plus an optional local rate
- CSV export, printable report, calendar reminders, backup and restore, with a reminder when a backup is overdue

All data stays in the browser. There is no server and no account.

## Not covered

- Tax credits, including the child tax credit and earned income credit
- Itemized, retirement and health insurance deductions
- Married filing separately, part-year or multi-state residency
- Depreciation and lease costs under the actual vehicle method
- Many state-specific rules. The app lists some of them next to the estimate.

## Run it

Serve the folder over HTTP, for example `npx serve .`, then open the address shown.
GPS and installation need HTTPS (or localhost). GitHub Pages provides HTTPS.

## Test

```
npm test
```

## Yearly update

Rates are in `tax-data.js`, with sources at the top. State figures are as of January 1, 2026.
For a new tax year, update that file and the tests, and bump `CACHE_NAME` in `sw.js`.
