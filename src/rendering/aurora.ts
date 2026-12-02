export const auroraDefaults = {
  auroraBrightness: 100,
  auroraWidth: 100,
  auroraRays: 16,
  auroraViolet: 25,
  auroraSpeed: 65,
};

export type AuroraTuning = typeof auroraDefaults;

export const auroraGLSL = /* glsl */ `
  uniform bool showAurora;
  uniform float auroraTime;
  uniform float auroraBrightness, auroraWidth, auroraRays, auroraViolet;

  vec3 auroraCurtain(vec2 sky, float base, float height, float seed, float time, float pixelAngle) {
    float x = sky.x;
    float fold = sin(x * 5.0 + seed + time * .24);
    float edge = base + .062 * fold
      + .031 * sin(x * 12.0 - seed + time * .39)
      + .010 * sin(x * 20.0 + seed - time * .27);
    float billow = surfaceNoise(vec2(x * 3.8 - time * .15, seed));
    float altitude = (sky.y - edge) / (height * auroraWidth * mix(.7, 1.32, billow));

    // Break up the long vertical lines with a slow curl and patches of diffuse light.
    float drift = x * 5.5 - time * .24;
    float patches = mix(.32, 1.0, smoothstep(.12, .85,
      surfaceNoise(vec2(drift + altitude * .65, seed + altitude * 1.8))));
    if (auroraRays > 0.0) {
      float rayX = x + .05 * fold + .022 * sin(x * 12.0 - altitude * 2.5 + seed);
      float filaments = surfaceNoise(vec2(rayX * 73.0 - time * .66, seed + altitude * 1.4));
      float focus = 1.0 - smoothstep(.24, .93, altitude);
      float detail = 1.0 - smoothstep(.45, 1.5, pixelAngle * 73.0);
      patches *= 1.0 + (filaments - .5) * 1.8 * auroraRays * focus * detail;
    }

    float lower = smoothstep(-.17, .075, altitude);
    float body = lower * exp(-1.55 * max(altitude, 0.0)) * (1.0 - smoothstep(.58, 1.18, altitude));
    float crown = smoothstep(.32, .62, altitude) * exp(-1.1 * max(altitude, 0.0))
      * (1.0 - smoothstep(.88, 1.38, altitude));
    float haze = exp(-4.0 * abs(altitude - .19));
    vec3 green = mix(vec3(.024, .36, .088), vec3(.013, .26, .135), smoothstep(.10, .72, altitude));
    return patches * (green * body + vec3(.24, .045, .18) * crown * auroraViolet
      + vec3(.009, .032, .022) * haze);
  }

  vec3 auroraRadiance(vec3 ray) {
    // Negative world Z is north, matching the compass and minimap.
    float pixelAngle = length(fwidth(ray));
    if (auroraBrightness <= 0.0 || ray.z > -.10 || ray.y < .018) return vec3(0.0);
    vec2 sky = vec2(atan(ray.x, -ray.z), asin(clamp(ray.y, 0.0, 1.0)));
    float window = (1.0 - smoothstep(.73, 1.29, abs(sky.x)))
      * smoothstep(.019, .13, sky.y);
    vec3 nearCurtain = auroraCurtain(sky, .18, .34, 1.7, auroraTime, pixelAngle);
    vec3 farCurtain = auroraCurtain(sky, .31, .28, 6.2, auroraTime * .77, pixelAngle);
    vec3 highCurtain = auroraCurtain(sky, .44, .29, 11.6, auroraTime * .63, pixelAngle);
    return auroraBrightness * window * (nearCurtain
      + farCurtain * (.25 + .24 * smoothstep(-.8, .45, sky.x))
      + highCurtain * .16 * (1.0 - smoothstep(-.37, .65, sky.x)));
  }
`;
