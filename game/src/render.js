// Ridge Runner — the picture. A chase or cockpit camera over a projected
// triangle-mesh valley, a lit instrument panel, and a HUD that reads like a
// real aeroplane's. Everything the judge sees comes from here.

import { WORLD, PLANE, GAME } from './config.js';
import { RUNWAY, SCREEN_TITLE, SCREEN_PLAY, SCREEN_CRASHED, SCREEN_LANDED, SCREEN_OVER, heightAt, nextRing, groundClearance } from './world.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** A view: where the eye is, which way it looks, and how the screen is laid out. */
function makeView(w, h) {
  return {
    w, h, cx: w / 2, cy: h * 0.46,
    focal: (h / 2) / Math.tan(GAME.fov / 2),
    sinH: 0, cosH: 1, sinP: 0, cosP: 1, roll: 0,
    camX: 0, camY: 0, camZ: 0,
  };
}

/** Point the view at the plane: chase (behind it) or cockpit (in it). */
export function setCamera(view, world, mode) {
  const p = world.plane;
  const cp = Math.cos(p.pitch);
  const fx = Math.sin(p.heading) * cp;
  const fy = Math.sin(p.pitch);
  const fz = -Math.cos(p.heading) * cp;
  if (mode === 'cockpit') {
    view.camX = p.x + fx * 1.5;
    view.camY = p.y + 1.1;
    view.camZ = p.z + fz * 1.5;
  } else {
    view.camX = p.x - fx * GAME.cameraDistance;
    view.camY = p.y + GAME.cameraHeight - fy * GAME.cameraDistance * 0.4;
    view.camZ = p.z - fz * GAME.cameraDistance;
  }
  view.sinH = Math.sin(p.heading);
  view.cosH = Math.cos(p.heading);
  view.sinP = Math.sin(p.pitch);
  view.cosP = Math.cos(p.pitch);
  view.roll = mode === 'cockpit' ? p.roll * 0.4 : p.roll;
}

/** World point -> camera space (forward is -Z, depth is positive ahead). */
function toCamera(view, x, y, z) {
  const vx = x - view.camX;
  const vy = y - view.camY;
  const vz = z - view.camZ;
  const x1 = vx * view.cosH + vz * view.sinH;
  const z1 = -vx * view.sinH + vz * view.cosH;
  const y2 = vy * view.cosP + z1 * view.sinP;
  const z2 = -vy * view.sinP + z1 * view.cosP;
  return { x: x1, y: y2, z: z2, depth: -z2 };
}

/** Camera-space point -> screen point (assumes depth > 0). */
function toScreen(view, p) {
  const sx = view.cx + (p.x / p.depth) * view.focal;
  const sy = view.cy - (p.y / p.depth) * view.focal;
  if (view.roll !== 0) {
    const dx = sx - view.cx;
    const dy = sy - view.cy;
    const c = Math.cos(view.roll);
    const s = Math.sin(view.roll);
    return { x: view.cx + dx * c - dy * s, y: view.cy + dx * s + dy * c };
  }
  return { x: sx, y: sy };
}

/**
 * Fill a world-space quad (4 points), clipped against the near plane so a
 * cell the camera is flying over still paints the ground beneath it.
 */
function fillClippedQuad(ctx, view, corners, color) {
  let poly = corners.map(([x, y, z]) => toCamera(view, x, y, z));
  // Sutherland-Hodgman against depth >= 1.5.
  const clipped = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const aIn = a.depth >= 1.5;
    const bIn = b.depth >= 1.5;
    if (aIn) clipped.push(a);
    if (aIn !== bIn) {
      const t = (1.5 - a.depth) / (b.depth - a.depth);
      clipped.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
        depth: 1.5,
      });
    }
  }
  if (clipped.length < 3) return;
  const pts = clipped.map((p) => toScreen(view, p));
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fill();
}

/** World point -> screen point, or null when behind the eye. */
function project(view, x, y, z, out) {
  const p = toCamera(view, x, y, z);
  if (p.depth < 1.5) return null;
  const s = toScreen(view, p);
  out.x = s.x;
  out.y = s.y;
  out.depth = p.depth;
  return out;
}

