// Shadery karty (WebGL 2). Všechno se počítá v milimetrech na kartě: světlo a oko mají pevné
// místo v prostoru a otáčí se karta, takže fólie reaguje na úhel v každém bodě zvlášť.
//
// Pořadí vrstev jako u skutečné karty: kov se vzorem → inkoust, který ho barví → lak.
//
// Dva způsoby skládání: „film“ (jemné duhové pruhy, které se k potisku přičtou: Rare, obyčejná ex,
// Illustration Rare) a „kov“ (všechno ostatní). Kov světlo inkoustem násobí: mimo odlesk je potisk
// sytější a o něco tmavší, v odlesku jasnější než papír. Sčítat se nesmí, vznikl by šedý závoj.
//
// Vzory jsou vlastní; vychází z rovnice ohybu na mřížce (barva podle půlvektoru mezi světlem
// a okem) a z popisů skutečných karet. Nic v shaderu neběží podle hodin.
import { type Material, MATERIALS, type Relief, RELIEFS } from "./finish";


export const VERTEX = `#version 300 es
precision highp float;
in vec3 aPos;
in vec3 aNormal;
in float aPart;
uniform mat4 uMvp;
out vec3 vPos;
out vec3 vNormal;
flat out float vPart;
void main() {
  vPos = aPos;
  vNormal = aNormal;
  vPart = aPart;
  gl_Position = uMvp * vec4(aPos, 1.0);
}`;

