import { distance } from '../../../shared/geometry';

/**
 * 潮痕 · 双通路示踪调查 —— 地形与水文地理模型
 * 平面坐标 960×560，1 px ≈ 1 m（海图比例尺 100 px = 100 m）。
 * y 越小越靠北（浅海陆架），y 越大越靠南（深槽）。
 */
export type Point = { x: number; y: number };
export type PressureCondition = 'forward' | 'reversed';

export const MAP = { width: 960, height: 560, contourInterval: 10 } as const;

/** 双取水口塔（同一平面位置、两个深度取水口） */
export const INTAKE_STATION: Point = { x: 706, y: 302 };
/** 海床压力差测点：西洼入渗侧 P₁ / 东缝出露侧 P₂ */
export const PRESSURE_TAPS = {
  west: { id: 'P1', name: '西洼测压点', point: { x: 246, y: 196 } as Point },
  east: { id: 'P2', name: '东缝测压点', point: { x: 714, y: 322 } as Point },
};
/** 东侧海域边界：盐可流出调查区，必须计入质量收支 */
export const SEA_BOUNDARY = { x: 946, label: '东侧外海边界' };

/** 推荐投放点：恰好位于两套入渗窗的交汇耦合带 */
export const RECOMMENDED_RELEASE: Point = { x: 262, y: 206 };

/** 水深（海面以下米数），用于等深线渲染与取水深度约束 */
export function depthAt(p: Point): number {
  const { x, y } = p;
  const d =
    15 +
    0.105 * y +
    0.028 * x +
    6.5 * Math.sin(x * 0.012 + 1.1) +
    5.2 * Math.cos(y * 0.019 - 0.4) +
    3.1 * Math.sin((x + y) * 0.008);
  return Math.max(8, d);
}

/** 取水口允许的最大深度（距海面），保证口门距海床至少 3 m */
export function maxPortDepth(): number {
  return Math.floor(depthAt(INTAKE_STATION) - 3);
}

export type EvidenceZone = {
  id: string;
  name: string;
  kind: 'short-infiltration' | 'deep-infiltration' | 'discharge' | 'boundary';
  center: Point;
  rx: number;
  ry: number;
  /** 标签锚点（默认椭圆顶部），用于避让投放点与走廊标签 */
  labelAt?: Point;
  /** 该入渗区对应的通路 */
  corridor: 'K1' | 'K2';
  note: string;
};

/** 地形上的关键证据区（椭圆为示意范围） */
export const ZONES: EvidenceZone[] = [
  {
    id: 'W_SHORT',
    name: '浅砂短路入渗窗',
    kind: 'short-infiltration',
    center: { x: 308, y: 238 },
    rx: 84,
    ry: 52,
    labelAt: { x: 332, y: 304 },
    corridor: 'K1',
    note: '浅层高渗透砂窗，承接近场短路回流',
  },
  {
    id: 'W_DEEP',
    name: '西洼深层入渗带',
    kind: 'deep-infiltration',
    center: { x: 236, y: 188 },
    rx: 94,
    ry: 60,
    corridor: 'K2',
    note: '西洼压差异常区，示踪盐向下穿入海床',
  },
  {
    id: 'D_SEEP',
    name: '东缝出露带（双取水塔）',
    kind: 'discharge',
    center: { x: 690, y: 300 },
    rx: 72,
    ry: 48,
    corridor: 'K2',
    note: '深层裂隙与浅层砂层共同出露，双取水口在此',
  },
];

export type CorridorDef = {
  id: 'K1' | 'K2' | 'K2B' | 'K2B_ALT';
  name: string;
  kind: 'short' | 'deep-main' | 'deep-branch' | 'deep-alt';
  path: Point[];
  /** 出露羽流中心深度（m，距海面）与垂向展宽 σ */
  plumeDepth: number;
  plumeSigma: number;
  color: string;
  /** 路径长度（m，折线求和） */
  lengthM: number;
};

function pathLength(path: Point[]): number {
  return path.slice(1).reduce((s, p, i) => s + distance(path[i], p), 0);
}

