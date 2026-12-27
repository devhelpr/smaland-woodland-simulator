import { Vector3 } from 'three';
import { sunsetOverlook } from '../world/landmarks';

export const highCloudDefaults = {
  noctilucentBrightness: 100,
  noctilucentRipples: 60,
  noctilucentSpeed: 50,
  nacreousBrightness: 100,
  nacreousIridescence: 75,
  nacreousSpeed: 50,
};

export type HighCloudTuning = typeof highCloudDefaults;

/** The sun has just set behind the lake, so the brightest part of the twilight lies there. */
export const afterglowDirection = new Vector3(Math.sin(sunsetOverlook.azimuth), .42, Math.cos(sunsetOverlook.azimuth)).normalize();

/**
 * Ice clouds far above the weather, still in sunlight after dark. Noctilucent clouds float at 82 km and show up
 * low in the north on summer nights. Nacreous clouds form at 22 km in winter and split the light into pastel bands.
 * Needs `surfaceNoise` and `cloudNoise`.
 */
export const highCloudGLSL = /* glsl */ `
  uniform bool showNoctilucent, showNacreous;
  uniform float highCloudTime, highCloudBrightness, noctilucentRipples, nacreousIridescence;
  uniform vec3 afterglowDirection;

  /** Kilometers over the ground to the point where the ray meets a layer at the given height. */
  vec2 highLayer(vec3 ray, float height) {
    const float earth = 6371.0;
    float along = earth * max(ray.y, 0.0);
    return ray.xz * (sqrt(along * along + 2.0 * earth * height + height * height) - along);
  }

  float bearingFrom(vec3 ray, vec2 center) {
    return acos(clamp(dot(normalize(ray.xz + vec2(.00001, 0.0)), normalize(center)), -1.0, 1.0));
  }

  vec3 noctilucentSky(vec3 ray) {
    float height = max(ray.y, 0.0);
    // The midnight sun stands a little below the northern horizon. Negative world Z is north.
    float north = .5 + .5 * cos(bearingFrom(ray, vec2(0.0, -1.0)));
    vec3 color = mix(vec3(.0065,.0145,.034), vec3(.0022,.0050,.0155), smoothstep(0.0, .75, height));
    color += north * north * (vec3(.012,.040,.062) * exp(-height * 5.5)
      + vec3(.105,.046,.010) * exp(-height * 17.0));
    return color;
  }

  vec3 noctilucentClouds(vec3 ray) {
    vec2 ground = highLayer(ray, 82.0);
    float footprint = length(fwidth(ground));
    float elevation = asin(clamp(ray.y, 0.0, 1.0));
    float window = smoothstep(.025, .13, elevation) * (1.0 - smoothstep(.40, .86, elevation))
      * (1.0 - smoothstep(.80, 1.55, bearingFrom(ray, vec2(0.0, -1.0))));
    if (window <= 0.0) return vec3(0.0);

    vec2 p = ground + highCloudTime * vec2(.62, .24);
    vec2 swirl = vec2(cloudNoise(p / 105.0), cloudNoise(p / 105.0 + 31.7)) - .5;
    vec2 q = mat2(.91, .42, -.42, .91) * (p + swirl * 95.0);
    float veil = smoothstep(.30, .66, cloudNoise(q / 150.0 + 4.3));
    // Long bands cross the veil. Short gravity waves run between them like ribs in sand.
    float streak = cloudNoise(vec2(q.x / 120.0, q.y / 24.0));
    float bands = pow(1.0 - abs(2.0 * streak - 1.0), 5.0);
    float patches = smoothstep(.38, .68, surfaceNoise(p / 48.0 + 11.0));
    float wave = .5 + .5 * sin(dot(p + swirl * 34.0, vec2(.50, .87)) * .74 + highCloudTime * .10);
    float detail = 1.0 - smoothstep(1.2, 4.2, footprint);
    float ribs = mix(1.0, .25 + 1.35 * wave * wave, noctilucentRipples * patches * detail);
    float density = veil * (.16 + .84 * bands) * ribs;

    vec3 tint = mix(vec3(.46,.58,.55), vec3(.20,.50,.80), smoothstep(.06, .36, elevation));
    return tint * density * window * highCloudBrightness * .85;
  }

  vec3 nacreousSky(vec3 ray) {
    float height = max(ray.y, 0.0);
    float toward = .5 + .5 * cos(bearingFrom(ray, afterglowDirection.xz));
    vec3 color = mix(vec3(.046,.072,.118), vec3(.010,.026,.070), smoothstep(0.0, .65, height));
    // Orange at the horizon turns through pale yellow into the blue above.
    color += toward * toward * (vec3(.34,.115,.022) * exp(-height * 15.0) + vec3(.105,.080,.040) * exp(-height * 5.5));
    // Opposite the sun, the pink belt sits above the horizon.
    color += (1.0 - toward) * vec3(.022,.009,.012) * exp(-pow((height - .16) * 9.0, 2.0));
    return color;
  }

  vec3 nacreousClouds(vec3 ray, vec3 sky) {
    vec2 ground = highLayer(ray, 22.0);
    float footprint = length(fwidth(ground));
    float elevation = asin(clamp(ray.y, 0.0, 1.0));
    float bearing = bearingFrom(ray, afterglowDirection.xz);
    float window = smoothstep(.05, .16, elevation) * (1.0 - smoothstep(.60, 1.05, elevation))
      * (1.0 - smoothstep(.85, 1.75, bearing));
    if (window <= 0.0) return sky;

    // Air flows through these mountain waves while the clouds themselves barely move.
    vec2 p = ground + highCloudTime * vec2(.035, .012);
    vec2 bend = vec2(surfaceNoise(p / 41.0), surfaceNoise(p / 41.0 + 17.0)) - .5;
    // The lenses line up across the wind, roughly north to south.
    vec2 q = mat2(.23, .97, -.97, .23) * p + bend * vec2(6.0, 9.0) + vec2(0.0, 24.0);
    float group = smoothstep(.28, .62, surfaceNoise(q / vec2(64.0, 27.0) + 5.2));
    float lens = surfaceNoise(q / vec2(37.0, 10.5) + 2.6) * .64
      + surfaceNoise(mat2(.995, .10, -.10, .995) * q / vec2(16.0, 4.7) + 9.1) * .36;
    lens *= mix(.62, 1.0, group);
    // Fine silk threads run along each lens.
    float threads = 1.0 - smoothstep(.35, 1.6, footprint);
    float silk = mix(.5, cloudNoise(q / vec2(21.0, 1.7) + bend * 3.0), threads);
    float body = smoothstep(.40, .80, lens + (silk - .5) * .10);
    float opacity = (1.0 - exp(-body * (1.4 + 2.0 * silk))) * window;

    // Ice crystals of nearly equal size diffract the light of the sun below the horizon. Crystals grow from the
    // edge of a lens to its core, so the colors follow the outline. Repeated scattering turns the core white.
    vec3 sun = normalize(vec3(afterglowDirection.x, -.075 * length(afterglowDirection.xz), afterglowDirection.z));
    float alignment = clamp(dot(ray, sun), -1.0, 1.0);
    float crystal = mix(1.05, 2.25, smoothstep(.36, .80, lens)) + (silk - .5) * .12;
    vec3 order = crystal * sqrt(1.0 - alignment * alignment) / vec3(.63, .53, .455);
    float purity = nacreousIridescence * mix(.68, .10, body) * exp(-.16 * order.g);
    vec3 tint = 1.0 + purity * cos(6.28318 * order);
    tint /= dot(tint, vec3(.2126, .7152, .0722));

    // Low clouds are lit through more air, which warms their light.
    vec3 sunlight = mix(vec3(1.0,.80,.60), vec3(.94,.96,1.0), smoothstep(.10, .42, elevation));
    float forward = .34 + .66 * exp(-3.2 * (1.0 - alignment));
    vec3 light = sunlight * tint * forward * mix(.82, 1.12, silk) * highCloudBrightness * .72;
    return mix(sky, sky * .45 + light, opacity);
  }
`;
