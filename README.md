# ULRC Sessions

### **If you would like a version to be created for your own club please reach out.**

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
npm run test:db      # server rules, against the Supabase test project in .env (see .env.example)
```

## Database

`supabase/migrations/` holds the database: tables, read rules and the functions that make every change.
Apply a migration to a project with `npx supabase db query --remote=<ref> -f <file>`, and the auth settings in
`supabase/config.toml` with `npx supabase config push --remote=<ref>`. Never run the database tests against the live project.

`src/logic.js` holds the club's rules, `src/data.js` the data layer, `src/ui.js` the screens and `src/reader.js` the plan file reader.
`reference/` is the agreed tester and the files it was checked against.
