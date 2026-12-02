export const auroraGLSL = /* glsl */ `
  uniform bool showAurora;
  uniform float auroraTime;

  vec3 auroraCurtain(vec2 sky, float base, float height, float seed, float time, float pixelAngle) {
    float x = sky.x;
    // Broad folds move slowly, while vertical rays travel along the curtain.
    float fold = sin(x * 5.0 + seed + time * .24);
    float edge = base + .062 * fold
      + .031 * sin(x * 12.0 - seed + time * .39)
      + .009 * sin(x * 25.0 + seed - time * .34);
    float billow = surfaceNoise(vec2(x * 4.0 - time * .15, seed));
    float altitude = (sky.y - edge) / (height * mix(.65, 1.35, billow));

    float rayX = x + .050 * fold + .013 * sin(x * 13.0 + seed)
      + (.045 * fold - .018) * altitude;
    float filaments = surfaceNoise(vec2(rayX * 91.0 - time * 1.3, seed + 9.0));
    float fineRays = surfaceNoise(vec2(rayX * 213.0 + time * .9, seed));
    fineRays = mix(fineRays, .5, smoothstep(.3, 1.2, pixelAngle * 213.0));
    float rays = .24 + .95 * filaments * filaments + .35 * fineRays;
    float patches = mix(.23, 1.0, smoothstep(.12, .82,
      surfaceNoise(vec2(x * 9.0 - time * .31, seed + 2.0))));

    // The bright hem falls off quickly below the curtain. Red emission is softer and higher.
    float lower = smoothstep(-.075, .035, altitude);
    float body = lower * exp(-2.7 * max(altitude, 0.0)) * (1.0 - smoothstep(.72, 1.25, altitude));
    float crown = smoothstep(.23, .62, altitude) * exp(-1.6 * max(altitude, 0.0))
      * (1.0 - smoothstep(.82, 1.4, altitude));
    float haze = exp(-7.0 * abs(altitude - .08));
    vec3 green = mix(vec3(.015, .40, .12), vec3(.022, .31, .23), smoothstep(.0, .59, altitude));
    return patches * (rays * (green * body + vec3(.23, .052, .20) * crown)
      + vec3(.006, .038, .034) * haze);
  }

  vec3 auroraRadiance(vec3 ray) {
    // Negative world Z is north, matching the compass and minimap.
    float pixelAngle = length(fwidth(ray));
    if (ray.z > -.10 || ray.y < .018) return vec3(0.0);
    vec2 sky = vec2(atan(ray.x, -ray.z), asin(clamp(ray.y, 0.0, 1.0)));
    float window = (1.0 - smoothstep(.73, 1.29, abs(sky.x)))
      * smoothstep(.019, .13, sky.y);
    vec3 nearCurtain = auroraCurtain(sky, .20, .31, 1.7, auroraTime, pixelAngle);
    vec3 farCurtain = auroraCurtain(sky, .32, .24, 6.2, auroraTime * .77, pixelAngle);
    vec3 highCurtain = auroraCurtain(sky, .44, .29, 11.6, auroraTime * .63, pixelAngle);
    return window * (nearCurtain
      + farCurtain * (.29 + .34 * smoothstep(-.8, .45, sky.x))
      + highCurtain * .24 * (1.0 - smoothstep(-.37, .65, sky.x)));
  }
`;
