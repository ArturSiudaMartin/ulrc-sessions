// Acceptance test from the brief's appendix: reading reference/Nov_26.pdf gives the agreed November 2026 timetable.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readTimetable } from '../src/timetable.js';
import { TIMETABLE_NOV_26 } from '../src/fixtures.js';

async function pages(file) {
  const doc = await getDocument({ data: new Uint8Array(readFileSync(file)), isEvalSupported: false }).promise, out = [];
  for (let i = 1; i <= doc.numPages; i++) out.push((await (await doc.getPage(i)).getTextContent()).items);
  return out;
}

test('Nov_26.pdf reads as the agreed timetable, day by day', async () => {
  const r = readTimetable(await pages('reference/Nov_26.pdf'), 2026);
  expect(r.month).toBe('2026-11');
  expect(Object.keys(r.days)).toEqual(Object.keys(TIMETABLE_NOV_26.days));
  for (const d of Object.keys(TIMETABLE_NOV_26.days)) expect([d, r.days[d]]).toEqual([d, TIMETABLE_NOV_26.days[d]]);
});

test('a PDF without a timetable gives no days', async () => {
  expect(readTimetable(await pages('reference/samples/gym1.pdf'), 2026)).toEqual({ month: null, days: {} });
});
