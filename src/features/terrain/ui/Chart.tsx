import { useEffect, useRef } from 'react';
import { Compass, Radar } from 'lucide-react';
import type { Dive } from '../../../shared/document';
import { WORLD, type Point } from '../../../shared/geometry';
import { location } from '../../../shared/format';
import { relief } from '../lib/drawRelief';
import { paintChart } from '../lib/drawChart';
import { seabed, visibility, waterAt } from '../model/field';

export function Chart({ dive, navigate }: { dive: Dive; navigate: (p: Point) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx=canvas.current?.getContext('2d');
    if (!ctx) return;
    base.current ??= relief();
    paintChart(ctx,base.current,dive);
  },[dive]);
  const p=dive.vehicle.position;
  const fog=visibility(waterAt(p,dive.time));
  return <section className="panel chart">
    <header className="panel-head"><div><Radar size={18}/><h2>海底测绘</h2></div><span className="instrument"><Compass size={15}/> 正北朝上</span></header>
    <div className="chart-screen">
      <canvas ref={canvas} width={WORLD.width} height={WORLD.height} aria-label="海底地形与潜航器位置"
        onPointerDown={event => {
          const r=event.currentTarget.getBoundingClientRect();
          navigate({ x:(event.clientX-r.left)*WORLD.width/r.width, y:(event.clientY-r.top)*WORLD.height/r.height });
        }}/>
      <div className="chart-label"><strong>北沟热泉区</strong><small>深度 {Math.round(seabed(p))} m</small></div>
      <div className="fog-label">目视 {Math.round(fog)} m</div>
    </div>
    <footer className="chart-footer"><span>{location(p.x,p.y)}</span><span>点击海图航行 · 方向键或面板微调</span></footer>
  </section>;
}
