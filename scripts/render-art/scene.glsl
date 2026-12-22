#version 300 es
// Kukkut's 3D pictures: soft shapes described by distance functions and lit once, so the whole set matches.
// OBJ picks the picture. Colours follow src/app/theme/theme.css. Rendered by render.mjs.
precision highp float;
uniform vec2 size;
out vec4 result;

const float GROUND = -1.25;

float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float ball(vec3 p, float r) { return length(p) - r; }
float ell(vec3 p, vec3 r) { float k0 = length(p / r), k1 = length(p / (r * r)); return k0 * (k0 - 1.) / k1; }
float cap(vec3 p, vec3 a, vec3 b, float r1, float r2) { vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * h) - mix(r1, r2, h); }
float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float cyl(vec3 p, float h, float r, float e) { vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h) + e; return min(max(d.x, d.y), 0.) + length(max(d, 0.)) - e; }
float cone(vec3 p, float h, float r1, float r2, float e) {
  vec2 q = vec2(length(p.xz), p.y); r1 -= e; r2 -= e; h -= e;
  vec2 k1 = vec2(r2, h), k2 = vec2(r2 - r1, 2. * h);
  vec2 ca = vec2(q.x - min(q.x, q.y < 0. ? r1 : r2), abs(q.y) - h);
  vec2 cb = q - k1 + k2 * clamp(dot(k1 - q, k2) / dot(k2, k2), 0., 1.);
  return (cb.x < 0. && ca.y < 0. ? -1. : 1.) * sqrt(min(dot(ca, ca), dot(cb, cb))) - e;
}
float egg(vec3 p, float r) { p.y *= p.y > 0. ? .74 : .95; return (length(p) - r) * .8; }

struct Hit { float d; vec3 c; float gloss; };
Hit both(Hit a, Hit b) { if (a.d < b.d) return a; return b; }

const vec3 YOLK = vec3(1., .62, .06), RED = vec3(.83, .1, .07), LEG = vec3(.95, .43, .05), GREEN = vec3(.035, .3, .12), WHITE = vec3(.95, .92, .84),
  STEEL = vec3(.5, .6, .63), INK = vec3(.02, .035, .03), SHELL = vec3(.93, .68, .48), WOOD = vec3(.5, .28, .12), PAPER = vec3(.96, .95, .92);

