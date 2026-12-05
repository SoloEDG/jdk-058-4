import { useMemo } from 'react';
import { ArrowRightToLine, CheckCircle2, Scale, XOctagon } from 'lucide-react';
import type { SimResult } from '../model/engine';
import { formatKg } from '../model/engine';

const SEGMENTS = [
  { key: 'A', label: '浅口 A 回收', color: '#7cf3d3' },
  { key: 'B', label: '深口 B 回收', color: '#ffb86b' },
  { key: 'out', label: '流出海域边界', color: '#c39bff' },
  { key: 'res', label: '海床滞留/未采', color: '#5d7480' },
] as const;

export function MassBalancePanel({ result }: { result: SimResult }) {
  const b = result.balance;
  const rows = [
    { ...SEGMENTS[0], kg: b.recoveredAKg, pct: (b.recoveredAKg / b.releasedKg) * 100 },
    { ...SEGMENTS[1], kg: b.recoveredBKg, pct: (b.recoveredBKg / b.releasedKg) * 100 },
    { ...SEGMENTS[2], kg: b.outSeaKg, pct: (b.outSeaKg / b.releasedKg) * 100 },
    { ...SEGMENTS[3], kg: b.residualKg, pct: (b.residualKg / b.releasedKg) * 100 },
  ];

  const spark = useMemo(() => buildSpark(result.outFlux), [result.outFlux]);
  const deficitNotes = result.diagnosis.candidates
    .flatMap((c) => c.reasons)
    .filter((r) => r.includes('总量缺口'));

  return (
    <section className="panel balance-panel">
      <header className="panel-head">
        <div><Scale size={17} /><h2>示踪盐质量收支</h2></div>
        <span className={`instrument ${b.closurePct < 0.5 ? 'ok-text' : 'warn-text'}`}>
          <CheckCircle2 size={13} /> 闭合误差 {b.closurePct.toFixed(3)}%
        </span>
      </header>
      <div className="panel-body">
        <div className="balance-total">
          <span>本轮投放总量</span>
          <strong>{formatKg(b.releasedKg)}</strong>
          <small>无害 NaCl 示踪盐 · 全时段收支（含已流出调查海域的盐）</small>
        </div>

        <div className="balance-stack" role="img" aria-label="投放盐的质量去向堆叠条">
          {rows.map((r) => (
            <div key={r.key} className="balance-seg" style={{ width: `${Math.max(0, r.pct)}%`, background: r.color }} title={`${r.label} ${formatKg(r.kg)}（${r.pct.toFixed(1)}%）`} />
          ))}
        </div>
        <ul className="balance-legend">
          {rows.map((r) => (
            <li key={r.key}>
              <i style={{ background: r.color }} />
              <span>{r.label}</span>
              <strong>{formatKg(r.kg)}</strong>
              <em>{r.pct.toFixed(1)}%</em>
            </li>
          ))}
        </ul>

        <div className="balance-detail">
          <div>
            <h5>窗内取样回收（{result.config.winStart}–{result.config.winEnd} min）</h5>
            <p className="ro-a">A 口 {formatKg(result.metrics.A.cumWindowKg)}　·　B 口 <span className="ro-b">{formatKg(result.metrics.B.cumWindowKg)}</span></p>
          </div>
          <div className="spark-wrap">
            <h5><ArrowRightToLine size={12} /> 东侧边界出流通量</h5>
            <svg viewBox="0 0 260 52" preserveAspectRatio="none" className="spark" aria-label="流出海域盐通量曲线">
              <rect x="0" y="0" width="260" height="52" fill="#0b1b23" rx="4" />
              <path d={spark.area} fill="rgba(195,155,255,0.18)" />
              <path d={spark.line} fill="none" stroke="#c39bff" strokeWidth="1.6" />
            </svg>
          </div>
        </div>

        <div className="exclusion-rule">
          <h5><XOctagon size={14} /> 峰值相同但总量不足 → 排除</h5>
          <p>候选通路先按窗内首峰振幅对齐，再核算对齐后应有的窗内累计质量；若累计不足实测 75%（缺口 &gt;25%），即使峰值一致也判为质量不闭合并排除。</p>
          {deficitNotes.length > 0 ? (
            <ul>{deficitNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          ) : (
            <p className="ok-text">本轮各候选的峰值—总量校核均未出现质量缺口（或信号过弱无法校核）。</p>
          )}
        </div>
      </div>
    </section>
  );
}

function buildSpark(arr: number[]) {
  const w = 260, h = 52, pad = 4;
  const max = Math.max(...arr, 1e-6);
  const pts = arr.map((v, i) => {
    const x = (i / (arr.length - 1)) * w;
    const y = h - pad - (v / max) * (h - pad * 2);
    return [x, y] as const;
  });
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${w},${h} L0,${h} Z`;
  return { line, area };
}
