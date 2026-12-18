import React from 'react';
import { Badge } from './ui.jsx';

// 수집 방식 유형(우선순위: 공식 Open API → 공식 RSS → 공개 조회·게시판 → 페이지 변경 감지 → 수동)
export function methodType(m = '수동') {
  if (/공식 Open API|뉴스 검색 API/.test(m)) return { label: '① 공식 Open API', cls: 'green' };
  if (/RSS/.test(m)) return { label: '② 공식 RSS/Atom', cls: 'green' };
  if (/공개 조회|공개 게시판|공개 데이터 파일/.test(m)) return { label: '③ 공개 게시판·공개 조회', cls: 'blue' };
  if (/변경 감지/.test(m)) return { label: '④ 웹페이지 변경 감지', cls: 'indigo' };
  return { label: m === '수동 URL 등록' ? '수동 URL 등록' : '⑤ 수동 유지', cls: 'gray' };
}
export const AUTOMATION_CLS = { '운영 수집·저장 확인': 'green', '연결 확인(운영 저장 확인 전)': 'blue', '추가 설정 필요': 'orange', '자동화 불가 — 수동 유지': 'gray', 미확인: 'gray' };
export function AutomationBadge({ src }) {
  const v = src.data.automation || '미확인';
  return <span title={src.data.automationNote || ''}><Badge cls={AUTOMATION_CLS[v] || 'gray'}>{v}</Badge></span>;
}
