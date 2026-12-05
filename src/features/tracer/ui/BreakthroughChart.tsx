import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Waves } from 'lucide-react';
import { HORIZON, sampleAt, type SimResult } from '../model/engine';
import { CHART_W, CHART_H, eventToTime, paintBreakthrough } from '../lib/drawBreakthrough';

export function BreakthroughChart({
  result, playT, playing, onSeek, onTogglePlay, onResetPlay,
}: {
  result: SimResult;
  playT: number;
  playing: boolean;
  onSeek: (t: number) => void;
  onTogglePlay: () => void;
  onResetPlay: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [showOut, setShowOut] = useState(true);
  const [fontTick, setFontTick] = useState(0);

  useEffect(() => {
    let alive = true;
    document.fonts?.ready.then(() => { if (alive) setFontTick((t) => t + 1); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    paintBreakthrough(ctx, { result, playT, showOutflow: showOut });
  }, [result, playT, showOut, fontTick]);

  const cA = sampleAt(result.cA, playT);
  const cB = sampleAt(result.cB, playT);

  return (
    <section className="panel breakthrough-panel">
      <header className="panel-head">
        <div><Waves size={17} /><h2>双取水口示踪穿透曲线</h2></div>
        <div className="chart-legend">
          <span><i className="lg-a" />浅口 A · {result.config.depthA} m</span>
          <span><i className="lg-b" />深口 B · {result.config.depthB} m</span>
          <button type="button" className={`lg-toggle ${showOut ? 'on' : ''}`} aria-pressed={showOut} onClick={() => setShowOut((v) => !v)}>
            <i className="lg-out" />外海出流
          </button>
        </div>
      </header>
      <div className="chart-screen">
        <canvas
          ref={canvasRef}
          width={CHART_W}
          height={CHART_H}
          className="breakthrough-canvas"
          aria-label="两个采样深度的盐浓度随时间曲线，含采样窗口、首峰与尾部重访标记"
          onPointerDown={(e) => onSeek(eventToTime(e.clientX, e.currentTarget))}
          onPointerMove={(e) => { if (e.buttons & 1) onSeek(eventToTime(e.clientX, e.currentTarget)); }}
        />
      </div>
      <div className="playback-bar">
        <button className="icon play-btn" type="button" onClick={onTogglePlay} aria-label={playing ? '暂停回放' : '播放回放'}>
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button className="icon" type="button" onClick={onResetPlay} aria-label="回到窗口起点"><RotateCcw size={15} /></button>
        <input
          className="time-range"
          type="range" min={0} max={HORIZON} step={1} value={Math.round(playT)}
          onChange={(e) => onSeek(+e.target.value)}
          aria-label="任务时间游标"
        />
        <div className="cursor-readout">
          <strong>T+{Math.round(playT)}<small> min</small></strong>
          <span className="ro-a">A {cA.toFixed(2)} mg/L</span>
          <span className="ro-b">B {cB.toFixed(2)} mg/L</span>
        </div>
      </div>
    </section>
  );
}
