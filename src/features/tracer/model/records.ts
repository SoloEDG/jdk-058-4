import {
  HORIZON,
  simulate,
  type ExperimentConfig,
  type SimResult,
  type ZoneLevel,
} from './engine';
import { PRESSURE_CONDITIONS, type Point, type PressureCondition } from './terrain';

/* ============================== 任务记录（可回溯到释放/采样时段） ============================== */

export type PortTrace = {
  portId: 'A' | 'B';
  name: string;
  depthM: number;
  tStart: number;
  tEnd: number;
  periodLabel: string;
};

export type RunTrace = {
  releaseId: string;
  releasePoint: Point;
  massKg: number;
  releaseStart: number;
  releaseEnd: number;
  releasePeriodLabel: string;
  sampling: [PortTrace, PortTrace];
  pressure: {
    condition: PressureCondition;
    title: string;
    headCm: number;
    kPa: number;
    direction: 'west-to-east' | 'east-to-west';
  };
  horizonMin: number;
};

export type RunKind = 'baseline' | 'holdout' | 'explore';

export type RunRecord = {
  seq: number;
  id: string; // R01
  kind: RunKind;
  createdAt: string; // ISO 时间戳
  config: ExperimentConfig;
  result: SimResult;
  trace: RunTrace;
};

export function periodLabel(t0: number, t1: number): string {
  return `T+${String(Math.round(t0)).padStart(3, '0')}–T+${String(Math.round(t1)).padStart(3, '0')} min`;
}

export function createTrace(id: string, cfg: ExperimentConfig): RunTrace {
  const pc = PRESSURE_CONDITIONS[cfg.condition];
  return {
    releaseId: `REL-${id}`,
    releasePoint: { ...cfg.release },
    massKg: cfg.massKg,
    releaseStart: cfg.releaseStart,
    releaseEnd: cfg.releaseEnd,
    releasePeriodLabel: periodLabel(cfg.releaseStart, cfg.releaseEnd),
    sampling: [
      {
        portId: 'A', name: '浅层取水口 A', depthM: cfg.depthA,
        tStart: cfg.winStart, tEnd: cfg.winEnd,
        periodLabel: periodLabel(cfg.winStart, cfg.winEnd),
      },
      {
        portId: 'B', name: '深层取水口 B', depthM: cfg.depthB,
        tStart: cfg.winStart, tEnd: cfg.winEnd,
        periodLabel: periodLabel(cfg.winStart, cfg.winEnd),
      },
    ],
    pressure: {
      condition: cfg.condition,
      title: pc.title,
      headCm: pc.dHeadCm,
      kPa: pc.dPressureKPa,
      direction: pc.dHeadCm >= 0 ? 'west-to-east' : 'east-to-west',
    },
    horizonMin: HORIZON,
  };
}

export function createRunRecord(seq: number, cfg: ExperimentConfig, kind: RunKind): RunRecord {
  const id = `R${String(seq).padStart(2, '0')}`;
  return {
    seq, id, kind,
    createdAt: new Date().toISOString(),
    config: structuredClone(cfg),
    result: simulate(cfg),
    trace: createTrace(id, cfg),
  };
}

/* ============================== 反向压力留出检验 ============================== */

export type HoldoutCheck = {
  id: string;
  label: string;
  predicted: string;
  observed: string;
  pass: boolean;
  detail: string;
  critical: boolean;
};

export type HoldoutResult = {
  baselineId: string;
  holdoutId: string;
  checks: HoldoutCheck[];
  passed: boolean;
  passedCount: number;
  total: number;
  summary: string;
};

const peakC = (r: RunRecord, port: 'A' | 'B') => r.result.metrics[port].firstPeak?.c ?? 0;
const peakT = (r: RunRecord, port: 'A' | 'B') => r.result.metrics[port].firstPeak?.t ?? null;

