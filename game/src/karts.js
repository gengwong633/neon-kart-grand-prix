// karts.js — eight karts, one physics model, and the game's one big idea:
// drift-boost. Hold drift through a corner and the sparks climb
// blue -> orange -> purple; let go and the kart fires forward. AI drivers
// use the same physics as the player, with gentle rubber-banding so a
// clean first race is winnable and a sloppy one still has company.

import { gridSlot, pointAt, nearestOnTrack } from './track.js';

export const BASE_TOP_SPEED = 338;         // world units per second
export const BOOST_TOP_SPEED = 505;
export const DRIFT_TIERS = [
  { charge: 0.42, boost: 0.55, color: '#38bdf8', name: 'BLUE' },
  { charge: 0.95, boost: 0.95, color: '#fb923c', name: 'ORANGE' },
  { charge: 1.65, boost: 1.5, color: '#e879f9', name: 'PURPLE' },
];

const ROSTER = [
  { name: 'VEX',  color: '#ef4444', accent: '#fecaca', skill: 0.961 },
  { name: 'NOVA', color: '#3b82f6', accent: '#bfdbfe', skill: 0.964 },
  { name: 'ROKO', color: '#22c55e', accent: '#bbf7d0', skill: 0.951 },
  { name: 'MIRA', color: '#a855f7', accent: '#e9d5ff', skill: 0.958 },
  { name: 'JOLT', color: '#f97316', accent: '#fed7aa', skill: 0.939 },
  { name: 'PICO', color: '#ec4899', accent: '#fbcfe8', skill: 0.929 },
  { name: 'ZARA', color: '#e2e8f0', accent: '#64748b', skill: 0.945 },
  { name: 'YOU',  color: '#facc15', accent: '#0e7490', skill: 1.0 },
];

export function createKarts(track) {
  return ROSTER.map((r, i) => {
    const slot = gridSlot(track, i);
    const near = nearestOnTrack(track, slot.x, slot.y, Math.round(slot.index));
    let rel = near.index - track.startIndex;
    if (rel > track.count / 2) rel -= track.count;
    return {
      ...r,
      number: i + 1,
      isPlayer: i === ROSTER.length - 1,
      x: slot.x, y: slot.y, angle: slot.angle,
      vx: 0, vy: 0, forwardSpeed: 0,
      nearIndex: near.index,
      // Samples past the line; the tiny per-slot offset keeps grid order
      // (and the player's 8th place) exact before the lights go out.
      progress: rel - i * 0.01,
      lap: 1, finished: false, finishTime: 0, place: i + 1,
      drifting: false, driftCharge: 0, driftDir: 0,
      boostTimer: 0, shieldTimer: 0, spinTimer: 0,
      item: null, itemRoulette: 0, itemCooldown: 0,
      lateralHome: (i % 2 === 0 ? -34 : 34),
      wanderPhase: i * 1.7,
      aiDrift: false, wheelSpin: 0,
    };
  });
}

