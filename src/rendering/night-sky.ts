import { Vector3 } from 'three';

// Keep the full moon above the opening in the canopy at the start of the walk.
export const moonDirection = new Vector3(-.010, .334, -.942).normalize();

export const nightSkyGLSL = /* glsl */ `
  uniform vec3 moonDirection;

  float starHash(vec2 cell) {
    vec3 hash = fract(vec3(cell.xyx) * .1031);
    hash += dot(hash, hash.yzx + 33.33);
    return fract((hash.x + hash.y) * hash.z);
  }

  vec3 nightRadiance(vec3 ray) {
    float height = max(ray.y, 0.0);
    float skyFade = 1.0 - smoothstep(0.0, .35, -ray.y);
    float alignment = max(dot(ray, moonDirection), 0.0);
    float halo = pow(alignment, 150.0);
    vec3 color = mix(vec3(.0021,.0038,.0085), vec3(.0009,.0016,.0045), smoothstep(0.0,.8,height));
    bool twilight = showNoctilucent || showNacreous;
    if (showNoctilucent) color = noctilucentSky(ray) + noctilucentClouds(ray);
    if (showNacreous) color = nacreousClouds(ray, nacreousSky(ray));
    color *= skyFade;
    // The moon is below the horizon while the high clouds are lit.
    if (twilight) halo = 0.0;
    else color += skyFade * vec3(.010,.014,.022) * (halo + .15 * pow(alignment, 9.0));
    if (showAurora) color += auroraRadiance(ray);

    // A fixed star field with varied magnitudes and subtle temperature differences.
    vec2 grid = ray.xz * (115.0 / (1.0 + height));
    vec2 cell = floor(grid);
    vec2 center = .25 + .5 * vec2(starHash(cell + 17.0), starHash(cell + 63.0));
    float magnitude = pow(starHash(cell + 41.0), 5.0);
    float radius = mix(.027, .09, magnitude);
    float pixel = clamp(length(fwidth(grid)) * .45, .012, .15);
    float star = 1.0 - smoothstep(max(0.0, radius - pixel), radius + pixel, length(fract(grid) - center));
    vec3 starTint = mix(vec3(1.0,.80,.65), vec3(.68,.81,1.0), starHash(cell + 6.0));
    color += starTint * (.013 + .62 * magnitude) * star
      * step(.67, starHash(cell)) * smoothstep(.01,.19,height) * (1.0 - .88 * halo)
      * (showNacreous ? .025 : showNoctilucent ? .55 : 1.0);
    if (twilight) return color;

    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), moonDirection));
    vec3 up = cross(moonDirection, right);
    // Enlarge the apparent disc so its surface is readable at the walking camera's field of view.
    vec2 moon = vec2(dot(ray, right), dot(ray, up)) / .024;
    float distanceToMoon = length(moon);
    float edge = clamp(fwidth(distanceToMoon) * .65, .006, .22);
    float disk = (1.0 - smoothstep(1.0-edge, 1.0+edge, distanceToMoon)) * step(.99, alignment);
    if (disk > 0.0 && !capture) {
      // Vary the albedo of the maria and highlands without darkening the lunar limb.
      float detail = surfaceNoise(moon * 6.5 + 2.7) * .66 + surfaceNoise(moon * 18.0) * .34;
      float maria = max(exp(-5.0 * dot(moon + vec2(.37,-.22), moon + vec2(.37,-.22))),
        .85 * exp(-7.0 * dot(moon - vec2(.30,.38), moon - vec2(.30,.38))));
      float albedo = mix(.98, .44, smoothstep(.34,.75,maria + (detail-.5)*.49));
      color = mix(color, vec3(1.30,1.25,1.15) * albedo * mix(.79,1.12,detail), disk);
    }
    return color;
  }
`;
