import { clamp, distance, WORLD, type Point } from '../../../shared/geometry';
import { blocked, waterAt } from '../../terrain';
import type { Vehicle } from '../../../shared/document';

export function maneuver(vehicle: Vehicle, target: Point, time: number, throttle: number, holdCourse = false) {
  const length=distance(vehicle.position,target);
  if (length<1) return { vehicle, time, collision:false };
  const speed=30+15*throttle;
  const direction={x:(target.x-vehicle.position.x)/length,y:(target.y-vehicle.position.y)/length};
  const flow=waterAt(vehicle.position,time).flow;
  const along=flow.x*direction.x+flow.y*direction.y;
  const cross=flow.y*direction.x-flow.x*direction.y;
  const groundSpeed=holdCourse ? Math.sqrt(speed*speed-cross*cross)+along : speed;
  const velocity=holdCourse ? {x:direction.x*groundSpeed,y:direction.y*groundSpeed}
    : {x:direction.x*speed+flow.x,y:direction.y*speed+flow.y};
  const dt=Math.min(1.2,length/groundSpeed);
  const heading=Math.atan2(velocity.y-flow.y,velocity.x-flow.x);
  const goal={
    x:clamp(vehicle.position.x+dt*velocity.x,12,WORLD.width-12),
    y:clamp(vehicle.position.y+dt*velocity.y,12,WORLD.height-12),
  };
  const n=Math.max(1,Math.ceil(distance(vehicle.position,goal)/8));
  let position=vehicle.position, collision=false, exposure=0;
  for(let i=1;i<=n;i++) {
    const p={ x:vehicle.position.x+(goal.x-vehicle.position.x)*i/n, y:vehicle.position.y+(goal.y-vehicle.position.y)*i/n };
    if(blocked(p)) { collision=true; break; }
    position=p;
    exposure+=waterAt(p,time+dt*i/n).wear/n;
  }
  return { vehicle: {
    position, heading, speed:distance(position,vehicle.position)/dt,
    charge:Math.max(0,vehicle.charge-dt*(1.55+.55*throttle)),
    hull:Math.max(0,vehicle.hull-9*exposure*dt-(collision?3.5:0)),
  }, time:time+dt, collision };
}