// kind: 0 layer, 1 broiler, 2 desi. She faces +x.
Hit hen(vec3 p, int kind) {
  vec3 body = kind == 0 ? vec3(.62, .2, .055) : kind == 1 ? vec3(.95, .91, .83) : vec3(.86, .43, .08);
  vec3 wing = kind == 0 ? vec3(.4, .11, .03) : kind == 1 ? vec3(.84, .77, .65) : vec3(.3, .12, .035);
  vec3 tail = kind == 0 ? vec3(.27, .065, .02) : kind == 1 ? vec3(.88, .82, .71) : vec3(.02, .13, .09);
  float fat = kind == 1 ? 1.12 : kind == 0 ? 1. : .92;
  vec3 q = vec3(p.x, p.y, abs(p.z));
  float d = ell(p - vec3(-.05, -.15, 0), vec3(.92, .72 * fat, .68 * fat));
  d = smin(d, ball(p - vec3(.38, -.05, 0), .56 * fat), .35);
  d = smin(d, cap(p, vec3(.45, .2, 0), vec3(.68, .86, 0), .4, .27), .4);
  d = smin(d, ball(p - vec3(.72, .98, 0), .335), .16);
  d = smin(d, cap(p, vec3(-.6, 0, 0), vec3(-.98, .38, 0), .34, .16), .4);
  Hit h = Hit(d, body, .12);
  // tail feathers
  float t = 9.;
  for (int i = 0; i < 4; i++) {
    float f = float(i), len = kind == 2 ? .98 - f * .1 : .62 - f * .05;
    vec3 r = p - vec3(-.84, .22, 0); r.xy = rot(-(.42 + f * .33)) * r.xy;
    if (kind == 2) r.y += r.x * r.x * .35;
    t = smin(t, ell(r - vec3(-len * .62, 0, 0), vec3(len, .17, .13 + f * .015)), .06);
  }
  h = both(h, Hit(t * .85, tail, .3));
  // wing, with three feather ends
  vec3 w = q - vec3(-.08, -.08, .6 * fat); w.xy = rot(-.16) * w.xy; w.yz = rot(.14) * w.yz;
  float g = ell(w, vec3(.5, .34, .15));
  for (int i = 0; i < 3; i++) g = smin(g, ell(w - vec3(-.4 + float(i) * .06, .1 - float(i) * .15, .01), vec3(.32, .115, .1)), .05);
  h = both(h, Hit(g * .9, wing, .15));
  // comb and wattles
  float c = 9.;
  c = min(c, ell(p - vec3(.93, 1.27, 0), vec3(.1, .12, .065)));
  c = smin(c, ell(p - vec3(.79, 1.36, 0), vec3(.115, .17, .07)), .07);
  c = smin(c, ell(p - vec3(.62, 1.34, 0), vec3(.11, .15, .07)), .07);
  c = smin(c, ell(p - vec3(.49, 1.24, 0), vec3(.09, .11, .06)), .07);
  c = min(c, ell(q - vec3(.98, .72, .07), vec3(.075, .14, .06)));
  h = both(h, Hit(c, RED, .35));
  // beak, eyes
  vec3 b = p - vec3(1.1, .95, 0); b.xy = rot(-1.72) * b.xy;
  h = both(h, Hit(cone(b, .17, .13, .03, .025), LEG, .4));
  h = both(h, Hit(ball(q - vec3(.86, 1.06, .272), .062), INK, 1.));
  // legs
  float l = cap(q, vec3(.02, -.7, .24), vec3(.04, -1.17, .26), .06, .05);
  l = min(l, cap(q, vec3(.04, -1.18, .26), vec3(.33, -1.21, .26), .055, .035));
  l = min(l, cap(q, vec3(.04, -1.18, .26), vec3(.27, -1.21, .45), .055, .035));
  l = min(l, cap(q, vec3(.04, -1.18, .26), vec3(.27, -1.21, .09), .055, .035));
  l = min(l, cap(q, vec3(.04, -1.18, .26), vec3(-.15, -1.21, .26), .05, .035));
  return both(h, Hit(l, LEG, .25));
}

