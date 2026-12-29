import { isPdf, isPicture, MAX_FILE_BYTES, type Attachment } from '../shared/files';

const MAX_SIDE = 1568; // models scale larger pictures down to about this, so sending more only costs time

const base64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^[^,]*,/, ''));
    r.onerror = () => reject(new Error('The file could not be read.'));
    r.readAsDataURL(blob);
  });

async function picture(file: File): Promise<Attachment> {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(`"${file.name}" is not a picture this app can open.`); });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 1_500_000 && isPicture(file.type)) return { name: file.name, type: file.type, data: await base64(file) };
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { name: file.name, type: 'image/png', data: await base64(await canvas.convertToBlob({ type: 'image/png' })) };
}

export async function readFile(file: File): Promise<Attachment> {
  if (/^image\//.test(file.type) && file.type !== 'image/svg+xml') return picture(file);
  if (file.size > MAX_FILE_BYTES) throw new Error(`"${file.name}" is larger than ${MAX_FILE_BYTES / 1e6} MB.`);
  if (isPdf(file.type)) return { name: file.name, type: file.type, data: await base64(file) };
  const text = await file.text();
  // Zipped formats such as Excel and Word, and other binary files, contain bytes that no text has.
  if (text.includes('\0') || text.startsWith('PK\u0003\u0004')) throw new Error(`"${file.name}" is not text, a picture or a PDF. Save a spreadsheet as CSV and a document as PDF first.`);
  return { name: file.name, type: 'text/plain', data: text };
}
