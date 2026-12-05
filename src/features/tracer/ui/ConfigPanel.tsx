import { ArrowLeftRight, Crosshair, Droplets, FlaskConical, Gauge, Play } from 'lucide-react';
import { type ExperimentConfig } from '../model/engine';
import { PRESSURE_CONDITIONS, RECOMMENDED_RELEASE, depthAt, INTAKE_STATION } from '../model/terrain';

const HORIZON_MAX = 360;

function SliderRow(props: {
  label: string; value: number; min: number; max: number; step?: number;
  display: string; onChange: (v: number) => void; accent?: string;
}) {
  const { label, value, min, max, step = 1, display, onChange, accent = 'var(--bright)' } = props;
  return (
    <label className="slider-row">
      <span className="slider-label">{label}<strong style={{ color: accent }}>{display}</strong></span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        aria-label={label}
        style={{ accentColor: accent }}
        onChange={(e) => onChange(+e.target.value)}
      />
    </label>
  );
}

const DEPTH_PRESETS: { name: string; a: number; b: number; hint: string }[] = [
  { name: '推荐 14/54', a: 14, b: 54, hint: '分别对准浅层短路羽流与深层出露羽流' },
  { name: '双浅 10/22', a: 10, b: 22, hint: '两个口都在上层，深层信号会漏检' },
  { name: '双深 40/62', a: 40, b: 62, hint: '两口均近底，浅部短路组分被削弱' },
];
const WINDOW_PRESETS: { name: string; s: number; e: number }[] = [
  { name: '首峰窗 15–90', s: 15, e: 90 },
  { name: '全尾窗 10–260', s: 10, e: 260 },
  { name: '全程 0–360', s: 0, e: 360 },
];

