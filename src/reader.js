/* Turns a picked file into rows for parsePlans, or into PDF pages for the timetable. The readers load only when a file is picked. */
import { pdfLines } from './logic.js';

const loadFailed = () => { throw new Error('load'); };   // no connection, so the reader itself could not load

export async function pdfPages(file) {   // the text pieces of each page, up to 10 pages
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]).catch(loadFailed);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise, pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 10); i++) pages.push((await (await doc.getPage(i)).getTextContent()).items);
  return pages;
}

export async function fileRows(file) {
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return [{ name: '', rows: (await pdfPages(file)).flatMap(pdfLines) }];
  const XLSX = await import('xlsx').catch(loadFailed);
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  return wb.SheetNames.map(n => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' }) }));
}