const COMMON = `in vec3 vPos;
in vec3 vNormal;
flat in float vPart;
out vec4 outColor;

uniform sampler2D uCard;   // obrázek karty (sRGB, čte se lineárně)
uniform sampler2D uMap;    // rozbor obrázku (analyse.ts)
uniform sampler2D uStamp;  // vzor reverse holo (pattern.ts)
uniform sampler2D uNoise;  // náhodná čísla 256 × 256
uniform mat3 uInv;         // z prostoru do soustavy karty
uniform float uPx;         // kolik mm má jeden bod plátna
uniform float uLive;       // 0 = karta leží čelem k oku, 1 = nakloněná
uniform float uCrop;       // o kolik je obrázek širší než karta
uniform int uLamps;
uniform vec3 uWhere;       // fólie v okně, na těle, na okraji
uniform vec4 uWindow;
uniform vec3 uBadge;
uniform vec2 uTab;
uniform bool uLogo;           // výroční logo v dolním rohu okna
uniform vec4 uTune;
uniform vec4 uA;           // síla, ztmavení, barvení inkoustem, prosvítání tmavým
uniform vec4 uB;           // Pokémon, třpytky, zrno, zlatá
uniform vec4 uC;           // rozteč reliéfu, sklon, lesk, matnost
uniform bool uStamped;

const float PI = 3.14159265;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec4 cell(vec2 id) { return texelFetch(uNoise, ivec2(id) & 255, 0); }
/** Hladký šum: 0–1, jedna perioda na jednotku. */
vec4 smoothNoise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0);
}
float line1(float x, float seed) { return smoothNoise(vec2(x, seed + 0.5)).r; }

vec3 bump(vec3 t) { return max(vec3(0.0), 1.0 - t * t); }
/** Barva vlnové délky v nm (tři parabolické hrbolky, konstanty odladěné okem). */
vec3 spectrum(float nm) {
  float x = (nm - 400.0) / 300.0;
  vec3 c = bump(vec3(3.4, 3.7, 4.3) * (x - vec3(0.70, 0.46, 0.20)));
  c.r += 0.35 * max(0.0, 1.0 - 49.0 * (x - 0.04) * (x - 0.04));
  return c;
}
/** Uzavřený kruh sytých barev (bez tmavé mezery mezi řády). */
vec3 hue(float t) {
  vec3 c = 0.5 + 0.5 * cos(2.0 * PI * (t + vec3(0.0, 0.34, 0.67)));
  return c * c * 1.25 + 0.03;
}

float box(vec2 p, vec4 r, float s) {
  vec2 a = smoothstep(r.xy - s, r.xy + s, p) * (1.0 - smoothstep(r.zw - s, r.zw + s, p));
  return a.x * a.y;
}

/** Pruhy s vlastní šířkou, silou a barvou; x je v roztečích, band = šířka, rainbow = duha napříč pruhem. */
vec3 stripes(float x, float seed, float band, float rainbow) {
  float id = floor(x);
  vec3 sum = vec3(0.0);
  for (int k = -1; k <= 1; k++) {
    vec4 r = cell(vec2(id + float(k), seed));
    float d = (x - (id + float(k) + 0.5 + (r.x - 0.5) * 0.7)) / (band * (0.55 + 0.9 * r.y));
    float core = exp(-d * d * 1.6) * 0.8 + exp(-abs(d) * 1.35) * 0.3;
    sum += core * (0.3 + 0.9 * r.w * r.w) * hue(r.z + rainbow * d);
  }
  return sum;
}

/** Vločky: každá má vlastní sklon, takže se rozsvěcují jedna po druhé. Vrací barvu × sílu. */
vec3 flakes(vec2 p, vec2 s, float size, float spread, float width) {
  size = max(size, 2.6 * uPx);
  vec2 q = p / size, id = floor(q), f = q - id - 0.5;
  vec4 r = cell(id), r2 = cell(id + vec2(37.0, 91.0));
  vec2 tilt = (r2.xy - 0.5) * 2.0 * spread;
  vec2 d = s - tilt;
  float hit = exp(-dot(d, d) / (2.0 * width * width));
  float disc = 1.0 - smoothstep(0.1, 0.42, length(f - (r.xy - 0.5) * 0.4));
  // většina vloček je slabá, jen některé jiskří naplno
  return hit * disc * (0.12 + 0.88 * r.z * r.z * r.z) * mix(hue(r.w + dot(s, vec2(1.5))), vec3(1.0), 0.18);
}

/** Zrno fólie: sousední zrnka mění jas a trochu i odstín, jak se karta naklání. */
vec2 grainOf(vec2 p, vec2 s, float size) {
  size = max(size, 2.0 * uPx);
  vec4 r = cell(floor(p / size) + 13.0);
  float swing = abs(fract(r.x + dot(s, (r.yz - 0.5) * 9.0)) * 2.0 - 1.0);
  return vec2(swing * swing * (3.0 - 2.0 * swing), r.w - 0.5);
}

/** Hvězda se čtyřmi dlouhými a čtyřmi krátkými paprsky; r = poloměr. */
float star(vec2 f, float r, float diagonal) {
  f /= r;
  float d2 = dot(f, f);
  float axis = exp(-abs(f.x * f.y) * 55.0) * exp(-d2 * 3.6);
  vec2 g = vec2(f.x + f.y, f.x - f.y) * 0.7071;
  float cross = exp(-abs(g.x * g.y) * 85.0) * exp(-d2 * 11.0) * diagonal;
  return max(axis, cross) * 0.85 + exp(-d2 * 38.0);
}

// --- Reliéf ------------------------------------------------------------------------------

/** Jsme na okraji karty? */
bool gBorder;
/** Místo na postavě a oblast pozadí: každá má jiný směr šrafování. */
bool gFigure;
int gField;

/** Výška, ze které se kreslí linky (fáze v otáčkách). */
float phaseOf(vec2 p, vec2 uv) {
  float pitch = uC.x;
  if (R_FINGERPRINT == 1) {
    vec2 q = p * vec2(0.055, 0.1);
    return (p.y + 0.12 * p.x + 5.5 * (smoothNoise(q).r - 0.5) + 1.3 * (smoothNoise(p * 0.22 + 9.0).g - 0.5)) / pitch;
  }
  // rytina: na postavě vrstevnice podle světel a stínů, pozadí je šrafované po oblastech
  float h = textureLod(uMap, uv, 0.0).r;
  float bow = smoothNoise(p * 0.045).b - 0.5;
  if (gFigure) return (dot(p, vec2(0.25, 0.97)) + 6.0 * bow) / pitch + h * 15.0;
  if (M_ENGRAVE == 1) return (dot(p, vec2(-0.62, 0.78)) + 2.0 * bow) / (pitch * 1.6) + h * 5.0;
  vec2 dir = gField == 0 ? vec2(-0.7, 0.71) : gField == 1 ? vec2(0.2, 0.98) : vec2(0.77, 0.64);
  return (dot(p, dir) + 5.0 * bow) / pitch + h * 7.0;
}

/** Sklon povrchu (x, y) a síla linek v daném bodě. */
vec2 reliefSlope(vec2 p, vec2 uv, float subject, out float wave) {
  wave = 0.0;
  if (R_LEATHER == 1) {
    vec2 e = vec2(0.12, 0.0);
    #define CREASE(q) (1.0 - abs(smoothNoise((q) / uC.x).r * 2.0 - 1.0) + 0.5 * (1.0 - abs(smoothNoise((q) / uC.x * 2.1 + 5.0).g * 2.0 - 1.0)))
    float c = CREASE(p);
    wave = c - 0.8;
    return clamp(vec2(CREASE(p + e.xy) - c, CREASE(p + e.yx) - c) * 2.4, -1.6, 1.6) * uC.y;
  }
  // na celozlaté kartě je postava jen tmavší zlato, maska postavy by vyšla po kusech
  gFigure = M_ENGRAVE == 1 && uB.w > 0.5 ? textureLod(uMap, uv, 0.0).r < 0.74 : subject > 0.42;
  gField = int(floor(smoothNoise(p * 0.028 + 2.0).a * 5.0)) % 3;
  const float E = 0.35;
  vec2 k = vec2(E / 63.0, -E / 88.0);
  float ph = phaseOf(p, uv);
  vec2 g = vec2(phaseOf(p + vec2(E, 0.0), uv + vec2(k.x, 0.0)) - ph, phaseOf(p + vec2(0.0, E), uv + vec2(0.0, k.y)) - ph) / E;
  float freq = length(g);
  // linky jemnější než tři body plátna by dělaly moaré: postupně zmizí
  float visible = 1.0 - smoothstep(0.24, 0.42, freq * uPx);
  // strmé skoky v kresbě by linky nahustily do čáry
  visible *= 1.0 - smoothstep(2.2, 4.5, freq * uC.x);
  if (R_SUBJECT == 1) visible *= smoothstep(0.25, 0.6, subject);
  float a = 2.0 * PI * ph;
  wave = sin(a) * visible;
  return g / (freq + 1e-4) * cos(a) * uC.y * visible;
}

/** Kde má fólie právě odlesk (0–1): jen tam jiskří vločky. */
float gBand = 1.0;

/** Široký odlesk, který s náklonem putuje po kartě: x = síla, y = vzdálenost od středu pásu. */
vec2 sweep(vec2 p, vec2 s, float width) {
  float t = p.y / 60.0 + p.x / 105.0 + dot(s, vec2(2.3, 3.1)) + 0.26 * (smoothNoise(p * 0.035).g - 0.5);
  float d = fract(t) - 0.5;
  return vec2(exp(-d * d / width), d);
}

// --- Fólie ---------------------------------------------------------------------------------
// p = místo na kartě (mm, y nahoru), s = sklon, jaký by tu musel mít zrcadlový povrch, aby
// odrazil lampu do oka (0 = přímý odraz). Vrací barvu odraženého světla.
`;

