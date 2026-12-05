import { HORIZON, sampleAt, type SimResult } from '../model/engine';

export const CHART_W = 960;
export const CHART_H = 340;
const M = { left: 58, right: 64, top: 22, bottom: 46 };
const plotW = CHART_W - M.left - M.right;
const plotH = CHART_H - M.top - M.bottom;

const COLOR_A = '#7cf3d3';
const COLOR_B = '#ffb86b';
const COLOR_OUT = '#c39bff';

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

export type BreakthroughPaintOptions = {
  result: SimResult;
  playT: number;
  showOutflow: boolean;
};

export function paintBreakthrough(ctx: CanvasRenderingContext2D, o: BreakthroughPaintOptions) {
  const { result, playT, showOutflow } = o;
  const { config } = result;
  ctx.clearRect(0, 0, CHART_W, CHART_H);
  ctx.fillStyle = '#0c1d26';
  ctx.fillRect(0, 0, CHART_W, CHART_H);

  const x = (t: number) => M.left + (t / HORIZON) * plotW;
  const cMax = niceMax(Math.max(...result.cA, ...result.cB) * 1.12);
  const y = (c: number) => M.top + plotH - (c / cMax) * plotH;
  const outMax = niceMax(Math.max(...result.outFlux, 0.001) * 1.15);
  const yOut = (q: number) => M.top + plotH - (q / outMax) * plotH;

  // 网格与左轴（浓度）
  ctx.font = '10px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let g = 0; g <= 4; g++) {
    const c = (cMax / 4) * g;
    const yy = y(c);
    ctx.strokeStyle = 'rgba(141,185,204,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(M.left, yy); ctx.lineTo(CHART_W - M.right, yy); ctx.stroke();
    ctx.fillStyle = 'rgba(177,209,213,0.75)';
    ctx.fillText(c >= 10 ? c.toFixed(0) : c.toFixed(1), M.left - 8, yy);
  }
  // 右轴（出流通量）
  ctx.textAlign = 'left';
  for (let g = 0; g <= 3; g++) {
    const q = (outMax / 3) * g;
    const yy = yOut(q);
    ctx.fillStyle = 'rgba(195,155,255,0.8)';
    ctx.fillText(q >= 0.1 ? q.toFixed(2) : q.toFixed(3), CHART_W - M.right + 8, yy);
  }
  // x 轴刻度
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let t = 0; t <= HORIZON; t += 30) {
    const xx = x(t);
    ctx.strokeStyle = 'rgba(141,185,204,0.10)';
    ctx.beginPath(); ctx.moveTo(xx, M.top); ctx.lineTo(xx, M.top + plotH); ctx.stroke();
    ctx.fillStyle = 'rgba(177,209,213,0.75)';
    ctx.fillText(String(t), xx, M.top + plotH + 8);
  }
  ctx.fillStyle = 'rgba(200,226,228,0.9)';
  ctx.font = '11px "Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('任务时间 T+（分钟）', M.left + plotW / 2, CHART_H - 12);
  ctx.save();
  ctx.translate(15, M.top + plotH / 2); ctx.rotate(-Math.PI / 2);
  ctx.fillText('示踪盐浓度 (mg/L)', 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(CHART_W - 12, M.top + plotH / 2); ctx.rotate(Math.PI / 2);
  ctx.fillStyle = 'rgba(195,155,255,0.9)';
  ctx.font = '11px "Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('外海出流通量 (kg/min)', 0, 0);
  ctx.restore();

  // 采样窗口带
  const wx0 = x(config.winStart), wx1 = x(config.winEnd);
  ctx.fillStyle = 'rgba(124,243,211,0.08)';
  ctx.fillRect(wx0, M.top, wx1 - wx0, plotH);
  ctx.strokeStyle = 'rgba(124,243,211,0.5)';
  ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(wx0, M.top); ctx.lineTo(wx0, M.top + plotH);
  ctx.moveTo(wx1, M.top); ctx.lineTo(wx1, M.top + plotH); ctx.stroke();
  ctx.setLineDash([]);
  tag(ctx, (wx0 + wx1) / 2, M.top + 12, `采样窗口 T+${config.winStart}–${config.winEnd}`, '#7cf3d3', 10);

  // 投放时段带
  const rx0 = x(config.releaseStart), rx1 = x(config.releaseEnd);
  ctx.fillStyle = 'rgba(241,197,137,0.16)';
  ctx.fillRect(rx0, M.top, Math.max(3, rx1 - rx0), plotH);
  tag(ctx, (rx0 + rx1) / 2, M.top + 28, `投放 ${config.massKg.toFixed(1)}kg`, '#f1c589', 10);

  // 出流曲线（右轴，虚线）
  if (showOutflow) {
    trace(ctx, result.outFlux, yOut, COLOR_OUT, 1.8, [6, 5]);
  }

  // A / B 浓度曲线
  trace(ctx, result.cA, y, COLOR_A, 2.6, []);
  trace(ctx, result.cB, y, COLOR_B, 2.6, []);

  // 首峰与重访标记
  markPeak(ctx, x, y, result.metrics.A.firstPeak, COLOR_A, 'A');
  markPeak(ctx, x, y, result.metrics.B.firstPeak, COLOR_B, 'B');
  for (const p of result.metrics.B.revisits) {
    markRevisit(ctx, x(p.t), y(p.c), p.t, p.c, COLOR_B);
  }
  for (const p of result.metrics.A.revisits) {
    markRevisit(ctx, x(p.t), y(p.c), p.t, p.c, COLOR_A);
  }

  // 播放游标
  const px = x(playT);
  ctx.strokeStyle = 'rgba(230,245,243,0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(px, M.top); ctx.lineTo(px, M.top + plotH); ctx.stroke();
  for (const [c, color] of [[sampleAt(result.cA, playT), COLOR_A], [sampleAt(result.cB, playT), COLOR_B]] as const) {
    ctx.beginPath(); ctx.arc(px, y(c), 4.5, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = '#0c1d26'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  // 游标时间牌
  const label = `T+${Math.round(playT)}`;
  ctx.font = 'bold 11px "IBM Plex Mono", monospace';
  const tw = ctx.measureText(label).width + 12;
  const lx = Math.min(CHART_W - M.right - tw / 2, Math.max(M.left + tw / 2, px));
  ctx.beginPath(); ctx.roundRect(lx - tw / 2, M.top - 18, tw, 16, 3);
  ctx.fillStyle = '#e6f5f3'; ctx.fill();
  ctx.fillStyle = '#0c1d26'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, lx, M.top - 10);
}

function trace(ctx: CanvasRenderingContext2D, arr: number[], yMap: (v: number) => number, color: string, width: number, dash: number[]) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < arr.length; i++) {
    const xx = M.left + (i / HORIZON) * plotW;
    const yy = yMap(arr[i]);
    if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.setLineDash(dash);
  ctx.shadowColor = color + '55';
  ctx.shadowBlur = 6;
  ctx.stroke();
  ctx.restore();
}