export function driftTier(charge) {
  let tier = -1;
  DRIFT_TIERS.forEach((t, i) => { if (charge >= t.charge) tier = i; });
  return tier;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// One physics step. `input` is {throttle, brake, steer:-1..1, drift}.
// Returns events ({boostTier}) so main.js can fire sound and camera shake.
export function stepKart(kart, input, dt, surface, topSpeedScale = 1) {
  const events = {};
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  const rx = -fy, ry = fx;
  let vf = kart.vx * fx + kart.vy * fy;
  let vl = kart.vx * rx + kart.vy * ry;

  const surfaceScale = surface === 'asphalt' ? 1
    : surface === 'shortcut' ? 0.84 : 0.46;
  const boosting = kart.boostTimer > 0;
  kart.boostTimer = Math.max(0, kart.boostTimer - dt);
  kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  kart.itemCooldown = Math.max(0, kart.itemCooldown - dt);
  const topSpeed = (boosting ? BOOST_TOP_SPEED : BASE_TOP_SPEED) *
    surfaceScale * topSpeedScale;

  if (kart.spinTimer > 0) {
    kart.spinTimer -= dt;
    kart.angle += 10.5 * dt;
    vf *= Math.exp(-2.6 * dt);
    vl *= Math.exp(-2.6 * dt);
    kart.drifting = false;
    kart.driftCharge = 0;
  } else {
    // Steering bites harder while drifting; that is the whole game.
    const speedFactor = clamp(Math.abs(vf) / 150, 0, 1);
    const turnRate = (kart.drifting ? 2.65 : 1.82) * speedFactor;
    kart.angle += input.steer * turnRate * dt * (vf < -4 ? -1 : 1);

    const wantsDrift = input.drift && input.steer !== 0 && vf > 145;
    if (wantsDrift) {
      if (!kart.drifting) { kart.drifting = true; kart.driftDir = Math.sign(input.steer); }
      kart.driftCharge += dt * (0.62 + Math.abs(input.steer) * 0.5);
    } else if (kart.drifting) {
      const tier = driftTier(kart.driftCharge);
      if (tier >= 0) {
        kart.boostTimer = Math.max(kart.boostTimer, DRIFT_TIERS[tier].boost);
        events.boostTier = tier;
      }
      kart.drifting = false;
      kart.driftCharge = 0;
    }

    if (input.throttle) {
      const accel = boosting ? 560 : 315;
      if (vf < topSpeed) vf = Math.min(topSpeed, vf + accel * dt);
    }
    if (input.brake) vf = Math.max(-115, vf - 430 * dt);
    if (!input.throttle && !input.brake) vf *= Math.exp(-0.55 * dt);
    if (vf > topSpeed) vf += (topSpeed - vf) * Math.min(1, 1.7 * dt);
    if (surface === 'grass' && vf > 60) vf -= 130 * dt;   // bog down off-track

    const grip = kart.drifting ? 2.1 : surface === 'grass' ? 4.5 : 8.5;
    vl *= Math.exp(-grip * dt);
  }

  const nfx = Math.cos(kart.angle), nfy = Math.sin(kart.angle);
  kart.vx = nfx * vf + -nfy * vl;
  kart.vy = nfy * vf + nfx * vl;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.forwardSpeed = vf;
  kart.wheelSpin += vf * dt * 0.09;
  return events;
}

// AI driver: aim at a point up the centerline, brake for curvature, drift
// the fast corners, and rubber-band gently toward the player's progress.
export function aiInput(kart, track, player, time, peels) {
  const spacing = track.length / track.count;
  const lookahead = 13 + Math.abs(kart.forwardSpeed) * 0.052;
  kart.wanderPhase += 0.0035;
  let lateral = kart.lateralHome + Math.sin(kart.wanderPhase) * 26;
  // Steer around dropped peels the AI can see just ahead.
  for (const peel of peels) {
    const dx = peel.x - kart.x, dy = peel.y - kart.y;
    const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
    const side = dx * -Math.sin(kart.angle) + dy * Math.cos(kart.angle);
    if (ahead > 30 && ahead < 190 && Math.abs(side) < 52) {
      lateral += side > 0 ? -64 : 64;
    }
  }
  lateral = clamp(lateral, -62, 62);
  const target = pointAt(track, kart.nearIndex + lookahead, lateral);
  let diff = Math.atan2(target.y - kart.y, target.x - kart.x) - kart.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  let curveAhead = 0;
  for (let k = 6; k < 44; k += 6) {
    const s = track.samples[(kart.nearIndex + k) % track.count];
    curveAhead = Math.max(curveAhead, s.curve);
  }
  const gapUnits = (player.progress - kart.progress) * spacing;
  const rubber = clamp(1 + gapUnits / 8200, 0.885, 1.09);
  const cornerSpeed = BASE_TOP_SPEED * kart.skill * rubber *
    (1 - Math.min(0.52, curveAhead * 0.78));

  if (!kart.aiDrift && Math.abs(diff) > 0.52 && kart.forwardSpeed > 215) {
    kart.aiDrift = true;
  }
  if (kart.aiDrift && Math.abs(diff) < 0.16) kart.aiDrift = false;

  return {
    steer: clamp(diff * 2.4, -1, 1),
    throttle: kart.forwardSpeed < cornerSpeed + 26,
    brake: kart.forwardSpeed > cornerSpeed + 74,
    drift: kart.aiDrift,
    topSpeedScale: kart.skill * rubber,
    time,
  };
}

// Kart-to-kart bumps: soft circles, a shove and a little speed swap. Never
// a spin — hits that spin you exactly once come from peels, not traffic.
export function bumpKarts(karts) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const min = 46;
      if (d2 > min * min || d2 === 0) continue;
      const d = Math.sqrt(d2), push = (min - d) / 2;
      const ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push;
      b.x += ux * push; b.y += uy * push;
      const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
      if (rel < 0) {
        a.vx += ux * rel * 0.42; a.vy += uy * rel * 0.42;
        b.vx -= ux * rel * 0.42; b.vy -= uy * rel * 0.42;
      }
    }
  }
}