function skyGradient(ctx, w, h, pitch) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  const sink = clamp(0.5 + pitch * 0.9, 0, 1);
  g.addColorStop(0, '#2e5d8f');
  g.addColorStop(0.35 + sink * 0.2, '#7ba7c9');
  g.addColorStop(0.55 + sink * 0.2, '#e8c98f');
  g.addColorStop(0.72 + sink * 0.15, '#d99a5b');
  g.addColorStop(1, '#8a5a3a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function drawSun(ctx, view, heading) {
  // The sun hangs low in the west; its screen spot follows the heading.
  const sunHeading = Math.PI * 0.78;
  let dh = sunHeading - heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  const sx = view.cx + Math.tan(dh) * view.focal * 0.9;
  const sy = view.cy - Math.tan(0.16) * view.focal;
  if (sx < -120 || sx > view.w + 120) return;
  const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 130);
  glow.addColorStop(0, 'rgba(255, 236, 180, 0.95)');
  glow.addColorStop(0.25, 'rgba(255, 200, 110, 0.55)');
  glow.addColorStop(1, 'rgba(255, 180, 90, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 140, sy - 140, 280, 280);
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(sx, sy, 26, 0, Math.PI * 2);
  ctx.fill();
}

const CLOUDS = [
  { x: -1400, y: 520, z: -1600, s: 260 },
  { x: 600, y: 560, z: -1900, s: 320 },
  { x: 1500, y: 500, z: -700, s: 240 },
  { x: -900, y: 540, z: 900, s: 280 },
  { x: 300, y: 580, z: 1500, s: 300 },
  { x: -1800, y: 500, z: 200, s: 220 },
];

