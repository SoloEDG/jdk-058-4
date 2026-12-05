import {
  CheckCircle2, ClipboardList, Download, FileJson, FlaskConical,
  History, RotateCcw, Crosshair, XCircle,
} from 'lucide-react';
import type { ActivityEntry } from '../../../app/useTracerLab';
import type { HoldoutResult, RunRecord } from '../model/records';

const KIND_LABEL: Record<RunRecord['kind'], string> = {
  baseline: '正向基线',
  holdout: '反向留出',
  explore: '探索',
};

export function RecordsPanel({
  records, holdout, activity, onLoad, onExportAll, onExportOne, onReset,
}: {
  records: RunRecord[];
  holdout: HoldoutResult | null;
  activity: ActivityEntry[];
  onLoad: (r: RunRecord) => void;
  onExportAll: () => void;
  onExportOne: (r: RunRecord) => void;
  onReset: () => void;
}) {
  return (
    <section className="panel records-panel">
      <header className="panel-head">
        <div><ClipboardList size={17} /><h2>任务记录 · 释放与采样时段可回溯</h2></div>
        <div className="records-actions">
          <button type="button" className="icon" onClick={onExportAll} title="导出全部轮次与时间序列 JSON" aria-label="导出全部任务记录">
            <FileJson size={16} /><span>导出全部 JSON</span>
          </button>
          <button type="button" className="icon danger-icon" onClick={onReset} title="开始新任务（清空记录）" aria-label="开始新任务">
            <RotateCcw size={16} />
          </button>
        </div>
      </header>
      <div className="panel-body records-body">
        {holdout ? <HoldoutCard holdout={holdout} /> : (
          <div className="holdout-empty">
            <History size={18} />
            <p><strong>留出检验尚未配对。</strong>先在左侧配置面板执行 <b>R01 正向压力基线</b>（推荐配置可直接投放），再点击「一键生成反向压力留出轮」，系统将用反向压力条件独立检验首轮诊断。</p>
          </div>
        )}

        <div className="run-list">
          {records.length === 0 && (
            <div className="run-empty"><FlaskConical size={20} /><span>尚无执行记录。配置好释放点、两个深度与窗口后，点击「投放示踪盐 · 记录」。</span></div>
          )}
          {[...records].reverse().map((r) => (
            <article key={r.id} className={`run-card run-kind-${r.kind}`}>
              <header className="run-head">
                <span className="run-id">{r.id}</span>
                <span className={`kind-tag kind-${r.kind}`}>{KIND_LABEL[r.kind]}</span>
                <span className="run-cond">{r.trace.pressure.title}</span>
                <time>{new Date(r.createdAt).toLocaleString('zh-CN', { hour12: false })}</time>
              </header>
              <div className="run-trace">
                <p><b>释放时段</b> {r.trace.releaseId} · {r.trace.releasePeriodLabel} · 坐标 E {Math.round(r.trace.releasePoint.x)} / N {Math.round(560 - r.trace.releasePoint.y)} · {r.trace.massKg.toFixed(1)} kg</p>
                <p><b>采样时段</b> {r.trace.sampling[0].periodLabel}（双口同步）｜ A 浅口 {r.trace.sampling[0].depthM} m ｜ B 深口 {r.trace.sampling[1].depthM} m</p>
              </div>
              <div className="run-metrics">
                <Chip label="A 首峰" value={r.result.metrics.A.firstPeak ? `T+${Math.round(r.result.metrics.A.firstPeak.t)} · ${r.result.metrics.A.firstPeak.c.toFixed(2)}` : '—'} tone="a" />
                <Chip label="B 首峰" value={r.result.metrics.B.firstPeak ? `T+${Math.round(r.result.metrics.B.firstPeak.t)} · ${r.result.metrics.B.firstPeak.c.toFixed(2)}` : '—'} tone="b" />
                <Chip label="尾部重访" value={`${r.result.diagnosis.tailPeaks.filter((p) => p.port === 'B').length} 次`} tone={r.result.diagnosis.tailDetected ? 'warn' : 'muted'} />
                <Chip label="A 累计(窗/全)" value={`${r.result.metrics.A.cumWindowKg.toFixed(2)} / ${r.result.metrics.A.cumTotalKg.toFixed(2)} kg`} tone="a" />
                <Chip label="B 累计(窗/全)" value={`${r.result.metrics.B.cumWindowKg.toFixed(2)} / ${r.result.metrics.B.cumTotalKg.toFixed(2)} kg`} tone="b" />
                <Chip label="出海域" value={`${r.result.balance.outSeaKg.toFixed(2)} kg`} tone="out" />
                <Chip label="判定" value={verdictShort(r.result.diagnosis.verdict)} tone="verdict" />
              </div>
              <footer className="run-actions">
                <button type="button" className="mini-action" onClick={() => onLoad(r)}><Crosshair size={13} /> 调回该轮配置与时段</button>
                <button type="button" className="mini-action" onClick={() => onExportOne(r)}><Download size={13} /> 导出该轮 JSON</button>
              </footer>
            </article>
          ))}
        </div>

        <div className="activity-block">
          <h3><History size={15} /> 任务流水（操作 → 对应轮次/时段）</h3>
          <ol className="event-list">
            {activity.map((e) => (
              <li key={e.id}>
                <time>{e.at}</time>
                <span>{e.text}</span>
                {e.runId && <span className="event-runid">{e.runId}</span>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function verdictShort(v: RunRecord['result']['diagnosis']['verdict']) {
  return v === 'dual' ? '双通路并存' : v === 'short-dominant' ? '短路主导' : v === 'deep-dominant' ? '穿床主导' : '证据不足';
}

function Chip({ label, value, tone }: { label: string; value: string; tone: 'a' | 'b' | 'warn' | 'muted' | 'out' | 'verdict' }) {
  return (
    <span className={`chip chip-${tone}`}>
      <em>{label}</em><strong>{value}</strong>
    </span>
  );
}

function HoldoutCard({ holdout }: { holdout: HoldoutResult }) {
  return (
    <div className={`holdout-card ${holdout.passed ? 'pass' : 'fail'}`}>
      <header>
        {holdout.passed ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
        <div>
          <h3>反向压力留出检验 · {holdout.baselineId} → {holdout.holdoutId}</h3>
          <p>{holdout.summary}</p>
        </div>
        <span className="holdout-score">{holdout.passedCount}/{holdout.total}</span>
      </header>
      <ul className="holdout-checks">
        {holdout.checks.map((c) => (
          <li key={c.id} className={c.pass ? 'check-pass' : 'check-fail'}>
            {c.pass ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
            <div>
              <strong>{c.label}{c.critical ? <em className="critical-tag">关键</em> : null}</strong>
              <p><b>预测：</b>{c.predicted}</p>
              <p><b>观测：</b>{c.observed}</p>
              <small>{c.detail}</small>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
