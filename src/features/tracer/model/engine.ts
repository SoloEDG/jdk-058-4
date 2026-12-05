import { clamp } from '../../../shared/geometry';
import {
  CORRIDORS,
  PRESSURE_CONDITIONS,
  depthCapture,
  releaseCoupling,
  type PressureCondition,
  type Point,
} from './terrain';

/* ============================== 试验配置 ============================== */

export const HORIZON = 360; // 任务时间窗总长（分钟）
export const DT = 1; // 离散步长（分钟）
/** 每个取水口泵流量 30 L/s = 1800 L/min，用于把质量通量换算为浓度 */
export const PORT_FLOW_L_PER_MIN = 1800;
/** 投放的无害示踪盐质量（kg，NaCl 级） */
export const DEFAULT_MASS_KG = 2;

export type ExperimentConfig = {
  release: Point;
  massKg: number;
  releaseStart: number; // 投放开始（任务分钟）
  releaseEnd: number; // 投放结束
  depthA: number; // 浅取水口深度（距海面 m）
  depthB: number; // 深取水口深度
  winStart: number; // 采样窗口起
  winEnd: number; // 采样窗口止
  condition: PressureCondition;
};

export const DEFAULT_CONFIG: ExperimentConfig = {
  release: { x: 262, y: 206 },
  massKg: DEFAULT_MASS_KG,
  releaseStart: 8,
  releaseEnd: 13,
  depthA: 14,
  depthB: 54,
  winStart: 18,
  winEnd: 220,
  condition: 'forward',
};

export function validateConfig(cfg: ExperimentConfig): string[] {
  const errors: string[] = [];
  if (cfg.depthA >= cfg.depthB) errors.push('两个采样深度必须满足浅口 A < 深口 B');
  if (cfg.depthA < 4 || cfg.depthB > 68) errors.push('取水深度超出安全范围（4–68 m，取水塔水深约 72 m）');
  if (cfg.winEnd - cfg.winStart < 10) errors.push('采样窗口至少 10 分钟');
  if (cfg.winStart < 0 || cfg.winEnd > HORIZON) errors.push('采样窗口超出 0–360 分钟');
  if (cfg.releaseEnd <= cfg.releaseStart) errors.push('投放时段结束必须晚于开始');
  if (cfg.massKg <= 0) errors.push('示踪盐质量必须为正');
  return errors;
}

/* ============================== 数值核函数 ============================== */

const N = HORIZON + 1;
const T_GRID: number[] = Array.from({ length: N }, (_, i) => i * DT);

/**
 * 以众数 mode（相对投放中点的分钟延迟）和形状 k 构造 Gamma 型偏态脉冲，
 * 并在离散网格上归一化为概率密度（Σ k·DT = 1）。
 */
function gammaPulse(delayMode: number, shape: number, rMid: number): number[] {
  const theta = delayMode / (shape - 1);
  const raw = T_GRID.map((t) => {
    const u = t - rMid;
    if (u <= 0) return 0;
    return (u ** (shape - 1) * Math.exp(-u / theta)) / (gamma(shape) * theta ** shape);
  });
  const sum = raw.reduce((a, b) => a + b, 0) * DT;
  return raw.map((v) => v / sum);
}

/** 混合核：components 的 weight 之和应为 1 */
function mixKernel(components: { delay: number; shape: number; weight: number }[], rMid: number): number[] {
  const out = new Array<number>(N).fill(0);
  for (const comp of components) {
    const k = gammaPulse(comp.delay, comp.shape, rMid);
    for (let i = 0; i < N; i++) out[i] += comp.weight * k[i];
  }
  return out;
}

function gamma(z: number): number {
  // 整数形状用阶乘即可（本模型只用整数 k）
  if (Number.isInteger(z) && z >= 1) {
    let v = 1;
    for (let i = 2; i <= z - 1; i++) v *= i;
    return v;
  }
  // Lanczos 近似（兜底）
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  let x = c[0];
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i - 1);
  const t = z + g - 0.5;
  return Math.sqrt(2 * Math.PI) * t ** (z - 0.5) * Math.exp(-t) * x;
}

/* ============================== 指标类型 ============================== */

export type Peak = { t: number; c: number };
export type PortMetrics = {
  yMax: number;
  firstPeak: Peak | null;
  firstIndex: number;
  revisits: Peak[];
  peakInWindow: number;
  cumWindowKg: number;
  cumTotalKg: number;
};