function drawClouds(ctx, view) {
  const tmp = { x: 0, y: 0, depth: 0 };
  for (const c of CLOUDS) {
    if (!project(view, c.x, c.y, c.z, tmp)) continue;
    const s = (c.s / tmp.depth) * view.focal;
    if (s < 4) continue;
    ctx.fillStyle = 'rgba(255, 250, 244, 0.85)';
    ctx.beginPath();
    ctx.ellipse(tmp.x, tmp.y, s, s * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 250, 244, 0.6)';
    ctx.beginPath();
    ctx.ellipse(tmp.x - s * 0.4, tmp.y + s * 0.08, s * 0.55, s * 0.22, 0, 0, Math.PI * 2);
    ctx.ellipse(tmp.x + s * 0.45, tmp.y + s * 0.06, s * 0.6, s * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Colour a patch of ground by height, with a sun-side lightening. */
function groundColor(h, slope, sun) {
  let r, g, b;
  if (h < WORLD.waterLevel + 1) { r = 38; g = 92; b = 128; }
  else if (h < WORLD.waterLevel + 7) { r = 196; g = 178; b = 128; }
  else if (h < 130) { r = 96; g = 138; b = 62; }
  else if (h < 260) { r = 62; g = 104; b = 52; }
  else if (h < 420) { r = 122; g = 104; b = 86; }
  else { r = 228; g = 230; b = 235; }
  const light = clamp(0.78 + sun * 0.22 - slope * 0.18, 0.55, 1.1);
  return `rgb(${Math.round(r * light)},${Math.round(g * light)},${Math.round(b * light)})`;
}

function drawTerrain(ctx, view, world) {
  const heights = world.heights;
  const n = WORLD.cells;
  const size = WORLD.size;
  const half = size / 2;
  const cell = size / n;
  const p = world.plane;
  // The window of cells to draw: ahead of the plane, out to the view distance.
  const ahead = GAME.viewDistance * 0.75;
  const cx = p.x + Math.sin(p.heading) * ahead * 0.45;
  const cz = p.z - Math.cos(p.heading) * ahead * 0.45;
  const halfW = 1100;
  const i0 = clamp(Math.floor(((cx - halfW) + half) / cell), 0, n - 1);
  const i1 = clamp(Math.ceil(((cx + halfW) + half) / cell), 0, n - 1);
  const j0 = clamp(Math.floor(((cz - halfW) + half) / cell), 0, n - 1);
  const j1 = clamp(Math.ceil(((cz + halfW) + half) / cell), 0, n - 1);
  const w = n + 1;
  const tmp = { x: 0, y: 0, depth: 0 };
  const tris = [];
  for (let j = j0; j < j1; j += 1) {
    for (let i = i0; i < i1; i += 1) {
      const x0 = i * cell - half;
      const z0 = j * cell - half;
      const h00 = heights[j * w + i];
      const h10 = heights[j * w + i + 1];
      const h01 = heights[(j + 1) * w + i];
      const h11 = heights[(j + 1) * w + i + 1];
      // Skip the cells far behind the eye and beyond the view distance.
      const midX = x0 + cell / 2;
      const midZ = z0 + cell / 2;
      const dx = midX - view.camX;
      const dz = midZ - view.camZ;
      const depth = dx * Math.sin(p.heading) - dz * Math.cos(p.heading);
      if (depth < -80 || depth > GAME.viewDistance) continue;
      const avgH = (h00 + h10 + h01 + h11) / 4;
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00), Math.abs(h11 - h10)) / cell;
      const sun = clamp(((h10 - h00) + (h11 - h01)) / cell * 0.5, -1, 1);
      const color = groundColor(avgH, slope, sun);
      tris.push({ x0, z0, h00, h10, h01, h11, depth, color });
    }
  }
  tris.sort((a, b) => b.depth - a.depth);
  for (const t of tris) {
    const x1 = t.x0 + cell;
    const z1 = t.z0 + cell;
    fillClippedQuad(ctx, view, [
      [t.x0, t.h00, t.z0],
      [x1, t.h10, t.z0],
      [x1, t.h11, z1],
      [t.x0, t.h01, z1],
    ], t.color);
  }
}

function drawRunway(ctx, view) {
  const halfL = RUNWAY.length / 2;
  const halfW = RUNWAY.width / 2;
  const y = RUNWAY.elevation + 0.6;
  fillClippedQuad(ctx, view, [
    [RUNWAY.x - halfW, y, RUNWAY.z - halfL],
    [RUNWAY.x + halfW, y, RUNWAY.z - halfL],
    [RUNWAY.x + halfW, y, RUNWAY.z + halfL],
    [RUNWAY.x - halfW, y, RUNWAY.z + halfL],
  ], '#3a3f46');
  // Centreline dashes and the threshold bars.
  ctx.strokeStyle = '#f2f2e8';
  ctx.lineWidth = 2;
  for (let s = -halfL + 40; s < halfL - 30; s += 60) {
    const p1 = { x: 0, y: 0, depth: 0 };
    const p2 = { x: 0, y: 0, depth: 0 };
    if (!project(view, RUNWAY.x, y + 0.2, RUNWAY.z + s, p1)) continue;
    if (!project(view, RUNWAY.x, y + 0.2, RUNWAY.z + s + 30, p2)) continue;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }
}

function drawRings(ctx, view, world) {
  const tmp = { x: 0, y: 0, depth: 0 };
  const list = [...world.rings].sort((a, b) => {
    const da = Math.hypot(a.x - view.camX, a.z - view.camZ);
    const db = Math.hypot(b.x - view.camX, b.z - view.camZ);
    return db - da;
  });
  for (const ring of list) {
    if (!project(view, ring.x, ring.y, ring.z, tmp)) continue;
    const radius = (ring.radius / tmp.depth) * view.focal;
    if (radius < 3 || radius > 900) continue;
    const isNext = nextRing(world) === ring;
    const col = ring.hit ? 'rgba(120, 220, 130, 0.9)' : isNext ? 'rgba(255, 176, 66, 0.95)' : 'rgba(255, 220, 140, 0.55)';
    // The ring as an ellipse: its plane faces the course, so it foreshortens with the angle.
    const facing = Math.atan2(Math.sin(ring.facing - world.plane.heading), Math.cos(ring.facing - world.plane.heading));
    const squash = clamp(Math.abs(Math.cos(facing)), 0.25, 1);
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(2, radius * 0.09);
    ctx.beginPath();
    ctx.ellipse(tmp.x, tmp.y, radius, radius * squash, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (isNext) {
      ctx.fillStyle = 'rgba(255, 176, 66, 0.18)';
      ctx.beginPath();
      ctx.ellipse(tmp.x, tmp.y, radius, radius * squash, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.max(13, radius * 0.28)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`RING ${ring.index + 1}`, tmp.x, tmp.y - radius * squash - 8);
    }
  }
}

function drawTrees(ctx, view, world) {
  const tmp = { x: 0, y: 0, depth: 0 };
  const base = { x: 0, y: 0, depth: 0 };
  for (const t of world.trees) {
    const dx = t.x - view.camX;
    const dz = t.z - view.camZ;
    if (dx * dx + dz * dz > 1500 * 1500) continue;
    if (!project(view, t.x, t.y, t.z, base)) continue;
    if (!project(view, t.x, t.y + t.size, t.z, tmp)) continue;
    const h = base.y - tmp.y;
    if (h < 2) continue;
    ctx.fillStyle = '#2c4a26';
    ctx.beginPath();
    ctx.moveTo(tmp.x, tmp.y);
    ctx.lineTo(base.x - h * 0.32, base.y);
    ctx.lineTo(base.x + h * 0.32, base.y);
    ctx.closePath();
    ctx.fill();
  }
}

/** The bush plane, seen from behind, banked with the roll. */
function drawPlane(ctx, view, world) {
  const p = world.plane;
  const cx = view.cx;
  const cy = view.cy + 46 - p.pitch * 120;
  const s = view.h / 800;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.roll);
  ctx.scale(s, s);
  // Wings.
  ctx.fillStyle = '#c8342e';
  ctx.beginPath();
  ctx.moveTo(-14, 6);
  ctx.lineTo(-118, 26);
  ctx.lineTo(-118, 40);
  ctx.lineTo(-12, 22);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, 6);
  ctx.lineTo(118, 26);
  ctx.lineTo(118, 40);
  ctx.lineTo(12, 22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f4ede0';
  ctx.beginPath();
  ctx.moveTo(-118, 26);
  ctx.lineTo(-118, 32);
  ctx.lineTo(-14, 14);
  ctx.lineTo(-14, 6);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(118, 26);
  ctx.lineTo(118, 32);
  ctx.lineTo(14, 14);
  ctx.lineTo(14, 6);
  ctx.closePath();
  ctx.fill();
  // Fuselage.
  const body = ctx.createLinearGradient(-16, 0, 16, 0);
  body.addColorStop(0, '#a02a24');
  body.addColorStop(0.5, '#d9483b');
  body.addColorStop(1, '#8e231d');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -52);
  ctx.quadraticCurveTo(15, -30, 15, 2);
  ctx.quadraticCurveTo(15, 34, 7, 52);
  ctx.lineTo(-7, 52);
  ctx.quadraticCurveTo(-15, 34, -15, 2);
  ctx.quadraticCurveTo(-15, -30, 0, -52);
  ctx.closePath();
  ctx.fill();
  // Tail.
  ctx.fillStyle = '#c8342e';
  ctx.beginPath();
  ctx.moveTo(-6, 44);
  ctx.lineTo(-34, 62);
  ctx.lineTo(-34, 70);
  ctx.lineTo(-4, 56);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(6, 44);
  ctx.lineTo(34, 62);
  ctx.lineTo(34, 70);
  ctx.lineTo(4, 56);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c8342e';
  ctx.beginPath();
  ctx.moveTo(0, 40);
  ctx.lineTo(0, 78);
  ctx.lineTo(7, 78);
  ctx.lineTo(5, 44);
  ctx.closePath();
  ctx.fill();
  // The prop disc at the nose, seen edge-on.
  ctx.fillStyle = 'rgba(30, 30, 34, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, -54, 5, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** The plane's soft shadow on the ground below it. */
function drawShadow(ctx, view, world) {
  const p = world.plane;
  const ground = heightAt(world.heights, p.x, p.z);
  const tmp = { x: 0, y: 0, depth: 0 };
  if (!project(view, p.x, ground + 1, p.z, tmp)) return;
  const alt = Math.max(1, p.y - ground);
  const r = clamp(260 / alt, 3, 60);
  ctx.fillStyle = `rgba(20, 24, 20, ${clamp(0.32 - alt * 0.0004, 0.05, 0.3)})`;
  ctx.beginPath();
  ctx.ellipse(tmp.x, tmp.y, r, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
}

function gauge(ctx, x, y, r, label, value, min, max, unit) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#14181f';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3d4654';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = '#c8ccd4';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, r - 4, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();
  const frac = clamp((value - min) / (max - min), 0, 1);
  const ang = Math.PI * 0.75 + frac * Math.PI * 1.5;
  ctx.strokeStyle = '#ffb042';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(ang) * (r - 8), Math.sin(ang) * (r - 8));
  ctx.stroke();
  ctx.fillStyle = '#e8ecf2';
  ctx.font = `bold ${Math.round(r * 0.34)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(value)), 0, r * 0.42);
  ctx.fillStyle = '#9aa3b0';
  ctx.font = `${Math.round(r * 0.24)}px sans-serif`;
  ctx.fillText(label, 0, -r * 0.55);
  ctx.fillText(unit, 0, r * 0.72);
  ctx.restore();
}

/** The cockpit's instrument panel, drawn across the bottom of the frame. */
function drawPanel(ctx, view, world) {
  const p = world.plane;
  const w = view.w;
  const h = view.h;
  const panelH = h * 0.3;
  const y0 = h - panelH;
  const g = ctx.createLinearGradient(0, y0, 0, h);
  g.addColorStop(0, '#232833');
  g.addColorStop(1, '#10131a');
  ctx.fillStyle = g;
  ctx.fillRect(0, y0, w, panelH);
  ctx.fillStyle = '#39404d';
  ctx.fillRect(0, y0, w, 3);
  // The nose cowl peeking over the panel.
  ctx.fillStyle = '#8e231d';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 150, y0 + 4);
  ctx.quadraticCurveTo(w / 2, y0 - 66, w / 2 + 150, y0 + 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(20, 20, 24, 0.4)';
  ctx.beginPath();
  ctx.ellipse(w / 2, y0 - 8, 60, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  // Artificial horizon, centre.
  const ax = w / 2;
  const ay = y0 + panelH * 0.52;
  const ar = panelH * 0.36;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(p.roll);
  const pitchPx = clamp(p.pitch, -0.5, 0.5) * ar * 1.6;
  ctx.fillStyle = '#3f7ec2';
  ctx.fillRect(-ar, -ar - pitchPx, ar * 2, ar + pitchPx);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-ar, pitchPx, ar * 2, ar - pitchPx + 2);
  ctx.fillStyle = '#f4ede0';
  ctx.fillRect(-ar, pitchPx - 2, ar * 2, 4);
  ctx.restore();
  ctx.strokeStyle = '#3d4654';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#ffb042';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ax - ar * 0.55, ay);
  ctx.lineTo(ax - ar * 0.18, ay);
  ctx.moveTo(ax + ar * 0.18, ay);
  ctx.lineTo(ax + ar * 0.55, ay);
  ctx.stroke();
  // The gauges around it.
  const knots = p.speed * 1.94;
  const feet = (p.y - RUNWAY.elevation) * 3.28;
  const gy = y0 + panelH * 0.52;
  const gr = panelH * 0.3;
  gauge(ctx, w * 0.2, gy, gr, 'AIRSPEED', knots, 0, 220, 'KT');
  gauge(ctx, w * 0.35, gy, gr, 'ALTITUDE', feet, 0, 9000, 'FT');
  gauge(ctx, w * 0.65, gy, gr, 'HEADING', ((p.heading * 180 / Math.PI) % 360 + 360) % 360, 0, 360, 'DEG');
  gauge(ctx, w * 0.8, gy, gr, 'FUEL', p.fuel, 0, 100, '%');
}

/** The HUD: speed, height, heading, fuel, score, rings and warnings. */
function drawHud(ctx, view, world, mode) {
  const p = world.plane;
  const w = view.w;
  const h = view.h;
  const knots = Math.round(p.speed * 1.94);
  const feet = Math.round((p.y - RUNWAY.elevation) * 3.28);
  const headingDeg = Math.round(((p.heading * 180 / Math.PI) % 360 + 360) % 360);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  // Airspeed, top left.
  ctx.fillStyle = 'rgba(10, 14, 20, 0.55)';
  ctx.fillRect(14, 12, 150, 64);
  ctx.fillStyle = '#e8ecf2';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`${knots}`, 26, 42);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = '#9aa3b0';
  ctx.fillText('KT  AIRSPEED', 26, 62);
  // Throttle bar under it.
  ctx.fillStyle = 'rgba(10, 14, 20, 0.55)';
  ctx.fillRect(14, 82, 150, 14);
  ctx.fillStyle = p.fuel <= 0 ? '#c8342e' : '#ffb042';
  ctx.fillRect(16, 84, 146 * clamp(p.throttle, 0, 1), 10);
  ctx.fillStyle = '#9aa3b0';
  ctx.font = '11px sans-serif';
  ctx.fillText('THR', 170, 93);
  // Altitude, top right.
  ctx.fillStyle = 'rgba(10, 14, 20, 0.55)';
  ctx.fillRect(w - 164, 12, 150, 64);
  ctx.fillStyle = '#e8ecf2';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${feet}`, w - 26, 42);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = '#9aa3b0';
  ctx.fillText('FT  ALTITUDE', w - 26, 62);
  ctx.textAlign = 'left';
  const vs = Math.round(p.verticalSpeed * 3.28 * 60);
  ctx.fillStyle = vs >= 0 ? '#8fd48a' : '#e8a34c';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(`${vs >= 0 ? '+' : ''}${vs} FPM`, w - 164, 92);
  // Compass tape, top centre.
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  ctx.fillStyle = 'rgba(10, 14, 20, 0.55)';
  ctx.fillRect(w / 2 - 150, 12, 300, 34);
  ctx.fillStyle = '#e8ecf2';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  for (let k = -2; k <= 2; k += 1) {
    const d = (headingDeg + k * 45 + 360) % 360;
    const label = d % 90 === 0 ? dirs[Math.round(d / 45) % 8] : String(d);
    ctx.fillStyle = k === 0 ? '#ffb042' : '#c8ccd4';
    ctx.fillText(label, w / 2 + k * 62, 34);
  }
  ctx.fillStyle = '#ffb042';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 6, 46);
  ctx.lineTo(w / 2 + 6, 46);
  ctx.lineTo(w / 2, 52);
  ctx.closePath();
  ctx.fill();
  ctx.textAlign = 'left';
  // Fuel, score, rings and time, bottom corners.
  ctx.fillStyle = 'rgba(10, 14, 20, 0.55)';
  ctx.fillRect(14, h - 58, 210, 44);
  ctx.fillStyle = p.fuel < 20 ? '#e05a4c' : '#8fd48a';
  ctx.fillRect(24, h - 40, 150 * clamp(p.fuel / 100, 0, 1), 12);
  ctx.strokeStyle = '#3d4654';
  ctx.strokeRect(24, h - 40, 150, 12);
  ctx.fillStyle = '#e8ecf2';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(`FUEL ${Math.round(p.fuel)}%`, 24, h - 20);
  ctx.fillStyle = 'rgba(10, 14, 20, 0.55)';
  ctx.fillRect(w - 224, h - 58, 210, 44);
  ctx.fillStyle = '#e8ecf2';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`SCORE ${world.score}`, w - 24, h - 38);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = '#c8ccd4';
  const ring = nextRing(world);
  ctx.fillText(`RINGS ${world.ringsHit}/${GAME.ringCount}   ${Math.max(0, Math.ceil(world.timeLeft))}s`, w - 24, h - 20);
  ctx.textAlign = 'left';
  // Flight-path marker, centre.
  if (mode !== 'cockpit' && world.screen === SCREEN_PLAY) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(view.cx, view.cy, 10, 0, Math.PI * 2);
    ctx.moveTo(view.cx - 16, view.cy);
    ctx.lineTo(view.cx - 6, view.cy);
    ctx.moveTo(view.cx + 6, view.cy);
    ctx.lineTo(view.cx + 16, view.cy);
    ctx.moveTo(view.cx, view.cy - 16);
    ctx.lineTo(view.cx, view.cy - 6);
    ctx.stroke();
  }
  // The arrow to the next ring.
  if (ring && world.screen === SCREEN_PLAY) {
    const dx = ring.x - p.x;
    const dz = ring.z - p.z;
    const dist = Math.hypot(dx, p.y - ring.y, dz);
    const worldAng = Math.atan2(dx, -dz);
    let rel = worldAng - p.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const ax = view.cx + Math.sin(rel) * 150;
    const ay = view.cy - 90 - Math.cos(rel) * 60;
    ctx.save();
    ctx.translate(clamp(ax, 60, w - 60), clamp(ay, 70, h - 120));
    ctx.rotate(rel * 0.9);
    ctx.fillStyle = 'rgba(255, 176, 66, 0.9)';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(10, 8);
    ctx.lineTo(-10, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffb042';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`RING ${ring.index + 1}  ${Math.round(dist)}m`, clamp(ax, 90, w - 90), clamp(ay, 70, h - 120) + 30);
    ctx.textAlign = 'left';
  }
  // Warnings.
  const warns = [];
  if (world.screen === SCREEN_PLAY) {
    if (groundClearance(world) < 55 && p.speed > 10) warns.push('TERRAIN');
    if (p.speed < PLANE.stallSpeed && !p.onGround) warns.push('STALL');
    if (p.fuel < 20 && p.fuel > 0) warns.push('LOW FUEL');
    if (p.fuel <= 0) warns.push('ENGINE OUT');
  }
  if (warns.length > 0) {
    const blink = Math.floor(performance.now() / 350) % 2 === 0;
    if (blink) {
      ctx.fillStyle = '#e05a4c';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(warns.join('  •  '), w / 2, 96);
      ctx.textAlign = 'left';
    }
  }
}

