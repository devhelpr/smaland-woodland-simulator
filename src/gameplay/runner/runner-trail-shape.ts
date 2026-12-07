import { MathUtils } from 'three';

export function trailX(distance: number) {
  return 3.8 * Math.sin(distance * .030) + 1.05 * Math.sin(distance * .088);
}

export function trailHeight(distance: number, offset = 0) {
  const verge = MathUtils.smoothstep(Math.abs(offset), 2.8, 13);
  return .8 * Math.sin(distance * .042) + .43 * Math.sin(distance * .109)
    + verge * (1.1 + 1.15 * Math.sin(offset * .32 + distance * .08) + .75 * Math.cos(distance * .17));
}

export function laneOffset(lane: number) {
  return lane * 1.65;
}
