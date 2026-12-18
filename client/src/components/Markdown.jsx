// AI 결과용 마크다운 표시 — HTML을 직접 삽입하지 않고 React 요소로만 만든다(스크립트·링크 삽입 위험 없음).
// 지원: 제목(#~####), 굵게/기울임/인라인 코드, 순서·비순서 목록(들여쓰기 중첩), 표, 인용, 구분선, 코드 블록, 문단.
// 관리번호 인용 [INF-2026-0001] 은 해당 자료로 가는 링크로 표시한다.
import React from 'react';


function inline(text, key, onCite) {
  const out = [];
  let rest = String(text);
  let i = 0;
  const re = /(\*\*([^*]+?)\*\*|__([^_]+?)__|`([^`]+?)`|\*([^*\s][^*]*?)\*|\[((?:DEMO-)?[A-Z]{2,4}-\d{4}-\d{4})\])/;
  while (rest) {
    const m = rest.match(re);
    if (!m) { out.push(rest); break; }
    if (m.index) out.push(rest.slice(0, m.index));
    const k = `${key}-${i++}`;
    if (m[2] !== undefined || m[3] !== undefined) out.push(<strong key={k}>{inline(m[2] ?? m[3], k, onCite)}</strong>);
    else if (m[4] !== undefined) out.push(<code key={k}>{m[4]}</code>);
    else if (m[5] !== undefined) out.push(<em key={k}>{inline(m[5], k, onCite)}</em>);
    else if (m[6] !== undefined) out.push(onCite ? <a key={k} href="#" className="cite" onClick={(e) => { e.preventDefault(); onCite(m[6]); }}>[{m[6]}]</a> : `[${m[6]}]`);
    rest = rest.slice(m.index + m[0].length);
  }
  return out;
}

const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

function parseList(lines, start, onCite, key) {
  // 같은 들여쓰기의 항목을 모으고, 더 깊은 들여쓰기는 하위 목록으로 처리
  const first = lines[start].match(LIST);
  const indent = first[1].replace(/\t/g, '  ').length;
  const ordered = /\d/.test(first[2]);
  const items = [];
  let i = start;
  while (i < lines.length) {
    const m = lines[i].match(LIST);
    if (!m) {
      // 항목에 이어지는 들여쓴 줄은 이전 항목 내용에 붙임
      if (lines[i].trim() && /^\s+/.test(lines[i]) && items.length && !LIST.test(lines[i])) { items[items.length - 1].text += ' ' + lines[i].trim(); i++; continue; }
      break;
    }
    const ind = m[1].replace(/\t/g, '  ').length;
    if (ind < indent) break;
    if (ind > indent && items.length) {
      const [sub, next] = parseList(lines, i, onCite, `${key}-${i}`);
      items[items.length - 1].children.push(sub);
      i = next; continue;
    }
    if (/\d/.test(m[2]) !== ordered && ind === indent && items.length) break;
    items.push({ text: m[3], children: [] });
    i++;
  }
  const Tag = ordered ? 'ol' : 'ul';
  const el = <Tag key={key}>{items.map((it, n) => <li key={n}>{inline(it.text, `${key}-${n}`, onCite)}{it.children}</li>)}</Tag>;
  return [el, i];
}

export function Markdown({ text, onCite }) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const k = `b${i}`;
    if (!line.trim()) { i++; continue; }
    if (/^```/.test(line.trim())) {
      const body = []; i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) body.push(lines[i++]);
      i++;
      blocks.push(<pre key={k}><code>{body.join('\n')}</code></pre>);
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) { const Tag = `h${Math.min(6, h[1].length + 2)}`; blocks.push(<Tag key={k}>{inline(h[2].replace(/\s*#+\s*$/, ''), k, onCite)}</Tag>); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { blocks.push(<hr key={k} />); i++; continue; }
    if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(line); i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
      blocks.push(<div key={k} className="md-table"><table className="tbl"><thead><tr>{head.map((c, n) => <th key={n}>{inline(c, `${k}h${n}`, onCite)}</th>)}</tr></thead>
        <tbody>{rows.map((r, rn) => <tr key={rn}>{head.map((_, n) => <td key={n}>{inline(r[n] || '', `${k}r${rn}c${n}`, onCite)}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      blocks.push(<blockquote key={k}><Markdown text={body.join('\n')} onCite={onCite} /></blockquote>);
      continue;
    }
    if (LIST.test(line)) { const [el, next] = parseList(lines, i, onCite, k); blocks.push(el); i = next; continue; }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|\s*>)/.test(lines[i]) && !LIST.test(lines[i]) && !/^\s*([-*_])(\s*\1){2,}\s*$/.test(lines[i]) && !(lines[i].includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]))) para.push(lines[i++]);
    blocks.push(<p key={k}>{para.map((l, n) => <React.Fragment key={n}>{n > 0 && <br />}{inline(l, `${k}-${n}`, onCite)}</React.Fragment>)}</p>);
  }
  return <div className="md">{blocks}</div>;
}

// 본문 반영·보고서 삽입용: 마크다운 기호를 걷어낸 일반 텍스트 (목록은 '• ', 표는 ' | ' 구분)
export function markdownToPlain(text) {
  return String(text || '').replace(/\r\n?/g, '\n').split('\n')
    .filter((l) => !/^```/.test(l.trim()) && !isTableSep(l))
    .map((l) => {
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) return '';
      let s = l.replace(/^(#{1,6})\s+(.*?)\s*#*\s*$/, '$2')
        .replace(/^\s*>\s?/, '')
        .replace(/^(\s*)[-*+]\s+/, (_, sp) => `${sp}• `);
      if (s.includes('|') && /^\s*\|/.test(s)) s = cells(s).join(' | ');
      return s.replace(/\*\*([^*]+?)\*\*/g, '$1').replace(/__([^_]+?)__/g, '$1').replace(/`([^`]+?)`/g, '$1').replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1$2');
    })
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