export function evaluateHoldout(records: RunRecord[]): HoldoutResult | null {
  const baseline = [...records].reverse().find((r) => r.config.condition === 'forward');
  const holdout = [...records].reverse().find((r) => r.config.condition === 'reversed');
  if (!baseline || !holdout) return null;

  const checks: HoldoutCheck[] = [];

  // 1. 压力条件确实反向
  const bHead = baseline.trace.pressure.headCm;
  const hHead = holdout.trace.pressure.headCm;
  checks.push({
    id: 'pressure', label: '海床压力差方向反转', critical: true,
    predicted: `基线 ΔH=${bHead > 0 ? '+' : ''}${bHead} cm（西→东）；留出轮应反转`,
    observed: `留出轮 ΔH=${hHead > 0 ? '+' : ''}${hHead} cm（${hHead < 0 ? '东→西' : '西→东'}）`,
    pass: bHead > 0 && hHead < 0,
    detail: '两轮压力测点 P1/P2 读数方向相反，满足留出条件。',
  });

  // 2. 深口 B 首峰衰减
  const bB = peakC(baseline, 'B');
  const hB = peakC(holdout, 'B');
  const bBT = peakT(baseline, 'B');
  const hBT = peakT(holdout, 'B');
  const ratioB = bB > 1e-9 ? hB / bB : 1;
  checks.push({
    id: 'deep-peak', label: '深口 B 首峰对反向压力的响应', critical: true,
    predicted: '若 B 信号来自压力驱动的 K2 穿床通道，反向后首峰应衰减 ≥ 50%',
    observed: `基线 B 首峰 ${bB.toFixed(2)} mg/L @ T+${bBT?.toFixed(0) ?? '—'}；留出 ${hB.toFixed(2)} mg/L @ T+${hBT?.toFixed(0) ?? '—'}；比值 ${(ratioB * 100).toFixed(0)}%`,
    pass: ratioB <= 0.55,
    detail: ratioB <= 0.55 ? '深口主信号随压力反向显著塌缩，支持 K2 压力驱动解释。' : '深口首峰未按预测衰减，K2 压力驱动诊断需修正。',
  });

  // 3. 尾部重访消失/减弱
  const baseTail = baseline.result.diagnosis.tailPeaks.filter((p) => p.port === 'B');
  const holdTail = holdout.result.diagnosis.tailPeaks.filter((p) => p.port === 'B');
  const baseTailMax = baseTail.reduce((m, p) => Math.max(m, p.ratio), 0);
  const holdTailMax = holdTail.reduce((m, p) => Math.max(m, p.ratio), 0);
  const tailPass = baseTail.length > 0 ? holdTail.length === 0 || holdTailMax <= baseTailMax * 0.5 : true;
  checks.push({
    id: 'tail', label: '尾部重访的留出复现', critical: true,
    predicted: baseTail.length > 0
      ? 'K2-β 延迟支路属穿床系统，反向压力后尾部重访应消失或减半'
      : '基线轮未检出尾部重访，本项无判别力',
    observed: `基线 B 尾部重访 ${baseTail.length} 次（相对首峰最高 ${(baseTailMax * 100).toFixed(0)}%）；留出 ${holdTail.length} 次（最高 ${(holdTailMax * 100).toFixed(0)}%）`,
    pass: tailPass,
    detail: tailPass ? '尾部重访对压力反向敏感，与深部支路同源。' : '尾部重访在反向轮仍存在，可能来自与压力梯度无关的再循环。',
  });

  // 4. 浅口 A 稳定（K1 局部驱动）
  const bA = peakC(baseline, 'A');
  const hA = peakC(holdout, 'A');
  const ratioA = bA > 1e-9 ? hA / bA : 1;
  checks.push({
    id: 'short-stable', label: '浅口 A 短路信号的稳定性', critical: true,
    predicted: 'K1 近场短路主要受潮汐/局部密度驱动，反向压力下 A 首峰应保持在 ±30% 内',
    observed: `基线 A 首峰 ${bA.toFixed(2)} mg/L；留出 ${hA.toFixed(2)} mg/L；比值 ${(ratioA * 100).toFixed(0)}%`,
    pass: ratioA >= 0.7 && ratioA <= 1.35,
    detail: '浅部短路组分在两轮间稳定，说明它不依赖区域压力梯度。',
  });

  // 5. 两轮质量收支闭合
  const closureOk = baseline.result.balance.closurePct < 0.5 && holdout.result.balance.closurePct < 0.5;
  checks.push({
    id: 'balance', label: '两轮质量收支闭合（含流出海域）', critical: true,
    predicted: '投放盐 = A 回收 + B 回收 + 流出边界 + 海床滞留，闭合误差 < 0.5%',
    observed: `基线闭合误差 ${baseline.result.balance.closurePct.toFixed(3)}%；留出 ${holdout.result.balance.closurePct.toFixed(3)}%`,
    pass: closureOk,
    detail: closureOk ? '已流出海域的盐已计入收支，峰值对齐但总量不足的候选无法藏匿质量缺口。' : '质量收支未闭合，需检查积分窗口。',
  });

  // 6. 联合拟合的 K2 入廊质量塌缩（佐证）
  const aDBase = baseline.result.diagnosis.candidates[2]?.fittedRoutedKg[1] ?? 0;
  const aDHold = holdout.result.diagnosis.candidates[2]?.fittedRoutedKg[1] ?? 0;
  const ratioFitD = aDBase > 1e-9 ? aDHold / aDBase : 1;
  checks.push({
    id: 'fit-deep', label: '双通路拟合中 K2 质量权重', critical: false,
    predicted: 'C3 联合拟合的 K2 入廊质量在留出轮应下降 ≥ 50%',
    observed: `基线 K2≈${aDBase.toFixed(2)} kg；留出 K2≈${aDHold.toFixed(2)} kg；比值 ${(ratioFitD * 100).toFixed(0)}%`,
    pass: ratioFitD <= 0.5,
    detail: '反演权重独立印证深通道在反向条件下被关闭。',
  });

  const criticalChecks = checks.filter((c) => c.critical);
  const passed = criticalChecks.every((c) => c.pass);
  const passedCount = checks.filter((c) => c.pass).length;
  const summary = passed
    ? `留出检验通过（${passedCount}/${checks.length} 项）：首轮“双通路并存、K2 由西高东低压力差驱动”的诊断，在反向压力轮中被独立复现——深口峰与尾部重访如期塌缩，浅口短路信号保持稳定，质量收支两轮闭合。`
    : `留出检验未完全通过（${passedCount}/${checks.length} 项）：反向压力轮与首轮诊断的预测存在矛盾项，相关通路应保留为可替代解释并补充采样。`;

  return {
    baselineId: baseline.id, holdoutId: holdout.id, checks,
    passed, passedCount, total: checks.length, summary,
  };
}

