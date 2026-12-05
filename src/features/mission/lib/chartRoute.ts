import type { Route, Sample } from '../../../shared/document';
import { distance, DOCK, WORLD, type Point } from '../../../shared/geometry';
import { blocked } from '../../terrain';

const grid=24;
const radius=145;
export function planRoute(start:Point,samples:Sample[],throttle:number):Route|null {
  const step=(p:Point,q:Point)=> {
    for(let k=1;k<=5;k++) if(blocked({x:p.x+(q.x-p.x)*k/5,y:p.y+(q.y-p.y)*k/5})) return Infinity;
    const near=samples.reduce((risk,sample)=>{
      const spread=Math.max(0,1-distance(q,sample.position)/radius);
      return Math.max(risk,spread*Math.max(0,sample.temperature-4)/10);
    },0);
    return distance(p,q)*(1+near*2);
  };
  const columns=Math.floor(WORLD.width/grid), rows=Math.floor(WORLD.height/grid);
  const points=Array.from({length:columns*rows},(_,i)=>({x:(i%columns+.5)*grid,y:(Math.floor(i/columns)+.5)*grid}));
  function anchor(p:Point) {
    let id=-1,best=Infinity;
    for(const [i,q] of points.entries()) {
      const d=distance(p,q);
      if(d<best&&d<grid*2&&Number.isFinite(step(p,q))) { best=d;id=i; }
    }
    return id;
  }
  const begin=anchor(start), end=anchor(DOCK);
  if(begin<0||end<0) return null;
  const values=new Map([[begin,0]]);
  const open=new Set([begin]);
  const prior=new Map<number,number>();
  while(open.size) {
    let id=-1,best=Infinity;
    for(const key of open) {
      const rank=values.get(key)!+distance(points[key],points[end]);
      if(rank<best) { best=rank;id=key; }
    }
    if(id===end) {
      const path=[DOCK,points[end]];
      let prev=prior.get(end);
      while(prev!==undefined){path.push(points[prev]);prev=prior.get(prev);}
      const routePoints=[start,...path.reverse()];
      const length=routePoints.slice(1).reduce((sum,point,i)=>sum+distance(routePoints[i],point),0);
      const estimate=length/(30+15*throttle-7)*(1.55+.55*throttle);
      return { points:routePoints,estimate,hasEvidence:samples.length>0 };
    }
    open.delete(id);
    for (const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]) {
      const x=id%columns+dx,y=Math.floor(id/columns)+dy;
      if(x<0||x>=columns||y<0||y>=rows) continue;
      const key=y*columns+x;
      const value=values.get(id)!+step(points[id],points[key]);
      if(value<(values.get(key)??Infinity)) { values.set(key,value);prior.set(key,id);open.add(key); }
    }
  }
  return null;
}