// The guide: head and shoulders, facing +z. man: 0 the woman, 1 the man. MOUTH 0 closed, 1 a little open, 2 open, 3 round; BLINK shuts the eyes.
#ifndef MOUTH
#define MOUTH 0
#define BLINK 0
#endif
Hit person(vec3 p, bool man) {
  vec3 skin = man ? vec3(.5, .245, .125) : vec3(.62, .33, .185), hair = vec3(.022, .014, .012), cloth = man ? WHITE : GREEN * 1.25;
  vec3 q = vec3(abs(p.x), p.yz);
  // face
  float d = ell(p - vec3(0, .46, -.02), man ? vec3(.61, .72, .6) : vec3(.59, .7, .59));
  d = smin(d, ball(q - vec3(.24, .22, .24), .34), .22);
  d = smin(d, ball(p - vec3(0, -.1, .24), man ? .27 : .23), .26);
  d = smin(d, ell(p - vec3(0, .31, .63), man ? vec3(.095, .14, .12) : vec3(.075, .12, .1)), .1);
  d = min(d, ell(q - vec3(.6, .38, -.02), vec3(.08, .16, .1)));
  d = smin(d, cap(p, vec3(0, -.2, -.08), vec3(0, -.85, -.1), .22, .27), .1);
  vec3 tone = skin;
  if (p.z > .3) {
    tone = mix(tone, vec3(.72, .2, .13), .22 * smoothstep(.2, .02, length(q.xy - vec2(.33, .2))));
    // the mouth is painted on the face; a smile lifts its ends
    vec2 m = vec2(p.x, p.y - .045 - p.x * p.x * 1.1);
    vec2 r = MOUTH == 0 ? vec2(.17, .012) : MOUTH == 1 ? vec2(.16, .045) : MOUTH == 2 ? vec2(.155, .092) : vec2(.09, .085);
    float o = length(m / r) - 1.;
    vec3 lip = man ? skin * vec3(.72, .5, .5) : vec3(.6, .1, .09);
    float rim = length(m / (r + .034)) - 1.;
    if (rim < 0.) tone = lip;
    if (o < 0.) tone = MOUTH == 0 ? lip * .35 : m.y > r.y * .28 ? vec3(.93, .9, .84) : m.y < -r.y * .45 ? vec3(.62, .17, .15) : vec3(.12, .015, .015);
  }
  Hit h = Hit(d * .9, tone, .12);
  // eyes and brows
#if BLINK == 1
  vec3 e = q - vec3(.225, .47, .59); e.y -= -.05 + e.x * e.x * 3.2;
  h = both(h, Hit(cap(e, vec3(-.095, 0, 0), vec3(.095, 0, -.03), .02, .018) * .8, hair, .1));
#else
  h = both(h, Hit(ell(q - vec3(.225, .47, .5), vec3(.112, .1, .085)), vec3(.95, .94, .91), .6));
  h = both(h, Hit(ell(p - vec3(sign(p.x) * .22, .475, .545), vec3(.066, .07, .052)), vec3(.05, .02, .01), 1.));
  vec3 e = q - vec3(.225, .565, .54); e.y += e.x * e.x * 3.4;
  h = both(h, Hit(cap(e, vec3(-.1, 0, 0), vec3(.115, 0, -.04), .017, .02) * .8, hair, .2));
  h = both(h, Hit(ball(p - vec3(sign(p.x) * .22 - .022, .5, .592), .013), vec3(3.), 0.));
#endif
  vec3 b = q - vec3(.235, .69, .53); b.y += b.x * b.x * 1.6;
  h = both(h, Hit(cap(b, vec3(-.12, 0, .03), vec3(.14, -.005, -.06), man ? .036 : .023, man ? .024 : .014) * .85, hair, .1));
  // clothes
  float body = ell(p - vec3(0, -1.36, -.1), vec3(1.18, .92, .58));
  body = smin(body, ell(p - vec3(0, -.74, -.12), vec3(.62, .3, .38)), .25);
  float neck = ell(p - vec3(0, -.46, .22), man ? vec3(.26, .42, .4) : vec3(.36, .46, .42));
  h = both(h, Hit(max(body, -neck) * .85, cloth, .06));
  if (man) {
    // turban, moustache, a cloth round the neck
    vec3 t = p - vec3(0, 1.0, -.06); t.xy = rot(.1) * t.xy;
    float fold = .022 * sin(t.y * 34. + t.x * 9. * sign(t.x + .001));
    float tur = smin(ell(t, vec3(.73, .4, .7)), ell(t - vec3(.05, .16, .02), vec3(.55, .36, .55)), .14) + fold;
    h = both(h, Hit(tur * .7, vec3(.86, .2, .05), .1));
    h = both(h, Hit(max(ell(p - vec3(0, .5, -.12), vec3(.645, .66, .6)), p.z - .12) , hair, .1));
    vec3 m = q - vec3(.0, .135, .66); m.y += m.x * m.x * 1.3 - m.x * .12;
    h = both(h, Hit(cap(m, vec3(.02, 0, 0), vec3(.24, .02, -.12), .05, .018) * .8, hair, .15));
    float g = max(abs(body - .05) - .045, abs(q.x - .42 - (p.y + .59) * -.12) - .17);
    h = both(h, Hit(g * .7, abs(fract(p.y * 3.2) - .5) < .09 ? GREEN * 1.3 : YOLK, .05));
  } else {
    // parted hair with a plait over one shoulder, a bindi, earrings, a yellow scarf
    float part = .03 * smoothstep(.05, 0., abs(p.x)) * step(.3, p.y);
    float wig = ell(p - vec3(0, .53, -.1), vec3(.68, .75, .68)) + part;
    wig = max(wig, -ell(q - vec3(.0, .27, .62), vec3(.545, .6, .62)));
    float pl = 9.;
    for (int i = 0; i < 8; i++) { float f = float(i); pl = smin(pl, ell(p - vec3(.6 + .1 * sin(f * .5) + .035 * mod(f, 2.), .1 - f * .17, -.1 + .52 * smoothstep(0., 5., f)), vec3(.135 - f * .006, .13, .12)), .05); }
    h = both(h, Hit(min(wig, pl) * .8, hair, .35));
    h = both(h, Hit(ell(p - vec3(0, .765, .535), vec3(.034, .034, .025)), RED, .4));
    h = both(h, Hit(ball(q - vec3(.62, .17, .03), .055), YOLK, .9));
    float g = max(abs(body - .05) - .05, abs(p.x * .8 + p.y + 1.07 + .02 * sin(p.x * 30.)) - .22);
    h = both(h, Hit(g * .6, YOLK, .08));
  }
  return h;
}

