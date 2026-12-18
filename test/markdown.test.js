// AI 결과 마크다운 표시 테스트 — 화면 컴포넌트를 Vite로 불러와 서버 렌더링 결과를 확인한다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

let vite; let M;
before(async () => {
  vite = await createServer({ configFile: 'vite.config.js', server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'silent' });
  M = await vite.ssrLoadModule('/src/components/Markdown.jsx');
});
after(() => vite?.close());

const SAMPLE = `제공된 자료를 바탕으로 작성한 초안입니다.

### 1. 한 줄 요약
* 슈트 각도 조정 시 **끼임 위험** 예방 안내 [INF-2026-0002].

#### 2. 주요 내용
1. 작업 전 \`엔진 정지\`
2. 고정핀 체결
   * 하위 항목 *강조* [DEMO-ACC-2026-0002]

| 구분 | 조치 |
|---|---|
| 정기 | **교육** |

> 참고: 법정 교육 시간 확인 필요

---
<script>alert(1)</script>`;

test('제목·목록(중첩)·표·인용·구분선·강조를 HTML 요소로 표시', () => {
  const html = renderToStaticMarkup(React.createElement(M.Markdown, { text: SAMPLE, onCite: () => {} }));
  assert.match(html, /<h5>1\. 한 줄 요약<\/h5>/);
  assert.match(html, /<h6>2\. 주요 내용<\/h6>/);
  assert.match(html, /<ul><li>슈트 각도 조정 시 <strong>끼임 위험<\/strong> 예방 안내 <a href="#" class="cite">\[INF-2026-0002\]<\/a>\.<\/li><\/ul>/);
  assert.match(html, /<ol><li>작업 전 <code>엔진 정지<\/code><\/li><li>고정핀 체결<ul><li>하위 항목 <em>강조<\/em> <a href="#" class="cite">\[DEMO-ACC-2026-0002\]<\/a><\/li><\/ul><\/li><\/ol>/);
  assert.match(html, /<th>구분<\/th><th>조치<\/th>.*<td>정기<\/td><td><strong>교육<\/strong><\/td>/s);
  assert.match(html, /<blockquote>.*참고: 법정 교육 시간 확인 필요.*<\/blockquote>/s);
  assert.match(html, /<hr\/>/);
  assert.ok(!html.includes('**') && !html.includes('###'));
});

test('HTML·스크립트는 실행되지 않고 글자로만 표시', () => {
  const html = renderToStaticMarkup(React.createElement(M.Markdown, { text: SAMPLE }));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  // onCite가 없으면 관리번호는 링크 없이 글자로
  assert.ok(!html.includes('class="cite"'));
});

test('본문 반영용 일반 텍스트 변환', () => {
  const plain = M.markdownToPlain(SAMPLE);
  assert.ok(!/[*#`]/.test(plain.replace('<script>', '')), plain);
  assert.match(plain, /^1\. 한 줄 요약$/m);
  assert.match(plain, /^• 슈트 각도 조정 시 끼임 위험 예방 안내 \[INF-2026-0002\]\.$/m);
  assert.match(plain, /^ {3}• 하위 항목 강조/m);
  assert.match(plain, /^구분 \| 조치$/m);
  assert.match(plain, /^정기 \| 교육$/m);
  assert.ok(!plain.includes('|---'));
});
