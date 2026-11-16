// The mileage tracker's rules: km, AM or PM, which cell, its colour, and adding missing weeks.
import { test, expect } from 'vitest';
import { km, minutes, half, parseTime, showTime, serial, monday, column, amount, findWeek, pickHalf, updateCell, COLOURS, tabFor } from '../supabase/functions/_shared/tracker.js';

test('km: rounded up to 0.1, bike counts as half', () => {
  expect(km(6000, 'erg')).toBe(6); expect(km(6001, 'erg')).toBe(6.1); expect(km(5999, 'run')).toBe(6); expect(km(5901, 'erg')).toBe(6);
  expect(km(10000, 'bike')).toBe(5); expect(km(10001, 'bike')).toBe(5.1); expect(km(1, 'erg')).toBe(0.1); expect(km(12345, 'erg')).toBe(12.4);
});

test('AM before noon, PM from noon', () => {
  expect(half('06:00')).toBe(0); expect(half('11:59')).toBe(0); expect(half('12:00')).toBe(1); expect(half('18:30')).toBe(1);
});

test('times: minutes, minutes:seconds or hours:minutes:seconds', () => {
  expect(parseTime('45')).toBe(2700); expect(parseTime('45:30')).toBe(2730); expect(parseTime('1:05:30')).toBe(3930); expect(parseTime(' ')).toBe(null);
  expect(parseTime('4:75')).toBeNaN(); expect(parseTime('abc')).toBeNaN(); expect(parseTime('1.5')).toBeNaN();
  expect(showTime(2730)).toBe('45:30'); expect(showTime(3930)).toBe('1:05:30');
  expect(minutes(2730)).toBe(45.3); expect(minutes(2701)).toBe(45.01); expect(minutes(3900)).toBe(65);
});

test('dates: the sheet\'s day numbers, the week\'s Monday and the day\'s columns', () => {
  expect(serial('2026-10-12')).toBe(46307);                                            // as in the men's sheet
  expect(monday('2026-10-12')).toBe(46307); expect(monday('2026-10-18')).toBe(46307); expect(monday('2026-10-19')).toBe(46314);
  expect(column('2026-10-12', 0)).toBe(4); expect(column('2026-10-12', 1)).toBe(5);    // Monday AM is E, PM is F
  expect(column('2026-10-18', 1)).toBe(17);                                            // Sunday PM is R
});

test('what counts as a number in a cell', () => {
  expect(amount('')).toBe(0); expect(amount(undefined)).toBe(0); expect(amount(0)).toBe(0); expect(amount('0')).toBe(0);
  expect(amount(12.5)).toBe(12.5); expect(amount('9km')).toBe(9); expect(amount('22 kms')).toBe(22);
  expect(amount('Weights')).toBe(null); expect(amount('Weights ')).toBe(null);
});

const TAB = [['Month', 'Week (College)', 'Date Starting'], ['October'], ['', 6, 46307], ['', 7, 46314], ['', 8, 46321], ['November'], ['', 9, 46328]];
test('finds the week\'s row, or the rows to add after the last one', () => {
  expect(findWeek(TAB, '2026-10-14')).toEqual({ row: 2 });
  expect(findWeek(TAB, '2026-11-08')).toEqual({ row: 6 });
  expect(findWeek(TAB, '2026-11-10')).toEqual({ row: 7, add: [{ week: 10, date: 46335 }], after: 6, copy: 6 });
  expect(findWeek(TAB, '2026-12-08')).toEqual({ row: 12, add: [{ week: 10, date: 46335 }, { week: 11, date: 46342 }, { week: 12, date: 46349 }, { week: 13, date: 46356 }, { month: 'December' }, { week: 14, date: 46363 }], after: 6, copy: 6 });   // the week of 30/11 stays under November
  expect(findWeek([...TAB, [], ['', '', '', '', 'a note']], '2026-11-10')).toMatchObject({ row: 9, after: 8 });   // after anything written below
  expect(findWeek(TAB, '2026-10-01').error).toBe('That week isn\'t in the spreadsheet.');
  expect(findWeek(TAB, '2027-06-01').error).toMatch(/too far/);
  expect(findWeek([['Month']], '2026-11-10').error).toMatch(/no weeks/);
});