float rupee(vec2 p) {
  p /= .5; float w = .085;
  float d = max(abs(p.y - .62) - w, abs(p.x) - .5);
  d = min(d, max(abs(p.y - .27) - w, abs(p.x) - .5));
  vec2 a = p - vec2(-.12, .27); float ring = abs(length(a) - .35) - w; d = min(d, max(ring, -a.x));
  d = min(d, max(abs(p.y + .08) - w, abs(p.x + .3) - .2));
  vec2 s = vec2(-.42, -.08), e = vec2(.24, -.74), pa = p - s, ba = e - s;
  d = min(d, length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)) - w);
  return d * .5;
}

Hit map(vec3 p) {
#if OBJ == 0
  Hit h = hen(p - vec3(-.05, 0, 0), 0);
  h = both(h, Hit(egg(p - vec3(1.12, -.99, .5), .25), SHELL, .35));
  vec3 e = p - vec3(.72, -1.03, .95); e.xy = rot(1.3) * e.xy;
  return both(h, Hit(egg(e, .24), SHELL * vec3(1.04, 1.12, 1.2), .35));
#elif OBJ == 1
  return hen(p, 1);
#elif OBJ == 11
  return person(p, false);
#elif OBJ == 12
  return person(p, true);
#elif OBJ == 2
  return hen(p - vec3(.1, 0, 0), 2);
#elif OBJ == 3
  // shed: open sides, yellow curtains, ribbed roof
  p.y += .1; vec3 q = vec3(abs(p.x), p.y, p.z);
  Hit h = Hit(box(p - vec3(0, -1.08, 0), vec3(1.02, .09, 1.5), .04), vec3(.6, .54, .45), .05);
  h = both(h, Hit(max(box(p - vec3(0, -.86, 0), vec3(.86, .16, 1.34), .02), -box(p - vec3(0, -.7, 0), vec3(.78, .3, 1.26), .02)), WHITE, .1));
  h = both(h, Hit(box(p - vec3(0, -.93, 0), vec3(.8, .05, 1.28), .02), vec3(.75, .5, .22), 0.));
  float post = 9.;
  for (int i = 0; i < 4; i++) post = min(post, box(q - vec3(.86, -.4, -1.3 + float(i) * .867), vec3(.055, .66, .055), .02));
  h = both(h, Hit(post, STEEL * .55, .3));
  float cur = box(q - vec3(.86, .0, 0), vec3(.035 + .012 * sin(p.z * 26.), .2, 1.26), .02);
  h = both(h, Hit(cur * .8, YOLK, .1));
  vec3 r = q; r.y -= .92; r.xy = rot(-.52) * r.xy;
  float roof = box(r - vec3(.62, 0, 0), vec3(.72, .055, 1.62), .025) + .018 * sin(p.z * 34.);
  h = both(h, Hit(roof * .7, vec3(.05, .36, .17), .35));
  h = both(h, Hit(cap(p, vec3(0, .95, -1.6), vec3(0, .95, 1.6), .075, .075), vec3(.03, .25, .11), .35));
  vec3 g = p - vec3(0, .32, 0);
  float gable = max(max(abs(p.z) - 1.3, -(abs(p.z) - 1.24)), max(-(g.y - .02), dot(vec2(q.x, g.y), normalize(vec2(.57, 1.))) - .43));
  h = both(h, Hit(gable * .8, WHITE, .1));
  vec3 s = p - vec3(.25, -.42, 1.02); s.xz = rot(-1.2) * s.xz; s /= .36; Hit a = hen(s, 1); a.d *= .36; h = both(h, a);
  s = p - vec3(-.38, -.42, .75); s.xz = rot(-2.1) * s.xz; s /= .36; a = hen(s, 0); a.d *= .36; h = both(h, a);
  s = p - vec3(.42, -.42, .1); s.xz = rot(-.5) * s.xz; s /= .36; a = hen(s, 1); a.d *= .36;
  return both(h, a);
#elif OBJ == 4
  // feed: an open sack and a scoop of grain
  vec3 q = p - vec3(-.12, -.32, 0);
  float bulge = .1 * cos(q.y * 1.7);
  float sack = box(q, vec3(.72 + bulge, .92, .46 + bulge), .3);
  sack = max(sack, -box(q - vec3(0, .98, 0), vec3(.6, .3, .36), .2));
  Hit h = Hit(sack * .8, vec3(.8, .62, .38), .05);
  h = both(h, Hit(max(abs(sack + .0) - .012, abs(q.y + .12) - .3) * .8, GREEN * 1.15, .1));
  h = both(h, Hit(max(abs(sack - .035) - .05, abs(q.y - .8) - .1) * .7, vec3(.68, .5, .28), .05));
  vec3 g = p * 13.; float grain = .02 * (sin(g.x) * sin(g.y * 1.1) * sin(g.z) + sin(g.x * 1.9 + 1.) * sin(g.z * 1.7));
  h = both(h, Hit((ell(q - vec3(0, .72, 0), vec3(.63, .36, .4)) + grain) * .7, YOLK * vec3(1., .85, .9), .15));
  float heap = ell(p - vec3(.85, -1.3, .75), vec3(.6, .38, .45)) + grain;
  return both(h, Hit(heap * .7, YOLK * vec3(1., .85, .9), .15));
#elif OBJ == 5
  // bell drinker, a ring of water, a chick-sized drop
  vec3 q = p + vec3(0, .1, 0);
  float dish = max(cone(q + vec3(0, .86, 0), .24, .92, 1.16, .08), -cone(q + vec3(0, .7, 0), .22, .9, 1.1, .04));
  Hit h = Hit(dish, RED, .5);
  h = both(h, Hit(cyl(q + vec3(0, .74, 0), .06, 1.06, .03), vec3(.12, .5, .8), 1.));
  float dome = smin(cyl(q + vec3(0, .1, 0), .62, .66, .2), ell(q - vec3(0, .45, 0), vec3(.62, .42, .62)), .2);
  h = both(h, Hit(dome, vec3(.62, .84, .94), .8));
  h = both(h, Hit(cyl(q - vec3(0, .9, 0), .09, .16, .05), RED, .5));
  vec2 a = vec2(length(q.xz) - 0., 0.);
  vec3 r = q - vec3(0, 1.02, 0); float ring = length(vec2(length(r.xy) - .2, r.z)) - .05;
  return both(h, Hit(ring, STEEL, .6));
#elif OBJ == 6
  // sun behind a cloud
  vec3 q = p - vec3(-.12, .3, -.4);
  Hit h = Hit(ball(q, .72), YOLK, .25);
  float a = atan(q.y, q.x), n = 6.2831853 / 10.; a = mod(a + n * .5, n) - n * .5;
  vec3 r = vec3(length(q.xy) * cos(a), length(q.xy) * sin(a), q.z);
  h = both(h, Hit(cap(r, vec3(.95, 0, 0), vec3(1.16, 0, 0), .085, .06), YOLK * vec3(1., .85, 1.), .25));
  float c = ball(p - vec3(.3, -.48, .45), .46);
  c = smin(c, ball(p - vec3(-.3, -.62, .45), .35), .18);
  c = smin(c, ball(p - vec3(.86, -.64, .45), .33), .18);
  c = smin(c, cap(p, vec3(-.42, -.78, .45), vec3(.98, -.78, .45), .21, .2), .18);
  return both(h, Hit(c, vec3(.93, .96, .98), .2));
#elif OBJ == 7
  // compost and a seedling
  vec3 g = p * 9.; float crumb = .035 * (sin(g.x) * sin(g.y * 1.2 + 1.) * sin(g.z) + .6 * sin(g.x * 2.1) * sin(g.z * 1.9 + 2.));
  float heap = smin(ell(p - vec3(0, -1.28, 0), vec3(1.25, .62, 1.)), ell(p - vec3(.1, -.95, 0), vec3(.72, .5, .6)), .3) + crumb;
  Hit h = Hit(heap * .65, vec3(.2, .09, .04), .05);
  float bend = .1 * sin(p.y * 2.);
  h = both(h, Hit(cap(p - vec3(bend, 0, 0), vec3(.05, -.6, 0), vec3(.05, .42, 0), .06, .045) * .9, vec3(.16, .5, .09), .2));
  vec3 l = p - vec3(.13, .4, 0); vec3 m = l; l.xy = rot(.6) * l.xy; l.y += .16 * l.x * l.x;
  h = both(h, Hit(ell(l - vec3(.5, 0, 0), vec3(.52, .085, .27)) * .8, vec3(.14, .55, .1), .3));
  m.x = -m.x; m.xy = rot(.8) * m.xy; m.y += .16 * m.x * m.x;
  return both(h, Hit(ell(m - vec3(.42, 0, 0), vec3(.44, .08, .23)) * .8, vec3(.2, .62, .13), .3));
#elif OBJ == 8
  // rupee coins: two stacks and one standing
  Hit h = Hit(9., YOLK, .7);
  for (int i = 0; i < 6; i++) {
    float f = float(i); vec3 q = p - vec3(-.62 + .03 * sin(f * 2.3), -1.15 + f * .19, -.15 + .03 * cos(f * 1.7));
    float d = cyl(q, .085, .56, .035); h = both(h, Hit(d, YOLK * (mod(f, 2.) < .5 ? 1. : .86), .7));
    if (i < 3) { q = p - vec3(.42 + .03 * sin(f * 3.1), -1.15 + f * .19, -.5); h = both(h, Hit(cyl(q, .085, .5, .035), YOLK * (mod(f, 2.) < .5 ? .9 : 1.), .7)); }
  }
  vec3 q = p - vec3(.52, -.45, .5); q.xz = rot(.12) * q.xz; q.yz = rot(-.1) * q.yz; q.xy = rot(-.08) * q.xy;
  vec3 r = q.xzy; float coin = cyl(r, .11, .8, .05);
  coin = max(coin, -max(cyl(r - vec3(0, .12, 0), .05, .64, .01), .0 - q.z));
  h = both(h, Hit(coin, YOLK, .7));
  return both(h, Hit(max(rupee(q.xy * .82 ) / .82, abs(q.z - .08) - .05), YOLK * vec3(.98, .72, .6), .7));
#elif OBJ == 9
  // the report on a clipboard, checked
  vec3 q = p; q.xz = rot(-.18) * q.xz; q.yz = rot(.12) * q.yz;
  Hit h = Hit(box(q, vec3(.92, 1.18, .07), .06), GREEN, .3);
  h = both(h, Hit(box(q - vec3(0, -.06, .1), vec3(.78, .98, .03), .025), PAPER, .1));
  h = both(h, Hit(box(q - vec3(0, 1.08, .13), vec3(.34, .13, .09), .07), STEEL, .7));
  h = both(h, Hit(box(q - vec3(-.27, .6, .14), vec3(.34, .065, .02), .02), GREEN * 1.2, .2));
  for (int i = 0; i < 4; i++) {
    float y = .3 - float(i) * .25;
    h = both(h, Hit(box(q - vec3(-.23 - .05 * mod(float(i), 2.), y, .14), vec3(.38 - .05 * mod(float(i), 2.), .04, .015), .015), vec3(.62, .7, .7), .1));
    h = both(h, Hit(box(q - vec3(.5, y, .14), vec3(.14, .04, .015), .015), i == 3 ? GREEN : YOLK, .1));
  }
  vec3 b = q - vec3(.72, -.78, .3);
  h = both(h, Hit(cyl(b.xzy, .09, .4, .05), YOLK, .4));
  float t = min(cap(b, vec3(-.17, .0, .1), vec3(-.05, -.13, .1), .06, .06), cap(b, vec3(-.05, -.13, .1), vec3(.18, .14, .1), .06, .06));
  return both(h, Hit(t, GREEN * .6, .2));
#else
  // six eggs in a tray
  vec3 q = p + vec3(0, .35, 0); 
  float tray = box(q + vec3(0, .55, 0), vec3(1.3, .3, .9), .14);
  Hit h; float eggs = 9.; vec3 tone = SHELL; float cup = 9.;
  for (int i = 0; i < 6; i++) {
    vec3 c = vec3(-.8 + .8 * float(i % 3), -.12, i < 3 ? .42 : -.42);
    float e = egg(q - c, .36); if (e < eggs) { eggs = e; tone = i == 1 ? WHITE : i == 5 ? SHELL * vec3(1.03, 1.15, 1.3) : i == 3 ? WHITE : SHELL; }
    cup = min(cup, ball(q - c + vec3(0, .08, 0), .39));
  }
  tray = max(tray, -cup);
  h = Hit(tray * .9, vec3(.17, .36, .27), .05);
  return both(h, Hit(eggs, tone, .35));
#endif
}