function tag(ctx: CanvasRenderingContext2D, cx: number, cy: number, text: string, color: string, size: number) {
  ctx.font = `600 ${size}px "Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif`;
  const w = ctx.measureText(text).width + 12;
  ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - 9, w, 17, 3);
  ctx.fillStyle = 'rgba(7,20,28,0.78)'; ctx.fill();
  ctx.strokeStyle = color + '55'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 0.5);
}

function markPeak(ctx: CanvasRenderingContext2D, x: (t: number) => number, y: (c: number) => number, peak: { t: number; c: number } | null, color: string, port: string) {
  if (!peak) return;
  const px = x(peak.t), py = y(peak.c);
  ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#0c1d26'; ctx.fill();
  ctx.lineWidth = 2.4; ctx.strokeStyle = color; ctx.stroke();
  tag(ctx, px + (port === 'A' ? -8 : 8), py - 16, `${port}首峰 T+${Math.round(peak.t)} · ${peak.c.toFixed(1)}`, color, 10);
}

function markRevisit(ctx: CanvasRenderingContext2D, px: number, py: number, t: number, c: number, color: string) {
  ctx.save();
  ctx.translate(px, py); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = color;
  ctx.fillRect(-4.5, -4.5, 9, 9);
  ctx.strokeStyle = '#0c1d26'; ctx.lineWidth = 1.4; ctx.strokeRect(-4.5, -4.5, 9, 9);
  ctx.restore();
  tag(ctx, px + 6, py + 20, `尾部重访 T+${Math.round(t)} · ${c.toFixed(2)}`, color, 10);
}

/** 把指针事件的横坐标换算为任务时间 */
export function eventToTime(clientX: number, canvas: HTMLCanvasElement): number {
  const r = canvas.getBoundingClientRect();
  const px = ((clientX - r.left) / r.width) * CHART_W;
  const t = ((px - M.left) / plotW) * HORIZON;
  return Math.max(0, Math.min(HORIZON, t));
}
