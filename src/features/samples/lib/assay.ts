import type { Water } from '../../../shared/document';
export function assay(water: Water) {
  if(water.temperature>=14 && water.chemical>=2.1) return '活跃喷口';
  if(water.chemical>=1.25) return '热泉羽流';
  return '背景海水';
}
