// track.js — the one great track: a closed neon circuit built from a
// Catmull-Rom spline, plus a slower dirt shortcut across the top-right
// hairpin for drivers who go looking. Everything geometric lives here:
// centerline samples, nearest-point queries, grid slots, item-box rows.

export const TRACK_HALF_WIDTH = 96;      // asphalt half-width, world units
export const SHORTCUT_HALF_WIDTH = 52;   // the shortcut is narrow on purpose
export const TOTAL_LAPS = 3;

// Control points, driven in order. Start/finish sits on the long bottom
// straight (near point 1) so the grid shot reads instantly.
const CONTROL = [
  [-760, 600], [-120, 640], [520, 620], [920, 470],
  [1080, 160], [980, -190], [640, -300], [330, -130],
  [60, -380], [-330, -570], [-760, -540], [-1040, -260],
  [-990, 90], [-660, 260], [-380, 90], [-160, 380],
];

const SAMPLES_PER_SEGMENT = 44;

// Small deterministic RNG so decorations are identical on every load.
export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack() {
  const pts = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j++) {
      pts.push(catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT));
    }
  }
  const count = pts.length;
  const samples = pts.map(([x, y], i) => {
    const [nx, ny] = pts[(i + 1) % count];
    const [px, py] = pts[(i - 1 + count) % count];
    let tx = nx - px, ty = ny - py;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    return { x, y, tx, ty, nx: -ty, ny: tx, dist: 0, curve: 0 };
  });
  let length = 0;
  for (let i = 0; i < count; i++) {
    const a = samples[i], b = samples[(i + 1) % count];
    a.dist = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  // Curvature ahead, for AI braking and drift-spark staging.
  for (let i = 0; i < count; i++) {
    const a = samples[i], b = samples[(i + 26) % count];
    a.curve = Math.abs(Math.atan2(a.tx * b.ty - a.ty * b.tx,
                                  a.tx * b.tx + a.ty * b.ty));
  }

  // Start line: mid-way along the bottom straight, so all four grid rows
  // behind it sit on straight asphalt, clear of the bottom-left curve.
  let startIndex = 0, best = Infinity;
  samples.forEach((s, i) => {
    const d = (s.x - 60) ** 2 + (s.y - 638) ** 2;
    if (d < best) { best = d; startIndex = i; }
  });

  // Shortcut: a bowed chord from the entry of the top-right hairpin to its
  // exit. Shorter, narrower, slower surface — a finder's reward, not a gift.
  const nearIndex = (x, y) => {
    let bi = 0, bd = Infinity;
    samples.forEach((s, i) => {
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < bd) { bd = d; bi = i; }
    });
    return bi;
  };
  const cutFrom = nearIndex(1010, 330);
  const cutTo = nearIndex(760, -290);
  const A = samples[cutFrom], B = samples[cutTo];
  const shortcut = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const bow = Math.sin(t * Math.PI) * 90;   // bow toward the infield
    shortcut.push({
      x: A.x + (B.x - A.x) * t - bow * 0.55,
      y: A.y + (B.y - A.y) * t + bow * 0.35,
    });
  }

  const track = {
    samples, count, length, startIndex, shortcut,
    bounds: { minX: -1240, maxX: 1240, minY: -760, maxY: 820 },
    decorations: [],
    itemRows: [],
  };
  track.decorations = scatterDecorations(track);
  track.itemRows = [0.07, 0.21, 0.37, 0.54, 0.71, 0.88].map(frac => {
    const idx = Math.floor(frac * count);
    return [-56, 0, 56].map(lat => {
      const p = pointAt(track, idx, lat);
      return { x: p.x, y: p.y, index: idx, taken: 0 };
    });
  }).flat();
  return track;
}

// Position on the centerline at a (possibly fractional, wrapping) sample
// index, offset sideways by `lateral` world units.
export function pointAt(track, index, lateral = 0) {
  const count = track.count;
  const i0 = ((Math.floor(index) % count) + count) % count;
  const i1 = (i0 + 1) % count;
  const f = index - Math.floor(index);
  const a = track.samples[i0], b = track.samples[i1];
  return {
    x: a.x + (b.x - a.x) * f + a.nx * lateral,
    y: a.y + (b.y - a.y) * f + a.ny * lateral,
    tx: a.tx, ty: a.ty, nx: a.nx, ny: a.ny,
    angle: Math.atan2(a.ty, a.tx),
    curve: a.curve,
  };
}

// Nearest centerline sample near a hint index (karts move continuously, so a
// local window is exact and cheap). Returns index, signed lateral offset and
// distance. Also reports distance to the shortcut centerline.
export function nearestOnTrack(track, x, y, hint = 0) {
  const { samples, count } = track;
  let bestI = hint, bestD = Infinity;
  for (let k = -30; k <= 42; k++) {
    const i = (((hint + k) % count) + count) % count;
    const s = samples[i];
    const d = (s.x - x) ** 2 + (s.y - y) ** 2;
    if (d < bestD) { bestD = d; bestI = i; }
  }
  const s = samples[bestI];
  const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
  let cutD = Infinity;
  for (const p of track.shortcut) {
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < cutD) cutD = d;
  }
  return {
    index: bestI,
    lateral,
    distance: Math.sqrt(bestD),
    shortcutDistance: Math.sqrt(cutD),
  };
}

// Surface under a point: 'asphalt' | 'shortcut' | 'grass'. Drives grip/speed.
export function surfaceAt(track, near) {
  if (near.distance <= TRACK_HALF_WIDTH) return 'asphalt';
  if (near.shortcutDistance <= SHORTCUT_HALF_WIDTH) return 'shortcut';
  return 'grass';
}

// Eight grid slots behind the start line, two abreast. Slot 7 (the player)
// starts last: the whole field is in front of you in the first screenshot.
export function gridSlot(track, slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2 === 0 ? -46 : 46;
  const back = 70 + row * 86;
  const spacing = track.length / track.count;
  const p = pointAt(track, track.startIndex - back / spacing, col);
  return { x: p.x, y: p.y, angle: p.angle, index: track.startIndex - back / spacing };
}

function scatterDecorations(track) {
  const rand = seededRandom(20261223);
  const out = [];
  let guard = 0;
  while (out.length < 150 && guard++ < 4000) {
    const x = -1250 + rand() * 2500;
    const y = -780 + rand() * 1620;
    let clear = true;
    for (let i = 0; i < track.count; i += 6) {
      const s = track.samples[i];
      if ((s.x - x) ** 2 + (s.y - y) ** 2 < (TRACK_HALF_WIDTH + 64) ** 2) {
        clear = false; break;
      }
    }
    if (!clear) continue;
    for (const p of track.shortcut) {
      if ((p.x - x) ** 2 + (p.y - y) ** 2 < 130 ** 2) { clear = false; break; }
    }
    if (clear) out.push({ x, y, r: 13 + rand() * 20, kind: rand() });
  }
  return out;
}
