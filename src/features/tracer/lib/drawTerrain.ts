import { MAP, SEA_BOUNDARY, ZONES, CORRIDORS, PRESSURE_TAPS, INTAKE_STATION, depthAt, mapCoordinate, type Point } from '../model/terrain';
import type { ExperimentConfig, SimResult } from '../model/engine';
import type { MapOverlay } from '../model/records';

const W = MAP.width;
const H = MAP.height;

const LEVEL_COLOR: Record<string, string> = {
  confirmed: '#63e6c4',
  supported: '#f1c589',
  alternative: '#c39bff',
  excluded: '#64798a',
};
const LEVEL_TEXT: Record<string, string> = {
  confirmed: '证据支持',
  supported: '部分证据',
  alternative: '仍可替代',
  excluded: '已排除',
};

/* ---------------- 静态地形底图（水深晕渲 + 等深线） ---------------- */

export function buildTerrainBase(): HTMLCanvasElement {
  const view = document.createElement('canvas');
  view.width = W; view.height = H;
  const ctx = view.getContext('2d')!;
  const data = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const depth = depthAt({ x, y });
      const slope = depthAt({ x: x + 3, y: y + 3 }) - depth;
      const contour = Math.abs(((depth + 40) % MAP.contourInterval) - MAP.contourInterval / 2);
      const major = Math.abs(((depth + 40) % 50) - 25);
      const fuzz = ((x * 977 + y * 6151 + x * y * 31) % 29) / 29;
      // 水深 15→110 m 映射到深色海图色阶
      const t = Math.min(1, Math.max(0, (depth - 14) / 96));
      const r = 16 - t * 10 + fuzz * 4 + slope * 6;
      const g = 52 - t * 30 + fuzz * 8 + slope * 9;
      const b = 64 - t * 34 + fuzz * 10 + slope * 10;
      let line = 0;
      if (contour < 0.7) line = major < 1.2 ? 26 : 13;
      const i = (y * W + x) * 4;
      data.data[i] = Math.max(4, r + line * 0.5);
      data.data[i + 1] = Math.max(10, g + line);
      data.data[i + 2] = Math.max(16, b + line * 1.1);
      data.data[i + 3] = 255;
    }
  }
  ctx.putImageData(data, 0, 0);

  // 等深线注记
  ctx.font = '10px "IBM Plex Mono","Noto Sans SC",monospace';
  ctx.fillStyle = 'rgba(178,214,220,0.55)';
  for (let d = 20; d <= 110; d += 10) {
    let placed = 0;
    for (let x = 40; x < W - 40 && placed < 2; x += 24) {
      const y = findDepthY(d, x);
      if (y > 30 && y < H - 30) {
        ctx.fillText(`${d}m`, x + 4, y - 3);
        placed++;
      }
    }
  }
  return view;
}

/** 在给定 x 处寻找深度等于 d 的 y（用于等深线注记定位） */
function findDepthY(d: number, x: number): number {
  let prev = depthAt({ x, y: 0 });
  for (let y = 1; y < H; y += 2) {
    const cur = depthAt({ x, y });
    if ((prev - d) * (cur - d) <= 0) return y;
    prev = cur;
  }
  return -1;
}

/* ---------------- 绘制辅助 ---------------- */

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string, opts: { align?: CanvasTextAlign; size?: number; bg?: string } = {}) {
  const size = opts.size ?? 11;
  ctx.font = `600 ${size}px "Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif`;
  const w = ctx.measureText(text).width + 14;
  const h = size + 9;
  const align = opts.align ?? 'center';
  const bx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  const by = y - h / 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, 4);
  ctx.fillStyle = opts.bg ?? 'rgba(7,20,28,0.82)';
  ctx.fill();
  ctx.strokeStyle = color + '66';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + 7, by + h / 2 + 0.5);
  return { w, h };
}

function pathLine(ctx: CanvasRenderingContext2D, path: Point[]) {
  ctx.beginPath();
  ctx.moveTo(path[0].x, path[0].y);
  for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
}

function ellipseZone(ctx: CanvasRenderingContext2D, c: Point, rx: number, ry: number) {
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
}

/* ---------------- 主叠加绘制 ---------------- */

export type TerrainPaintOptions = {
  config: ExperimentConfig;
  result: SimResult;
  overlay: MapOverlay;
  playT: number;
  base: HTMLCanvasElement;
};