export type MassBalance = {
  releasedKg: number;
  recoveredAKg: number;
  recoveredBKg: number;
  outSeaKg: number;
  residualKg: number;
  closureErrorKg: number;
  closurePct: number;
};

export type CandidateEval = {
  id: 'C1_SHORT' | 'C2_DEEP' | 'C3_DUAL';
  name: string;
  nrms: number;
  fittedRoutedKg: number[]; // C3: [aS, aD]；单模型: [a]
  windowPredAKg: number;
  windowPredBKg: number;
  verdict: 'supported' | 'excluded' | 'uncertain';
  reasons: string[];
};

export type ZoneLevel = 'confirmed' | 'supported' | 'alternative' | 'excluded';
export type ZoneEvidence = { id: string; level: ZoneLevel; reasons: string[] };

export type Diagnosis = {
  firstLagMin: number | null; // B 首峰 − A 首峰
  firstLagAmbiguous: boolean;
  tailDetected: boolean;
  tailPeaks: { port: 'A' | 'B'; t: number; c: number; ratio: number }[];
  depthRatioBOverA: number;
  pressureHeadCm: number;
  pressureKPa: number;
  pressureDirection: 'west-to-east' | 'east-to-west';
  pressureConsistentWithDeep: boolean;
  candidates: CandidateEval[];
  verdict: 'dual' | 'short-dominant' | 'deep-dominant' | 'inconclusive';
  verdictText: string;
  confidence: number;
  zoneEvidence: ZoneEvidence[];
  alternatives: { id: string; name: string; note: string }[];
};

export type Routing = {
  cShort: number;
  cDeep: number;
  fShort: number;
  fDeep: number;
  fOutAmb: number;
  fRes: number;
  capSA: number;
  capSB: number;
  capDA: number;
  capDB: number;
  shareSA: number;
  shareSB: number;
  shareDA: number;
  shareDB: number;
  bypassS: number;
  bypassD: number;
};

export type SimResult = {
  config: ExperimentConfig;
  t: number[];
  cA: number[];
  cB: number[];
  outFlux: number[]; // kg/min，流出海域边界的质量通量
  balance: MassBalance;
  metrics: { A: PortMetrics; B: PortMetrics };
  diagnosis: Diagnosis;
  routing: Routing;
  kernels: { kS: number[]; kD: number[]; kOut: number[] };
};

/* ============================== 主模拟 ============================== */

/** 每条走廊进入并抵达出露带的最大质量占比（占投放质量） */
const BASE_SHORT = 0.4;
const BASE_DEEP = 0.46;
const RESIDUAL_FRACTION = 0.04; // 海床滞留/不可动部分
/** 单个取水口在羽流中心深度时的最大捕获效率（点式取水，非全水柱采样） */
const PORT_CAPTURE_ETA = 0.6;

const CONV = 1e6 / PORT_FLOW_L_PER_MIN; // kg/min → mg/L