/* ============================== 地形图综合证据叠加 ============================== */

export type MapOverlay = {
  zones: Record<string, ZoneLevel>;
  corridors: Record<string, ZoneLevel>;
  headline: string;
  holdoutPassed: boolean | null;
  hasRounds: boolean;
};

const levelRank: Record<ZoneLevel, number> = { excluded: 0, alternative: 1, supported: 2, confirmed: 3 };
function maxLevel(a: ZoneLevel, b: ZoneLevel): ZoneLevel {
  return levelRank[a] >= levelRank[b] ? a : b;
}

/** 由已完成轮次 + 留出结论合成地图证据层；无记录时退回当前预案诊断 */
export function buildMapOverlay(records: RunRecord[], holdout: HoldoutResult | null, fallback: SimResult['diagnosis']): MapOverlay {
  if (records.length === 0) {
    const z = Object.fromEntries(fallback.zoneEvidence.map((e) => [e.id, e.level])) as Record<string, ZoneLevel>;
    return {
      zones: { W_SHORT: z.W_SHORT ?? 'alternative', W_DEEP: z.W_DEEP ?? 'alternative', D_SEEP: 'supported' },
      corridors: {
        K1: z.W_SHORT ?? 'alternative',
        K2: z.W_DEEP ?? 'alternative',
        K2B: fallback.tailDetected ? 'supported' : 'alternative',
        K2B_ALT: 'alternative',
      },
      headline: '预案预览：按当前释放点/深度/窗口推演的证据分级，执行记录后固化',
      holdoutPassed: null,
      hasRounds: false,
    };
  }

  const forward = [...records].reverse().find((r) => r.config.condition === 'forward') ?? records.at(-1)!;
  const reversed = [...records].reverse().find((r) => r.config.condition === 'reversed');

  const zoneLevel = (id: string): ZoneLevel => {
    let level: ZoneLevel = 'excluded';
    for (const r of records) {
      const ev = r.result.diagnosis.zoneEvidence.find((e) => e.id === id);
      if (ev) level = maxLevel(level, ev.level);
    }
    return level;
  };

  let wShort = zoneLevel('W_SHORT');
  let wDeep = zoneLevel('W_DEEP');
  let k1: ZoneLevel = wShort;
  let k2: ZoneLevel = wDeep;
  let k2b: ZoneLevel = forward.result.diagnosis.tailDetected ? 'supported' : 'alternative';
  const k2bAlt: ZoneLevel = 'alternative';

  let headline: string;
  if (holdout) {
    if (holdout.passed) {
      if (wDeep !== 'excluded') wDeep = maxLevel(wDeep, 'confirmed');
      k2 = 'confirmed';
      if (wShort === 'alternative') wShort = 'supported';
      k1 = maxLevel(k1, 'confirmed');
      headline = `综合 ${holdout.baselineId} 正向基线与 ${holdout.holdoutId} 反向留出（${holdout.passedCount}/${holdout.total} 项通过）：两个入渗区均有证据支持；K2-β 延迟支路走向仍为替代通路`;
    } else {
      wDeep = maxLevel(wDeep, 'alternative');
      k2 = 'alternative';
      headline = `反向留出 ${holdout.holdoutId} 与基线 ${holdout.baselineId} 不一致：深层入渗区降级为待证，K2 主通道保留为可替代通路`;
    }
  } else if (reversed) {
    headline = `已记录反向压力轮 ${reversed.id}，但尚缺正向基线轮配对；地图按现有记录分级`;
  } else {
    headline = `已记录基线轮 ${forward.id}：地图标出本轮证据支持的入渗区；运行反向压力轮可做留出检验`;
  }

  return {
    zones: { W_SHORT: wShort, W_DEEP: wDeep, D_SEEP: 'confirmed' },
    corridors: { K1: k1, K2: k2, K2B: k2b, K2B_ALT: k2bAlt },
    headline,
    holdoutPassed: holdout?.passed ?? null,
    hasRounds: true,
  };
}