export function ConfigPanel({
  draft, errors, recordCount, onChange, onCommit, onHoldout,
}: {
  draft: ExperimentConfig;
  errors: string[];
  recordCount: number;
  onChange: (patch: Partial<ExperimentConfig>) => void;
  onCommit: () => void;
  onHoldout: () => void;
}) {
  const stationDepth = depthAt(INTAKE_STATION);
  const maxD = Math.floor(stationDepth - 3);
  const pc = PRESSURE_CONDITIONS[draft.condition];

  const setDepthA = (v: number) => {
    const next: ExperimentConfig = { ...draft, depthA: v };
    if (next.depthB <= v + 1) next.depthB = Math.min(maxD, v + 2);
    onChange({ depthA: next.depthA, depthB: next.depthB });
  };
  const setDepthB = (v: number) => {
    const next: ExperimentConfig = { ...draft, depthB: v };
    if (next.depthA >= v - 1) next.depthA = Math.max(4, v - 2);
    onChange({ depthA: next.depthA, depthB: next.depthB });
  };
  const setWinS = (v: number) => {
    if (v >= draft.winEnd - 10) onChange({ winStart: v, winEnd: Math.min(HORIZON_MAX, v + 30) });
    else onChange({ winStart: v });
  };
  const setWinE = (v: number) => {
    if (v <= draft.winStart + 10) onChange({ winEnd: v, winStart: Math.max(0, v - 30) });
    else onChange({ winEnd: v });
  };
  const setRelS = (v: number) => {
    if (v >= draft.releaseEnd) onChange({ releaseStart: v, releaseEnd: Math.min(90, v + 5) });
    else onChange({ releaseStart: v });
  };
  const setRelE = (v: number) => {
    if (v <= draft.releaseStart) onChange({ releaseEnd: v, releaseStart: Math.max(0, v - 5) });
    else onChange({ releaseEnd: v });
  };

  return (
    <section className="panel config-panel">
      <header className="panel-head">
        <div><FlaskConical size={17} /><h2>示踪试验设计</h2></div>
        <span className="instrument">第 {recordCount + 1} 轮预案</span>
      </header>
      <div className="panel-body config-body">
        {/* 释放点 */}
        <div className="config-block">
          <h3><Crosshair size={14} /> 释放点 <small>在海图上点击或拖动</small></h3>
          <div className="coord-readout">
            <span>E {Math.round(draft.release.x)}</span><span>N {Math.round(560 - draft.release.y)}</span>
            <button type="button" className="mini-btn" onClick={() => onChange({ release: { ...RECOMMENDED_RELEASE } })}>回到推荐 R0</button>
          </div>
          <SliderRow label="示踪盐投放量" value={draft.massKg} min={0.5} max={5} step={0.1}
            display={`${draft.massKg.toFixed(1)} kg（无害 NaCl）`} onChange={(v) => onChange({ massKg: v })} accent="#ffd9a0" />
          <div className="dual-slider">
            <SliderRow label="投放开始" value={draft.releaseStart} min={0} max={60} display={`T+${draft.releaseStart} min`} onChange={setRelS} accent="#f1c589" />
            <SliderRow label="投放结束" value={draft.releaseEnd} min={5} max={90} display={`T+${draft.releaseEnd} min`} onChange={setRelE} accent="#f1c589" />
          </div>
        </div>

        {/* 两个采样深度 */}
        <div className="config-block">
          <h3><Droplets size={14} /> 双取水口采样深度 <small>取水塔处水深 {stationDepth.toFixed(0)} m</small></h3>
          <SliderRow label="浅取水口 A（距海面）" value={draft.depthA} min={4} max={maxD}
            display={`${draft.depthA} m · 距底 ${(stationDepth - draft.depthA).toFixed(0)} m`}
            onChange={setDepthA} accent="#7cf3d3" />
          <SliderRow label="深取水口 B（距海面）" value={draft.depthB} min={4} max={maxD}
            display={`${draft.depthB} m · 距底 ${(stationDepth - draft.depthB).toFixed(0)} m`}
            onChange={setDepthB} accent="#ffb86b" />
          <div className="preset-row">
            {DEPTH_PRESETS.map((p) => (
              <button key={p.name} type="button" className="preset-btn" title={p.hint}
                onClick={() => onChange({ depthA: p.a, depthB: p.b })}>{p.name}</button>
            ))}
          </div>
        </div>

        {/* 采样窗口 */}
        <div className="config-block">
          <h3><Gauge size={14} /> 采样窗口 <small>双口同步自动取样</small></h3>
          <div className="dual-slider">
            <SliderRow label="窗口起" value={draft.winStart} min={0} max={300} display={`T+${draft.winStart}`} onChange={setWinS} />
            <SliderRow label="窗口止" value={draft.winEnd} min={60} max={HORIZON_MAX} display={`T+${draft.winEnd}`} onChange={setWinE} />
          </div>
          <div className="preset-row">
            {WINDOW_PRESETS.map((p) => (
              <button key={p.name} type="button" className="preset-btn"
                aria-pressed={draft.winStart === p.s && draft.winEnd === p.e}
                onClick={() => onChange({ winStart: p.s, winEnd: p.e })}>{p.name}</button>
            ))}
          </div>
        </div>

        {/* 压力条件 */}
        <div className="config-block">
          <h3><ArrowLeftRight size={14} /> 海床压力条件</h3>
          <div className="segmented pressure-seg">
            <button type="button" aria-pressed={draft.condition === 'forward'}
              className={draft.condition === 'forward' ? 'p-forward' : ''}
              onClick={() => onChange({ condition: 'forward' })}>正向 · 西高东低 +18 cm</button>
            <button type="button" aria-pressed={draft.condition === 'reversed'}
              className={draft.condition === 'reversed' ? 'p-reversed' : ''}
              onClick={() => onChange({ condition: 'reversed' })}>反向 · 东高西低 −22 cm</button>
          </div>
          <p className="condition-hint">{pc.hint}</p>
        </div>

        {errors.length > 0 && (
          <ul className="config-errors">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        )}

        <button type="button" className="action primary commit-btn" onClick={onCommit} disabled={errors.length > 0}>
          <Play size={16} /> 投放示踪盐 · 记录 {`R${String(recordCount + 1).padStart(2, '0')}`}
        </button>
        <button type="button" className="action holdout-btn" onClick={onHoldout}>
          <ArrowLeftRight size={15} /> 一键生成反向压力留出轮
        </button>
        <p className="workflow-hint">建议流程：先用推荐配置执行 R01 正向基线 → 再点上方按钮生成 R02 反向留出 → 在任务记录中查看留出检验。</p>
      </div>
    </section>
  );
}
