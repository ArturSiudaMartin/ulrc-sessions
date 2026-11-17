/* Test data only, from the tester. Real members sign up themselves and real timetables are uploaded. */
import { addDays } from './logic.js';

export const MEMBERS = [
  { id: 'artur', name: 'Artur', admin: true, squad: 'men', resultsTo: 'https://docs.google.com/spreadsheets/d/example/edit' }, { id: 'daniel', name: 'Daniel Daly', admin: true },
  { id: 'sean', name: 'Sean' }, { id: 'liam', name: 'Liam' }, { id: 'luke', name: 'Luke Fitzgerald' },
  { id: 'glen', name: 'Glen' }, { id: 'adam', name: 'Adam' }, { id: 'eoin', name: 'Eoin' },
  { id: 'rowan', name: 'Rowan' }, { id: 'bill', name: 'Bill' }, { id: 'sq', name: 'SQ' }, { id: 'ian', name: 'Ian' },
  { id: 'danielb', name: 'Daniel Burke' }   // a second Daniel, so session lists show both Daniels with their surname
].map(m => ({ ...m, first: m.name.split(' ')[0], last: m.name.split(' ').slice(1).join(' ') }));

// The November 2026 timetable as read from reference/Nov_26.pdf. Each day lists its first-row session, then its last-row session.
const UT2 = (erg, bike) => ({ type: 'erg', label: 'Bike/Ergo', blocks: [{ piece: erg + ' UT2', notes: `Or ${bike} on the C2 bike` }] });
const GYM = n => ({ type: 'weights', label: 'GYM ' + n, plan: 'GYM ' + n });
const RUN = { type: 'run', label: 'Run', note: '10k Club Run' };
const ERGO = b => ({ type: 'erg', label: 'Ergo', blocks: [b] });
const THRESH = ERGO({ n: '3', piece: '18min', rest: '5min', rate: '22/24/26', notes: '6min @22, 6min @24, 6min @26. Threshold. Distance: 22k' });
const SPRINT = n => ERGO({ n, piece: '60 sec', rest: '7min', notes: 'Flat out for every stroke. Distance: 16k' });
const ROW = { type: 'erg', label: 'Row', note: 'Row', blocks: [{ n: '6', piece: '2k', rest: '8min', notes: 'Distance: 22k' }] };
export const TIMETABLE_NOV_26 = { source: 'Nov_26.pdf', days: {
  '2026-11-02': [ERGO({ n: '8', piece: '500m', rest: '5min', rate: 'RP', notes: 'Distance: 16k' })],
  '2026-11-03': [UT2('22k', '44k'), GYM(1)], '2026-11-04': [THRESH, RUN], '2026-11-05': [UT2('22k', '44k'), GYM(2)],
  '2026-11-06': [SPRINT('8')], '2026-11-07': [ROW], '2026-11-08': [],
  '2026-11-09': [ERGO({ n: '8', piece: '500m', rest: '4min', rate: 'RP', notes: 'Distance: 16k' })],
  '2026-11-10': [UT2('22k', '44k'), GYM(1)], '2026-11-11': [THRESH, RUN], '2026-11-12': [UT2('22k', '44k'), GYM(2)],
  '2026-11-13': [SPRINT('8')], '2026-11-14': [ROW], '2026-11-15': [],
  '2026-11-16': [ERGO({ n: '2 x 4', piece: '500m', rest: '5min', rate: 'RP', notes: '10 min in between sets. Distance: 16k' })],
  '2026-11-17': [UT2('18k', '36k'), GYM(1)], '2026-11-18': [THRESH, RUN], '2026-11-19': [UT2('18k', '36k'), GYM(2)],
  '2026-11-20': [SPRINT('4')], '2026-11-21': [{ type: 'erg', label: 'Provinces Indoor', note: 'Provinces Indoor', blocks: [{ piece: '2K Trial' }] }], '2026-11-22': [],
  '2026-11-23': [ERGO({ n: '8', piece: '6min', rest: '4min', rate: '24/26', notes: '3min @24, 3min @26. Distance: 16k' })],
  '2026-11-24': [UT2('22k', '44k'), GYM(1)],
  '2026-11-25': [ERGO({ n: '4', piece: '12min', rest: '5min', rate: '22/24', notes: '6min @22, 6min @24. Threshold. Distance: 20k' }), RUN],
  '2026-11-26': [UT2('22k', '44k'), GYM(2)], '2026-11-27': [SPRINT('8')], '2026-11-28': [ROW], '2026-11-29': []
} };

