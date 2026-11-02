/* Turns a picked file into sections of rows for parsePlans. The readers load only when a file is picked. */
import { pdfLines } from './logic.js';

const loadFailed = () => { throw new Error('load'); };   // no connection, so the reader itself could not load

export async function fileRows(file) {
  const buf = await file.arrayBuffer();
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
    const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]).catch(loadFailed);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise, rows = [];
    for (let i = 1; i <= Math.min(doc.numPages, 10); i++) rows.push(...pdfLines((await (await doc.getPage(i)).getTextContent()).items));
    return [{ name: '', rows }];
  }
  const XLSX = await import('xlsx').catch(loadFailed);
  const wb = XLSX.read(buf, { type: 'array' });
  return wb.SheetNames.map(n => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' }) }));
}
