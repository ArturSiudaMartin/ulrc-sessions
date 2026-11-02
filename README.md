# ULRC Sessions

Training sessions for ULRC members: sign up, see who's going, and (for admins) manage sessions, weights plans and timetables.

## Run it

```
npm install
npx playwright install chromium webkit
npm run dev          # http://localhost:5173, add ?examples for example sessions
```

## Test it

```
npm test             # logic checks (Vitest)
npm run test:e2e     # page checks on an Android-sized and an iPhone-sized phone (Playwright)
```

`src/logic.js` holds the club's rules, `src/data.js` the data layer, `src/ui.js` the screens and `src/reader.js` the plan file reader.
`reference/` is the agreed tester and the files it was checked against.
