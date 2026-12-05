import { BatteryMedium, Navigation, Shield } from 'lucide-react';
import { DIRECTION, type Point } from '../../../shared/geometry';
import type { Dive } from '../../../shared/document';
import { useDirection } from '../model/useDirection';

export function Helm({ dive, throttle, setThrottle, move }: { dive: Dive; throttle: number; setThrottle:(n:number)=>void; move:(p:Point)=>void }) {
  const available=dive.outcome==='active';
  useDirection(move,available);
  return <section className="panel side-panel">
    <header className="panel-head"><div><Navigation size={17}/><h2>潜航器操控</h2></div><span className="instrument">ROV / 07</span></header>
    <div className="panel-body">
      <div className="gauges">
        <label><span><BatteryMedium size={15}/>电量</span><strong>{Math.ceil(dive.vehicle.charge)}%</strong><meter min="0" max="100" value={dive.vehicle.charge}/></label>
        <label><span><Shield size={14}/>完整度</span><strong>{Math.ceil(dive.vehicle.hull)}%</strong><meter min="0" max="100" value={dive.vehicle.hull}/></label>
      </div>
      <div className="helm-actions">
        <div className="arrows" aria-label="航向">
          {(['上','左','下','右'] as const).map((name,i) => {
            const key=['ArrowUp','ArrowLeft','ArrowDown','ArrowRight'][i];
            return <button key={name} disabled={!available} aria-label={`向${name}航行`} onClick={()=>move(DIRECTION[key])}>{['↑','←','↓','→'][i]}</button>;
          })}
        </div>
        <label className="range">推力 <strong>{throttle*25}%</strong><input type="range" min="1" max="4" value={throttle} onChange={e=>setThrottle(+e.target.value)} disabled={!available}/></label>
      </div>
    </div>
  </section>;
}
