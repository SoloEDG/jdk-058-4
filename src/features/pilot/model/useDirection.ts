import { useEffect } from 'react';
import { DIRECTION, type Point } from '../../../shared/geometry';

export function useDirection(move: (p: Point) => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKey=(event: KeyboardEvent) => {
      const target=event.target;
      if(target instanceof HTMLElement && ['INPUT','BUTTON','SELECT','TEXTAREA'].includes(target.tagName)) return;
      const p=DIRECTION[event.key];
      if(p&&!event.metaKey&&!event.ctrlKey&&!event.altKey) { event.preventDefault(); move(p); }
    };
    window.addEventListener('keydown',onKey);
    return () => window.removeEventListener('keydown',onKey);
  },[move,enabled]);
}