vec3 normal(vec3 p) { vec2 e = vec2(.0015, -.0015); return normalize(e.xyy * map(p + e.xyy).d + e.yyx * map(p + e.yyx).d + e.yxy * map(p + e.yxy).d + e.xxx * map(p + e.xxx).d); }
float shade(vec3 p, vec3 l) { float s = 1., t = .03; for (int i = 0; i < 60; i++) { float d = map(p + l * t).d; s = min(s, .5 + .5 * d / (.16 * t)); if (s < 0. || t > 6.) break; t += clamp(d, .015, .2); } s = max(s, 0.); return s * s * (3. - 2. * s); }
float open(vec3 p, vec3 n) { float o = 0., k = 1.; for (int i = 1; i < 7; i++) { float h = .09 * float(i); o += (h - map(p + n * h).d) * k; k *= .72; } return clamp(1. - .85 * o, 0., 1.); }

void main() {
  vec2 uv = (gl_FragCoord.xy * 2. - size) / size.y;
  float yaw = YAW, pitch = PITCH;
  vec3 dir = vec3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch));
  vec3 aim = vec3(AIMX, AIMY, 0.), ro = aim + dir * 9.;
  vec3 f = -dir, r = normalize(cross(f, vec3(0, 1, 0))), u = cross(r, f);
  vec3 rd = normalize(f * FOCAL + r * uv.x + u * uv.y);
  float t = 5.; Hit h; bool hit = false;
  for (int i = 0; i < 260; i++) { h = map(ro + rd * t); if (h.d < .0008 * t * .3) { hit = true; break; } t += h.d * .8; if (t > 15.) break; }
  vec3 key = normalize(vec3(-.45, .85, .65)), rim = normalize(vec3(.7, .35, -.75));
  float tg = (GROUND - ro.y) / rd.y;
  if (hit && (tg < 0. || t < tg + .02)) {
    vec3 p = ro + rd * t, n = normal(p);
    float ao = open(p, n), s = shade(p + n * .01, key), nl = max(dot(n, key), 0.);
    float wrap = max((dot(n, key) + .35) / 1.35, 0.);
    vec3 sky = mix(vec3(.62, .58, .46), vec3(.8, .92, 1.08), n.y * .5 + .5);
    vec3 c = h.c * (vec3(1.32, 1.22, 1.05) * mix(wrap * .25, nl, .8) * mix(.12, 1., s) + sky * .46 * ao);
    c += h.c * vec3(1., .85, .6) * .16 * pow(1. - max(dot(n, -rd), 0.), 2.) * ao;
    vec3 hv = normalize(key - rd);
    c += h.gloss * vec3(1., .97, .9) * (pow(max(dot(n, hv), 0.), 60.) * .8 + pow(max(dot(n, hv), 0.), 12.) * .1) * s;
    c += vec3(.9, .97, 1.) * .3 * pow(max(dot(n, rim), 0.), 2.) * pow(1. - max(dot(n, -rd), 0.), 2.) * ao;
    c = c * (2.51 * c * .62 + .03) / (c * .62 * (2.43 * c * .62 + .59) + .14) * 1.0;
    result = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), 1.);
  } else {
    float a = 0.;
#if FLOOR == 1
    if (tg > 0.) { vec3 p = ro + rd * tg; float fade = smoothstep(2.6, 1.2, length(p.xz - vec2(.2, 0))); a = ((1. - shade(p + vec3(0, .01, 0), key)) * .3 + (1. - open(p, vec3(0, 1, 0))) * .38) * fade; }
    a *= smoothstep(1., .72, max(abs(uv.x), abs(uv.y)));
#endif
    result = vec4(.03, .12, .1, clamp(a, 0., .6));
  }
}