export function simulate(cfg: ExperimentConfig): SimResult {
  const rMid = (cfg.releaseStart + cfg.releaseEnd) / 2;
  const pc = PRESSURE_CONDITIONS[cfg.condition];
  const { cShort, cDeep } = releaseCoupling(cfg.release);

  const fShort = clamp(BASE_SHORT * cShort * pc.driveShort, 0, 0.55);
  const fDeep = clamp(BASE_DEEP * cDeep * pc.driveDeep, 0, 0.6);
  const fRes = RESIDUAL_FRACTION;
  const fOutAmb = Math.max(0, 1 - fShort - fDeep - fRes);

  const k1 = CORRIDORS.find((c) => c.id === 'K1')!;
  const k2 = CORRIDORS.find((c) => c.id === 'K2')!;
  const capSA = depthCapture(cfg.depthA, k1.plumeDepth, k1.plumeSigma);
  const capSB = depthCapture(cfg.depthB, k1.plumeDepth, k1.plumeSigma);
  const capDA = depthCapture(cfg.depthA, k2.plumeDepth, k2.plumeSigma);
  const capDB = depthCapture(cfg.depthB, k2.plumeDepth, k2.plumeSigma);
  // 绝对深度捕获：单口最多捕获 PORT_CAPTURE_ETA；两口合计超 1 时等比压缩，
  // 未被任何取水口捕获的走廊通量作为绕流计入“流出海域”。
  let shareSA = PORT_CAPTURE_ETA * capSA;
  let shareSB = PORT_CAPTURE_ETA * capSB;
  const sumS = shareSA + shareSB;
  if (sumS > 1) { shareSA /= sumS; shareSB /= sumS; }
  let shareDA = PORT_CAPTURE_ETA * capDA;
  let shareDB = PORT_CAPTURE_ETA * capDB;
  const sumD = shareDA + shareDB;
  if (sumD > 1) { shareDA /= sumD; shareDB /= sumD; }
  const bypassS = Math.max(0, 1 - shareSA - shareSB);
  const bypassD = Math.max(0, 1 - shareDA - shareDB);

  // K1：单一sharp首峰 + 极弱弥散尾（不构成可检出重访）
  const kS = mixKernel([
    { delay: 22, shape: 5, weight: 0.94 },
    { delay: 58, shape: 2.6, weight: 0.06 },
  ], rMid);
  // K2：主通道首峰（与 K1 首峰时刻刻意接近）+ 南槽支回路的晚期重访（独立晚峰）
  const kD = mixKernel([
    { delay: 26, shape: 4.6, weight: 0.66 },
    { delay: 140, shape: 16, weight: 0.34 },
  ], rMid);
  // 未入渗示踪盐随环境流移出东侧边界
  const kOut = mixKernel([{ delay: 44, shape: 6, weight: 1 }], rMid);

  const M = cfg.massKg;
  const cA: number[] = new Array(N).fill(0);
  const cB: number[] = new Array(N).fill(0);
  const outFlux: number[] = new Array(N).fill(0);
  for (let i = 0; i < N; i++) {
    const qA = M * (fShort * shareSA * kS[i] + fDeep * shareDA * kD[i]);
    const qB = M * (fShort * shareSB * kS[i] + fDeep * shareDB * kD[i]);
    cA[i] = qA * CONV;
    cB[i] = qB * CONV;
    outFlux[i] = M * (
      fOutAmb * kOut[i]
      + fShort * bypassS * kS[i]
      + fDeep * bypassD * kD[i]
    );
  }

  const metricsA = analyzePort(cA, cfg);
  const metricsB = analyzePort(cB, cfg);

  const recoveredAKg = integrate(cA, 0, N - 1) * PORT_FLOW_L_PER_MIN / 1e6;
  const recoveredBKg = integrate(cB, 0, N - 1) * PORT_FLOW_L_PER_MIN / 1e6;
  const outSeaKg = outFlux.reduce((a, b) => a + b * DT, 0);
  const residualKg = Math.max(0, M - recoveredAKg - recoveredBKg - outSeaKg);
  const closureErrorKg = Math.abs(M - recoveredAKg - recoveredBKg - outSeaKg - residualKg);
  const balance: MassBalance = {
    releasedKg: M,
    recoveredAKg, recoveredBKg, outSeaKg, residualKg,
    closureErrorKg,
    closurePct: M > 0 ? (closureErrorKg / M) * 100 : 0,
  };

  const diagnosis = diagnose({
    cfg, cA, cB, kS, kD, shareSA, shareSB, shareDA, shareDB,
    metricsA, metricsB, balance, condition: cfg.condition,
  });

  return {
    config: cfg, t: T_GRID, cA, cB, outFlux, balance,
    metrics: { A: metricsA, B: metricsB }, diagnosis,
    routing: {
      cShort, cDeep, fShort, fDeep, fOutAmb, fRes: fRes,
      capSA, capSB, capDA, capDB,
      shareSA, shareSB, shareDA, shareDB, bypassS, bypassD,
    },
    kernels: { kS, kD, kOut },
  };
}

/* ============================== 峰值与累计 ============================== */

function integrate(c: number[], i0: number, i1: number): number {
  let s = 0;
  for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) s += c[i] * DT;
  return s; // mg/L·min
}

function findLocalPeaks(c: number[], threshold: number): Peak[] {
  const peaks: Peak[] = [];
  for (let i = 1; i < N - 1; i++) {
    if (c[i] > c[i - 1] && c[i] >= c[i + 1] && c[i] >= threshold) {
      peaks.push({ t: T_GRID[i], c: c[i] });
    }
  }
  return peaks;
}

