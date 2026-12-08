// rotate UV in surface space
vec2 rotatedUv = (1.0 - vUv) * uSurfaceSize;
float angle = radians(uRotation);
mat2 rotationMatrix = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
rotatedUv = rotationMatrix * (rotatedUv - 0.5 * uSurfaceSize) + 0.5 * uSurfaceSize;
vec2 cell = mod(rotatedUv, uTileSize) / uTileSize;
vec2 safeUv = clamp(cell, 1e-5, 1.0 - 1e-5);
vec2 tiledUv = rotatedUv / uTileSize; // repeat count

vec3 debug = texture2D(uColorMap, tiledUv).rgb * 0.8;

diffuseColor.rgb = debug;
