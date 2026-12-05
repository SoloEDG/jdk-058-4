import { Anchor, Circle, Droplets, ShieldCheck } from 'lucide-react';
import { useTracerLab } from './useTracerLab';
import {
  TerrainMap,
  BreakthroughChart,
  ConfigPanel,
  DiagnosisPanel,
  MassBalancePanel,
  RecordsPanel,
  buildExportDocument,
  downloadJson,
  timestampSlug,
  type RunRecord,
} from '../features/tracer';

export function Workspace() {
  const lab = useTracerLab();
  const { draft, preview } = lab;

  const exportAll = () => {
    downloadJson(`潮痕-示踪双通路任务记录-${timestampSlug()}.json`, buildExportDocument(lab.records, lab.holdout));
    lab.log(`已导出全部 ${lab.records.length} 轮任务记录（含释放/采样时段、时间序列、质量收支与留出检验）为 JSON。`);
  };
  const exportOne = (r: RunRecord) => {
    downloadJson(`潮痕-${r.id}-示踪记录-${timestampSlug()}.json`, buildExportDocument([r], null));
    lab.log(`已导出 ${r.id} 单轮记录，可回到 ${r.trace.releasePeriodLabel} 与 ${r.trace.sampling[0].periodLabel} 时段。`, r.id);
  };

  return (
    <main className="workspace tracer-workspace">
      <header className="masthead">
        <div className="mast-id">
          <div className="brand-mark"><Droplets size={26} /></div>
          <div>
            <span>TIDE MARK · TRACER PATHWAY LAB</span>
            <h1>潮痕 <small>海床双通路示踪判别 · 双取水口</small></h1>
          </div>
        </div>
        <div className="operation">
          <span className={lab.holdout?.passed ? 'op-pass' : ''}>
            <Circle size={8} fill="currentColor" />
            {lab.records.length === 0
              ? '预案推演中'
              : lab.holdout
                ? lab.holdout.passed ? '留出检验通过' : '留出检验有矛盾'
                : `已记录 ${lab.records.length} 轮 · 待反向留出`}
          </span>
          <strong className="op-clock">T+{Math.round(lab.playT)}<small> min</small></strong>
        </div>
      </header>

      <div className="lab-grid">
        <div className="col-main">
          <TerrainMap
            result={preview}
            overlay={lab.overlay}
            playT={lab.playT}
            onRelease={lab.setRelease}
          />
          <BreakthroughChart
            result={preview}
            playT={lab.playT}
            playing={lab.playing}
            onSeek={lab.seek}
            onTogglePlay={lab.togglePlay}
            onResetPlay={lab.resetPlay}
          />
          <DiagnosisPanel result={preview} />
          <MassBalancePanel result={preview} />
        </div>

        <aside className="col-side">
          <ConfigPanel
            draft={draft}
            errors={lab.configErrors}
            recordCount={lab.records.length}
            onChange={lab.patchDraft}
            onCommit={() => lab.commitRun()}
            onHoldout={() => lab.runHoldoutRound()}
          />
          <div className="method-card panel">
            <header className="panel-head"><div><ShieldCheck size={16} /><h2>判别准则与排除规则</h2></div></header>
            <div className="panel-body method-body">
              <ol>
                <li><b>释放点 / 双深度 / 窗口</b>全部可调；海图点击即改释放点。</li>
                <li>首峰时差可能一致，不作为唯一依据。</li>
                <li>同时校核<b>尾部重访</b>、<b>A/B 累计回收</b>与<b>海床压差方向</b>。</li>
                <li>窗内峰值对齐但累计质量不足 75% 的候选通路<b>排除</b>。</li>
                <li>流出海域的盐计入收支；反向压力轮作为<b>留出检验</b>。</li>
              </ol>
            </div>
          </div>
        </aside>

        <RecordsPanel
          records={lab.records}
          holdout={lab.holdout}
          activity={lab.activity}
          onLoad={lab.loadRecord}
          onExportAll={exportAll}
          onExportOne={exportOne}
          onReset={lab.resetAll}
        />
      </div>

      <footer className="ship">
        <span><Anchor size={15} /> 调查编号 TM-07 · 北沟—东缝海床通路调查</span>
        <span>示踪剂：少量无害 NaCl · 时间单位：任务分钟 · 所有结论由确定性输运模型与证据引擎计算</span>
      </footer>
    </main>
  );
}
