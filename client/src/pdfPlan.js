// 10단계: PDF 도면을 브라우저에서 이미지로 바꾼다(파일은 서버·AI로 보내지 않음, 바꾼 JPEG만 올림).
// pdfjs는 이 파일을 처음 쓸 때만 불러온다(첫 화면 번들에 넣지 않음).
let lib = null;
async function pdfjs() {
  if (lib) return lib;
  const m = await import('pdfjs-dist');
  m.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  lib = m; return m;
}
export const PDF_MAX_MB = 40;
export const isPdf = (f) => !!f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));
export async function openPdf(file) {
  if (file.size > PDF_MAX_MB * 1024 * 1024) throw new Error(`PDF가 너무 큽니다(${PDF_MAX_MB}MB까지). 필요한 쪽만 따로 저장해 올려 주세요.`);
  const m = await pdfjs();
  const task = m.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try { const doc = await task.promise; doc.close = () => { try { task.destroy(); } catch { /* 이미 닫힘 */ } }; return doc; }
  catch (e) {
    if (e?.name === 'PasswordException') throw new Error('암호가 걸린 PDF는 열 수 없습니다. 암호를 푼 뒤 올려 주세요.');
    throw new Error('PDF를 읽지 못했습니다(손상되었거나 지원하지 않는 형식).');
  }
}
// 한 쪽을 흰 바탕 캔버스로 그린다. maxSide: 긴 변 픽셀
export async function renderPage(doc, no, maxSide = 2400) {
  const page = await doc.getPage(no); const v1 = page.getViewport({ scale: 1 });
  const scale = Math.min(6, maxSide / Math.max(v1.width, v1.height)); const vp = page.getViewport({ scale });
  const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvas: c, canvasContext: g, viewport: vp, background: '#ffffff' }).promise;
  page.cleanup(); return c;
}
