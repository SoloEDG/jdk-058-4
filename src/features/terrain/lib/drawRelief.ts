import { WORLD } from '../../../shared/geometry';
import { blocked, seabed } from '../model/field';

export function relief() {
  const view = document.createElement('canvas');
  view.width = WORLD.width; view.height = WORLD.height;
  const ctx = view.getContext('2d')!;
  const data = ctx.createImageData(view.width, view.height);
  for (let y=0; y<view.height; y++) for (let x=0; x<view.width; x++) {
    const depth = seabed({x,y});
    const slope = seabed({ x: x+3, y: y+3 }) - depth;
    const contour = Math.abs((depth + 1200)%26 - 13);
    const fuzz = ((x*977 + y*6151 + x*y*31)%29)/29;
    const line = contour < .72 ? (Math.floor(depth/26)%5 === 0 ? 31 : 12) : 0;
    const tint = Math.max(-14, Math.min(16,slope * 10));
    const ridge = blocked({x,y}) ? 12 : 0;
    const i = (y*view.width+x)*4;
    data.data[i] = 12 + tint*.5 + fuzz*5+line*.6+ridge;
    data.data[i+1] = 36 + tint + fuzz*9+line+ridge;
    data.data[i+2] = 48 + tint + fuzz*10+line+ridge;
    data.data[i+3] = 255;
  }
  ctx.putImageData(data,0,0);
  return view;
}
