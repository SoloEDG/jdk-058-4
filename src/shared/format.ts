export const clock = (time: number) => {
  const seconds = Math.floor(time);
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
};
export const location = (x: number, y: number) => `E ${Math.round(x)} · N ${Math.round(560 - y)}`;
