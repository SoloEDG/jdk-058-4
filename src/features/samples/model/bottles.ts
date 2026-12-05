import type { Dive, Sample } from '../../../shared/document';
import { waterAt } from '../../terrain';
import { assay } from '../lib/assay';

export const bottleCount=4;
export function collect(dive: Dive): Sample {
  const position=dive.vehicle.position;
  const water=waterAt(position,dive.time);
  return { position,time:dive.time,id:dive.samples.length+1,temperature:water.temperature,chemical:water.chemical,verdict:assay(water) };
}
