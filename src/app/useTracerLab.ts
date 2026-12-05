import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_CONFIG, HORIZON, simulate, validateConfig,
  type ExperimentConfig,
} from '../features/tracer/model/engine';
import {
  createRunRecord, evaluateHoldout, buildMapOverlay,
  type RunRecord, type HoldoutResult,
} from '../features/tracer/model/records';
import type { Point } from '../features/tracer/model/terrain';
import { clamp } from '../shared/geometry';

export type ActivityEntry = { id: number; at: string; text: string; runId?: string };

function wallTime() {
  return new Date().toLocaleTimeString('zh-CN', { hour12: false });
}

export function useTracerLab() {
  const [draft, setDraft] = useState<ExperimentConfig>(DEFAULT_CONFIG);
  const [records, setRecords] = useState<RunRecord[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([
    { id: 0, at: wallTime(), text: '工作台就绪：在海图上选定投放点，设置两个采样深度与窗口后执行首轮投放。' },
  ]);
  const [playT, setPlayT] = useState(DEFAULT_CONFIG.winStart);
  const [playing, setPlaying] = useState(false);
  const activityId = useRef(1);

  const preview = useMemo(() => simulate(draft), [draft]);
  const configErrors = useMemo(() => validateConfig(draft), [draft]);
  const holdout: HoldoutResult | null = useMemo(() => evaluateHoldout(records), [records]);
  const overlay = useMemo(
    () => buildMapOverlay(records, holdout, preview.diagnosis),
    [records, holdout, preview.diagnosis],
  );

  // 回放时钟
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setPlayT((t) => {
        const nt = t + 3.0;
        if (nt >= HORIZON) {
          setPlaying(false);
          return HORIZON;
        }
        return nt;
      });
    }, 110);
    return () => window.clearInterval(timer);
  }, [playing]);

  const log = useCallback((text: string, runId?: string) => {
    setActivity((list) => [{ id: activityId.current++, at: wallTime(), text, runId }, ...list].slice(0, 60));
  }, []);

  const patchDraft = useCallback((patch: Partial<ExperimentConfig>) => {
    setDraft((d) => ({ ...d, ...patch }));
  }, []);

  const setRelease = useCallback((p: Point) => {
    setDraft((d) => ({
      ...d,
      release: { x: clamp(Math.round(p.x), 12, 948), y: clamp(Math.round(p.y), 12, 548) },
    }));
  }, []);

  const seek = useCallback((t: number) => setPlayT(clamp(t, 0, HORIZON)), []);
  const togglePlay = useCallback(() => {
    setPlayT((t) => (t >= HORIZON ? 0 : t));
    setPlaying((p) => !p);
  }, []);
  const resetPlay = useCallback(() => { setPlaying(false); setPlayT(draft.winStart); }, [draft.winStart]);

  const commitRun = useCallback((kind?: 'baseline' | 'holdout' | 'explore'): RunRecord | null => {
    if (validateConfig(draft).length > 0) return null;
    const seq = records.length + 1;
    const inferred = kind ?? (draft.condition === 'reversed' ? 'holdout' : 'baseline');
    const rec = createRunRecord(seq, draft, inferred);
    setRecords((rs) => [...rs, rec]);
    setPlayT(draft.winStart);
    const d = rec.result.diagnosis;
    log(
      `记录 ${rec.id}（${draft.condition === 'forward' ? '正向压力基线' : '反向压力'}）：${rec.trace.releasePeriodLabel} 于 (${Math.round(draft.release.x)},${Math.round(draft.release.y)}) 投放 ${draft.massKg.toFixed(1)} kg；A/B 口（${draft.depthA}/${draft.depthB} m）采样 ${rec.trace.sampling[0].periodLabel}。判定：${d.verdict === 'dual' ? '双通路并存' : d.verdict === 'short-dominant' ? '短路主导' : d.verdict === 'deep-dominant' ? '穿床主导' : '证据不足'}，置信度 ${Math.round(d.confidence * 100)}%。`,
      rec.id,
    );
    return rec;
  }, [draft, records.length, log]);

  /** 一键生成并记录反向压力留出轮：沿用最近正向轮的释放点/深度/窗口 */
  const runHoldoutRound = useCallback((): RunRecord | null => {
    const base = [...records].reverse().find((r) => r.config.condition === 'forward');
    const source: ExperimentConfig = base?.config ?? draft;
    const cfg: ExperimentConfig = { ...structuredClone(source), condition: 'reversed' };
    setDraft(cfg);
    setPlayT(cfg.winStart);
    const seq = records.length + 1;
    const rec = createRunRecord(seq, cfg, 'holdout');
    setRecords((rs) => [...rs, rec]);
    log(
      `生成留出轮 ${rec.id}：沿用 ${base?.id ?? '当前预案'} 的释放点、双深度（${cfg.depthA}/${cfg.depthB} m）与窗口 ${cfg.winStart}–${cfg.winEnd}，仅将海床压力差反转为 ${cfg.condition === 'reversed' ? '−22 cm' : ''}（东高西低）。`,
      rec.id,
    );
    return rec;
  }, [records, draft, log]);

  const loadRecord = useCallback((rec: RunRecord) => {
    setDraft(structuredClone(rec.config));
    setPlayT(rec.config.winStart);
    log(`调回 ${rec.id} 的任务配置：释放时段 ${rec.trace.releasePeriodLabel}；采样时段 ${rec.trace.sampling[0].periodLabel}（A ${rec.trace.sampling[0].depthM} m / B ${rec.trace.sampling[1].depthM} m）。`, rec.id);
  }, [log]);

  const resetAll = useCallback(() => {
    if (records.length > 0 && !window.confirm('开始新任务将清空当前所有轮次记录（建议先导出 JSON）。是否继续？')) return;
    setDraft(DEFAULT_CONFIG);
    setRecords([]);
    setActivity([{ id: activityId.current++, at: wallTime(), text: '已开始新任务：配置重置为推荐投放点 R0（262,206）、深度 14/54 m、窗口 T+18–220。' }]);
    setPlayT(DEFAULT_CONFIG.winStart);
    setPlaying(false);
  }, [records.length]);

  return {
    draft, patchDraft, setRelease, preview, configErrors,
    records, holdout, overlay, activity,
    playT, playing, seek, togglePlay, resetPlay,
    commitRun, runHoldoutRound, loadRecord, resetAll, log,
  };
}

export type TracerLab = ReturnType<typeof useTracerLab>;
