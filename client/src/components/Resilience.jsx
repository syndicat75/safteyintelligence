// 4.5-N 공통: 화면 오류 복구 안내(한 화면 오류가 전체 앱을 멈추지 않게)와 긴 화면 맨 위로 이동
import React, { useEffect, useState } from 'react';

export class ScreenBoundary extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidUpdate(prev) { if (prev.resetKey !== this.props.resetKey && this.state.err) this.setState({ err: null }); } // 다른 화면으로 이동하면 자동 복구
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="card card-b" role="alert" data-testid="screen-error">
        <h3>이 화면을 표시하는 중 문제가 생겼습니다</h3>
        <p className="small muted">입력 중이던 내용은 저장되지 않았을 수 있습니다. 다른 메뉴와 저장된 자료에는 영향이 없습니다.</p>
        <ol className="small"><li>‘다시 시도’를 누르세요.</li><li>계속되면 새로고침(F5) 후 다시 열어 보세요.</li><li>그래도 같으면 관리자에게 화면 이름과 시각을 알려 주세요(시스템 상태 화면의 오류 기록에서 확인).</li></ol>
        <div className="row" style={{ gap: 8 }}><button className="btn primary sm" onClick={() => this.setState({ err: null })}>다시 시도</button><button className="btn sm" onClick={() => location.reload()}>새로고침</button></div>
      </div>
    );
  }
}

export function ScrollTop() {
  const [show, setShow] = useState(false);
  useEffect(() => { const on = () => setShow(window.scrollY > 900); window.addEventListener('scroll', on, { passive: true }); return () => window.removeEventListener('scroll', on); }, []);
  if (!show) return null;
  return <button className="scroll-top" aria-label="맨 위로 이동" title="맨 위로" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} data-testid="scroll-top">↑</button>;
}