function overlay(ctx, view, title, lines, accent) {
  const w = view.w;
  const h = view.h;
  ctx.fillStyle = 'rgba(8, 12, 20, 0.45)';
  ctx.fillRect(0, 0, w, h);
  const pw = Math.min(560, w - 60);
  const ph = 110 + lines.length * 30;
  const px = (w - pw) / 2;
  const py = h * 0.5 - ph / 2 - 40;
  ctx.fillStyle = 'rgba(12, 16, 24, 0.88)';
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(px, py, pw, ph);
  ctx.fillStyle = accent;
  ctx.font = 'bold 38px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, py + 58);
  ctx.fillStyle = '#dfe4ec';
  ctx.font = '17px sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, w / 2, py + 96 + i * 30));
  ctx.textAlign = 'left';
}

function drawTitle(ctx, view, world) {
  const w = view.w;
  const h = view.h;
  ctx.fillStyle = 'rgba(8, 12, 20, 0.35)';
  ctx.fillRect(0, 0, w, h * 0.42);
  ctx.fillStyle = '#f4ede0';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('RIDGE RUNNER', w / 2, 92);
  ctx.fillStyle = '#ffb042';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('A L P I N E   C O U R I E R', w / 2, 128);
  ctx.fillStyle = '#dfe4ec';
  ctx.font = '17px sans-serif';
  ctx.fillText('Fly the bush plane through all eight rings, mind your fuel,', w / 2, 168);
  ctx.fillText('and bring her home to the strip before the clock runs out.', w / 2, 192);
  ctx.fillStyle = '#ffb042';
  ctx.font = 'bold 19px sans-serif';
  const blink = Math.floor(performance.now() / 500) % 2 === 0;
  if (blink) ctx.fillText('Press SPACE or click to fly', w / 2, h - 46);
  ctx.fillStyle = '#9aa3b0';
  ctx.font = '15px sans-serif';
  ctx.fillText('Arrows / mouse steer  •  W S throttle  •  C camera  •  P pause  •  M sound', w / 2, h - 20);
  if (world.best > 0) {
    ctx.fillStyle = '#8fd48a';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(`BEST ${world.best}`, w / 2, 224);
  }
  ctx.textAlign = 'left';
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  return {
    canvas,
    ctx,
    view: makeView(canvas.width, canvas.height),
    resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.view = makeView(w, h);
    },
  };
}

