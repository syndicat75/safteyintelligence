import React, { useState } from 'react';

// 월별 추이: 묶은 막대 (두 계열). 계열 색상은 검증된 기본 팔레트 1·2번 슬롯 사용.
export function GroupedBars({ data, series, height = 220, ariaLabel = '월별 정보 수집 및 업무 처리 추이', unit = '건', firstCol = '월' }) {
  const [hover, setHover] = useState(null);
  const W = 720; const H = height; const pad = { l: 34, r: 8, t: 12, b: 28 };
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => d[s.key])));
  const nice = max <= 5 ? 5 : Math.ceil(max / 5) * 5;
  const iw = W - pad.l - pad.r; const ih = H - pad.t - pad.b;
  const band = iw / data.length; const bw = Math.min(16, (band - 10) / series.length);
  const y = (v) => pad.t + ih - (v / nice) * ih;
  const ticks = [0, nice / 2, nice];
  return (
    <div style={{ position: 'relative' }}>
      <div className="legend mb-8">{series.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}</div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={ariaLabel} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth="1" /><text x={pad.l - 6} y={y(t) + 4} fontSize="11" textAnchor="end" fill="var(--text-3)">{t}</text></g>)}
        {data.map((d, i) => {
          const x0 = pad.l + i * band + (band - bw * series.length - 2 * (series.length - 1)) / 2;
          return (
            <g key={d.label} onMouseEnter={() => setHover(i)}>
              <rect x={pad.l + i * band} y={pad.t} width={band} height={ih} fill={hover === i ? 'var(--surface-3)' : 'transparent'} />
              {series.map((s, j) => {
                const v = d[s.key]; const top = y(v); const h = pad.t + ih - top;
                if (!v) return null;
                const x = x0 + j * (bw + 2); const r = Math.min(4, bw / 2, h);
                return <path key={s.key} d={`M${x},${pad.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${pad.t + ih} Z`} fill={s.color} />;
              })}
              <text x={pad.l + i * band + band / 2} y={H - 8} fontSize="11" textAnchor="middle" fill="var(--text-3)">{d.label}</text>
            </g>
          );
        })}
        <line x1={pad.l} x2={W - pad.r} y1={pad.t + ih} y2={pad.t + ih} stroke="var(--border-strong)" />
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${((pad.l + hover * band + band / 2) / W) * 100}%`, top: 24, transform: hover > data.length / 2 ? 'translateX(-105%)' : 'translateX(5%)' }}>
          <b>{data[hover].full || data[hover].label}</b>
          {series.map((s) => <div key={s.key}><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: s.color, marginRight: 5 }} />{s.label} <b>{data[hover][s.key]}</b>{unit}</div>)}
        </div>
      )}
      <details className="small muted mt-8"><summary>표로 보기</summary>
        <table className="tbl compact mt-8"><thead><tr><th>{firstCol}</th>{series.map((s) => <th key={s.key}>{s.label}</th>)}</tr></thead><tbody>{data.map((d) => <tr key={d.label}><td>{d.full || d.label}</td>{series.map((s) => <td key={s.key}>{d[s.key]}</td>)}</tr>)}</tbody></table>
      </details>
    </div>
  );
}

// 상태 분포를 나타내는 가로 누적 막대
export function StackBar({ parts }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return <div className="progress" />;
  return (
    <div>
      <div style={{ display: 'flex', height: 12, borderRadius: 4, overflow: 'hidden', gap: 2, background: 'var(--surface)' }}>
        {parts.filter((p) => p.value).map((p) => <div key={p.label} title={`${p.label} ${p.value}건`} style={{ flex: p.value, background: p.color }} />)}
      </div>
      <div className="legend mt-8">{parts.map((p) => <span key={p.label}><i style={{ background: p.color }} />{p.label} {p.value}</span>)}</div>
    </div>
  );
}
