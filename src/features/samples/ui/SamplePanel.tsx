import { FlaskConical } from 'lucide-react';
import type { Dive } from '../../../shared/document';
import { location } from '../../../shared/format';
import { bottleCount } from '../model/bottles';

export function SamplePanel({dive,sample}:{dive:Dive;sample:()=>void}) {
  return <section className="panel bottles"><header className="panel-head"><div><FlaskConical size={17}/><h2>样本采集</h2></div><span className="instrument">{dive.samples.length} / {bottleCount} 已封存</span></header>
    <div className="panel-body">
      <div className="bottle-grid">{Array.from({length:bottleCount},(_,i)=>{
        const item=dive.samples[i];
        return <div className={item?'sealed':''} key={i}><span>S0{i+1}</span><strong>{item?.verdict??'空瓶'}</strong><small>{item?item.temperature.toFixed(1)+' °C · '+item.chemical.toFixed(2)+' a.u.':'等待采样'}</small>{item&&<small>{location(item.position.x,item.position.y)}</small>}</div>;
      })}</div>
      <button className="action full" onClick={sample} disabled={dive.outcome!=='active'||dive.samples.length>=bottleCount||dive.vehicle.charge<=2}>封存当前位置样本 <span>−2% 电量</span></button>
    </div>
  </section>;
}
