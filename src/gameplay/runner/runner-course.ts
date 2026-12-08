import { randomFrom } from '../../world/terrain';

export type Lane = -1 | 0 | 1;
export type ObstacleKind = 'log' | 'boulder' | 'branch';
type TrackObstacle = { lane: Lane; kind: ObstacleKind; style: number };
type ObstacleRow = { at: number; obstacles: TrackObstacle[] };
const lanes = [-1, 0, 1] as const;
export const runnerChunkLength = 36;
export const branchClearance = 1.02;
export const branchHeight = 1.31;

export function isStormwood(index: number) {
  return index >= 3 && (index % 5 === 3 || index % 5 === 4);
}

export function runnerSpeed(distance: number) {
  return Math.min(17, 6.8 + distance * .022);
}

export function runnerChunkLayout(index: number) {
  const random = randomFrom(843291 + index * 2137);
  const rows: ObstacleRow[] = [];
  if (index < 0) return { rows, amber: [] };
  const pickLane = () => lanes[Math.floor(random() * lanes.length)];
  const make = (lane: Lane, kind: ObstacleKind) => ({ lane, kind, style: random() });
  const groundObstacle = () => random() < .48 ? 'log' : 'boulder';
  const chooseOtherLane = (lane: Lane) => lanes.filter(other => other !== lane)[Math.floor(random() * 2)];

  if (index > 0) {
    const first = pickLane();
    const obstacles = [make(first, groundObstacle())];
    if (index >= 3 && random() < .68) obstacles.push(make(chooseOtherLane(first), groundObstacle()));
    rows.push({ at: 6, obstacles });
  }

  let route: TrackObstacle;
  if (index === 0) {
    route = make(0, 'log');
    rows.push({ at: 18, obstacles: [route] });
  } else if (index === 1) {
    route = make(0, 'branch');
    rows.push({ at: 18, obstacles: [route] });
  } else if (isStormwood(index)) {
    const rockLane = pickLane();
    const logLane = chooseOtherLane(rockLane);
    const branchLane = lanes.find(lane => lane !== rockLane && lane !== logLane)!;
    const trunk = make(logLane, 'log');
    const branch = make(branchLane, 'branch');
    route = index % 2 === 0 ? branch : trunk;
    rows.push({ at: 18, obstacles: [make(rockLane, 'boulder'), trunk, branch] });
  } else {
    route = make(pickLane(), random() < .52 ? 'log' : 'branch');
    const obstacles = [route];
    if (index >= 2 && random() < .68) obstacles.push(make(chooseOtherLane(route.lane), groundObstacle()));
    rows.push({ at: 18, obstacles });
  }

  const amber = [
    { at: 10.6, y: .68, lane: route.lane },
    { at: 14.15, y: .68, lane: route.lane },
    { at: 18, y: route.kind === 'log' ? 1.39 : .53, lane: route.lane },
    { at: 20.6, y: .73, lane: route.lane },
  ];
  return { rows, amber };
}
