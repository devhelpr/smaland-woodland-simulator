import { MathUtils } from 'three';
import { markMoving } from '../../rendering/shader-library';
import type { MessageKey } from '../../ui/i18n';
import { randomFrom } from '../../world/terrain';
import { makeFallbackAnimalModels } from './runner-animal-fallback';
import type { AnimalKind, AnimalModelFactory } from './runner-animal-models';
import { laneOffset, trailHeight, trailX } from './runner-trail-shape';

const patterns = {
  moose: { direction: 'front', width: .48, depth: 1.24, height: 2, speed: .85, gait: 3.5 },
  fox: { direction: 'front', width: .25, depth: .62, height: .56, speed: 1.30, gait: 7.1 },
  deer: { direction: 'side', width: .36, depth: .94, height: 1.57, speed: .67, gait: 4.8 },
  boar: { direction: 'side', width: .36, depth: .90, height: 1.15, speed: .63, gait: 5.2 },
};
const wildlife: AnimalKind[] = ['moose', 'deer', 'fox', 'boar'];

export const animalNames = {
  moose: 'runnerMoose', deer: 'runnerDeer', fox: 'runnerFox', boar: 'runnerBoar',
} satisfies Record<AnimalKind, MessageKey>;

export type WildlifeWarning = {
  kind: AnimalKind;
  direction: 'runnerChargeAhead' | 'runnerChargeLeft' | 'runnerChargeRight';
};

export function makeWildlife(makeModel: AnimalModelFactory = makeFallbackAnimalModels()) {

  return function makeSlot() {
    const models = new Map<AnimalKind, ReturnType<typeof makeModel>>();

    return function encounter(index: number, anchor: number) {
      const random = randomFrom(99271 + index * 2849);
      const kind = index < wildlife.length ? wildlife[index] : wildlife[Math.floor(random() * wildlife.length)];
      const { direction, width, depth, height, speed, gait } = patterns[kind];
      const front = direction === 'front';
      const side = random() < .5 ? -1 : 1;
      const lane = index === 0 ? 0 : Math.floor(random() * 3) - 1;
      const chargeStart = anchor - (front ? 12 : 8);
      const warningStart = anchor - (index === 0 ? 10 : 18);
      const threat = {
        kind,
        direction: front ? 'runnerChargeAhead' : side < 0 ? 'runnerChargeLeft' : 'runnerChargeRight',
      } satisfies WildlifeWarning;
      const pose = { x: 0, offset: 0, at: 0, yaw: 0, effort: 0, travel: 0 };

      function sample(distance: number) {
        const advance = Math.max(0, distance - chargeStart);
        // The charge stays on a readable path after it starts.
        const acceleration = MathUtils.smoothstep(advance, 0, 2.5);
        const travel = Math.max(0, advance - 1.25 * acceleration);
        const across = Math.min(7.7, travel * speed);
        pose.at = front ? anchor + 5 - travel * speed : anchor + .9 - across * (kind === 'boar' ? .40 : .05);
        pose.offset = front ? laneOffset(lane) : side * (3.85 - across);
        pose.x = trailX(pose.at) + pose.offset;
        const dx = trailX(pose.at - 1) - trailX(pose.at);
        pose.yaw = front ? Math.atan2(dx, 1) : Math.atan2(-side, kind === 'boar' ? .40 : .05);
        pose.effort = acceleration;
        pose.travel = travel;
      }

      let model = models.get(kind);
      if (!model) {
        model = makeModel(kind);
        models.set(kind, model);
      }
      const { root, pose: animate } = model;
      root.name = kind;
      markMoving(root);
      function draw(distance: number, origin: number) {
        sample(distance);
        root.visible = pose.at > distance - 7 && pose.at < distance + 94 && (front || pose.offset * side > -3.8);
        root.position.set(pose.x, trailHeight(pose.at, pose.offset), origin - pose.at);
        root.rotation.y = pose.yaw;
        animate(pose.travel * speed * gait + distance * .12,
          pose.effort, distance >= warningStart);
      }

      function hits(distance: number, x: number, jumpHeight: number) {
        sample(distance);
        const dx = x - pose.x, dz = pose.at - distance;
        const sin = Math.sin(pose.yaw), cos = Math.cos(pose.yaw);
        return Math.abs(dx * cos - dz * sin) < width + .22
          && Math.abs(dx * sin + dz * cos) < depth + .22
          && jumpHeight < height;
      }

      function warning(distance: number) {
        if (distance < warningStart) return;
        sample(distance);
        if (pose.at + 1.5 >= distance) return threat;
      }

      return { kind, model: root, draw, hits, warning };
    };
  }
}