const FOILS: Record<Exclude<Material, "paper">, string> = {
  pillar: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  float a = radians(uTune.z);
  float c = dot(p, vec2(sin(a), -cos(a)));
  float move = dot(s, vec2(0.95, -0.7));
  vec3 f = stripes(c / uTune.x + move * 4.2, 3.0, uTune.y, 0.1) + 0.45 * stripes(c / (uTune.x * 1.7) - move * 2.6 + 40.0, 11.0, uTune.y * 0.8, 0.12);
  if (uTune.w > 0.0) {
    // drobné hvězdičky ve volných hloučcích, každá svítí jen chvíli
    const float SIZE = 5.2;
    vec2 q = p / SIZE, id = floor(q);
    vec4 r = cell(id + 71.0), r2 = cell(id + vec2(12.0, 150.0));
    float cluster = smoothstep(0.42, 0.7, smoothNoise(id * 0.31 + 3.0).g);
    vec2 d = s - (r2.xy - 0.5) * 0.7;
    float lit = exp(-dot(d, d) / 0.022) * cluster;
    f += uTune.w * 1.5 * lit * star((q - id - 0.5 - (r.xy - 0.5) * 0.5) * SIZE, 0.7 + 0.9 * r.z, step(0.5, r.w)) * hue(r2.z);
  }
  return f;
}`,

  mirage: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  float y = p.y + 1.6 * (smoothNoise(vec2(p.x * 0.03, p.y * 0.08)).b - 0.5) * 2.0;
  float n = line1(y / 7.5 + s.y * 9.0, 21.0);
  float fine = line1(y / 2.1 + s.y * 9.0, 47.0);
  vec3 c = hue(y / 36.0 + s.y * 3.2 + 0.22 * n);
  return c * (0.22 + 1.05 * smoothstep(0.36, 0.86, n)) * (0.82 + 0.36 * fine);
}`,

  ultra: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  // jeden až dva široké pásy přes kartu; duha je jen v nich, uprostřed je pás skoro bílý
  float t = p.y / 40.0 + p.x / 190.0 + s.y * 3.4 + s.x * 1.5 + 0.34 * (smoothNoise(p * 0.03).g - 0.5);
  float id = floor(t), d = t - id - 0.5;
  float wide = exp(-d * d / 0.042), core = exp(-d * d / 0.0045);
  float drift = 0.75 + 0.5 * smoothNoise(p * 0.05 + s * 2.0).r;
  gBand = wide * drift;
  return drift * (1.15 * wide * hue(d * 1.75 + 0.05 + 0.3 * cell(vec2(id, 87.0)).r) + 0.4 * core * vec3(1.0, 0.97, 0.9));
}`,

  silver: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  // dvě skupiny plošek s trochu jiným sklonem: při náklonu si světlé a tmavé vymění místo
  float tone = stamp.r;
  float t = p.y / 62.0 + p.x / 120.0 + s.y * 3.0 + s.x * 2.4 + 0.42 * tone;
  float d = fract(t) - 0.5;
  float lobe = exp(-d * d / 0.034);
  gBand = lobe;
  // čistý kov, jen s nádechem duhy na kraji odlesku
  return lobe * (0.5 + 0.55 * tone) * mix(vec3(1.0), hue(d * 1.3 + 0.55 + stamp.b * 0.12) * 1.4, 0.55 + uTune.x);
}`,

  starlight: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  // zrcadlo s barevnými mraky ve třech hloubkách, přes ně hvězdy
  vec3 f = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float depth = float(k);
    vec2 at = p + s * (14.0 + 22.0 * depth);
    vec4 n = smoothNoise(at * vec2(0.075, 0.14) * (1.0 + 0.55 * depth) + depth * 23.0);
    float lit = 0.5 + 0.5 * sin(2.0 * PI * (n.r * 1.6 + s.x * 2.4 - s.y * 2.0 + depth * 0.37));
    f += (0.62 - 0.12 * depth) * lit * lit * lit * hue(n.g * 1.3 + s.y * 1.6 + s.x * 0.8 + depth * 0.31);
  }
  gBand = 1.0;
  for (int k = 0; k < 4; k++) {
    float depth = float(k);
    // hlubší vrstvy se při náklonu posouvají proti povrchu
    vec2 at = p + s * (4.0 + 11.0 * depth) + depth * 31.7;
    float size = k == 0 ? 9.0 : k == 1 ? 6.2 : k == 2 ? 4.2 : 2.6;
    vec2 q = at / size, id = floor(q);
    vec4 r = cell(id + depth * 40.0), r2 = cell(id + vec2(90.0, 17.0 * depth + 5.0));
    vec2 o = (q - id - 0.5 - (r.xy - 0.5) * 0.45) * size;
    vec2 d = s - (r2.xy - 0.5) * 0.8;
    float lit = exp(-dot(d, d) / (k == 3 ? 0.06 : 0.04));
    vec3 c = hue(r2.z + 0.08 * depth);
    if (k == 0) f += 4.2 * lit * star(o, 3.4 + 1.6 * r.z, 1.0) * mix(c, vec3(1.0), 0.3);
    else if (k == 3) f += 0.7 * lit * exp(-o.x * o.x / 0.6 - o.y * o.y / 0.08) * c;
    else f += (k == 1 ? 2.6 : 1.5) * lit * star(o, size * (0.36 + 0.2 * r.z), 1.0) * mix(c, vec3(1.0), 0.12);
  }
  return f;
}`,

  starburst: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  // zrcadlo v jedné rovině: duhový pás a v něm naplno rozsvícené hvězdy, mimo něj jen některé
  vec2 band = sweep(p, s, 0.032);
  gBand = band.x;
  vec3 f = 0.42 * band.x * mix(vec3(1.0), hue(band.y * 1.5 + 0.55) * 1.4, 0.7);
  for (int k = 0; k < 3; k++) {
    float size = k == 0 ? 8.4 : k == 1 ? 5.0 : 2.7;
    vec2 q = p / size + float(k) * 9.37, id = floor(q);
    vec4 r = cell(id + float(k) * 60.0), r2 = cell(id + vec2(33.0, 120.0 + float(k)));
    vec2 o = (q - id - 0.5 - (r.xy - 0.5) * 0.45) * size;
    vec2 d = s - (r2.xy - 0.5) * 0.7;
    float lit = exp(-dot(d, d) / 0.05) + 0.7 * band.x * (0.35 + 0.65 * r2.w);
    f += (k == 0 ? 4.0 : k == 1 ? 2.8 : 1.5) * lit * star(o, size * (0.4 + 0.2 * r.z), 1.0) * mix(hue(r2.z), vec3(1.0), 0.25);
  }
  return f;
}`,

  confetti: `
#define FLAKE 1.15
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  float size = FLAKE;
  vec2 q = p / size, id = floor(q);
  float best = 9.0, second = 9.0;
  vec2 who = id;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 c = id + vec2(i, j);
      float d = length(q - c - 0.5 - (cell(c).xy - 0.5) * 0.7);
      if (d < best) { second = best; best = d; who = c; }
      else if (d < second) second = d;
    }
  vec4 r = cell(who + 5.0), r2 = cell(who + vec2(61.0, 143.0));
  vec2 d = s - (r.xy - 0.5) * 0.85;
  float gap = smoothstep(0.02, 0.02 + 1.6 * uPx / size, second - best);
  // v odlesku svítí všechny vločky, každá jinak silně; mimo něj zablýskne jen občas některá
  vec2 band = sweep(p, s, 0.034);
  gBand = band.x;
  float lit = 1.7 * exp(-dot(d, d) / 0.02) + band.x * (0.18 + 1.25 * r2.x * r2.x);
  return gap * (0.05 + lit) * mix(hue(r.z + s.x * 0.6 + band.y * 0.5) * 1.15, vec3(1.0), 0.12 * band.x);
}`,

  bars: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  const float PITCH = 0.52;
  float x = p.x + 0.35 * s.x;
  float id = floor(x / PITCH);
  vec4 r = cell(vec2(id, 200.0));
  float f = x / PITCH - id - 0.5;
  float seen = 1.0 - smoothstep(0.22, 0.45, uPx / PITCH);
  float gap = mix(0.72, 1.0 - smoothstep(0.26, 0.5, abs(f)), seen);
  float n = line1(p.x / 5.2 + s.x * 8.5, 61.0);
  float column = smoothstep(0.4, 0.85, n) + 0.25 * smoothstep(0.45, 0.8, line1(p.x / 2.3 - s.x * 6.0, 93.0));
  float along = 0.7 + 0.5 * smoothNoise(vec2(p.x * 0.12, p.y * 0.045 + s.y)).g;
  return gap * column * along * mix(1.0, 0.45 + 1.1 * r.x, seen) * hue(p.x / 13.0 + s.x * 3.2 + 0.16 * r.y * seen + p.y * 0.004) * 1.25;
}`,

  tinsel: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  vec3 f = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float pitch = k == 0 ? 0.62 : 1.15;
    float id = floor(p.y / pitch);
    float seen = 1.0 - smoothstep(0.25, 0.5, uPx / pitch);
    float len = 9.0 + 22.0 * cell(vec2(id, 9.0)).x;
    vec4 r = cell(vec2(floor(p.x / len + cell(vec2(id, 31.0)).y * 7.0), id + float(k) * 80.0));
    float edge = 1.0 - smoothstep(0.36, 0.5, abs(p.y / pitch - id - 0.5));
    float d = s.y - (r.x - 0.5) * 0.55;
    float lit = exp(-d * d / 0.012) * (0.4 + 0.8 * r.y);
    f += (k == 0 ? 0.9 : 0.6) * mix(0.3, edge * lit, seen) * hue(p.y / 40.0 + s.y * 2.4 + (r.z - 0.5) * 0.16);
  }
  // tkanina mezi linkami
  float weave = 0.5 + 0.5 * sin(p.x * PI / 0.55) * sin(p.y * PI / 0.55);
  return f * mix(1.0, 0.8 + 0.4 * weave, 1.0 - smoothstep(0.2, 0.4, uPx / 0.55));
}`,

  columns: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  float x = p.x + 0.8 * (smoothNoise(vec2(p.y * 0.03, 4.0)).r - 0.5);
  vec3 f = stripes(x / uTune.x + s.x * 4.4, 141.0, uTune.y, 0.34);
  return f + 0.07 + 0.12 * hue(x / 40.0 + s.x * 2.0) * exp(-dot(s, s) / 0.1);
}`,

  prism: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  const float SIZE = 5.5;
  vec2 q = p / SIZE + 0.2, id = floor(q), f = q - id - 0.5;
  // čtyři plošky nízkého jehlanu; protilehlé svítí společně, takže vznikají řady kosočtverců
  float across = smoothstep(-0.02, 0.02, abs(f.x) - abs(f.y));
  vec4 r = cell(id + 130.0);
  float axis = mix(s.y, s.x, step(0.5, across));
  float lit = 0.5 + 0.5 * cos(axis * 20.0 + (across > 0.5 ? 0.0 : PI) + (r.x - 0.5) * 1.6 + (p.x + p.y) * 0.05);
  lit *= lit;
  gBand = lit;
  return lit * mix(vec3(0.95), hue(axis * 3.0 + (p.x - p.y) / 70.0 + r.y * 0.22 + 0.4 * length(f)) * 1.35, 0.72);
}`,

  crosshatch: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  const float W = 8.6;
  vec2 q = vec2(p.x + p.y, p.x - p.y) * 0.7071 / W;
  float pair[2];
  for (int k = 0; k < 2; k++) {
    float x = k == 0 ? q.x : q.y;
    float id = floor(x), e = x - id;
    float here = cell(vec2(id, 160.0 + float(k))).r, next = cell(vec2(id + 1.0, 160.0 + float(k))).r, before = cell(vec2(id - 1.0, 160.0 + float(k))).r;
    float move = k == 0 ? s.x + s.y : s.x - s.y;
    #define LIT(r) (0.5 + 0.5 * sin(2.0 * PI * (r) + move * 13.0))
    pair[k] = mix(mix(LIT(before), LIT(here), smoothstep(-0.06, 0.06, e)), LIT(next), smoothstep(0.94, 1.06, e));
  }
  // světlé a tmavé pásy, světlo má jen nádech duhy: barvu drží potisk
  float glow = 0.3 * (pair[0] + pair[1]) + 1.0 * pair[0] * pair[1];
  gBand = glow;
  return glow * mix(vec3(1.0), hue(0.5 * pair[0] - 0.35 * pair[1] + s.x * 1.4 + p.y / 120.0) * 1.3, 0.22);
}`,

  diamonds: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  // tři vnořené kosočtverce v každém poli; světlo jimi běží od středu ven
  vec2 q = vec2(p.x / 7.4 + p.y / 10.6, p.x / 7.4 - p.y / 10.6);
  vec2 id = floor(q), f = abs(q - id - 0.5);
  vec4 r = cell(id + 210.0);
  float ring = max(f.x, f.y) * 2.0;
  float band = floor(ring * 3.0);
  float lit = 0.5 + 0.5 * cos(s.y * 17.0 + s.x * 13.0 + band * 1.9 + r.x * 2.6);
  float edge = smoothstep(0.02, 0.1, abs(fract(ring * 3.0) - 0.5) * 2.0 - 0.0) * 0.25 + 0.75;
  return edge * (0.08 + 1.1 * lit * lit * lit) * hue(p.y / 70.0 + s.y * 2.2 + s.x * 1.2 + band * 0.09 + r.y * 0.12);
}`,

  fireworks: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  vec2 band = sweep(p, s, 0.04);
  gBand = band.x;
  if (gBorder) {
    // rámeček jsou hranaté vločky, každá v jedné syté barvě
    float size = max(0.7, 2.6 * uPx);
    vec4 r = cell(floor(p / size) + 77.0);
    vec2 d = s - (r.xy - 0.5) * 0.8;
    return hue(r.z + s.x) * (0.1 + 2.2 * exp(-dot(d, d) / 0.03) + 1.3 * band.x * r.w);
  }
  vec3 f = 0.2 * band.x * mix(vec3(1.0, 0.97, 0.8), hue(band.y * 1.4 + 0.1) * 1.3, 0.25);
  for (int k = 0; k < 10; k++) {
    // deset ohnisek rozmístěných po kartě, stejně na všech kartách
    vec4 r = cell(vec2(float(k) * 3.0 + 1.0, 230.0));
    vec2 c = vec2(mod(float(k), 2.0) * 31.0 + 6.0 + r.x * 20.0, (floor(float(k) * 0.5) + 0.15 + 0.7 * r.y) * 17.6);
    vec2 o = p - c;
    float dist = length(o), R = 7.5 + 4.0 * r.z;
    if (dist > R) continue;
    float ring = floor(dist / 2.0);
    float count = max(6.0, floor(2.0 * PI * (ring + 0.5) * 2.0 / 0.95));
    float a = atan(o.y, o.x) / (2.0 * PI) + 0.5 + ring * 0.37 / count;
    float dash = (1.0 - smoothstep(0.18, 0.36, abs(fract(a * count) - 0.5))) * (1.0 - smoothstep(0.36, 0.47, abs(dist / 2.0 - ring - 0.5))) * step(0.9, dist);
    // každá čárka je malá mřížka se svým směrem: rozsvítí se jen část kruhu a při náklonu obíhá
    float turn = smoothstep(-0.35, 0.8, cos(2.0 * PI * a - atan(s.y, s.x) - ring * 0.5 + length(s) * 14.0));
    vec2 d = s - (r.xy - 0.5) * 0.4;
    // výbuch se rozsvítí celý, když je natočený ke světlu, nebo když přes něj jde odlesk
    float lit = min(1.3, exp(-dot(d, d) / 0.075) + 0.8 * band.x) * (0.25 + 0.75 * turn);
    vec3 tint = mix(vec3(1.0, 0.95, 0.76), hue(ring * 0.13 + r.w + s.x * 1.6) * 1.3, 0.55);
    f += lit * tint * (2.3 * dash * (1.0 - smoothstep(R * 0.72, R, dist)) + 1.1 * exp(-dist * dist / 1.1));
  }
  return f;
}`,

  wash: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  float scale = uTune.x;
  float t = dot(p, vec2(0.45, 0.89)) / scale + dot(s, vec2(1.7, 2.7)) + 0.5 * (smoothNoise(p * 0.03).r - 0.5);
  float glow = 0.12 + 1.15 * smoothstep(0.3, 0.75, smoothNoise(p * 0.04 + s * 5.0).g);
  if (uTune.y > 0.5) {
    // Prismatic Evolutions: duha se rozbíhá od míčku a každý krystal má svůj jas
    t = t * 0.55 + length(p - vec2(30.9, 29.0)) / 48.0 + stamp.b * 0.1;
    glow = (0.3 + 0.6 * glow) * (0.35 + 1.0 * stamp.r);
  }
  if (uTune.z > 0.5) t += 0.35 * textureLod(uMap, vec2(p.x / 63.0, 1.0 - p.y / 88.0), 0.0).r;
  gBand = glow;
  return hue(t) * glow;
}`,

  sand: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  // potisk zůstává čistý, písek se rozsvěcí jen v oblacích, které po kartě putují
  float t = dot(p, vec2(0.5, 0.8)) / 52.0 + dot(s, vec2(2.6, 3.2)) + 0.5 * (smoothNoise(p * 0.035).r - 0.5);
  float d = fract(t) - 0.5;
  float glow = exp(-d * d / 0.03);
  gBand = 0.12 + glow;
  // zrnka písku: každé bliká pod jiným úhlem, svítí v barvě potisku i v bílé
  vec4 r = cell(floor(p / max(0.3, 2.0 * uPx)) + 57.0);
  float spark = pow(0.5 + 0.5 * sin(2.0 * PI * (r.x + dot(s, (r.yz - 0.5) * 16.0))), 14.0);
  return glow * (0.2 + 2.4 * spark * r.w) * mix(vec3(1.0), hue(d + r.x * 0.35 + 0.6), 0.5);
}`,

  gold: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  // široký odlesk leštěného kovu s bílým jádrem, vedle něj slabší protisvětlo
  float t = dot(p, vec2(0.42, 0.9)) / 74.0 + dot(s, vec2(2.0, 3.0)) + 0.22 * (smoothNoise(p * 0.035).g - 0.5);
  float d = fract(t) - 0.5;
  float wide = exp(-d * d / 0.03), core = exp(-d * d / 0.003);
  float low = exp(-pow(abs(d) - 0.36, 2.0) / 0.003);
  gBand = wide;
  return vec3(0.95 * wide + 0.75 * core + 0.3 * low) + uTune.x * wide * (hue(d * 2.2 + 0.1) - 0.3);
}`,

  engrave: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  float t = dot(p, vec2(0.3, 0.95)) / 78.0 + dot(s, vec2(2.0, 3.0));
  float d = fract(t) - 0.5;
  float glow = exp(-d * d / 0.034);
  if (uB.w > 0.5) {
    // zlatá figura je rytá jiným směrem než pozadí, světlo proto chytá v jinou chvíli;
    // pod textem a u rámečku se nehledá, tam by maska chytala písmena
    float y = p.y / 88.0, x = abs(p.x / 63.0 - 0.5);
    float figure = (1.0 - smoothstep(0.7, 0.8, textureLod(uMap, vec2(p.x / 63.0, 1.0 - y), 0.0).r))
      * smoothstep(0.38, 0.46, y) * (1.0 - smoothstep(0.84, 0.86, y)) * (1.0 - smoothstep(0.4, 0.44, x));
    float d2 = fract(t + 0.4) - 0.5;
    glow = mix(glow, 0.8 * exp(-d2 * d2 / 0.034), figure);
    d = mix(d, 0.5, figure);
  }
  gBand = glow;
  // duha jen uvnitř odlesku, jinak zůstává kov
  return vec3(glow + 0.5 * exp(-d * d / 0.003)) + uTune.x * glow * (hue(d * 2.0 + 0.15) - 0.3);
}`,

  stardust: `