test('a note like "Weights" sends it to the other half of the day', () => {
  expect(pickHalf(['', ''], 0)).toBe(0); expect(pickHalf([5, ''], 0)).toBe(0); expect(pickHalf(['', ''], 1)).toBe(1);
  expect(pickHalf(['Weights', ''], 0)).toBe(1); expect(pickHalf(['', 'Weights'], 1)).toBe(0);
  expect(pickHalf(['Weights', 'Rest'], 0)).toBe(null);
});

test('adds to what is there, takes off what it wrote before, and colours the cell', () => {
  const W = COLOURS.erg, G = COLOURS.bike, O = COLOURS.run, WATER = { red: 0.816, green: 0.878, blue: 0.89 };
  expect(updateCell({ value: '', colour: W }, 0, 5, 'bike')).toEqual({ value: 5, colour: G });           // empty: the kind's colour
  expect(updateCell({ value: 0, colour: W }, 0, 6, 'run')).toEqual({ value: 6, colour: O });
  expect(updateCell({ value: 10, colour: W }, 0, 6, 'erg')).toEqual({ value: 16, colour: W });          // added to what's there
  expect(updateCell({ value: 10, colour: WATER }, 0, 6, 'bike')).toEqual({ value: 16, colour: W });     // two kinds: white, not sure
  expect(updateCell({ value: 10, colour: G }, 0, 5, 'bike')).toEqual({ value: 15, colour: G });         // same kind: stays
  expect(updateCell({ value: 16, colour: W }, 6, 8.5, 'erg')).toEqual({ value: 18.5, colour: W });      // an edit: the old amount comes off
  expect(updateCell({ value: 5, colour: G }, 5, 6, 'run')).toEqual({ value: 6, colour: O });            // only this entry: the new kind's colour
  expect(updateCell({ value: 6, colour: O }, 6, 0, 'run')).toEqual({ value: '', colour: W });           // removed: empty and white
  expect(updateCell({ value: 16, colour: WATER }, 6, 0, 'bike')).toEqual({ value: 10, colour: WATER }); // removed from a shared cell: the rest stays
  expect(updateCell({ value: 0.3, colour: W }, 0.1, 0.2, 'erg').value).toBe(0.4);                       // no 0.30000000000000004
  expect(updateCell({ value: 20.45, colour: W }, 0, 45.3, 'erg', true).value).toBe(66.15);               // minutes.seconds add up in seconds
  expect(updateCell({ value: 66.15, colour: W }, 45.3, 30.5, 'erg', true).value).toBe(51.35);
  expect(updateCell({ value: 45.3, colour: W }, 45.3, 0, 'erg', true).value).toBe('');
});

test('someone\'s tab is the one named after them: full name, or else first name, in any case', () => {
  const tabs = ['Squad Mileage (Kms)', 'Sean', 'Sean Hayes', 'glen ', 'Artur'];
  expect(tabFor(tabs, 'Sean Hayes', 'Sean')).toBe('Sean Hayes');
  expect(tabFor(tabs, 'Sean Murphy', 'Sean')).toBe('Sean');
  expect(tabFor(tabs, 'Glen Byrne', 'Glen')).toBe('glen ');
  expect(tabFor(tabs, 'Tom Byrne', 'Tom')).toBe(null);
  expect(tabFor([...tabs, 'Daniel'], 'Daniel Fleming', 'Daniel', 'Glen')).toBe('glen ');         // a nickname saved on the account wins
  expect(tabFor(tabs, 'Sean Hayes', 'Sean', 'https://docs.google.com/spreadsheets/d/x/edit')).toBe('Sean Hayes');   // a link isn't a nickname
  expect(tabFor(tabs, 'Sean Hayes', 'Sean', 'Nobody')).toBe('Sean Hayes');                       // a nickname with no tab: the name
});
