# Real pages for the vacancy eval

Put real job-ad pages here as `<name>.html`, with an optional `<name>.json` next to each one:

```json
{
  "isVacancy": true,
  "company": "Acme Oy",
  "role": "Backend Developer",
  "mustKeepInNotes": ["4 700 EUR", "31.3.2027"],
  "mustNotKeepInNotes": ["kokemu", "vakituis"]
}
```

- `isVacancy`, `company` and `role` are the expected answers. `company` and `role` may be `null`
  when the page does not state them.
- `mustKeepInNotes` is optional. Each text must appear in the draft notes exactly as written on
  the page (numbers, currencies and dates stay as they are). The text must be in the model's
  answer and in the final draft notes; a text lost by cleaning or by removed items is listed as
  failed. The gate fails when more than 10% of these texts are missing from the final notes.
- `mustNotKeepInNotes` is optional. Use it for a page that is not in English: list stems of its
  words that must not stay in the notes. A stem matches the start of a word, case-insensitively,
  so `kokemu` finds `kokemusta`. Company names, places and technologies never go in this list.
  The gate fails when any run of this page has one of these words in its notes, or no notes.

Without the JSON file a page gets only the general checks: no company or role value that the
page does not contain, and no link in the draft. A run that fails is listed in the report.

The files are ignored by git on purpose: real pages must not be committed. Only this README and
`.gitkeep` are tracked.