export function paintTerrain(ctx: CanvasRenderingContext2D, o: TerrainPaintOptions) {
  const { config, result, overlay, playT, base } = o;
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(base, 0, 0);

  // 坐标网格
  ctx.strokeStyle = 'rgba(141,185,204,0.13)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 80; x < W; x += 80) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = 80; y < H; y += 80) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  ctx.font = '10px "IBM Plex Mono", monospace';
  ctx.fillStyle = 'rgba(177,209,213,0.7)';
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  for (let x = 80; x < W; x += 160) ctx.fillText(String(x).padStart(3, '0'), x + 5, 16);
  for (let y = 80; y < H; y += 160) ctx.fillText(String(H - y).padStart(3, '0'), 6, y - 5);

  drawBoundary(ctx, result, playT);
  drawZones(ctx, overlay);
  drawCorridors(ctx, overlay, playT);
  drawPressure(ctx, config);
  drawIntake(ctx, config);
  drawDepthRuler(ctx, config);
  drawRelease(ctx, config, playT);
  drawScale(ctx);
}

/** 右侧固定的双采样深度标尺（画在海图上，避免 HTML 浮层与标签重叠） */
function drawDepthRuler(ctx: CanvasRenderingContext2D, config: ExperimentConfig) {
  const rx = 876;
  const y0 = 158;
  const y1 = 468;
  const dMax = 72;
  const yy = (d: number) => y0 + (d / dMax) * (y1 - y0);
  ctx.save();
  ctx.strokeStyle = 'rgba(181,225,223,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(rx, y0); ctx.lineTo(rx, y1); ctx.stroke();
  ctx.lineWidth = 1;
  for (let d = 0; d <= 70; d += 10) {
    const y = yy(d);
    ctx.beginPath(); ctx.moveTo(rx - 4, y); ctx.lineTo(rx + 4, y); ctx.stroke();
  }
  ctx.font = '10px "Noto Sans SC","PingFang SC",sans-serif';
  ctx.fillStyle = 'rgba(200,226,228,0.85)';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('海面', rx + 8, y0);
  ctx.fillText('海床 72 m', rx + 8, y1);
  pill(ctx, rx - 10, y0 - 16, '采样深度标尺', '#d7efec', { align: 'right', size: 10 });
  const ports = [
    { d: config.depthA, tag: `A ${config.depthA.toFixed(0)} m`, color: '#7cf3d3' },
    { d: config.depthB, tag: `B ${config.depthB.toFixed(0)} m`, color: '#ffb86b' },
  ];
  for (const p of ports) {
    const y = yy(p.d);
    ctx.beginPath(); ctx.arc(rx, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#0b1b23'; ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = p.color; ctx.stroke();
    pill(ctx, rx - 12, y, p.tag, p.color, { align: 'right', size: 10 });
  }
  ctx.restore();
}

function drawScale(ctx: CanvasRenderingContext2D) {
  const y = H - 26;
  ctx.strokeStyle = 'rgba(200,230,232,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(W - 128, y); ctx.lineTo(W - 28, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W - 128, y - 4); ctx.lineTo(W - 128, y + 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W - 28, y - 4); ctx.lineTo(W - 28, y + 4); ctx.stroke();
  ctx.fillStyle = 'rgba(200,230,232,0.9)';
  ctx.font = '11px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('100 m', W - 78, y - 7);
}

function drawBoundary(ctx: CanvasRenderingContext2D, result: SimResult, playT: number) {
  const x = SEA_BOUNDARY.x;
  ctx.save();
  ctx.strokeStyle = 'rgba(195,155,255,0.75)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 6]);
  ctx.beginPath(); ctx.moveTo(x, 18); ctx.lineTo(x, H - 18); ctx.stroke();
  ctx.setLineDash([]);
  // 边界外海侧阴影
  const grad = ctx.createLinearGradient(x - 26, 0, x + 14, 0);
  grad.addColorStop(0, 'rgba(195,155,255,0)');
  grad.addColorStop(1, 'rgba(195,155,255,0.16)');
  ctx.fillStyle = grad;
  ctx.fillRect(x - 26, 0, 40, H);
  // 出流箭头（相位随任务时钟与当前出流通量）
  const i = Math.max(0, Math.min(result.outFlux.length - 1, Math.round(playT)));
  const flux = result.outFlux[i] ?? 0;
  const norm = Math.min(1, flux / 0.05 + 0.15);
  for (let y = 70; y < H - 60; y += 96) {
    const phase = (playT * 1.6 + y * 0.05) % 24;
    const ax = x - 14 + phase * 0.9;
    ctx.globalAlpha = 0.25 + 0.6 * norm;
    ctx.strokeStyle = '#c39bff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax - 10, y); ctx.lineTo(ax + 4, y);
    ctx.lineTo(ax - 1, y - 5); ctx.moveTo(ax + 4, y); ctx.lineTo(ax - 1, y + 5);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  pill(ctx, x - 6, 34, `${SEA_BOUNDARY.label} · 盐计入收支`, '#c39bff', { align: 'right', size: 10 });
  ctx.restore();
}

function drawZones(ctx: CanvasRenderingContext2D, overlay: MapOverlay) {
  for (const z of ZONES) {
    const level = overlay.zones[z.id] ?? 'alternative';
    const color = LEVEL_COLOR[level];
    ellipseZone(ctx, z.center, z.rx, z.ry);
    ctx.fillStyle = color + (level === 'confirmed' ? '1f' : level === 'supported' ? '14' : '0d');
    ctx.fill();
    ctx.save();
    if (level === 'alternative' || level === 'excluded') ctx.setLineDash([7, 6]);
    ctx.strokeStyle = color + (level === 'excluded' ? '55' : 'cc');
    ctx.lineWidth = level === 'confirmed' ? 2.6 : 1.8;
    ctx.stroke();
    ctx.restore();
    // 区名标签（可用 labelAt 避让）
    const lx = z.labelAt?.x ?? z.center.x;
    const ly = z.labelAt?.y ?? z.center.y - z.ry - 8;
    pill(ctx, lx, ly, `${z.name} · ${LEVEL_TEXT[level]}`, color, { size: 11 });
    if (level === 'confirmed') {
      ctx.fillStyle = color;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('✓', z.center.x + z.rx - 12, z.center.y - z.ry * 0.35);
    }
  }
}

function drawCorridors(ctx: CanvasRenderingContext2D, overlay: MapOverlay, playT: number) {
  // 先画替代走向（底层），再画主通道
  const ordered = [...CORRIDORS].sort((a, b) => {
    const rank = (id: string) => (overlay.corridors[id] === 'confirmed' ? 2 : overlay.corridors[id] === 'supported' ? 1 : 0);
    return rank(a.id) - rank(b.id);
  });
  for (const c of ordered) {
    const level = overlay.corridors[c.id] ?? 'alternative';
    const color = c.color;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (level === 'excluded') {
      pathLine(ctx, c.path);
      ctx.strokeStyle = 'rgba(110,130,145,0.4)';
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 7]);
      ctx.stroke();
    } else if (c.kind === 'deep-alt' || level === 'alternative') {
      pathLine(ctx, c.path);
      ctx.strokeStyle = color + 'b0';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 7]);
      ctx.lineDashOffset = -playT * 1.2;
      ctx.stroke();
    } else {
      ctx.shadowColor = color + '88';
      ctx.shadowBlur = 10;
      pathLine(ctx, c.path);
      ctx.strokeStyle = color + 'd9';
      ctx.lineWidth = c.kind === 'short' || c.kind === 'deep-main' ? 3.6 : 2.8;
      ctx.setLineDash(c.kind === 'deep-branch' ? [12, 7] : []);
      ctx.lineDashOffset = -playT * 2.2;
      ctx.stroke();
      ctx.shadowBlur = 0;
      // 流向小箭头
      const mid = c.path[Math.floor(c.path.length / 2)];
      const next = c.path[Math.min(c.path.length - 1, Math.floor(c.path.length / 2) + 1)];
      const ang = Math.atan2(next.y - mid.y, next.x - mid.x);
      ctx.translate(mid.x, mid.y);
      ctx.rotate(ang);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(9, 0); ctx.lineTo(-5, -5); ctx.lineTo(-2, 0); ctx.lineTo(-5, 5);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // 通道名使用人工避让的锚点；K2-β′ 替代走向只以虚线 + 图例/面板标注
    const LABEL_ANCHOR: Record<string, { x: number; y: number; tag: string }> = {
      K1: { x: 500, y: 238, tag: 'K1 近场短路' },
      K2: { x: 556, y: 334, tag: 'K2 穿床主通道' },
      K2B: { x: 588, y: 384, tag: 'K2-β 尾部重访支' },
    };
    const anchor = LABEL_ANCHOR[c.id];
    if (anchor) pill(ctx, anchor.x, anchor.y, anchor.tag, color, { size: 10 });
  }
}

