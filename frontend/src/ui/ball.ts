/**
 * The ball of slices, wherever it is drawn: the one of the opening (app/openingBall.ts) and those of
 * the projects page (pages/home/ball.ts). Its slices are rows of points around an axis, each known
 * from its number; its light is a studio around it, with a window on its left.
 */

export const SLICES = 7;
/** How thick a slice is, the ball going from -1 to 1 */
export const SLICE = 2 / SLICES;

/** Rows of a slice, from the middle of its lower face to the middle of its upper one, its rounded edge being drawn with `arc` rows on each side. */
export const rowsOf = (arc: number) => 2 * arc + 2;

/** Two triangles for each square of the rows, slice after slice: one shares nothing with the next. */
export function ballFaces(rows: number, around: number): Uint16Array {
  const faces = new Uint16Array(SLICES * (rows - 1) * (around - 1) * 6);
  let at = 0;
  for (let row = 0; row < SLICES * rows; row++) {
    if (row % rows === rows - 1) continue;
    for (let k = 0; k < around - 1; k++) {
      const a = row * around + k,
        b = a + around;
      faces.set([a, b, a + 1, a + 1, b, b + 1], at);
      at += 6;
    }
  }
  return faces;
}

/** A row of a slice (`c`: its radius, half its height, the radius of its edge), seen from its middle: where it is, and which way it looks. */
export const sliceRow = (arc: number) => `
void sliceRow(int r, vec3 c, out vec2 p, out vec2 way) {
  float low = r <= ${arc} ? -1. : 1., e = 1.570796327 * float(r <= ${arc} ? ${arc} - r : r - ${arc + 1}) / ${(arc - 1).toFixed(1)};
  bool middle = r == 0 || r == ${2 * arc + 1};
  way = middle ? vec2(0., low) : vec2(cos(e), low * sin(e));
  p = middle ? vec2(0., low * c.y) : vec2(c.x - c.z + c.z * way.x, low * (c.y - c.z) + c.z * way.y);
}`;

/** How a point of it is lit; `float shape(vec3)`, how far a point is from its surface, comes before. */
export const BALL_LIGHT = `
const vec3 LIGHT = normalize(vec3(-.45, .82, .62));
// the studio around it: a pale sky, a large window on the left, a strip of light on the right
vec3 studio(vec3 d) {
  vec3 c = mix(vec3(.10, .17, .14), vec3(.92, .98, .95), smoothstep(-.5, .95, d.y));
  c += 1.3 * smoothstep(0., .16, .46 - abs(d.x + .42)) * smoothstep(0., .16, .34 - abs(d.y - .58));
  return c + .42 * smoothstep(0., .16, .17 - abs(d.x - .78)) * smoothstep(-.7, .2, d.y);
}
// how much of the light reaches a point: followed towards it, until out of the ball (the square of how far that is)
float reached(vec3 q, vec3 light, float out2) {
  float s = 1., h = .03;
  for (int i = 0; i < 12; i++) {
    vec3 at = q + light * h;
    if (dot(at, at) > out2) break;
    float d = shape(at);
    s = min(s, 9. * d / h);
    h += clamp(d, .03, .22);
    if (s < .02) break;
  }
  return clamp(s, 0., 1.);
}
// its paint, how bright it is in full light, the point, the way it looks, the eye; all but the studio is seen from the ball
vec3 lit(vec3 paint, vec3 bright, vec3 q, vec3 n, vec3 eye, mat3 turn, float out2) {
  vec3 light = LIGHT * turn;
  float w = .5 + .5 * dot(n, light), sun = reached(q + n * .012, light, out2);
  float open = .5 * clamp(shape(q + n * .18) / .18, 0., 1.) + .5 * clamp(shape(q + n * .06) / .06, 0., 1.);
  float facing = abs(dot(n, eye)), gloss = .55, shine = max(0., dot(n, normalize(light - eye)));
  vec3 c = paint * mix(vec3(.42, .50, .47), bright, w * w * mix(.42, 1., sun)) * mix(.34, 1., open);
  c += paint * .55 * pow(1. - facing, 2.5) * open;
  c += studio(turn * reflect(eye, n)) * (.045 + .955 * pow(1. - facing, 5.)) * gloss * mix(.35, 1., open);
  return c + gloss * (.20 * pow(shine, 46.) + .075 * pow(shine, 9.)) * mix(.25, 1., sun);
}`;
