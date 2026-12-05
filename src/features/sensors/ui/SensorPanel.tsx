import { Radio } from 'lucide-react';
import type { Channel, Dive } from '../../../shared/document';
import { measure } from '../lib/measure';
import { scanCost } from '../model/readings';
import { Sweep } from './Sweep';

export function SensorPanel({dive,channel,setChannel,scan}:{dive:Dive;channel:Channel;setChannel:(v:Channel)=>void;scan:()=>void}) {
  const last=dive.readings.at(-1);
  const observed=last?measure(last.position,last.time,last.channel):null;
  return <section className="panel side-panel"><header className="panel-head"><div><Radio size={17}/><h2>传感器扫描</h2></div><span className="instrument">{dive.readings.length} 次</span></header>
    <div className="panel-body">
      <div className="segmented">
        <button type="button" aria-pressed={channel==='thermal'} onClick={()=>setChannel('thermal')}>温度</button>
        <button type="button" aria-pressed={channel==='chemical'} onClick={()=>setChannel('chemical')}>化学</button>
      </div>
      <div className="sensor-data"><Sweep samples={observed?.bearing??[]} identified={!!observed}/>
        <div><dl><dt>水温</dt><dd>{last?last.temperature.toFixed(1)+' °C':'—'}</dd><dt>溶质信号</dt><dd>{last?last.chemical.toFixed(2)+' a.u.':'—'}</dd></dl><small>{last?`上次 ${last.channel==='thermal'?'温度':'化学'}扫描 · ${Math.round(last.range)} m`:'扫描后显示上次观测'}</small></div>
      </div>
      <button className="action full" onClick={scan} disabled={dive.outcome!=='active'||dive.vehicle.charge<=scanCost(channel)}>发射扫描 <span>−{scanCost(channel)}% 电量</span></button>
    </div>
  </section>;
}