function drawPressure(ctx: CanvasRenderingContext2D, config: ExperimentConfig) {
  const west = PRESSURE_TAPS.west.point;
  const east = PRESSURE_TAPS.east.point;
  const forward = config.condition === 'forward';
  const color = forward ? '#7cf3d3' : '#ff8f7a';
  // 测点（标签外移，避开投放点与取水塔标尺）
  for (const [tap, name, labelAt] of [
    [PRESSURE_TAPS.west, 'P1 西洼', { dx: -14, dy: 0, align: 'right' as const }],
    [PRESSURE_TAPS.east, 'P2 东缝', { dx: -12, dy: 30, align: 'right' as const }],
  ] as const) {
    ctx.beginPath(); ctx.arc(tap.point.x, tap.point.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#0b1b23'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(tap.point.x, tap.point.y, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    pill(ctx, tap.point.x + labelAt.dx, tap.point.y + labelAt.dy, name, color, { align: labelAt.align, size: 10 });
  }
  // 梯度箭头（沿 P1→P2，垂直偏移避免压通道）
  const dx = east.x - west.x, dy = east.y - west.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len;
  const nx = -uy, ny = ux; // 法向
  const off = 26;
  const sx = west.x + nx * off, sy = west.y + ny * off;
  const ex = east.x + nx * off, ey = east.y + ny * off;
  const dir = forward ? 1 : -1;
  const ax0 = dir === 1 ? sx : ex, ay0 = dir === 1 ? sy : ey;
  const ax1 = dir === 1 ? ex : sx, ay1 = dir === 1 ? ey : sy;
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = 2.4;
  ctx.setLineDash([2, 0]);
  ctx.beginPath(); ctx.moveTo(ax0, ay0); ctx.lineTo(ax1, ay1); ctx.stroke();
  const ang = Math.atan2(ay1 - ay0, ax1 - ax0);
  ctx.translate(ax1, ay1); ctx.rotate(ang);
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-6, -6); ctx.lineTo(-2, 0); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();
  ctx.restore();
  // 压差数值以顶部居中横幅绘于海图（随图缩放，避免 HTML 浮层在窄宽下重叠）
  const dHead = forward ? '+18 cm' : '−22 cm';
  const dKPa = forward ? '+1.77 kPa' : '−2.16 kPa';
  pill(ctx, W / 2, 29, `海床压差 ΔP ${dKPa} · 水头 ${dHead} · ${forward ? '西→东' : '东→西'}`, color, { size: 11 });
}

