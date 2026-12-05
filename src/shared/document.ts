import type { Point } from './geometry';

export type Vehicle = {
  position: Point; charge: number; hull: number; heading: number; speed: number;
};
export type Water = { temperature: number; chemical: number; turbidity: number; wear: number; flow: Point };
export type Channel = 'thermal' | 'chemical';
export type Reading = { position: Point; temperature: number; chemical: number; time: number; channel: Channel; range: number };
export type Sample = { position: Point; temperature: number; chemical: number; time: number; id: number; verdict: string };
export type Route = { points: Point[]; estimate: number; hasEvidence: boolean };
export type Event = { time: number; type: 'dive' | 'scan' | 'sample' | 'route' | 'dock' | 'lost'; text: string; position: Point };
export type Dive = {
  vehicle: Vehicle; time: number; readings: Reading[]; samples: Sample[];
  events: Event[]; trail: Point[]; route: Route | null; outcome: 'active' | 'returned' | 'lost';
};
