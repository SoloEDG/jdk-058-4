import type { Channel, Reading } from '../../../shared/document';
import type { Point } from '../../../shared/geometry';
import { measure } from '../lib/measure';

export const scanCost = (channel: Channel) => channel==='thermal'?2:3;
export function newReading(position: Point,time: number,channel: Channel): Reading {
  const { water,range }=measure(position,time,channel);
  return { position,time,channel,range,temperature:water.temperature,chemical:water.chemical };
}
