// The Tracker tabs: making the erg rankings and the mileage from what the Google Sheets hold.
import { test, expect } from 'vitest';
import { ergView, attendanceView, milesView, hex, tookPart } from '../supabase/functions/_shared/views.js';

const tab = (title, rows) => ({ title, rows: rows.map(r => r.map(c => typeof c === 'string' ? { text: c, colour: null } : c)) });
const HEAD = ['Rank', 'Name', 'Time/Distace', 'Split/500m', 'Rate', '', '', '', '', '', 'KEY'];   // the key is in column K

test('erg rankings: sessions newest first, empty columns and rowers without a result left out, colours and key kept', () => {
  const list = ergView([
    tab('Week 9', [['4/11/2026', '3x18'], HEAD, ['1', 'Liam', '', '1:45.1', '25', '', '', '', '', '', { text: 'RP3', colour: '#c9daf8' }], ['', 'Ian', '', '1:34.1', 'N/A', '', ''], ['', 'Stevie']]),
    tab('Week 10', [['11/11/2026', '3x18'], HEAD, ['1', 'Liam', '6000m', '1:46.3', '24']]),
    tab('Week 4', [['28/09/2026\n(TRIALS WEEK)', '6x500m'], HEAD, ['1', 'Liam', '', '1:31.8']]),   // a note after the date
    tab('TEMPLATE', [['', ''], HEAD, ['1', 'Name', '', '1:00.0']]),        // no date: not a session
    tab('Attendance', [['11/11/2026'], ['Name', 'Mon']])                    // not a ranking
  ]);
  expect(list.map(s => s.title)).toEqual(['Week 10', 'Week 9', 'Week 4']);
  expect(list[2].date).toBe('2026-09-28');
  expect(list[0].columns).toEqual(['Rank', 'Name', 'Time/Distance', 'Split/500m', 'Rate']);
  expect(list[1].columns).toEqual(['Rank', 'Name', 'Split/500m', 'Rate']);
  expect(list[1].rows.map(r => r.cells[1])).toEqual(['Liam', 'Ian']);
  expect(list[1].key).toEqual([{ text: 'RP3', colour: '#c9daf8' }]);
  expect(list[1].date).toBe('2026-11-04');
});

test('a rower sees only the sessions they have a result in: by nickname, full name or first name', () => {
  const s = (title, ...names) => ({ title, rows: names.map((n, i) => ({ cells: [String(i + 1), n, '1:45.0'] })) });
  const all = [s('W10', 'Liam', 'Artur'), s('W9', 'Liam'), s('W8', 'Cian Hynes', 'artur '), s('W7')];
  expect(tookPart(all, 'Artur Siuda', 'Artur', '').map(x => x.title)).toEqual(['W10', 'W8']);   // first name, any case or spacing
  expect(tookPart(all, 'Cian Hynes', 'Cian', null).map(x => x.title)).toEqual(['W8']);          // full name
  expect(tookPart(all, 'Liam Byrne', 'Liam', 'Cian Hynes').map(x => x.title)).toEqual(['W10', 'W9', 'W8']);   // a nickname, or their own name
  expect(tookPart(all, 'Liam Byrne', 'Liam', 'https://docs.google.com/spreadsheets/d/x/edit').map(x => x.title)).toEqual(['W10', 'W9']);   // own sheet: not a nickname
  expect(tookPart(all, 'New Rower', 'New', '')).toEqual([]);                                     // in none: nothing
  expect(all[0].rows).toHaveLength(2);                                                           // a session they did shows everyone's result
});

test('colours: white or none is no colour', () => {
  expect(hex(undefined)).toBe(null); expect(hex({ red: 1, green: 1, blue: 1 })).toBe(null);
  expect(hex({ red: 0.96, green: 0.8, blue: 0.8 })).toBe('#f5cccc'); expect(hex({ red: 1 })).toBe('#ff0000');
});

test('mileage: weeks and months with someone in them, newest first, most km first, no notes', () => {
  const m = milesView([
    ['Month', 'Week', 'Date Starting', 'Squad Avg', 'Adam', 'Artur', 'Note'],
    ['October'], ['', '6', '12/10', '79.9', '126.0', '118.2', 'a joke'],
    ['November'], ['', '9', '2/11', '66.8', '', '133.5'], ['', '10', '9/11']
  ], [
    ['October', '', '', '', 'November'], ['Rank', 'Name', 'Total', '', 'Rank', 'Name', 'Total'],
    ['1', 'Adam', '340.0km', '', '1', 'Artur', '230.5km'], ['', 'Bill', '0.0km', '', '', 'Adam', '0.0km']
  ]);
  expect(m.weeks).toEqual([{ month: 'November', week: '9', date: '2/11', avg: 66.8, people: [{ name: 'Artur', km: 133.5 }] },
    { month: 'October', week: '6', date: '12/10', avg: 79.9, people: [{ name: 'Adam', km: 126 }, { name: 'Artur', km: 118.2 }] }]);
  expect(m.months).toEqual([{ month: 'November', people: [{ rank: '1', name: 'Artur', km: 230.5 }] }, { month: 'October', people: [{ rank: '1', name: 'Adam', km: 340 }] }]);
  expect(JSON.stringify(m)).not.toMatch(/joke/);
});

test('piece attendance: a row per rower from the Attendance tab, columns found by their heading', () => {
  const t = tab('Attendance', [['Piece Attendance', '', '', 'Sort by:', 'Last 3 Weeks'],
    ['Rank', 'Name', '', '% Done', 'Pieces Done', '', '3 Wk Rank', 'Last 3 Weeks %', 'Last 3 Weeks Pieces', '', 'Sessions (synced from Milage Tracker)'],
    ['2', 'Artur', '', '96%', '24/25 (trialing for 4)', '', '6', '93%', '6.5/7', '', 'Pre Season 2K'],
    ['31', 'Stevie', '', '12%', '3/25', '', '27', '–', '–'],
    ['', '', '', '', '', '', '', '', '', '', "Week 11: 2x4x500m 5'r"]]);   // a session name in K only: not a rower
  expect(attendanceView(t.rows)).toEqual([
    { name: 'Artur', pct: '96%', pieces: '24/25 (trialing for 4)', rank3: '6', pct3: '93%', pieces3: '6.5/7' },
    { name: 'Stevie', pct: '12%', pieces: '3/25', rank3: '27', pct3: '–', pieces3: '–' }]);
  const moved = tab('Attendance', [[''], ['Name', 'Last 3 Weeks %', 'Last 3 Weeks Pieces', '3 Wk Rank', '% Done', 'Pieces Done'], ['Liam', '86%', '6/7', '8', '92%', '23/25']]);
  expect(attendanceView(moved.rows)[0]).toEqual({ name: 'Liam', pct: '92%', pieces: '23/25', rank3: '8', pct3: '86%', pieces3: '6/7' });
  expect(attendanceView(undefined)).toEqual([]); expect(attendanceView([[{ text: 'x' }]])).toEqual([]);   // no tab, or no Name heading
});
