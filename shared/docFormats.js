// 5-P 문서 형식 지원 표(서버 server/extract.js 의 실제 처리와 같게 유지 — 시험에서 대조)
// 근거 위치: 조문(제n조)·장·절은 한글·워드·PDF 텍스트에서 찾은 경우만 표시, 쪽 번호는 PDF만.
export const DOC_FORMATS = [
  { ext: ['pdf'], label: 'PDF', status: '자동 추출', where: '쪽·조문(텍스트가 있는 PDF)', note: '스캔 PDF(글자 없는 이미지)는 OCR 필요' },
  { ext: ['hwp'], label: '한글 HWP 5.0', status: '자동 추출', where: '조문·장·절', note: '암호·배포용 문서는 추출 불가(수동 확인)' },
  { ext: ['hwpx'], label: '한글 HWPX', status: '자동 추출', where: '조문·장·절', note: '' },
  { ext: ['docx'], label: 'Word DOCX', status: '자동 추출', where: '조문·장·절', note: '' },
  { ext: ['pptx'], label: 'PowerPoint PPTX', status: '자동 추출', where: '슬라이드 번호', note: '' },
  { ext: ['xlsx'], label: 'Excel XLSX', status: '자동 추출', where: '시트·행', note: '' },
  { ext: ['txt', 'csv', 'md'], label: '텍스트(TXT·CSV·MD)', status: '자동 추출', where: '줄', note: '' },
  { ext: ['jpg', 'jpeg', 'png'], label: '이미지(JPG·PNG)', status: 'OCR 필요', where: '없음', note: '브라우저 OCR(무료, 선택) 또는 텍스트를 직접 입력' },
  { ext: ['doc', 'ppt', 'xls'], label: '구형 Office(DOC·PPT·XLS)', status: '변환 필요', where: '없음', note: 'DOCX·PPTX·XLSX 또는 PDF로 저장해 다시 등록' },
];
export const FORMAT_LIMIT_MB = 30;
export const formatOf = (name) => { const e = (String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || ''; return DOC_FORMATS.find((f) => f.ext.includes(e)) || null; };