#define FLAKE 0.6
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  float size = FLAKE;
  vec2 q = p / size, id = floor(q);
  float best = 9.0, second = 9.0;
  vec2 who = id;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 c = id + vec2(i, j);
      float d = length(q - c - 0.5 - (cell(c).xy - 0.5) * 0.7);
      if (d < best) { second = best; best = d; who = c; }
      else if (d < second) second = d;
    }
  vec4 r = cell(who + 5.0), r2 = cell(who + vec2(61.0, 143.0));
  vec2 d = s - (r.xy - 0.5) * 0.85;
  float gap = smoothstep(0.02, 0.02 + 1.6 * uPx / size, second - best);
  vec2 band = sweep(p, s, 0.034);
  gBand = band.x;
  float lit = 1.9 * exp(-dot(d, d) / 0.02) + band.x * (0.2 + 1.1 * r2.x * r2.x);
  vec3 f = gap * (0.05 + lit) * hue(r.z + s.x * 0.6 + band.y * 0.5);
  // hvězdičky mezi vločkami
  const float SIZE = 5.6;
  vec2 q2 = p / SIZE + 3.3, cellId = floor(q2);
  vec4 a = cell(cellId + 190.0), b = cell(cellId + vec2(24.0, 88.0));
  vec2 e = s - (b.xy - 0.5) * 0.7;
  float shown = exp(-dot(e, e) / 0.05) + 0.8 * band.x * b.w;
  return f + 3.0 * shown * star((q2 - cellId - 0.5 - (a.xy - 0.5) * 0.45) * SIZE, 1.4 + 1.3 * a.z, 1.0) * mix(hue(b.z), vec3(1.0), 0.4);
}`,

  sheen: `