function drawIntake(ctx: CanvasRenderingContext2D, config: ExperimentConfig) {
  const p = INTAKE_STATION;
  ctx.save();
  // 取水塔基座
  ctx.beginPath(); ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,28,36,0.9)'; ctx.fill();
  ctx.strokeStyle = '#b5e1df'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = '#b5e1df'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(p.x - 6, p.y); ctx.lineTo(p.x + 6, p.y);
  ctx.moveTo(p.x, p.y - 6); ctx.lineTo(p.x, p.y + 6); ctx.stroke();
  // 两个深度取水口（平面同位，用双色环表示）
  ctx.beginPath(); ctx.arc(p.x, p.y, 15, 0.4, Math.PI * 1.15);
  ctx.strokeStyle = '#7cf3d3'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(p.x, p.y, 15, Math.PI * 1.25, Math.PI * 2.05);
  ctx.strokeStyle = '#ffb86b'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.restore();
  // 站名放在塔左上；A/B 深度由 HTML 垂向标尺展示
  pill(ctx, p.x - 18, p.y - 30, '双取水口塔 S', '#d7efec', { align: 'right', size: 11 });
}

function drawRelease(ctx: CanvasRenderingContext2D, config: ExperimentConfig, playT: number) {
  const p = config.release;
  const pulse = 13 + 3.5 * Math.sin(playT * 0.6);
  ctx.save();
  ctx.beginPath(); ctx.arc(p.x, p.y, pulse + 7, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(241,197,137,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.arc(p.x, p.y, pulse, 0, Math.PI * 2);
  ctx.strokeStyle = '#f1c589'; ctx.lineWidth = 2; ctx.stroke();
  ctx.translate(p.x, p.y); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#ffd9a0';
  ctx.fillRect(-5.5, -5.5, 11, 11);
  ctx.strokeStyle = '#7a4f1d'; ctx.lineWidth = 1.2; ctx.strokeRect(-5.5, -5.5, 11, 11);
  ctx.restore();
  pill(ctx, p.x, p.y - 36, `投放点 R · ${config.massKg.toFixed(1)} kg 示踪盐`, '#ffd9a0', { size: 11 });
  // 坐标十字
  ctx.strokeStyle = 'rgba(255,217,160,0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(p.x - 22, p.y); ctx.lineTo(p.x - 17, p.y);
  ctx.moveTo(p.x + 17, p.y); ctx.lineTo(p.x + 22, p.y);
  ctx.moveTo(p.x, p.y - 22); ctx.lineTo(p.x, p.y - 17);
  ctx.moveTo(p.x, p.y + 17); ctx.lineTo(p.x, p.y + 22); ctx.stroke();
}

export { mapCoordinate };
