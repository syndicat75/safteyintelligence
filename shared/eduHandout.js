// 5-J 교육자료 보강: 슬라이드(근거 자료에서 만든 내용)로 퀴즈·정답지·유인물을 만든다. AI 호출 없음.
// O/X는 근거 문장 그대로(정답 O), 빈칸 문제는 근거 문장에서 핵심 낱말을 지운 것(정답 = 지운 낱말). 틀린 문장을 지어내지 않는다.
const QUIZ_BLOCKS = ['rules', 'checkpoint', 'ppe', 'procedure', 'emergency', 'summary', 'quiz'];
const STOP = new Set(['반드시', '모든', '작업', '경우', '이상', '이하', '등의', '관련', '실시', '확인', '사용', '있는', '하는', '한다', '합니다', '해야', '때에는', '대한', '위한']);
const clean = (t) => String(t || '').replace(/^Q\d+\.\s*/, '').replace(/\s*\(O \/ X\)\s*$/, '').replace(/\(담당자 작성 필요\)/g, '').trim();

function pickBlank(sentence) {
  const words = sentence.split(/\s+/).map((w) => w.replace(/[.,·()「」"']/g, '')).map((w) => w.replace(/(을|를|이|가|은|는|에|의|와|과|로|으로|에서|에게|도)$/, ''));
  const cand = words.filter((w) => w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w)).sort((a, b) => b.length - a.length);
  return cand[0] || '';
}

export function quizFromSlides(slides = [], { max = 10 } = {}) {
  const seen = new Set(); const src = [];
  for (const s of slides) {
    if (!QUIZ_BLOCKS.includes(s.block) || s.needsInput) continue;
    for (const b of s.bullets || []) { const t = clean(b); if (t.length >= 8 && t.length <= 120 && !seen.has(t)) { seen.add(t); src.push({ text: t, slide: s.title }); } }
  }
  const items = [];
  src.slice(0, max).forEach((x, i) => {
    const word = i % 2 ? pickBlank(x.text) : '';
    if (word && x.text.includes(word)) items.push({ no: items.length + 1, type: '빈칸', q: x.text.replace(word, '(        )'), answer: word, from: x.slide });
    else items.push({ no: items.length + 1, type: 'O/X', q: `${x.text} (O / X)`, answer: 'O', from: x.slide });
  });
  return { items, note: items.length ? '문항은 교육 슬라이드(근거 자료)의 문장에서 그대로 만들었습니다. 배포 전 담당자가 확인하세요.' : '퀴즈를 만들 근거 문장이 없습니다(안전수칙·점검 포인트 슬라이드에 내용을 입력하세요).' };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function handoutHtml({ title = '', target = '', orgName = '' } = {}, slides = [], quiz = quizFromSlides(slides)) {
  const body = slides.filter((s) => !['title', 'qna', 'closing', 'quiz'].includes(s.block) && (s.bullets || []).some((b) => clean(b)))
    .map((s) => `<h2>${esc(s.title)}</h2><ul>${s.bullets.map(clean).filter(Boolean).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>${s.table ? `<table><tr>${s.table.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${s.table.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>` : ''}`).join('');
  const q = quiz.items.map((x) => `<li>${esc(x.q)}</li>`).join('');
  const a = quiz.items.map((x) => `<li>${esc(x.answer)} <small>(${esc(x.type)} · ${esc(x.from)})</small></li>`).join('');
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)} 유인물</title><style>
body{font-family:'Noto Sans KR',sans-serif;max-width:180mm;margin:12mm auto;color:#1b2a41;font-size:11pt;line-height:1.55}h1{font-size:18pt;border-bottom:2px solid #1f3a68;padding-bottom:4px}h2{font-size:13pt;color:#1f3a68;margin:14px 0 4px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:3px 6px;text-align:left}.meta{color:#555;font-size:9.5pt}.brk{page-break-before:always}small{color:#666}@media print{body{margin:0 auto}}</style></head><body>
<h1>${esc(title)}</h1><p class="meta">${esc(orgName)}${target ? ` · 대상: ${esc(target)}` : ''} · 교육 유인물(교육 슬라이드 내용 요약)</p>${body || '<p>요약할 슬라이드 내용이 없습니다.</p>'}
<h2>확인 퀴즈</h2>${q ? `<ol>${q}</ol>` : `<p>${esc(quiz.note)}</p>`}
<p class="meta">교육 실시 기록(일시·대상자·교육시간·서명)은 별도 양식으로 작성·보관합니다. 이 유인물은 참석·이수 기록이 아닙니다.</p>
${a ? `<div class="brk"><h2>퀴즈 정답(강사용)</h2><ol>${a}</ol><p class="meta">${esc(quiz.note)}</p></div>` : ''}</body></html>`;
}