vec3 foil(vec2 p, vec2 s, vec4 stamp) {
  float t = p.y / 58.0 + p.x / 90.0 + dot(s, vec2(2.6, 3.4));
  float d = fract(t) - 0.5;
  float glow = exp(-d * d / 0.04);
  gBand = glow;
  return glow * mix(vec3(1.0), hue(d * 1.3 + 0.6) * 1.3, uTune.x);
}`,

};

const COMPOSE = `
// --- Lampy, lak ---------------------------------------------------------------------------

struct Light { vec2 s; float power; };

Light lamp(int i, vec3 P, vec3 V) {
  // hlavní světlo vlevo nahoře nad divákem, slabší okno vpravo dole
  vec3 at = i == 0 ? vec3(-55.0, 135.0, 310.0) : vec3(150.0, -95.0, 290.0);
  vec3 H = normalize(uInv * at - P) + V;
  return Light(H.xy / max(H.z, 0.02), i == 0 ? 1.0 : 0.5);
}

/** Odraz plošného světla v laku: měkký obdélník, matnější povrch ho rozmaže. */
float softbox(vec2 s, float rough) {
  vec2 d = max(abs(s) - vec2(0.06, 0.018), 0.0);
  return exp(-dot(d, d) / (2.0 * rough * rough));
}

vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 front(vec2 uv, vec3 P, vec3 V) {
  vec2 p = vec2(uv.x * 63.0, (1.0 - uv.y) * 88.0);
  // rohy obrázku jsou průhledné: barva se vezme zevnitř zaoblení
  vec2 q = p - vec2(31.5, 44.0);
  vec2 inside = vec2(31.5, 44.0) - 4.0;
  vec2 over = max(abs(q) - inside, 0.0);
  float far = length(over);
  if (far > 3.55) q = sign(q) * (min(abs(q), inside) + over * 3.55 / far);
  vec2 iuv = vec2(0.5 + q.x / 63.0 * uCrop, 0.5 - q.y / 88.0);

  vec3 base = texture(uCard, iuv).rgb;
  float varnish = 0.0;
  vec3 map = texture(uMap, iuv).rgb;

  // kde fólie je
  float s1 = 0.0014;
  float window = box(iuv, uWindow, s1);
  float cut = 0.0;
  if (uBadge.z > 0.0) cut = 1.0 - smoothstep(uBadge.z - 0.1, uBadge.z + 0.1, length((iuv - uBadge.xy) * vec2(63.0, 88.0)));
  if (uTab.x > 0.0) cut = max(cut, (1.0 - smoothstep(uTab.x, uTab.x + 0.02, iuv.x)) * (1.0 - smoothstep(uTab.y - s1, uTab.y + s1, iuv.y)));
  window *= 1.0 - cut;
  float face = box(iuv, vec4(0.041, 0.03, 0.959, 0.97), s1);
  float where = mix(mix(uWhere.z, uWhere.y, face), uWhere.x, window);
  gBorder = face < 0.5;
  if (uLogo) {
    // logo je nalepené přes okno i přes rámeček, fólie pod ním není; pozná se podle žluté
    vec2 d = (vec2(abs(iuv.x - 0.5), iuv.y) - vec2(0.37, 0.442)) * vec2(63.0, 88.0);
    float hi = max(base.r, base.g);
    where *= 1.0 - (1.0 - smoothstep(6.5, 8.0, length(d))) * smoothstep(0.3, 0.5, (min(base.r, base.g) - base.b) / (hi + 0.02));
  }
  float subject = map.g;
  where *= mix(1.0, uB.x, subject);

  if (M_STARLIGHT == 1) {
    // sken staré karty má hvězdy zachycené v jedné poloze; při náklonu je zčásti vystřídají pohyblivé
    vec3 plain = 0.25 * (textureLod(uCard, iuv + vec2(0.012, 0.0), 4.0).rgb + textureLod(uCard, iuv - vec2(0.012, 0.0), 4.0).rgb + textureLod(uCard, iuv + vec2(0.0, 0.009), 4.0).rgb + textureLod(uCard, iuv - vec2(0.0, 0.009), 4.0).rgb);
    base = mix(base, min(base, plain * 1.15), 0.45 * window * (1.0 - smoothstep(0.1, 0.35, subject)) * uLive);
  }

  float peak = max(base.r, max(base.g, base.b));
  float mean = dot(base, LUMA);
  // na zlatých kartách je kov jen tam, kde je potisk zlatý; ostatní barvy ho skoro zakrývají
  float golden = 1.0;
  if (uB.w > 0.5 && M_GOLD == 1) {
    golden = smoothstep(0.12, 0.42, (base.r - base.b) / (peak + 0.03)) * smoothstep(-0.02, 0.1, (base.g - base.b) / (peak + 0.03)) * smoothstep(0.02, 0.16, peak);
    golden = max(golden, 0.75 * smoothstep(0.55, 0.9, base.b));
    where *= mix(0.32, 1.0, golden);
  }
  // zlatý rámeček Classic Collection: na barevné ilustraci je fólie duhová, ne zlatá
  if (M_STARDUST == 1) golden = smoothstep(0.35, 0.6, (base.r - base.b) / (peak + 0.03)) * smoothstep(0.05, 0.2, (base.g - base.b) / (peak + 0.03));
  if (M_WASH == 1 && uTune.w > 0.5) {
    // Amazing Rare: fólie je jen v pestré malbě, tělo karty je obyčejný tisk
    float low = min(base.r, min(base.g, base.b));
    float vivid = smoothstep(0.25, 0.7, (peak - low) / (peak + 0.05));
    where *= mix(1.0 - smoothstep(0.52, 0.66, iuv.y), 1.0, window) * mix(0.25, 1.0, vivid);
  }

  // drobný text a kresba zůstanou čitelné
  float words = max(smoothstep(0.44, 0.52, iuv.y), 1.0 - smoothstep(0.13, 0.17, iuv.y)) * (1.0 - window);
  float calm = 1.0 - map.b * mix(0.25, M_DIAMONDS == 1 ? 0.95 : 0.8, words);

  float wave;
  vec2 slope = reliefSlope(p, iuv, subject, wave);
  // obrysy kresby jsou nepatrně vystouplé
  float e = max(0.16, uPx);
  if (R_NONE == 0 && M_PAPER == 0) {
    vec2 k = vec2(e / 63.0, e / 88.0);
    float gx = dot(texture(uCard, iuv + vec2(k.x, 0.0)).rgb, LUMA) - mean;
    float gy = dot(texture(uCard, iuv - vec2(0.0, k.y)).rgb, LUMA) - mean;
    slope -= clamp(vec2(gx, gy) * 0.5, -0.12, 0.12);
  }
  // karta je nepatrně prohnutá, odlesk po ní klouže
  vec2 bend = P.xy * vec2(0.0011, 0.0006);

  vec4 stamp = uStamped ? texture(uStamp, uv) : vec4(0.6, 0.0, 0.5, 1.0);
  vec3 F = vec3(0.0);
  float shine = 0.0;
  for (int i = 0; i < uLamps; i++) {
    Light l = lamp(i, P, V);
    vec2 s = l.s + bend;
    vec2 bent = s - slope;
    if (M_PAPER == 0 && where > 0.002) {
      // Reliéf mění hlavně jas. Kdyby měnil i odstín, linky jemnější než bod by se slily do šedé;
      // u filmu se pruhy na linkách smějí zalomit.
      vec3 f = foil(p, s - slope * (FILM == 1 ? 0.4 : 0.06), stamp);
      if (uB.z > 0.0) {
        vec2 g = grainOf(p, s, M_GOLD == 1 || M_SAND == 1 ? 0.24 : 0.3);
        f *= 1.0 + uB.z * (1.5 * g.x - 0.72);
        // zrnka si trochu mění odstín
        if (FILM == 1) f *= 1.0 + uB.z * 0.45 * g.y * vec3(1.0, -0.4, -1.0);
      }
      // hřbety linek zachytí světlo dřív než prohlubně
      if (R_NONE == 0) f *= 1.0 + (FILM == 1 ? 0.55 : 0.4) * exp(-dot(bent, bent) / 0.02) + (FILM == 1 ? 0.18 : 0.34) * wave;
      if (uB.y > 0.0) {
        vec3 g = flakes(p, s, 0.36, 0.36, 0.05) * 1.6 + flakes(p + 17.0, s, 0.62, 0.4, 0.036) * 2.6;
        if (uB.w > 0.5) g = mix(g, vec3(dot(g, vec3(0.4))), 0.6);
        f += uB.y * g * calm * (FILM == 1 ? 1.0 : 1.5 * gBand);
      }
      // fólie svítí nejvíc kolem přímého odrazu a směrem od něj slábne; druhá lampa kov jen
      // přisvětlí, jinak by zaplnila tmavá místa mezi pásy
      if (FILM == 1) F += l.power * exp(-dot(s, s) / 0.3) * f;
      else F += (i == 0 ? exp(-dot(s, s) / 0.9) : 0.16) * f;
    }
    shine += l.power * softbox(s - slope * 0.7, uC.w * (FILM == 1 || M_PAPER == 1 ? 1.0 : 0.5));
  }

  float m = where * calm * uLive;
  float bare = smoothstep(0.3, 0.85, mean);
  vec3 c = base;
  if (M_PAPER == 1) {
  } else if (FILM == 1) {
    // co z fólie projde inkoustem: bílá místa pustí vše, barvy ji zbarví, černá nic
    vec3 ink = pow(base, vec3(0.62));
    vec3 through = mix(vec3(max(ink.r, max(ink.g, ink.b))), ink, uA.z) * smoothstep(0.004, 0.05, peak);
    through = mix(through, vec3(1.0), uA.w * smoothstep(0.004, 0.03, peak));
    // kov mimo světlo je tmavší než papír, díky tomu je kam svítit; nejvíc je to znát tam,
    // kde žádný inkoust není (bílá plocha je na skutečné kartě holá fólie)
    float lit = clamp(dot(F, LUMA), 0.0, 1.0);
    c = base * (1.0 - uA.y * mix(0.8, 1.45, bare) * m * (1.0 - 0.4 * lit));
    // světlo se přičítá do zbývajícího rozsahu, takže se barva nespálí do bílé
    c += (1.0 - c) * (1.0 - exp(-2.1 * through * F * uA.x * m));
  } else {
    F *= uA.x;
    float low = min(base.r, min(base.g, base.b));
    vec3 tone = base / (peak + 1e-4);
    vec3 metal;
    vec3 white = vec3(1.0);
    float level = (1.0 - uA.y * mix(0.8, 1.1, bare)) * (R_NONE == 0 ? 1.0 + 0.16 * wave : 1.0);
    // mimo odlesk: světlo projde inkoustem dvakrát, barva je proto sytější, ne šedší
    vec3 deep = base * pow(tone + 1e-3, vec3(0.2)) * level;
    if (uB.w > 0.5) {
      // zlato: ve stínu jantar, v odlesku skoro bílé zlato
      float gain = level + dot(F, vec3(0.3333));
      vec3 amber = base * pow(vec3(min(gain, 1.0)), vec3(0.5, 1.1, 2.8)) * max(gain, 1.0);
      metal = mix(deep + base * F, amber + peak * 0.3 * max(vec3(0.0), F - dot(F, vec3(0.3333))), golden);
      white = mix(white, vec3(1.0, 0.92, 0.4), golden);
    } else {
      float most = max(F.r, max(F.g, F.b));
      // holý kov (bílá místa) vezme barvu světla celý, barevný inkoust si drží svou
      deep *= mix(vec3(1.0), F / (most + 1e-3), 0.88 * min(most, 1.0) * low / (peak + 1e-3));
      vec3 through = mix(vec3(peak), base, uA.z);
      through += uA.w * smoothstep(0.004, 0.03, peak) * (1.0 - peak);
      metal = deep + through * F;
    }
    // co je jasnější než papír, přejde přes svůj odstín do bílé, ne rovnou do šedé
    float over = max(metal.r, max(metal.g, metal.b));
    if (over > 1.0) metal = mix(metal / over, white, 0.55 * (1.0 - exp(1.0 - over)));
    c = mix(base, metal, m);
  }
  // lak
  varnish = (FILM == 1 || M_PAPER == 1 ? 0.65 : 0.22) * uC.z * shine * (0.2 + 0.8 * uLive);
  c += varnish * (1.0 - c) * vec3(1.0, 0.985, 0.96);
  return c;
}