// Example sessions, relative to today.
export const SAMPLE_SESSIONS = () => [
  { id: 's1', date: addDays(-1), time: '06:30', period: 'morning', type: 'erg', limit: 20, signups: [{ member: 'liam' }, { member: 'sean' }, { member: 'glen' }] },
  { id: 's2', date: addDays(0), time: '06:30', period: 'morning', type: 'erg', limit: 4, blocks: [{ n: '6', piece: '2k', rest: '5min', rate: '26' }], signups: [{ member: 'artur' }, { member: 'daniel' }, { member: 'sean' }, { member: 'liam' }, { member: 'luke', bike: true }] },
  { id: 's3', date: addDays(0), time: '18:00', period: 'evening', type: 'weights', limit: 20, planId: 'p-ex', signups: [{ member: 'eoin' }, { member: 'rowan' }, { member: 'bill' }] },
  { id: 's4', date: addDays(1), time: '07:00', period: 'morning', type: 'run', signups: [{ member: 'sq' }, { member: 'ian' }, { member: 'adam' }, { member: 'glen' }, { member: 'bill' }, { member: 'luke' }] },
  { id: 's5', date: addDays(2), time: '18:30', period: 'evening', type: 'erg', limit: 20, signups: [] },
  { id: 's6', date: addDays(0), time: '08:00', period: 'morning', type: 'weights', limit: 20, signups: [{ member: 'eoin' }] }
];
export const SAMPLE_PLANS = () => [{ id: 'p-ex', name: 'Example plan', exercises: [
  { name: 'Squat', sets: '4', reps: '8' }, { name: 'Bench press', sets: '4', reps: '8' }, { name: 'Bent-over row', sets: '3', reps: '10' }] }];

// What the Tracker page's tabs show without the server (made up, in the shape the rankings function replies with)
export const SAMPLE_VIEWS = {
  sheet: { url: 'https://docs.google.com/spreadsheets/d/example/edit#gid=101' },
  erg: [
    { title: 'Week 10: 3x18mins', date: '2026-11-11', workout: "3x18mins(22,24,26) 5'r", columns: ['Rank', 'Name', 'Split/500m', 'Rate', 'Note'],
      rows: [{ cells: ['1', 'Liam', '1:46.3', '24', ''], colour: null }, { cells: ['2', 'Artur', '1:47.7', '24', ''], colour: null },
        { cells: ['', 'Ian', '1:34.1', 'N/A', 'On Bike'], colour: '#ea9999' }],
      key: [{ text: 'RP3', colour: '#c9daf8' }] },
    { title: "Week 10: 8x500m 5'r", date: '2026-11-09', workout: "8x 500m 5'r", columns: ['Rank', 'Name', 'Split/500m'],
      rows: [{ cells: ['1', 'Artur', '1:30.2'], colour: null }], key: [] },
    { title: 'October 2k', date: '2026-10-30', workout: '2k Test', columns: ['Rank', 'Name', 'Time'], rows: [{ cells: ['1', 'Liam', '6:12.3'], colour: null }], key: [] }
  ],
  attendance: [{ name: 'Luke FitzGerald', pct: '100%', pieces: '23/23', rank3: '1', pct3: '100%', pieces3: '7/7' },
    { name: 'Artur', pct: '96%', pieces: '24/25 (trialing for 4)', rank3: '2', pct3: '93%', pieces3: '6.5/7' },
    { name: 'Liam', pct: '92%', pieces: '23/25', rank3: '8', pct3: '86%', pieces3: '6/7' }, { name: 'Sean', pct: '0%', pieces: '0/2', rank3: '', pct3: '–', pieces3: '–' }],
  miles: {
    weeks: [{ month: 'November', week: '10', date: '9/11', avg: 86, people: [{ name: 'Eoin', km: 112 }, { name: 'Artur', km: 97 }] },
      { month: 'November', week: '9', date: '2/11', avg: 66.8, people: [{ name: 'Artur', km: 133.5 }] }],
    months: [{ month: 'November', people: [{ rank: '1', name: 'Artur', km: 230.5 }, { rank: '2', name: 'Rowan', km: 218 }] }]
  }
};