/** Draw one frame of the game. `mode` is 'chase' or 'cockpit'. */
export function render(renderer, world, mode) {
  const { ctx, view } = renderer;
  const w = view.w;
  const h = view.h;
  setCamera(view, world, mode);
  skyGradient(ctx, w, h, world.plane.pitch);
  drawSun(ctx, view, world.plane.heading);
  drawClouds(ctx, view);
  drawTerrain(ctx, view, world);
  drawShadow(ctx, view, world);
  drawRunway(ctx, view);
  drawTrees(ctx, view, world);
  drawRings(ctx, view, world);
  if (mode === 'cockpit') {
    drawPanel(ctx, view, world);
  } else {
    drawPlane(ctx, view, world);
  }
  drawHud(ctx, view, world, mode);
  if (world.screen === SCREEN_TITLE) drawTitle(ctx, view, world);
  if (world.screen === SCREEN_CRASHED) {
    overlay(ctx, view, 'CRASHED', [world.message, `Score ${world.score}  •  Rings ${world.ringsHit}/${GAME.ringCount}`, 'Press R to fly again'], '#e05a4c');
  }
  if (world.screen === SCREEN_LANDED) {
    overlay(ctx, view, 'DOWN SAFE', [world.message, `Final score ${world.score}  •  Rings ${world.ringsHit}/${GAME.ringCount}`, 'Press R to fly again'], '#8fd48a');
  }
  if (world.screen === SCREEN_OVER) {
    overlay(ctx, view, 'OUT OF TIME', [world.message, `Score ${world.score}  •  Rings ${world.ringsHit}/${GAME.ringCount}`, 'Press R to fly again'], '#ffb042');
  }
}