void main() {
  vec3 P = vPos;
  vec3 V = normalize(uInv * vec3(0.0, 0.0, 330.0) - P);
  vec3 c;
  if (vPart < 0.5) {
    c = front(vec2(P.x / 63.0 + 0.5, 0.5 - P.y / 88.0), P, V);
  } else {
    vec3 N = normalize(vNormal);
    vec3 key = normalize(uInv * vec3(-55.0, 135.0, 310.0) - P);
    // hrana: světlý papír s tenkým tmavým jádrem
    float t = abs(P.z) * 2.0 / 0.42;
    vec3 paper = mix(vec3(0.1, 0.105, 0.12), vec3(0.8, 0.8, 0.77), smoothstep(0.16, 0.34, t));
    // hrana tenčí než pár bodů: jádro by se rozpadlo na čárky
    paper = mix(paper, vec3(0.5, 0.5, 0.49), smoothstep(0.25, 0.8, fwidth(t)));
    c = paper * (0.45 + 0.6 * max(0.0, dot(N, key)));
  }
  outColor = vec4(encode(c), 1.0);
}`;


/** Zdroj fragment shaderu pro jednu fólii a reliéf: krátký shader se přeloží rychleji než jeden se vším. */
export function fragmentSource(material: Material, relief: Relief, film = false): string {
  const is = (list: readonly string[], name: string, letter: string) => list.map((x) => `#define ${letter}_${x.toUpperCase()} ${x === name ? 1 : 0}`).join("\n");
  const foil = material === "paper" ? "vec3 foil(vec2 p, vec2 s, vec4 stamp) { return vec3(0.0); }" : FOILS[material];
  return `#version 300 es
precision highp float;
precision highp int;
${is(MATERIALS, material, "M")}
${is(RELIEFS, relief, "R")}
#define FILM ${film ? 1 : 0}
${COMMON}${foil}
${COMPOSE}`;
}
