import { useEffect, useRef } from 'react';

export function Sweep({ samples, identified }: { samples: number[]; identified: boolean }) {
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const ctx=ref.current?.getContext('2d');
    if(!ctx) return;
    ctx.clearRect(0,0,112,112);
    ctx.strokeStyle='#346373';ctx.lineWidth=1;
    for(const r of [17,30,44]) {ctx.beginPath();ctx.arc(56,56,r,0,Math.PI*2);ctx.stroke();}
    for(let i=0;i<8;i++) {
      const a=i*Math.PI/4;
      ctx.beginPath();ctx.moveTo(56,56);ctx.lineTo(56+Math.cos(a)*46,56+Math.sin(a)*46);ctx.stroke();
      if(identified) {
        ctx.strokeStyle='#8ef0d0';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(56,56);
        ctx.lineTo(56+Math.cos(a)*samples[i]*43,56+Math.sin(a)*samples[i]*43);ctx.stroke();
        ctx.strokeStyle='#346373';ctx.lineWidth=1;
      }
    }
    ctx.fillStyle='#b3eedf';ctx.fillRect(54,54,4,4);
  },[samples,identified]);
  return <canvas ref={ref} width="112" height="112" aria-label={identified?'最近扫描方向强度，从东起顺时针，'+samples.map(n=>Math.round(n*100)+'%').join('，'):'等待传感器扫描'}/>;
}
