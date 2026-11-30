import * as THREE from 'three';
import { skyCoefficients, solarElevations, solarRadiance } from './sky-radiance-data';

export const solarRadius = THREE.MathUtils.degToRad(.255);

export function calculateSkyCoefficients(result: THREE.Vector3[], elevation: number, turbidity: number) {
  const x = Math.cbrt(elevation / 90);
  const inverse = 1 - x;
  const weights = [inverse ** 5, 5 * inverse ** 4 * x, 10 * inverse ** 3 * x ** 2,
    10 * inverse ** 2 * x ** 3, 5 * inverse * x ** 4, x ** 5];
  const low = Math.floor(turbidity) - 1;
  const high = Math.min(low + 1, 9);
  const blend = turbidity - (low + 1);
  // Evaluate the quintic fit on the CPU when settings change, then upload one RGB vector per parameter.
  for (let parameter = 0; parameter < result.length; parameter++) {
    for (let channel = 0; channel < 3; channel++) {
      const offset = channel * 600 + parameter;
      let value = 0;
      for (let point = 0; point < 6; point++) {
        const a = skyCoefficients[offset + low * 60 + point * 10];
        const b = skyCoefficients[offset + high * 60 + point * 10];
        value += weights[point] * THREE.MathUtils.lerp(a, b, blend);
      }
      result[parameter].setComponent(channel, value);
    }
  }
}

export function sampleSolarRadiance(result: THREE.Color, elevation: number, turbidity: number) {
  const upper = Math.max(1, solarElevations.findIndex(value => value >= elevation));
  const lower = upper - 1;
  const fraction = (elevation - solarElevations[lower]) / (solarElevations[upper] - solarElevations[lower]);
  const low = Math.floor(turbidity) - 1;
  const high = Math.min(low + 1, 9);
  const blend = turbidity - (low + 1);
  const channel = (offset: number) => {
    const lowRow = low * solarElevations.length * 3 + offset;
    const highRow = high * solarElevations.length * 3 + offset;
    const a = THREE.MathUtils.lerp(solarRadiance[lowRow + lower * 3], solarRadiance[lowRow + upper * 3], fraction);
    const b = THREE.MathUtils.lerp(solarRadiance[highRow + lower * 3], solarRadiance[highRow + upper * 3], fraction);
    return Math.max(0, THREE.MathUtils.lerp(a, b, blend));
  };
  result.setRGB(channel(0), channel(1), channel(2));
}

export function apparentSolarElevation(trueElevation: number) {
  // Bennett's standard-atmosphere approximation takes apparent altitude. Invert it
  // for each edge of the disk so differential refraction flattens it near the horizon.
  let low = trueElevation, high = trueElevation + 1;
  for (let i = 0; i < 16; i++) {
    const apparent = (low + high) * .5;
    const angle = THREE.MathUtils.degToRad(apparent + 7.31 / (apparent + 4.4));
    const unrefracted = apparent - 1 / (60 * Math.tan(angle));
    if (unrefracted < trueElevation) low = apparent;
    else high = apparent;
  }
  return (low + high) * .5;
}