function analyzePort(c: number[], cfg: ExperimentConfig): PortMetrics {
  const yMax = Math.max(...c);
  const winI0 = Math.round(cfg.winStart);
  const winI1 = Math.round(cfg.winEnd);
  let peakInWindow = 0;
  for (let i = winI0; i <= winI1; i++) peakInWindow = Math.max(peakInWindow, c[i]);

  const allPeaks = findLocalPeaks(c, yMax * 0.04);
  // 首峰：投放结束之后、窗口内最早的显著峰
  const first = allPeaks.find((p) => p.t >= cfg.releaseEnd - 1 && p.t <= cfg.winEnd && p.c >= yMax * 0.12)
    ?? allPeaks.find((p) => p.t <= cfg.winEnd && p.c >= yMax * 0.12)
    ?? null;
  const firstIndex = first ? Math.round(first.t) : -1;

  // 尾部重访：首峰 20 min 之后出现的次峰，且相对首峰与次峰之间的谷值
  // 有明确再抬升（≥35%），幅度不低于首峰 18%、全局最大 10%。
  const revisits: Peak[] = [];
  if (first) {
    for (const p of allPeaks) {
      const idx = Math.round(p.t);
      if (p.t <= first.t + 20 || p.t > cfg.winEnd + 4) continue;
      let trough = c[firstIndex];
      for (let i = firstIndex + 1; i < idx; i++) trough = Math.min(trough, c[i]);
      const rerise = trough > 1e-9 ? p.c / trough : Infinity;
      if (
        p.c >= first.c * 0.18
        && p.c >= yMax * 0.1
        && rerise >= 1.35
        && !revisits.some((r) => Math.abs(r.t - p.t) < 16)
      ) {
        revisits.push(p);
      }
    }
    revisits.sort((a, b) => a.t - b.t);
  }

  const cumWindowKg = integrate(c, winI0, winI1) * PORT_FLOW_L_PER_MIN / 1e6;
  const cumTotalKg = integrate(c, 0, N - 1) * PORT_FLOW_L_PER_MIN / 1e6;
  return { yMax, firstPeak: first, firstIndex, revisits, peakInWindow, cumWindowKg, cumTotalKg };
}

/* ============================== 候选通路反演与联合判别 ============================== */

type DiagnoseInput = {
  cfg: ExperimentConfig;
  cA: number[]; cB: number[];
  kS: number[]; kD: number[];
  shareSA: number; shareSB: number; shareDA: number; shareDB: number;
  metricsA: PortMetrics; metricsB: PortMetrics;
  balance: MassBalance;
  condition: PressureCondition;
};

