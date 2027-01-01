// 5.5-N 화면별 사용방법(짧게)과 처음 이용 안내
import { useState } from 'react';
import { useRoute, navigate, useStore } from '../store.jsx';
import { Modal } from './ui.jsx';

const HELP = [
  ['/command', '안전보건 종합상황실', ['오늘 확인할 사항·중요 정보·사업장별 미처리 업무를 한 화면에서 봅니다.', '카드를 누르면 그 수치에 포함된 자료 목록이 열립니다. 관리번호를 누르면 원본 화면으로 이동합니다.', '브리핑 항목의 \'확인 업무로 등록\'으로 바로 업무를 만들고, 아래 \'다음 단계\'에서 진행현황·경영진 보고서로 이어집니다.', "수치는 '집계 기준 보기'에 적힌 공통 기준으로 서버가 계산합니다."]],
  ['/today', 'AI 업무총괄센터', ['오늘 처리할 업무와 확인이 필요한 정보를 모아 봅니다.', '항목을 누르면 원본 화면으로 이동합니다.']],
  ['/briefing', '오늘의 브리핑', ['최근 등록된 중요 정보를 봅니다. 확인한 것은 원문을 열어 판단하세요.']],
  ['/inbox', '자동 정보 수집함', ['자동으로 모은 후보입니다. 검토 후 정식 등록합니다.']],
  ['/tasks/followup', '업무 후속관리', ['장기 미처리·기한 임박·월간 이월 대상을 확인합니다. 이월은 미리보기 후 실행합니다.']],
  ['/tasks', '업무', ['+ 신규 등록으로 업무를 만듭니다.', '업무를 열면 \'자료함\' 탭에서 연결 자료를 한곳에 봅니다.']],
  ['/ra', '위험성평가', ['평가를 열고 작업표에 작업·위험요인·대책을 입력합니다. 서명·확인은 사람이 합니다.']],
  ['/ppt', '교육 PPT', ['주제와 대상을 고르고 초안을 만든 뒤, 저장하고 PPTX·PDF로 받습니다.']],
  ['/creative', '홍보물', ['유형을 고르고 내용을 확인한 뒤 저장하고 내려받습니다.']],
  ['/execreport', '업무보고', ['보고 종류와 기간을 고릅니다. 확정 후에는 새 판으로 고칩니다.']],
  ['/docreviews', 'AI 문서 검토', ['검토 건을 만들고 \'첨부자료\' 탭에 파일을 올린 뒤 검토를 실행합니다.', '고른 항목만 수정본에 반영되고 원본은 그대로입니다.']],
  ['/assistant', 'AI 업무비서', ['질문하면 등록된 자료를 찾아 답합니다. 답은 근거 링크로 확인하세요.']],
  ['/search', '통합 검색', ['제목·내용·관리번호·파일명으로 찾습니다.']],
  ['/', '홈', ['오늘 볼 정보와 바로가기입니다.', '왼쪽 메뉴의 ☆로 자주 쓰는 화면을 즐겨찾기에 넣습니다.']],
];
export const helpFor = (path) => HELP.find(([p]) => (p === '/' ? path === '/' : path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}s`))) || ['', '사용방법', ['왼쪽 \'메뉴 검색\'에서 화면 이름을, 위 \'통합 검색\'에서 자료를 찾습니다.', '목록에서 + 신규 등록으로 만들고, 항목을 눌러 자세히 봅니다.', '입력 중인 내용은 브라우저에 임시 저장됩니다.']];

export function HelpButton() {
  const { path } = useRoute();
  const [open, setOpen] = useState(false);
  const [, title, lines] = helpFor(path);
  return (
    <>
      <button className="icon-btn" aria-label="이 화면 사용방법" title="이 화면 사용방법" data-testid="help-btn" onClick={() => setOpen(true)}>?</button>
      {open && <Modal title={`${title} — 사용방법`} size="sm" onClose={() => setOpen(false)} footer={<button className="btn primary" autoFocus onClick={() => setOpen(false)}>확인</button>}>
        <ul data-testid="help-lines">{lines.map((l) => <li key={l} className="mb-4">{l}</li>)}</ul>
      </Modal>}
    </>
  );
}

export function FirstGuide() {
  const store = useStore(); const key = `si:guide:${store.user.id}`;
  const [show, setShow] = useState(() => { try { return !localStorage.getItem(key); } catch { return false; } });
  if (!show) return null;
  const close = () => { try { localStorage.setItem(key, '1'); } catch { /* 무시 */ } setShow(false); };
  return (
    <div className="notice info mb-16" data-testid="first-guide">
      <div className="grow"><b>처음 오셨나요?</b> 왼쪽 메뉴(모바일은 아래 '전체 메뉴')에서 화면을 고르고, 위 <b>?</b> 버튼으로 각 화면의 사용방법을 볼 수 있습니다.</div>
      {store.canGo('/assistant') && <button className="btn sm" onClick={() => { close(); navigate('/assistant'); }}>AI에게 물어보기</button>}
      <button className="btn sm ghost" onClick={close}>닫기</button>
    </div>
  );
}
