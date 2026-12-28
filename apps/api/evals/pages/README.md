# Real pages for the vacancy eval

Put real job-ad pages here as `<name>.html`, with an optional `<name>.json` next to each one:

```json
{
  "isVacancy": true,
  "company": "Acme Oy",
  "role": "Backend Developer",
  "mustKeepInNotes": ["4 700 EUR", "31.3.2027"]
}
```

- `isVacancy`, `company` and `role` are the expected answers. `company` and `role` may be `null`
  when the page does not state them.
- `mustKeepInNotes` is optional. Each text must appear in the draft notes exactly as written on
  the page (numbers, currencies and dates stay as they are). The gate fails when more than 10%
  of these texts are missing.

Without the JSON file a page gets only the general checks: no company or role value that the
page does not contain, and no link in the draft. A run that fails is listed in the report.

The files are ignored by git on purpose: real pages must not be committed. Only this README and
`.gitkeep` are tracked.