function diagnose(input: DiagnoseInput): Diagnosis {
  const { cfg, cA, cB, kS, kD, metricsA, metricsB, condition } = input;
  const conv = CONV;
  // 每个通道 1 kg  routed mass 在各口产生的浓度基曲线（mg/L per kg）
  const bSA = kS.map((k) => conv * input.shareSA * k);
  const bSB = kS.map((k) => conv * input.shareSB * k);
  const bDA = kD.map((k) => conv * input.shareDA * k);
  const bDB = kD.map((k) => conv * input.shareDB * k);

  const w0 = Math.round(cfg.winStart);
  const w1 = Math.round(cfg.winEnd);
  const idx: number[] = [];
  for (let i = w0; i <= w1; i++) idx.push(i);

  // 最小二乘标量拟合（非负）：pred = a*b
  function fit1(bA: number[], bB: number[]) {
    let num = 0, den = 0;
    for (const i of idx) {
      num += bA[i] * cA[i] + bB[i] * cB[i];
      den += bA[i] * bA[i] + bB[i] * bB[i];
    }
    return den > 1e-12 ? Math.max(0, num / den) : 0;
  }
  // 双变量非负坐标下降
  function fit2() {
    let aS = fit1(bSA, bSB);
    let aD = fit1(bDA, bDB);
    for (let iter = 0; iter < 40; iter++) {
      let num = 0, den = 0;
      for (const i of idx) {
        const residA = cA[i] - aD * bDA[i];
        const residB = cB[i] - aD * bDB[i];
        num += bSA[i] * residA + bSB[i] * residB;
        den += bSA[i] ** 2 + bSB[i] ** 2;
      }
      aS = den > 1e-12 ? Math.max(0, num / den) : 0;
      num = 0; den = 0;
      for (const i of idx) {
        const residA = cA[i] - aS * bSA[i];
        const residB = cB[i] - aS * bSB[i];
        num += bDA[i] * residA + bDB[i] * residB;
        den += bDA[i] ** 2 + bDB[i] ** 2;
      }
      aD = den > 1e-12 ? Math.max(0, num / den) : 0;
    }
    return [aS, aD] as const;
  }

  const aS1 = fit1(bSA, bSB);
  const aD1 = fit1(bDA, bDB);
  const [aS3, aD3] = fit2();

  const jointScale = Math.max(metricsA.yMax, metricsB.yMax, 1e-9);
  function nrms(predA: number[], predB: number[]) {
    let se = 0, n = 0;
    for (const i of idx) { se += (predA[i] - cA[i]) ** 2 + (predB[i] - cB[i]) ** 2; n += 2; }
    return Math.sqrt(se / n) / jointScale;
  }
  const rmseC1 = nrms(
    bSA.map((b) => aS1 * b), bSB.map((b) => aS1 * b),
  );
  const rmseC2 = nrms(
    bDA.map((b) => aD1 * b), bDB.map((b) => aD1 * b),
  );
  const rmseC3 = nrms(
    bSA.map((b, i) => aS3 * b + aD3 * bDA[i]),
    bSB.map((b, i) => aS3 * b + aD3 * bDB[i]),
  );

  const windowMass = (b: number[], a: number) => integrate(b.map((v) => v * a), w0, w1) * PORT_FLOW_L_PER_MIN / 1e6;

  const pc = PRESSURE_CONDITIONS[condition];
  const pressureDir: Diagnosis['pressureDirection'] = pc.dHeadCm >= 0 ? 'west-to-east' : 'east-to-west';
  const pressureConsistentWithDeep = condition === 'forward';

  // 首峰时差与尾部重访
  const lag = metricsA.firstPeak && metricsB.firstPeak
    ? metricsB.firstPeak.t - metricsA.firstPeak.t : null;
  const firstLagAmbiguous = lag !== null && Math.abs(lag) <= 8;
  const tailPeaks: Diagnosis['tailPeaks'] = [];
  for (const p of metricsB.revisits) {
    tailPeaks.push({ port: 'B', t: p.t, c: p.c, ratio: metricsB.firstPeak ? p.c / metricsB.firstPeak.c : 0 });
  }
  for (const p of metricsA.revisits) {
    tailPeaks.push({ port: 'A', t: p.t, c: p.c, ratio: metricsA.firstPeak ? p.c / metricsA.firstPeak.c : 0 });
  }
  const tailDetected = tailPeaks.some((p) => p.port === 'B');

  const depthRatio = metricsA.cumTotalKg > 1e-6 ? metricsB.cumTotalKg / metricsA.cumTotalKg : Infinity;

  // 各口对两条出露羽流的绝对深度捕获（供深度准则与候选门控）
  const capAshort = depthCapture(cfg.depthA, CORRIDORS[0].plumeDepth, CORRIDORS[0].plumeSigma);
  const capBshort = depthCapture(cfg.depthB, CORRIDORS[0].plumeDepth, CORRIDORS[0].plumeSigma);
  const capAdeep = depthCapture(cfg.depthA, CORRIDORS[1].plumeDepth, CORRIDORS[1].plumeSigma);
  const capBdeep = depthCapture(cfg.depthB, CORRIDORS[1].plumeDepth, CORRIDORS[1].plumeSigma);

  /* ---------- 候选 C1：仅近场短路 ---------- */
  const c1Reasons: string[] = [];
  let c1Verdict: CandidateEval['verdict'] = 'supported';
  // 峰值对齐检验：把 C1 缩放到 B 口实测首峰，看窗内累计质量是否足够
  let c1Deficit = 0;
  if (capBshort < 0.1) {
    c1Verdict = 'excluded';
    c1Reasons.push(`深度不匹配：K1 短路羽流中心约 ${CORRIDORS[0].plumeDepth} m，深口 B 设在 ${cfg.depthB} m，垂向捕获仅 ${(capBshort * 100).toFixed(1)}%，C1 无法承载 B 口信号`);
  }
  if (metricsB.firstPeak) {
    const tb = Math.round(metricsB.firstPeak.t);
    const basisAtB = bSB[tb] ?? 0;
    if (basisAtB > 1e-9) {
      const aPeak = metricsB.firstPeak.c / basisAtB;
      const predWinB = windowMass(bSB, aPeak);
      const obsWinB = metricsB.cumWindowKg;
      c1Deficit = obsWinB > 1e-9 ? 1 - predWinB / obsWinB : 0;
      if (c1Deficit > 0.25) {
        c1Verdict = 'excluded';
        c1Reasons.push(`B 口首峰可对齐（缩放至 ${metricsB.firstPeak.c.toFixed(1)} mg/L），但对齐后窗内累计仅 ${predWinB.toFixed(3)} kg，实测 ${obsWinB.toFixed(3)} kg，总量缺口 ${(c1Deficit * 100).toFixed(0)}%`);
      }
    } else {
      c1Verdict = 'excluded';
      c1Reasons.push(`按当前深口深度 ${cfg.depthB} m，K1 浅层羽流在 B 口的深度捕获近似 0，无法形成 B 口首峰`);
    }
  }
  if (tailDetected) {
    c1Verdict = 'excluded';
    const tp = tailPeaks.find((p) => p.port === 'B')!;
    c1Reasons.push(`K1 为单通过脉冲，无法解释 B 口 T+${Math.round(tp.t)} min 的尾部重访（约为首峰 ${(tp.ratio * 100).toFixed(0)}%）`);
  }
  if (Number.isFinite(depthRatio) && depthRatio > 2.2) {
    c1Reasons.push(`双口累计比 B/A=${depthRatio.toFixed(2)}，而 K1 在当前深度配置下预测以 A 口为主（比值 ${(input.shareSB / Math.max(input.shareSA, 1e-9)).toFixed(2)}），深度分异方向不符`);
    if (c1Verdict !== 'excluded') c1Verdict = 'uncertain';
  }
  if (rmseC1 > 0.3) {
    c1Reasons.push(`全窗联合拟合归一化误差 ${(rmseC1 * 100).toFixed(0)}%，曲线形状不匹配`);
    if (c1Verdict === 'supported') c1Verdict = 'uncertain';
  }
  if (c1Verdict === 'supported') c1Reasons.push('单峰形态与浅口早期信号相容，但不能同时覆盖深口尾部与质量分异');
  const c1: CandidateEval = {
    id: 'C1_SHORT', name: '候选 C1 · 仅近场短路回流', nrms: rmseC1,
    fittedRoutedKg: [aS1],
    windowPredAKg: windowMass(bSA, aS1), windowPredBKg: windowMass(bSB, aS1),
    verdict: c1Verdict, reasons: c1Reasons,
  };

  /* ---------- 候选 C2：仅穿海床深层 ---------- */
  const c2Reasons: string[] = [];
  let c2Verdict: CandidateEval['verdict'] = 'supported';
  let c2Deficit = 0;
  if (capAdeep < 0.1) {
    c2Verdict = 'excluded';
    c2Reasons.push(`深度不匹配：K2 深层出露羽流中心约 ${CORRIDORS[1].plumeDepth} m，浅口 A 设在 ${cfg.depthA} m，垂向捕获仅 ${(capAdeep * 100).toFixed(1)}%，C2 无法解释 A 口早期首峰与累计回收`);
  }
  if (metricsA.firstPeak) {
    const ta = Math.round(metricsA.firstPeak.t);
    const basisAtA = bDA[ta] ?? 0;
    if (basisAtA > 1e-9) {
      const aPeak = metricsA.firstPeak.c / basisAtA;
      const predWinA = windowMass(bDA, aPeak);
      const obsWinA = metricsA.cumWindowKg;
      c2Deficit = obsWinA > 1e-9 ? 1 - predWinA / obsWinA : 0;
      if (c2Deficit > 0.25) {
        c2Verdict = 'excluded';
        c2Reasons.push(`A 口首峰可对齐，但对齐后窗内累计仅 ${predWinA.toFixed(3)} kg，实测 ${obsWinA.toFixed(3)} kg，总量缺口 ${(c2Deficit * 100).toFixed(0)}%`);
      }
    } else {
      c2Verdict = 'excluded';
      c2Reasons.push(`按当前浅口深度 ${cfg.depthA} m，K2 深层出露羽流（中心约 57 m）在 A 口的深度捕获近似 0，无法解释 A 口早期首峰与累计回收`);
    }
  }
  if (condition === 'reversed') {
    c2Verdict = 'excluded';
    c2Reasons.push('反向压力条件下 K2 驱动梯度反向，纯深层通路与实测压力方向矛盾');
  } else if (!pressureConsistentWithDeep) {
    c2Reasons.push('压力差方向与 K2 西→东穿床流向不一致');
    c2Verdict = 'uncertain';
  }
  if (rmseC2 > 0.3) {
    c2Reasons.push(`全窗联合拟合归一化误差 ${(rmseC2 * 100).toFixed(0)}%，缺少浅口早期尖锐组分`);
    if (c2Verdict === 'supported') c2Verdict = 'uncertain';
  }
  if (c2Verdict === 'supported') c2Reasons.push('深层主脉冲与尾部重访相容，但难以单独解释浅口回收量');
  const c2: CandidateEval = {
    id: 'C2_DEEP', name: '候选 C2 · 仅穿海床深层通道', nrms: rmseC2,
    fittedRoutedKg: [aD1],
    windowPredAKg: windowMass(bDA, aD1), windowPredBKg: windowMass(bDB, aD1),
    verdict: c2Verdict, reasons: c2Reasons,
  };

  /* ---------- 候选 C3：双通路并存 ---------- */
  const c3Reasons: string[] = [];
  const shortPortMass = metricsA.cumTotalKg;
  const deepPortMass = metricsB.cumTotalKg;
  const c3Good = rmseC3 < 0.18 && aS3 > 0.05 && aD3 > 0.05;
  if (c3Good) c3Reasons.push(`双通路联合拟合 NRMSE=${(rmseC3 * 100).toFixed(1)}%，拟合入廊质量 K1≈${aS3.toFixed(2)} kg、K2≈${aD3.toFixed(2)} kg`);
  else c3Reasons.push(`联合拟合 NRMSE=${(rmseC3 * 100).toFixed(1)}%（K1 拟合 ${aS3.toFixed(2)} kg / K2 拟合 ${aD3.toFixed(2)} kg），证据不充分`);
  if (firstLagAmbiguous) c3Reasons.push(`两类通路首峰时刻接近（Δ=${lag?.toFixed(1)} min），首峰时差本身不具区分度——符合预期歧义`);
  if (tailDetected) c3Reasons.push(`B 口检出 ${tailPeaks.filter((p) => p.port === 'B').length} 次尾部重访，由 K2-β 延迟支解释`);
  c3Reasons.push(`双口全程累计 A=${shortPortMass.toFixed(3)} kg / B=${deepPortMass.toFixed(3)} kg，深度分异与两条出露羽流一致`);
  c3Reasons.push(`海床压力差 ${pc.dHeadCm > 0 ? '+' : ''}${pc.dHeadCm} cm（${pc.dPressureKPa > 0 ? '+' : ''}${pc.dPressureKPa.toFixed(2)} kPa）方向${pressureDir === 'west-to-east' ? '西→东' : '东→西'}，${pressureConsistentWithDeep ? '与 K2 穿床流向一致' : '与 K2 正向穿床驱动相反'}`);
  const c3: CandidateEval = {
    id: 'C3_DUAL', name: '候选 C3 · 双通路并存（短路＋穿床）', nrms: rmseC3,
    fittedRoutedKg: [aS3, aD3],
    windowPredAKg: windowMass(bSA, aS3) + windowMass(bDA, aD3),
    windowPredBKg: windowMass(bSB, aS3) + windowMass(bDB, aD3),
    verdict: c3Good ? 'supported' : 'uncertain', reasons: c3Reasons,
  };

  /* ---------- 综合判定与地形证据分级 ---------- */
  const shortStrong = aS3 >= 0.08 && capAshort > 0.35 && metricsA.firstPeak !== null && metricsA.cumTotalKg >= 0.08;
  const deepStrong = aD3 >= 0.1 && capBdeep > 0.3 && metricsB.firstPeak !== null
    && (tailDetected || metricsB.cumTotalKg >= 0.18) && pressureConsistentWithDeep;

  let verdict: Diagnosis['verdict'];
  let verdictText: string;
  let confidence: number;
  if (c3Good && shortStrong && deepStrong) {
    verdict = 'dual';
    confidence = clamp(0.62 + (1 - rmseC3) * 0.2 + (tailDetected ? 0.08 : 0) + (firstLagAmbiguous ? 0.0 : 0), 0.6, 0.96);
    verdictText = '四项准则同时闭合：首峰时差可重合，但尾部重访、双深度累计回收比与压力差方向共同要求 K1 近场短路与 K2 穿海床通道并存。';
  } else if (shortStrong && !deepStrong) {
    verdict = 'short-dominant';
    confidence = clamp(0.55 + (1 - rmseC3) * 0.2, 0.5, 0.85);
    verdictText = condition === 'reversed'
      ? '反向压力下深层穿床驱动失去方向一致性，观测以 K1 浅层短路为主；该轮适合作为首轮诊断的留出检验。'
      : '证据主要支持近场短路回流；深层通路缺少尾部/深度/压力中至少一项支持，暂不能确认。';
  } else if (deepStrong && !shortStrong) {
    verdict = 'deep-dominant';
    confidence = clamp(0.55 + (1 - rmseC3) * 0.2, 0.5, 0.85);
    verdictText = '证据主要支持穿海床深层通道；浅口缺乏早期短路组分，建议把浅取水口上提至 10–18 m 后复测。';
  } else {
    verdict = 'inconclusive';
    confidence = 0.3;
    verdictText = '现有释放点/深度/窗口组合下证据不足：峰值可能重合但累计质量或特征峰无法闭合，地形上的通道只能标为可替代。';
  }

  const zoneEvidence: ZoneEvidence[] = [
    {
      id: 'W_SHORT',
      level: shortStrong ? 'confirmed' : aS3 > 0.02 ? 'supported' : 'alternative',
      reasons: [
        `浅口 A（${cfg.depthA} m）对 K1 浅层羽流捕获 ${(capAshort * 100).toFixed(0)}%`,
        `K1 拟合入廊质量 ${aS3.toFixed(2)} kg · A 口全程累计 ${metricsA.cumTotalKg.toFixed(3)} kg`,
        ...(shortStrong ? ['早期尖锐首峰与浅部深度分异一致 → 入渗区证据成立'] : ['浅部信号弱，释放点可能偏离浅砂窗或浅口深度不当']),
      ],
    },
    {
      id: 'W_DEEP',
      level: deepStrong ? 'confirmed' : (aD3 > 0.03 || tailDetected ? 'supported' : 'alternative'),
      reasons: [
        `深口 B（${cfg.depthB} m）对 K2 深层羽流捕获 ${(capBdeep * 100).toFixed(0)}%`,
        `压力差 ${pc.dHeadCm > 0 ? '+' : ''}${pc.dHeadCm} cm，方向${pressureDir === 'west-to-east' ? '支持西洼入渗' : '不支持西洼正向入渗'}`,
        tailDetected ? `B 口尾部重访 T+${Math.round(tailPeaks.find((p) => p.port === 'B')!.t)} min 支持延迟深部支路` : '窗口内未检出尾部重访（可延长采样窗口至 T+180 min 以后）',
        `K2 拟合入廊质量 ${aD3.toFixed(2)} kg · B 口全程累计 ${metricsB.cumTotalKg.toFixed(3)} kg`,
      ],
    },
  ];

  const alternatives = [
    {
      id: 'K2B', name: 'K2-β 南槽深部绕行支',
      note: tailDetected
        ? '尾部重访证明存在延迟支路，但南槽回路与出露侧再循环两种走向均可拟合，需加密压力/采样点区分'
        : '尚未观测到尾部重访，该支路仅为地质上的候选替代通路',
    },
    {
      id: 'K2B_ALT', name: 'K2-β′ 出露侧再循环',
      note: '与 K2-β 互为替代走向；留出轮反向压力下若重访同步消失，可进一步收窄',
    },
  ];

  return {
    firstLagMin: lag, firstLagAmbiguous: firstLagAmbiguous,
    tailDetected, tailPeaks,
    depthRatioBOverA: Number.isFinite(depthRatio) ? depthRatio : 99,
    pressureHeadCm: pc.dHeadCm, pressureKPa: pc.dPressureKPa,
    pressureDirection: pressureDir, pressureConsistentWithDeep,
    candidates: [c1, c2, c3],
    verdict, verdictText, confidence,
    zoneEvidence, alternatives,
  };
}

/* ============================== 工具 ============================== */

/** 给定时刻（分钟）的浓度线性插值，供游标读数 */
export function sampleAt(c: number[], t: number): number {
  const i = clamp(Math.floor(t), 0, N - 1);
  const j = Math.min(N - 1, i + 1);
  const f = clamp(t - i, 0, 1);
  return c[i] * (1 - f) + c[j] * f;
}

export function formatKg(kg: number): string {
  if (kg >= 1) return `${kg.toFixed(2)} kg`;
  return `${(kg * 1000).toFixed(0)} g`;
}
