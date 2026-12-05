import { useEffect, useRef, useState } from 'react';
import { MapPin, MousePointerClick } from 'lucide-react';
import type { ExperimentConfig, SimResult } from '../model/engine';
import type { MapOverlay } from '../model/records';
import { MAP, INTAKE_STATION, depthAt, type Point } from '../model/terrain';
import { buildTerrainBase, paintTerrain } from '../lib/drawTerrain';

const LEGEND = [
  { color: '#63e6c4', text: '证据支持入渗区 / K1' },
  { color: '#f1c589', text: '部分证据区' },
  { color: '#6fb7ff', text: 'K2 穿床主通道' },
  { color: '#c39bff', text: 'K2-β 尾部重访支' },
  { color: '#ff7eb6', text: "K2-β′ 替代走向" },
  { color: '#7cf3d3', text: '压力梯度方向' },
];

export function TerrainMap({
  result, overlay, playT, onRelease,
}: {
  result: SimResult;
  overlay: MapOverlay;
  playT: number;
  onRelease: (p: Point) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const dragging = useRef(false);
  const [fontTick, setFontTick] = useState(0);

  useEffect(() => {
    let alive = true;
    document.fonts?.ready.then(() => { if (alive) setFontTick((t) => t + 1); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    baseRef.current ??= buildTerrainBase();
    paintTerrain(ctx, { config: result.config, result, overlay, playT, base: baseRef.current });
  }, [result, overlay, playT, fontTick]);

  const toMap = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * MAP.width,
      y: ((e.clientY - r.top) / r.height) * MAP.height,
    };
  };

  return (
    <section className="panel map-panel">
      <header className="panel-head">
        <div><MapPin size={17} /><h2>海底地形与通路证据图</h2></div>
        <span className="instrument"><MousePointerClick size={14} /> 点击/拖动海图选择释放点</span>
      </header>
      <div className="chart-screen map-screen">
        <canvas
          ref={canvasRef}
          width={MAP.width}
          height={MAP.height}
          aria-label="海底地形、入渗区、候选通路、压力测点与双取水口"
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            onRelease(toMap(e));
          }}
          onPointerMove={(e) => {
            if (dragging.current && (e.buttons & 1)) onRelease(toMap(e));
          }}
          onPointerUp={() => { dragging.current = false; }}
          onPointerCancel={() => { dragging.current = false; }}
        />
        <div className="map-tag">
          <strong>北沟 — 东缝 · 双通路调查区</strong>
          <small>等深线间隔 {MAP.contourInterval} m · 比例尺 100 px = 100 m</small>
        </div>
        {/* 压差横幅与双深度标尺均由 Canvas 绘制，保证任意宽度下不与 HTML 浮层重叠 */}
        <div className="map-legend">
          {LEGEND.map((l) => (
            <span key={l.text}><i style={{ background: l.color }} />{l.text}</span>
          ))}
        </div>
      </div>
      <div className={`map-headline ${overlay.holdoutPassed === true ? 'is-pass' : overlay.holdoutPassed === false ? 'is-fail' : ''}`} role="status">
        <span className="headline-dot" />
        {overlay.headline}
      </div>
      <footer className="chart-footer">
        <span>释放点 E {Math.round(result.config.release.x)} · N {Math.round(MAP.height - result.config.release.y)}</span>
        <span>取水塔处水深 {depthAt(INTAKE_STATION).toFixed(0)} m · A 距底 {Math.max(0, depthAt(INTAKE_STATION) - result.config.depthA).toFixed(0)} m / B 距底 {Math.max(0, depthAt(INTAKE_STATION) - result.config.depthB).toFixed(0)} m</span>
      </footer>
    </section>
  );
}