const k1Path: Point[] = [
  { x: 262, y: 206 }, { x: 318, y: 232 }, { x: 402, y: 246 },
  { x: 500, y: 258 }, { x: 600, y: 272 }, { x: 668, y: 286 }, { x: 692, y: 292 },
];
const k2Path: Point[] = [
  { x: 236, y: 188 }, { x: 296, y: 214 }, { x: 372, y: 258 },
  { x: 462, y: 298 }, { x: 552, y: 312 }, { x: 626, y: 306 }, { x: 676, y: 298 },
];
/** 尾部重访对应的深部绕行支（南槽回路） */
const k2BranchPath: Point[] = [
  { x: 462, y: 298 }, { x: 506, y: 344 }, { x: 586, y: 358 },
  { x: 648, y: 338 }, { x: 676, y: 298 },
];
/** 同一尾部重访的另一种可替代走向（ discharge 附近的再循环回路） */
const k2AltPath: Point[] = [
  { x: 462, y: 298 }, { x: 520, y: 292 }, { x: 596, y: 286 },
  { x: 640, y: 318 }, { x: 676, y: 298 },
];

export const CORRIDORS: CorridorDef[] = [
  {
    id: 'K1', name: 'K1 近场浅层短路通道', kind: 'short', path: k1Path,
    plumeDepth: 15, plumeSigma: 21, color: '#63e6c4', lengthM: pathLength(k1Path),
  },
  {
    id: 'K2', name: 'K2 穿海床深层主通道', kind: 'deep-main', path: k2Path,
    plumeDepth: 57, plumeSigma: 13, color: '#6fb7ff', lengthM: pathLength(k2Path),
  },
  {
    id: 'K2B', name: 'K2-β 南槽深部绕行支（尾部重访）', kind: 'deep-branch', path: k2BranchPath,
    plumeDepth: 60, plumeSigma: 12, color: '#c39bff', lengthM: pathLength(k2BranchPath),
  },
  {
    id: 'K2B_ALT', name: 'K2-β′ 出露侧再循环（替代走向）', kind: 'deep-alt', path: k2AltPath,
    plumeDepth: 58, plumeSigma: 12, color: '#ff7eb6', lengthM: pathLength(k2AltPath),
  },
];

/** 压力条件：ΔH = H(P₁ 西洼) − H(P₂ 东缝)，单位 cm 水柱；ΔP≈ρgΔH */
export const PRESSURE_CONDITIONS: Record<
  PressureCondition,
  { dHeadCm: number; dPressureKPa: number; driveDeep: number; driveShort: number; title: string; hint: string }
> = {
  forward: {
    dHeadCm: 18,
    dPressureKPa: 1.77,
    driveDeep: 1,
    driveShort: 1,
    title: '正向压力差（西高东低）',
    hint: '海床压力梯度 P₁→P₂，驱动入渗后沿 K2 向西洼→东缝穿床流动',
  },
  reversed: {
    dHeadCm: -22,
    dPressureKPa: -2.16,
    driveDeep: 0.1,
    driveShort: 0.96,
    title: '反向压力差（东高西低 · 留出轮）',
    hint: '压力梯度反向 P₂→P₁，K2 深层驱动近乎中断/倒流；K1 浅层短路主要受潮汐与局部密度驱动，基本不变',
  },
};

/** 释放点与两套入渗窗的耦合度（0..1，高斯衰减） */
export function releaseCoupling(release: Point) {
  const cShort = Math.exp(-((distance(release, ZONES[0].center) / 118) ** 2));
  const cDeep = Math.exp(-((distance(release, ZONES[1].center) / 150) ** 2));
  return { cShort: clamp01(cShort), cDeep: clamp01(cDeep) };
}

/** 取水口深度与出露羽流中心的垂向捕获权重 */
export function depthCapture(portDepth: number, plumeDepth: number, sigma: number): number {
  return Math.exp(-(((portDepth - plumeDepth) / sigma) ** 2));
}

function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}

/** 坐标的测绘标注：E/N（N 按 560−y 换算） */
export function mapCoordinate(p: Point) {
  return `E ${Math.round(p.x)} · N ${Math.round(MAP.height - p.y)}`;
}