/* ============================== 导出文档 ============================== */

export function buildExportDocument(records: RunRecord[], holdout: HoldoutResult | null) {
  return {
    task: '潮痕 · 海床双通路示踪盐判别（TIDE MARK tracer workbench）',
    exportedAt: new Date().toISOString(),
    methodology: {
      tracer: '少量无害 NaCl 示踪盐，质量收支含 A/B 双取水口累计回收、东侧海域边界流出与海床滞留',
      criteria: ['首峰时差', '尾部重访', '双深度累计回收量', '海床压力差方向'],
      exclusionRule: '窗内首峰可对齐但峰值匹配后累计质量不足 75% 的候选通路予以排除',
      holdout: '另一轮反向压力条件作为留出检验，不参与首轮拟合',
    },
    massBalanceRule: '投放质量 M = A 口全程回收 + B 口全程回收 + 流出海域 + 海床残留（闭合误差 <0.5%）',
    holdout,
    records: records.map((r) => ({
      id: r.id, kind: r.kind, createdAt: r.createdAt,
      trace: r.trace,
      config: r.config,
      massBalance: r.result.balance,
      metrics: {
        A: {
          firstPeak: r.result.metrics.A.firstPeak,
          revisits: r.result.metrics.A.revisits,
          peakInWindow: r.result.metrics.A.peakInWindow,
          cumWindowKg: r.result.metrics.A.cumWindowKg,
          cumTotalKg: r.result.metrics.A.cumTotalKg,
        },
        B: {
          firstPeak: r.result.metrics.B.firstPeak,
          revisits: r.result.metrics.B.revisits,
          peakInWindow: r.result.metrics.B.peakInWindow,
          cumWindowKg: r.result.metrics.B.cumWindowKg,
          cumTotalKg: r.result.metrics.B.cumTotalKg,
        },
      },
      diagnosis: r.result.diagnosis,
      timeSeries: { t: r.result.t, cA_mgL: r.result.cA, cB_mgL: r.result.cB, outFlux_kgPerMin: r.result.outFlux },
    })),
  };
}
