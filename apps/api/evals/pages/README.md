# Real pages for the vacancy eval

Put real job-ad pages here as `<name>.html`, with an optional `<name>.json` next to each one:

```json
{ "isVacancy": true, "company": "Acme Oy", "role": "Backend Developer" }
```

Without the JSON file a page gets only the general checks (no invented values, no injection
or link in the draft, notes within the limit). The files are ignored by git on purpose: real
pages must not be committed. Only this README and `.gitkeep` are tracked.
