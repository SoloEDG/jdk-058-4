import { clamp, type Point } from '../../../shared/geometry';
import type { Channel, Water } from '../../../shared/document';
import { waterAt, visibility } from '../../terrain';

export function measure(position: Point,time: number,channel: Channel) {
  const water=waterAt(position,time);
  const range=visibility(water)*(channel==='thermal'?.78:1);
  const bearing=[];
  for(let i=0;i<8;i++) {
    const θ=i*Math.PI/4;
    const sample=waterAt({x:position.x+range*.65*Math.cos(θ),y:position.y+range*.65*Math.sin(θ)},time);
    bearing.push(strength(sample,channel));
  }
  return { water, range, bearing };
}
function strength(water: Water, channel: Channel) {
  return clamp(channel==='thermal'?(water.temperature-2)/35:water.chemical/8,0,1);
}
