import {
  AlertTriangle, CheckCircle2, ChevronRight, CircleHelp, GitBranch,
  Scale, Timer, Waves,
} from 'lucide-react';
import type { SimResult } from '../model/engine';
import { formatKg } from '../model/engine';

const VERDICT_META: Record<SimResult['diagnosis']['verdict'], { label: string; cls: string; icon: typeof CheckCircle2 }> = {
  dual: { label: '联合判定 · 双通路并存', cls: 'v-dual', icon: CheckCircle2 },
  'short-dominant': { label: '联合判定 · 近场短路主导', cls: 'v-short', icon: Waves },
  'deep-dominant': { label: '联合判定 · 穿海床深层主导', cls: 'v-deep', icon: GitBranch },
  inconclusive: { label: '联合判定 · 证据不足，通路待替代', cls: 'v-unknown', icon: CircleHelp },
};

export function DiagnosisPanel({ result }: { result: SimResult }) {
  const d = result.diagnosis;
  const meta = VERDICT_META[d.verdict];
  const VIcon = meta.icon;
  const M = result.balance.releasedKg;
  const aWin = result.metrics.A.cumWindowKg;
  const bWin = result.metrics.B.cumWindowKg;

  return (
    <section className="panel diagnosis-panel">
      <header className="panel-head">
        <div><Scale size={17} /><h2>多准则联合判别</h2></div>
        <span className="instrument">首峰 · 尾部 · 累计 · 压力 同时闭合</span>
      </header>
      <div className="panel-body">
        <div className={`verdict-banner ${meta.cls}`}>
          <VIcon size={22} />
          <div>
            <strong className="verdict-label">{meta.label}</strong>
            <p>{d.verdictText}</p>
          </div>
          <div className="confidence">
            <span>置信度</span>
            <strong>{Math.round(d.confidence * 100)}%</strong>
            <meter min={0} max={100} value={Math.round(d.confidence * 100)} />
          </div>
        </div>

        <div className="criteria-grid">
          {/* 准则 1：首峰时差 */}
          <article className="criterion">
            <h4><Timer size={14} /> ① 首峰时差</h4>
            <dl>
              <dt>浅口 A 首峰</dt>
              <dd className="ro-a">{result.metrics.A.firstPeak ? `T+${Math.round(result.metrics.A.firstPeak.t)} · ${result.metrics.A.firstPeak.c.toFixed(2)} mg/L` : '未检出'}</dd>
              <dt>深口 B 首峰</dt>
              <dd className="ro-b">{result.metrics.B.firstPeak ? `T+${Math.round(result.metrics.B.firstPeak.t)} · ${result.metrics.B.firstPeak.c.toFixed(2)} mg/L` : '未检出'}</dd>
              <dt>首峰时差 Δt(B−A)</dt>
              <dd>{d.firstLagMin === null ? '—' : `${d.firstLagMin > 0 ? '+' : ''}${d.firstLagMin.toFixed(1)} min`}</dd>
            </dl>
            <p className={`crit-note ${d.firstLagAmbiguous ? 'warn' : 'ok'}`}>
              {d.firstLagAmbiguous
                ? '两类通路首峰时刻可重合（≤8 min），单凭首峰时差不能区分。'
                : '首峰时差具有区分度，但仍需其余准则交叉验证。'}
            </p>
          </article>

          {/* 准则 2：尾部重访 */}
          <article className="criterion">
            <h4><GitBranch size={14} /> ② 尾部重访</h4>
            {d.tailPeaks.length > 0 ? (
              <ul className="tail-list">
                {d.tailPeaks.map((p, i) => (
                  <li key={i}>
                    <span className={p.port === 'A' ? 'ro-a' : 'ro-b'}>口 {p.port}</span>
                    <strong>T+{Math.round(p.t)} min</strong>
                    <em>{p.c.toFixed(2)} mg/L · 为首峰 {(p.ratio * 100).toFixed(0)}%</em>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="crit-empty">窗口内未检出尾部再峰。</p>
            )}
            <p className={`crit-note ${d.tailDetected ? 'ok' : 'warn'}`}>
              {d.tailDetected
                ? '晚期重访对应穿海床后的延迟支路/回路，K1 单通过短路无法产生。'
                : '若怀疑深部支路，请把窗口止延至 T+180 min 以后，并确保深口贴近出露层。'}
            </p>
          </article>

          {/* 准则 3：两个点的累计回收 */}
          <article className="criterion">
            <h4><Waves size={14} /> ③ 双点累计回收</h4>
            <div className="cum-bars">
              <CumBar label={`A 浅口 ${result.config.depthA}m`} kg={aWin} total={M} color="#7cf3d3" note={`窗内 ${formatKg(aWin)} · 全程 ${formatKg(result.metrics.A.cumTotalKg)}`} />
              <CumBar label={`B 深口 ${result.config.depthB}m`} kg={bWin} total={M} color="#ffb86b" note={`窗内 ${formatKg(bWin)} · 全程 ${formatKg(result.metrics.B.cumTotalKg)}`} />
            </div>
            <p className="crit-note">
              全程累计比 B/A = <strong>{Number.isFinite(d.depthRatioBOverA) ? d.depthRatioBOverA.toFixed(2) : '—'}</strong>；
              深度分异方向须与两条出露羽流（浅 15 m / 深 57 m）一致。
            </p>
          </article>

          {/* 准则 4：压力差方向 */}
          <article className={`criterion ${d.pressureConsistentWithDeep ? 'press-ok' : 'press-warn'}`}>
            <h4><Scale size={14} /> ④ 海床压力差方向</h4>
            <div className="pressure-read">
              <span className="pressure-arrow">{d.pressureDirection === 'west-to-east' ? 'P₁ 西 → P₂ 东 ➜' : 'P₂ 东 → P₁ 西 ➜'}</span>
              <strong>{d.pressureHeadCm > 0 ? '+' : ''}{d.pressureHeadCm} cm 水头</strong>
              <small>ΔP = {d.pressureKPa > 0 ? '+' : ''}{d.pressureKPa.toFixed(2)} kPa（P₁−P₂）</small>
            </div>
            <p className={`crit-note ${d.pressureConsistentWithDeep ? 'ok' : 'warn'}`}>
              {d.pressureConsistentWithDeep
                ? '方向与 K2 西洼入渗→东缝穿床出露一致，为深层通路提供驱动力证据。'
                : '当前梯度反向，K2 正向穿床驱动不成立；该轮正是留出检验条件。'}
            </p>
          </article>
        </div>

        {/* 候选通路评估与排除 */}
        <h3 className="section-title"><ChevronRight size={15} /> 候选通路拟合与排除（窗内峰值对齐 + 总量校核）</h3>
        <div className="candidate-list">
          {d.candidates.map((c) => (
            <article key={c.id} className={`candidate cand-${c.verdict}`}>
              <header>
                <div>
                  <strong>{c.name}</strong>
                  <span className="cand-meta">NRMSE {(c.nrms * 100).toFixed(1)}% · 拟合入廊 {c.fittedRoutedKg.map((k) => `${k.toFixed(2)} kg`).join(' / ')}</span>
                </div>
                <span className={`badge badge-${c.verdict}`}>
                  {c.verdict === 'supported' ? <CheckCircle2 size={13} /> : c.verdict === 'excluded' ? <AlertTriangle size={13} /> : <CircleHelp size={13} />}
                  {c.verdict === 'supported' ? '证据支持' : c.verdict === 'excluded' ? '排除' : '不确定'}
                </span>
              </header>
              <ul className="reason-list">
                {c.reasons.map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            </article>
          ))}
        </div>

        {/* 地形标注摘要 */}
        <h3 className="section-title"><ChevronRight size={15} /> 地形标注（与海图图层一致）</h3>
        <div className="zone-chips">
          {d.zoneEvidence.map((z) => (
            <span key={z.id} className={`zone-chip zc-${z.level}`} title={z.reasons.join('；')}>
              <i />{z.id === 'W_SHORT' ? '浅砂短路入渗窗' : '西洼深层入渗带'} · {z.level === 'confirmed' ? '证据支持' : z.level === 'supported' ? '部分支持' : '仍可替代'}
            </span>
          ))}
          {d.alternatives.map((a) => (
            <span key={a.id} className="zone-chip zc-alternative" title={a.note}><i />{a.name} · 仍可替代</span>
          ))}
        </div>
      </div>
    </section>
  );
}

function CumBar({ label, kg, total, color, note }: { label: string; kg: number; total: number; color: string; note: string }) {
  const pct = Math.min(100, (kg / total) * 100);
  return (
    <div className="cum-bar-row">
      <div className="cum-bar-head"><span>{label}</span><strong style={{ color }}>{note}</strong></div>
      <div className="cum-track"><div className="cum-fill" style={{ width: `${pct}%`, background: color }} /></div>
    </div>
  );
}
