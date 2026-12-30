// Canvas 2D renderer: a new look for the arena, dummies, ball and effects.
// Physics bodies are drawn exactly where Box2D puts them, interpolated between ticks.
import { GEOMETRY } from '../game/Arena.js';
import {
  PHYS_SCALE, STAGE_H, STAGE_W, WORLD_OFFSET_X, WORLD_OFFSET_Y, WORLD_SCALE, worldToStageX, worldToStageY,
} from '../game/constants.js';
import { Particles } from './Particles.js';
import { darken, lighten, mix, rgb, SKIN, teamColor } from './palette.js';
import { drawSevenSeg } from './sevenseg.js';
import { t } from '../i18n.js';

const S = PHYS_SCALE;
const FLOOR_Y = 355; // world px, top of the floor body
const WALL_L = -215;
const WALL_R = 840;
const MAX_PIXELS = 2560 * 1440;
const NET_TOP = 206;

export class Renderer {
  constructor(canvas, bgCanvas, vignette) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.bgCanvas = bgCanvas;
    this.vignette = vignette;
    this.dpr = 1;
    this.quality = 1; // lowered automatically if the device cannot keep up
    this.perf = { sum: 0, n: 0, best: 1 / 30, strikes: 0 };
    this.bgTransform = '';
    this.vignetteStrong = false;
    this.view = { k: 1, ox: 0, oy: 0, w: 0, h: 0 };
    this.bgCache = null;
    this.particles = new Particles();
    this.time = 0;
    this.shake = 0;
    this.camZoom = 1;
    this.camFx = STAGE_W / 2;
    this.camFy = STAGE_H / 2;
    this.prev = new WeakMap();
    this.trail = [];
    this.popups = [];
    this.banner = null;
    this.flash = 0;
    this.hatchAnim = [0, 0];
    this.buttonFlash = [0, 0];
    this.crowd = makeCrowd();
    this.hype = 0; // crowd excitement: set when a point is scored, then fades
    this.netPulse = 0;
    this.settings = { shadows: true, effects: true };
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // backing-store scale: device pixel ratio, capped so a frame never fills more than ~3.7 Mpx,
    // times the adaptive quality factor
    const cap = Math.sqrt(MAX_PIXELS / Math.max(1, w * h));
    const dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, 2, cap) * this.quality);
    this.dpr = dpr;
    this.bgCanvas.width = Math.round(w * dpr);
    this.bgCanvas.height = Math.round(h * dpr);
    this.bgCanvas.style.width = w + 'px';
    this.bgCanvas.style.height = h + 'px';
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    const k = Math.min(w / STAGE_W, h / STAGE_H);
    this.view = { k, ox: (w - STAGE_W * k) / 2, oy: (h - STAGE_H * k) / 2, w, h };
    this.bgCache = null;
  }

  // ---------------------------------------------------------------- interpolation

  /** Store body transforms before a physics tick. */
  snapshot(sim) {
    sim.forEachBody((b) => {
      let p = this.prev.get(b);
      if (!p) {
        p = { x: 0, y: 0, a: 0 };
        this.prev.set(b, p);
      }
      const pos = b.GetPosition();
      p.x = pos.x;
      p.y = pos.y;
      p.a = b.GetAngle();
    });
  }

  /** Interpolated transform of a body in world px. */
  xf(b, alpha) {
    const pos = b.GetPosition();
    const ang = b.GetAngle();
    const p = this.prev.get(b);
    if (!p) return { x: pos.x * S, y: pos.y * S, a: ang };
    const dx = pos.x - p.x;
    const dy = pos.y - p.y;
    if (dx * dx + dy * dy > 2.25) return { x: pos.x * S, y: pos.y * S, a: ang }; // teleported
    return { x: (p.x + dx * alpha) * S, y: (p.y + dy * alpha) * S, a: p.a + (ang - p.a) * alpha };
  }

  /** Called after each tick to sample the ball trail. */
  afterTick(sim) {
    const c = sim.ball.body.GetWorldCenter();
    const v = sim.ball.body.GetLinearVelocity();
    this.trail.push({ x: c.x * S, y: c.y * S, s: Math.hypot(v.x, v.y), held: sim.ball.ballOfPlayer !== 0 });
    if (this.trail.length > 14) this.trail.shift();
  }

  // ---------------------------------------------------------------- events from the simulation

  onEvent(type, e, sim) {
    const fx = this.settings.effects;
    switch (type) {
      case 'touch': {
        const col = teamColor(e.player === 1 ? sim.params.p1.color : sim.params.p2.color);
        if (fx) this.particles.burst(e.x * S, e.y * S, { count: 10, color: col, speed: 160, life: 0.35, size: 3, kind: 'spark' });
        this.particles.ring(e.x * S, e.y * S, col, 26);
        break;
      }
      case 'sound':
        if (e.name === 'W1' && fx) {
          const c = sim.ball.body.GetWorldCenter();
          const onFloor = c.y * S > FLOOR_Y - 30;
          this.particles.burst(c.x * S, c.y * S + (onFloor ? 14 : 0), {
            count: onFloor ? 14 : 6, color: onFloor ? [190, 200, 230] : [140, 220, 255], speed: onFloor ? 110 : 140,
            life: 0.45, size: onFloor ? 4 : 2.5, kind: onFloor ? 'dust' : 'spark', up: onFloor,
          });
          if (Math.abs(c.x * S - GEOMETRY.net.x) < 30) this.netPulse = 1;
        }
        break;
      case 'score': {
        const scorerCol = teamColor(e.side === 1 ? sim.params.p1.color : sim.params.p2.color);
        this.banner = { text: t('banner.point'), color: scorerCol, t: 0, dur: 1.7, side: e.side };
        this.hype = 0.5; // half-strength cheer
        this.flash = 0.6;
        if (fx) this.particles.burst(e.x * S, e.y * S, { count: 28, color: scorerCol, speed: 260, life: 0.8, size: 4, kind: 'confetti' });
        if (sim.params.mode === 'cpu') {
          const lvl = sim.params.currentLevel;
          const good = e.side === 1;
          this.popups.push({
            x: e.x * S, y: e.y * S, t: 0,
            text: good ? `+${100 * lvl}` : `-${25 * lvl}`,
            color: good ? [120, 255, 150] : [255, 110, 110],
          });
        }
        break;
      }
      case 'buttonhit': {
        const i = e.x * S < GEOMETRY.net.x ? 0 : 1;
        if (this.buttonFlash[i] > 0.6) break; // Result fires every step while touching
        this.buttonFlash[i] = 1;
        if (fx) {
          // sparks thrown along the contact normal (diagonal when the ball hits a corner)
          const c = sim.ball.body.GetWorldCenter();
          const n = Math.hypot(c.x - e.x, c.y - e.y) || 1;
          const dx = (c.x - e.x) / n;
          const dy = (c.y - e.y) / n;
          for (let k = 0; k < 3; k++) {
            this.particles.burst(e.x * S + dx * 6 * k, e.y * S + dy * 6 * k, { count: 4, color: [255, 210, 120], speed: 120, life: 0.35, size: 2.5, kind: 'spark' });
          }
        }
        this.particles.ring(e.x * S, e.y * S, [255, 200, 90], 22);
        break;
      }
      case 'trap':
        this.hatchAnim[e.side - 1] = Math.max(this.hatchAnim[e.side - 1], 0.01);
        break;
      case 'explosion':
        this.shake = Math.max(this.shake, 9);
        this.flash = Math.max(this.flash, 0.35);
        if (fx) {
          this.particles.burst(e.x * S, e.y * S, { count: 40, color: [255, 170, 60], speed: 380, life: 0.7, size: 5, kind: 'spark' });
          this.particles.burst(e.x * S, e.y * S, { count: 18, color: [90, 90, 110], speed: 120, life: 1.2, size: 12, kind: 'smoke' });
        }
        this.particles.ring(e.x * S, e.y * S, [255, 200, 120], 90);
        break;
      case 'gameover': {
        const won = sim.params.mode === 'cpu' ? e.winner === 1 : true;
        const col = teamColor(e.winner === 1 ? sim.params.p1.color : sim.params.p2.color);
        let text = e.winner === 1 ? t('banner.victory') : t('banner.defeat');
        if (sim.params.mode === '2p') text = t('banner.playerWins', { n: e.winner });
        this.banner = { text, color: won ? col : [255, 90, 90], t: 0, dur: 9999, big: true };
        if (fx && won) {
          for (let i = 0; i < 4; i++) this.particles.burst(80 + i * 160, -250, { count: 30, color: col, speed: 300, life: 2.4, size: 5, kind: 'confetti' });
        }
        break;
      }
      case 'newround':
        this.trail.length = 0;
        this.banner = null;
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------- frame

  render(sim, alpha, dt) {
    this.time += dt;
    const ctx = this.ctx;
    const { k, ox, oy } = this.view;
    const dpr = this.dpr;

    // camera: gentle zoom towards the ball during the slow-motion replay of a point
    let targetZoom = 1;
    let fx = STAGE_W / 2;
    let fy = STAGE_H / 2;
    if (sim && sim.goalSlowMo) {
      const c = this.xf(sim.ball.body, alpha);
      targetZoom = sim.over ? 1.08 : 1.14;
      fx = Math.min(Math.max(worldToStageX(c.x), 120), 480);
      fy = Math.min(Math.max(worldToStageY(c.y), 120), 330);
    }
    const ease = 1 - Math.exp(-dt * 3.5);
    this.camZoom += (targetZoom - this.camZoom) * ease;
    this.camFx += (fx - this.camFx) * ease;
    this.camFy += (fy - this.camFy) * ease;
    this.shake = Math.max(0, this.shake - dt * 30);
    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;
    const z = this.camZoom;

    this.adaptQuality(dt);
    this.buttonFlash[0] = Math.max(0, this.buttonFlash[0] - dt * 3);
    this.buttonFlash[1] = Math.max(0, this.buttonFlash[1] - dt * 3);

    // static background: painted once into its own layer, moved by the camera with a CSS transform
    if (!this.bgCache) this.bgCache = this.buildBackground();
    const tx = (1 - z) * (ox + k * this.camFx) + sx * k;
    const ty = (1 - z) * (oy + k * this.camFy) + sy * k;
    const tf = z === 1 && tx === 0 && ty === 0 ? 'none' : `translate(${tx.toFixed(2)}px,${ty.toFixed(2)}px) scale(${z.toFixed(4)})`;
    if (tf !== this.bgTransform) {
      this.bgTransform = tf;
      this.bgCanvas.style.transform = tf;
    }
    const strong = !!(sim && sim.goalSlowMo);
    if (strong !== this.vignetteStrong) {
      this.vignetteStrong = strong;
      this.vignette.classList.toggle('strong', strong);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // stage transform with camera
    const stage = () => {
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, dpr * oy);
      ctx.translate(this.camFx + sx, this.camFy + sy);
      ctx.scale(z, z);
      ctx.translate(-this.camFx, -this.camFy);
    };
    const world = () => {
      stage();
      ctx.translate(WORLD_OFFSET_X, WORLD_OFFSET_Y);
      ctx.scale(WORLD_SCALE, WORLD_SCALE);
    };

    world();
    this.drawCrowd(ctx, sim, dt);
    this.drawAdBoard(ctx);
    if (sim) {
      this.drawHatches(ctx, sim, dt);
      this.drawButtons(ctx, sim);
    }
    this.drawNet(ctx, dt);
    if (sim) {
      this.drawFloorShadows(ctx, sim, alpha);
      this.drawPlayer(ctx, sim, sim.P1, alpha);
      this.drawPlayer(ctx, sim, sim.P2, alpha);
      for (const p of sim.prize.prizes) this.drawBonebreaker(ctx, p, alpha);
      this.drawBall(ctx, sim, alpha);
    }
    this.particles.update(dt);
    this.particles.draw(ctx);
    this.drawPopups(ctx, dt);

    stage();
    if (sim) this.drawBallPointer(ctx, sim, alpha);

    // screen-space overlays (not affected by the camera)
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, dpr * oy);
    if (sim) this.drawScoreboard(ctx, sim);
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${this.flash * 0.25})`;
      ctx.fillRect(-1000, -1000, 3000, 3000);
      this.flash = Math.max(0, this.flash - dt * 2.2);
    }
    if (sim) this.drawBanner(ctx, dt);
  }

  // ---------------------------------------------------------------- static background

  buildBackground() {
    const { k, ox, oy } = this.view;
    const dpr = this.dpr;
    const c = this.bgCanvas;
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    // full-canvas backdrop
    const grd = g.createLinearGradient(0, 0, 0, c.height);
    grd.addColorStop(0, '#0b1024');
    grd.addColorStop(0.55, '#141a3a');
    grd.addColorStop(1, '#0a0d1c');
    g.fillStyle = grd;
    g.fillRect(0, 0, c.width, c.height);

    g.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, dpr * oy);
    g.translate(WORLD_OFFSET_X, WORLD_OFFSET_Y);
    g.scale(WORLD_SCALE, WORLD_SCALE);
    // visible world rectangle (whole canvas, in world px)
    const wx0 = (-ox / k - WORLD_OFFSET_X) / WORLD_SCALE - 40;
    const wx1 = ((this.view.w - ox) / k - WORLD_OFFSET_X) / WORLD_SCALE + 40;
    const wy0 = (-oy / k - WORLD_OFFSET_Y) / WORLD_SCALE - 40;
    const wy1 = ((this.view.h - oy) / k - WORLD_OFFSET_Y) / WORLD_SCALE + 40;

    this.paintBackWall(g, wx0, wx1, wy0, wy1);
    this.paintFloor(g, wx0, wx1, wy1);
    this.paintSideWall(g, wx0, WALL_L, wy0, wy1, 1);
    this.paintSideWall(g, WALL_R, wx1, wy0, wy1, -1);
    this.paintAmbientLights(g);
    return true;
  }

  paintBackWall(g, x0, x1, y0, y1) {
    const top = y0;
    const wall = g.createLinearGradient(0, top, 0, FLOOR_Y);
    wall.addColorStop(0, '#0f1533');
    wall.addColorStop(0.6, '#1b2350');
    wall.addColorStop(1, '#252d62');
    g.fillStyle = wall;
    g.fillRect(x0, top, x1 - x0, FLOOR_Y - top);

    // large panels
    g.save();
    g.beginPath();
    g.rect(WALL_L, top, WALL_R - WALL_L, FLOOR_Y - top);
    g.clip();
    const cols = 6;
    const pw = (WALL_R - WALL_L) / cols;
    for (let row = -2; row < 6; row++) {
      for (let i = 0; i < cols; i++) {
        const px = WALL_L + i * pw + 10;
        const py = -330 + row * 150 + (i % 2) * 40;
        const ph = 130;
        const grad = g.createLinearGradient(px, py, px + pw, py + ph);
        grad.addColorStop(0, 'rgba(120,140,255,0.07)');
        grad.addColorStop(1, 'rgba(40,50,120,0.02)');
        g.fillStyle = grad;
        roundRect(g, px, py, pw - 20, ph, 14);
        g.fill();
        g.strokeStyle = 'rgba(150,170,255,0.08)';
        g.lineWidth = 2;
        g.stroke();
      }
    }
    // horizontal light rail behind the trap hatches
    const railY = -120;
    const rail = g.createLinearGradient(0, railY - 40, 0, railY + 40);
    rail.addColorStop(0, 'rgba(20,26,60,0)');
    rail.addColorStop(0.5, 'rgba(10,14,34,0.85)');
    rail.addColorStop(1, 'rgba(20,26,60,0)');
    g.fillStyle = rail;
    g.fillRect(WALL_L, railY - 40, WALL_R - WALL_L, 80);
    g.fillStyle = 'rgba(110,200,255,0.35)';
    g.fillRect(WALL_L, railY + 34, WALL_R - WALL_L, 2);
    g.fillRect(WALL_L, railY - 36, WALL_R - WALL_L, 2);

    // emblem
    g.save();
    g.translate(320, 40);
    g.globalAlpha = 0.09;
    g.strokeStyle = '#9fb4ff';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(0, 0, 120, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, 100, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(-100, 0);
    g.quadraticCurveTo(0, -60, 100, 0);
    g.moveTo(-100, 0);
    g.quadraticCurveTo(0, 60, 100, 0);
    g.moveTo(0, -100);
    g.lineTo(0, 100);
    g.stroke();
    g.font = '900 34px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillStyle = '#9fb4ff';
    g.fillText('DUMMY SPIKE', 0, 175);
    g.restore();
    g.restore();

    // crowd silhouettes along the bottom of the back wall
    g.save();
    g.beginPath();
    g.rect(WALL_L, 230, WALL_R - WALL_L, FLOOR_Y - 230);
    g.clip();
    const crowd = g.createLinearGradient(0, 250, 0, FLOOR_Y);
    crowd.addColorStop(0, 'rgba(8,10,26,0)');
    crowd.addColorStop(1, 'rgba(8,10,26,0.9)');
    g.fillStyle = crowd;
    g.fillRect(WALL_L, 230, WALL_R - WALL_L, FLOOR_Y - 230);
    g.restore();
    // the crowd and the advertising board in front of it are animated: see drawCrowd / drawAdBoard
  }

  drawAdBoard(g) {
    g.save();
    const adY = FLOOR_Y - 34;
    // the repeated text runs past the court: keep it between the two side walls
    g.beginPath();
    g.rect(WALL_L, adY, WALL_R - WALL_L, 34);
    g.clip();
    const ad = g.createLinearGradient(0, adY, 0, FLOOR_Y);
    ad.addColorStop(0, '#1c2558');
    ad.addColorStop(1, '#0e1333');
    g.fillStyle = ad;
    g.fillRect(WALL_L, adY, WALL_R - WALL_L, 34);
    g.fillStyle = 'rgba(120,220,255,0.55)';
    g.fillRect(WALL_L, adY, WALL_R - WALL_L, 2);
    g.font = '800 16px system-ui, sans-serif';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(170,190,255,0.35)';
    const adText = 'DUMMY SPIKE  ◆  RAGDOLL LEAGUE  ◆  ';
    const adW = g.measureText(adText).width;
    for (let x = WALL_L + 20; x < WALL_R; x += adW) g.fillText(adText, x, adY + 18);
    g.restore();
  }

  paintFloor(g, x0, x1, y1) {
    const f = g.createLinearGradient(0, FLOOR_Y, 0, FLOOR_Y + 120);
    f.addColorStop(0, '#3b3f78');
    f.addColorStop(0.08, '#2a2d5e');
    f.addColorStop(1, '#0c0e24');
    g.fillStyle = f;
    g.fillRect(x0, FLOOR_Y, x1 - x0, y1 - FLOOR_Y);
    // court boards
    g.strokeStyle = 'rgba(255,255,255,0.04)';
    g.lineWidth = 2;
    for (let x = WALL_L; x < WALL_R; x += 48) {
      g.beginPath();
      g.moveTo(x, FLOOR_Y);
      g.lineTo(x + (x - 320) * 0.35, y1);
      g.stroke();
    }
    // lines
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(WALL_L + 30, FLOOR_Y + 2, WALL_R - WALL_L - 60, 3);
    g.fillStyle = 'rgba(255,220,120,0.6)';
    g.fillRect(316, FLOOR_Y + 2, 8, 40);
    // glossy highlight
    const gl = g.createLinearGradient(0, FLOOR_Y, 0, FLOOR_Y + 30);
    gl.addColorStop(0, 'rgba(160,180,255,0.25)');
    gl.addColorStop(1, 'rgba(160,180,255,0)');
    g.fillStyle = gl;
    g.fillRect(x0, FLOOR_Y, x1 - x0, 30);
  }

  paintSideWall(g, x0, x1, y0, y1, dir) {
    const inner = dir > 0 ? x1 : x0;
    const grad = g.createLinearGradient(inner - dir * 120, 0, inner, 0);
    grad.addColorStop(0, '#11152c');
    grad.addColorStop(0.85, '#262d55');
    grad.addColorStop(1, '#3a4378');
    g.fillStyle = grad;
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    // panel seams
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 2;
    for (let y = -900; y < 500; y += 90) {
      g.beginPath();
      g.moveTo(x0, y);
      g.lineTo(x1, y);
      g.stroke();
    }
    // bolts
    g.fillStyle = 'rgba(180,190,230,0.25)';
    for (let y = -855; y < 500; y += 90) {
      g.beginPath();
      g.arc(inner - dir * 14, y, 2.5, 0, Math.PI * 2);
      g.fill();
    }
    // neon edge
    g.fillStyle = 'rgba(120,220,255,0.8)';
    g.fillRect(inner - (dir > 0 ? 4 : 0), y0, 4, y1 - y0);
    // hazard stripes around the button
    const by = GEOMETRY.buttonLeft.y;
    g.save();
    g.beginPath();
    g.rect(dir > 0 ? inner - 40 : inner, by - 60, 40, 120);
    g.clip();
    for (let i = -10; i < 20; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,200,40,0.55)' : 'rgba(20,20,30,0.6)';
      g.beginPath();
      const yy = by - 60 + i * 14;
      g.moveTo(inner - 60, yy);
      g.lineTo(inner + 60, yy + 60);
      g.lineTo(inner + 60, yy + 74);
      g.lineTo(inner - 60, yy + 14);
      g.fill();
    }
    g.restore();
  }

  /** Light beams from the ceiling, baked into the static background layer. */
  paintAmbientLights(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const x = 40 + i * 280 + Math.sin(i * 2) * 40;
      const g = ctx.createRadialGradient(x, -420, 10, x, -100, 520);
      g.addColorStop(0, 'rgba(120,150,255,0.10)');
      g.addColorStop(1, 'rgba(120,150,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - 30, -460);
      ctx.lineTo(x + 30, -460);
      ctx.lineTo(x + 240, FLOOR_Y);
      ctx.lineTo(x - 240, FLOOR_Y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- arena props

  /**
   * The crowd behind the court: everyone hops on their own rhythm; after a point they cheer,
   * hopping faster and higher with their arms up, then calm down again.
   */
  drawCrowd(ctx, sim, dt) {
    const hype = this.hype;
    this.hype = Math.max(0, hype - dt * 0.15); // fades in ~3 s
    const bottom = FLOOR_Y - 30;
    ctx.save();
    ctx.beginPath();
    ctx.rect(WALL_L, 180, WALL_R - WALL_L, bottom - 180);
    ctx.clip();
    ctx.lineCap = 'round';
    for (const p of this.crowd) {
      // the phase is accumulated frame by frame: computing it as time * freq would make it race
      // whenever freq changes (while the cheer fades), more and more the longer the game runs
      p.ph = (p.ph + dt * p.freq * (1 + 0.7 * hype)) % 1;
      const ph = p.ph;
      const duty = 0.38 + 0.2 * hype;
      const hop = ph < duty ? Math.sin((Math.PI * ph) / duty) : 0;
      const y = -hop * p.amp * (1 + 1.3 * hype);
      const arms = Math.min(1, hop * 1.6 * (p.cheer + hype)); // 0 = down, 1 = straight up
      const top = p.by - p.h + y; // head centre
      const sh = top + p.r + 6; // shoulders
      ctx.fillStyle = p.col;
      ctx.strokeStyle = p.col;
      // arms
      ctx.lineWidth = 5 * p.s;
      const hx = (11 + 6 * arms) * p.s;
      const hy = sh + (24 - 46 * arms) * p.s;
      ctx.beginPath();
      ctx.moveTo(p.x - 9 * p.s, sh);
      ctx.lineTo(p.x - hx, hy);
      ctx.moveTo(p.x + 9 * p.s, sh);
      ctx.lineTo(p.x + hx, hy);
      ctx.stroke();
      // body and head
      roundRect(ctx, p.x - 12 * p.s, sh - 4, 24 * p.s, p.by - sh + 10, 9 * p.s);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p.x, top, p.r, 0, Math.PI * 2);
      ctx.fill();
      // faint rim light from the arena lights
      ctx.strokeStyle = p.rim;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, top, p.r - 0.5, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawHatches(ctx, sim, dt) {
    const hs = [GEOMETRY.hatchLeft, GEOMETRY.hatchRight];
    for (let i = 0; i < 2; i++) {
      const open = sim.prize.hatchOpen[i];
      const target = open ? 1 : 0;
      this.hatchAnim[i] += (target - this.hatchAnim[i]) * (1 - Math.exp(-dt * (open ? 10 : 4)));
      const o = this.hatchAnim[i];
      const { x, y } = hs[i];
      ctx.save();
      ctx.translate(x, y);
      // housing
      ctx.fillStyle = '#0b0e20';
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = open ? `rgba(255,80,60,${0.6 + 0.4 * Math.sin(this.time * 20)})` : '#3b4680';
      ctx.stroke();
      // iris blades
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.clip();
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
      glow.addColorStop(0, `rgba(255,120,60,${0.9 * o})`);
      glow.addColorStop(1, 'rgba(40,10,10,1)');
      ctx.fillStyle = glow;
      ctx.fillRect(-30, -30, 60, 60);
      const blades = 6;
      for (let b = 0; b < blades; b++) {
        ctx.save();
        ctx.rotate((b / blades) * Math.PI * 2 + o * 0.9);
        ctx.translate(o * 26, 0);
        ctx.fillStyle = b % 2 ? '#4a5590' : '#3d477c';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(40, -6);
        ctx.lineTo(36, 26);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      ctx.restore();
    }
  }

  /**
   * Wall buttons drawn at exactly their physical size (6 x 70 world px boxes, sharp corners): the ball
   * bounces off the faces and the corners the way it is drawn.
   */
  drawButtons(ctx, sim) {
    const bs = [GEOMETRY.buttonLeft, GEOMETRY.buttonRight];
    for (let i = 0; i < 2; i++) {
      const b = bs[i];
      const pressed = sim.prize.pressed[i];
      const x0 = b.x - b.hw;
      const x1 = b.x + b.hw;
      const y0 = b.y - b.hh;
      const y1 = b.y + b.hh;
      const outer = i === 0 ? x1 : x0; // the face that sticks out of the wall
      const wall = i === 0 ? WALL_L : WALL_R;
      const pulse = 0.55 + 0.45 * Math.sin(this.time * 4 + i);
      const hit = this.buttonFlash[i];
      const col = pressed ? [255, 70, 60] : [255, 190, 60];
      ctx.save();
      // bracket that joins the bumper to the wall
      ctx.fillStyle = '#2a3054';
      ctx.fillRect(Math.min(wall, x0), y0 + 4, Math.abs(x0 - wall) + (i === 0 ? 0 : x1 - x0), y1 - y0 - 8);
      // glow
      ctx.shadowColor = rgb(col, 0.9);
      ctx.shadowBlur = (18 + 20 * hit) * this.view.k * this.dpr * (pressed ? 1 : pulse);
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, rgb(darken(col, i === 0 ? 0.35 : 0)));
      g.addColorStop(1, rgb(darken(col, i === 0 ? 0 : 0.35)));
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      ctx.shadowBlur = 0;
      // bright outer edge and hard corners
      ctx.fillStyle = `rgba(255,248,220,${0.75 + 0.25 * hit})`;
      ctx.fillRect(outer - 0.75, y0, 1.5, y1 - y0);
      for (const cy of [y0, y1]) {
        const cg = ctx.createRadialGradient(outer, cy, 0, outer, cy, 7 + 6 * hit);
        cg.addColorStop(0, 'rgba(255,255,255,0.95)');
        cg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = cg;
        ctx.fillRect(outer - 13, cy - 13, 26, 26);
      }
      ctx.strokeStyle = 'rgba(30,20,10,0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
      ctx.restore();
    }
  }

  drawNet(ctx, dt) {
    const n = GEOMETRY.net;
    this.netPulse = Math.max(0, this.netPulse - dt * 3);
    ctx.save();
    // base
    ctx.fillStyle = '#20264d';
    roundRect(ctx, n.x - 16, FLOOR_Y - 10, 32, 12, 4);
    ctx.fill();
    // pole
    const g = ctx.createLinearGradient(n.x - 5, 0, n.x + 5, 0);
    g.addColorStop(0, '#6c789f');
    g.addColorStop(0.45, '#f2f5ff');
    g.addColorStop(1, '#58628a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(n.x - 4.5, FLOOR_Y - 6);
    ctx.lineTo(n.x + 4.5, FLOOR_Y - 6);
    ctx.lineTo(n.x + 2, NET_TOP + 10);
    ctx.lineTo(n.x, NET_TOP - 6);
    ctx.lineTo(n.x - 2, NET_TOP + 10);
    ctx.closePath();
    ctx.fill();
    // glowing core
    ctx.globalCompositeOperation = 'lighter';
    const p = this.netPulse;
    ctx.strokeStyle = `rgba(255,${120 + 80 * p},${90 + 60 * p},${0.55 + 0.45 * p})`;
    ctx.lineWidth = 1.6 + 2 * p;
    ctx.beginPath();
    ctx.moveTo(n.x, FLOOR_Y - 8);
    ctx.lineTo(n.x, NET_TOP);
    ctx.stroke();
    const tip = ctx.createRadialGradient(n.x, NET_TOP, 0, n.x, NET_TOP, 22 + 20 * p);
    tip.addColorStop(0, 'rgba(255,140,90,0.9)');
    tip.addColorStop(1, 'rgba(255,80,60,0)');
    ctx.fillStyle = tip;
    ctx.beginPath();
    ctx.arc(n.x, NET_TOP, 22 + 20 * p, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ---------------------------------------------------------------- players

  drawFloorShadows(ctx, sim, alpha) {
    if (!this.settings.shadows) return;
    ctx.save();
    const blob = (x, y, w) => {
      const h = FLOOR_Y - y;
      const a = Math.max(0, 0.45 - h / 700);
      if (a <= 0) return;
      const s = 1 + h / 300;
      const g = ctx.createRadialGradient(x, FLOOR_Y + 3, 0, x, FLOOR_Y + 3, w * s);
      g.addColorStop(0, `rgba(0,0,0,${a})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, FLOOR_Y + 3, w * s, w * s * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const P of [sim.P1, sim.P2]) {
      const a = this.xf(P.Ass, alpha);
      blob(a.x, a.y + 40, 34);
    }
    const b = this.xf(sim.ball.body, alpha);
    blob(b.x, b.y, 18);
    for (const p of sim.prize.prizes) {
      const t = this.xf(p.body, alpha);
      blob(t.x, t.y, 24);
    }
    ctx.restore();
  }

  drawPlayer(ctx, sim, P, alpha) {
    const team = teamColor(P.color);
    const skin = SKIN[P.style] || SKIN[1];
    const parts = {};
    for (const n of ['HandLeft', 'HandRight', 'ArmLeft', 'ArmRight', 'Tors', 'Head', 'FingerLeft', 'FingerRight', 'FootLeft', 'FootRight', 'LegLeft', 'LegRight', 'Ass']) {
      parts[n] = this.xf(P[n], alpha);
    }

    // stretched joints ("tendons"): world.DrawBlood drew a line between both joint anchors
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgb(darken(team, 0.35), 0.95);
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let j = sim.world.m_jointList; j; j = j.m_next) {
      const b1 = j.GetBody1();
      const b2 = j.GetBody2();
      if (b1.e_bodytype !== 1 || b2.e_bodytype !== 1) continue;
      if (b1.GetUserData()?.owner !== P) continue;
      const a1 = j.GetAnchor1();
      const a2 = j.GetAnchor2();
      ctx.moveTo(a1.x * S, a1.y * S);
      ctx.lineTo(a2.x * S, a2.y * S);
    }
    ctx.stroke();
    ctx.restore();

    ctx.save();
    if (this.settings.shadows) {
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 6 * this.view.k * this.dpr;
      ctx.shadowOffsetX = (P.id === 1 ? -3 : 3) * this.view.k * this.dpr;
      ctx.shadowOffsetY = -4 * this.view.k * this.dpr;
    }
    const limb = (n, hw, hh, kind) => {
      const t = parts[n];
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.a);
      kind(hw, hh);
      ctx.restore();
    };
    const capsule = (hw, hh, base, shade, r = Math.min(hw, hh)) => {
      const horizontal = hw > hh;
      const g = horizontal ? ctx.createLinearGradient(0, -hh, 0, hh) : ctx.createLinearGradient(-hw, 0, hw, 0);
      g.addColorStop(0, rgb(lighten(base, 0.25)));
      g.addColorStop(0.45, rgb(base));
      g.addColorStop(1, rgb(shade));
      ctx.fillStyle = g;
      roundRect(ctx, -hw, -hh, hw * 2, hh * 2, r);
      ctx.fill();
    };
    const suitDark = darken(team, 0.35);

    // legs (thigh) and shins with shoes
    for (const side of ['Left', 'Right']) {
      limb('Leg' + side, 5, 13, (hw, hh) => {
        capsule(hw, hh, skin.base, skin.shade);
        ctx.fillStyle = rgb(suitDark);
        roundRect(ctx, -hw, -hh, hw * 2, hh * 0.9, hw);
        ctx.fill();
      });
      limb('Foot' + side, 5, 11, (hw, hh) => {
        capsule(hw, hh, skin.base, skin.shade);
        ctx.fillStyle = '#f4f6ff';
        ctx.fillRect(-hw, hh - 9, hw * 2, 4);
        ctx.fillStyle = rgb(team);
        ctx.fillRect(-hw, hh - 7, hw * 2, 1.5);
        ctx.fillStyle = '#151827';
        roundRect(ctx, -hw - 1.5, hh - 5, hw * 2 + 3, 7, 3);
        ctx.fill();
        ctx.fillStyle = rgb(team);
        ctx.fillRect(-hw - 1.5, hh, hw * 2 + 3, 1.6);
      });
    }
    // hips / shorts
    limb('Ass', 10, 6, (hw, hh) => {
      capsule(hw, hh, suitDark, darken(team, 0.6), 4);
      ctx.fillStyle = rgb(team, 0.9);
      ctx.fillRect(-hw, -hh, hw * 2, 2.2);
    });
    // torso / jersey
    limb('Tors', 10, 17, (hw, hh) => {
      capsule(hw, hh, team, darken(team, 0.35), 6);
      ctx.fillStyle = rgb(lighten(team, 0.55), 0.9);
      ctx.fillRect(-hw, -hh + 9, hw * 2, 2);
      ctx.fillStyle = rgb(skin.base);
      ctx.beginPath();
      ctx.ellipse(0, -hh + 1, 5, 3.5, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = '900 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'transparent';
      ctx.fillText(String(P.id), 0, 3);
    });
    // arms
    for (const side of ['Left', 'Right']) {
      limb('Arm' + side, 12, 4, (hw, hh) => {
        capsule(hw, hh, skin.base, skin.shade);
        ctx.fillStyle = rgb(team);
        const inner = side === 'Left' ? hw - 7 : -hw;
        roundRect(ctx, inner, -hh, 7, hh * 2, 2);
        ctx.fill();
      });
      limb('Hand' + side, 12, 4, (hw, hh) => {
        capsule(hw, hh, skin.base, skin.shade);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        const outer = side === 'Left' ? -hw : hw - 3;
        ctx.fillRect(outer, -hh, 3, hh * 2);
      });
      limb('Finger' + side, 4, 4, (hw) => {
        const g = ctx.createRadialGradient(-1.5, -1.5, 0.5, 0, 0, hw + 1.5);
        g.addColorStop(0, rgb(lighten(team, 0.5)));
        g.addColorStop(1, rgb(darken(team, 0.25)));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, hw + 1.2, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    // joint caps (mechanical look)
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = rgb(skin.mark, 0.55);
    for (let j = sim.world.m_jointList; j; j = j.m_next) {
      const b1 = j.GetBody1();
      if (b1.e_bodytype !== 1 || b1.GetUserData()?.owner !== P || j.GetBody2().e_bodytype !== 1) continue;
      const a = j.GetAnchor2();
      ctx.beginPath();
      ctx.arc(a.x * S, a.y * S, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (this.settings.shadows) {
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
    }
    // head
    limb('Head', 10, 10, () => this.drawHead(ctx, P, team, skin));
    ctx.restore();

    // touch counter pips above the head when the player is close to a fault
    if (P.contact >= 1 && sim.ball.ballOfPlayer === 0 && !sim.disableUpdate) {
      const h = parts.Head;
      const n = Math.min(P.contact, 3);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i < n ? (n >= 3 ? 'rgba(255,80,70,0.95)' : rgb(team, 0.95)) : 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.arc(h.x - 12 + i * 12, h.y - 24, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawHead(ctx, P, team, skin) {
    const r = 10;
    const g = ctx.createRadialGradient(-3, -4, 1, 0, 0, r + 2);
    g.addColorStop(0, rgb(lighten(skin.base, 0.35)));
    g.addColorStop(0.7, rgb(skin.base));
    g.addColorStop(1, rgb(skin.shade));
    if (P.style === 2) {
      // ponytail behind the head, swinging with the head's velocity
      const v = P.Head.GetLinearVelocity();
      const sway = Math.max(-1, Math.min(1, -v.x / 6));
      ctx.fillStyle = rgb(darken(team, 0.45));
      ctx.beginPath();
      const dir = P.id === 1 ? -1 : 1;
      ctx.moveTo(dir * 6, -7);
      ctx.quadraticCurveTo(dir * 18 + sway * 6, -6 - v.y, dir * 14 + sway * 8, 8);
      ctx.quadraticCurveTo(dir * 10, 0, dir * 3, -3);
      ctx.fill();
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    // crash-test target marker
    ctx.save();
    ctx.translate(P.id === 1 ? -6 : 6, -1);
    ctx.fillStyle = rgb(skin.mark);
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgb(skin.base);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 3, 0, Math.PI / 2);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 3, Math.PI, Math.PI * 1.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (P.style === 1) {
      // visor band
      ctx.fillStyle = rgb(team);
      ctx.beginPath();
      ctx.arc(0, 0, r, Math.PI * 1.08, Math.PI * 1.92);
      ctx.lineTo(r * 0.92, -2);
      ctx.arc(0, 0, r * 0.95, -0.2, Math.PI + 0.2, true);
      ctx.fill();
    } else {
      // headband and hair cap
      ctx.fillStyle = rgb(darken(team, 0.45));
      ctx.beginPath();
      ctx.arc(0, 0, r, Math.PI * 1.05, Math.PI * 1.95);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = rgb(team);
      ctx.fillRect(-r + 0.6, -4, r * 2 - 1.2, 2.4);
    }
    // eyes looking at the opponent
    const look = P.id === 1 ? 1.2 : -1.2;
    ctx.fillStyle = '#121423';
    ctx.beginPath();
    ctx.ellipse(-3.4 + look, 1.5, 1.4, 1.9, 0, 0, Math.PI * 2);
    ctx.ellipse(3.4 + look, 1.5, 1.4, 1.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(-3 + look, 0.8, 0.5, 0, Math.PI * 2);
    ctx.arc(3.8 + look, 0.8, 0.5, 0, Math.PI * 2);
    ctx.fill();
    // highlight
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(-4, -5.5, 3.2, 1.6, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---------------------------------------------------------------- ball & bonebreaker

  drawBall(ctx, sim, alpha) {
    const t = this.xf(sim.ball.body, alpha);
    const tint = sim.ballTint();
    const col = tint === 0 ? [255, 214, 90] : teamColor(tint === 1 ? sim.params.p1.color : sim.params.p2.color);
    const v = sim.ball.body.GetLinearVelocity();
    const speed = Math.hypot(v.x, v.y);
    const r = 15;

    // trail
    if (sim.ball.ballOfPlayer === 0 && this.trail.length > 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      // the newest sample is the ball's position after the last physics step, which is ahead of
      // the interpolated ball being drawn: end the trail at the drawn ball instead
      const pts = this.trail.slice(0, -1).filter((p) => !p.held).concat([{ x: t.x, y: t.y, s: speed }]);
      for (let i = 1; i < pts.length; i++) {
        const f = i / pts.length;
        const s = Math.min(1, pts[i].s / 14);
        if (s < 0.2) continue;
        ctx.strokeStyle = rgb(col, 0.35 * f * s);
        ctx.lineWidth = r * 1.6 * f;
        ctx.beginPath();
        ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
        ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(t.x, t.y);
    // glow
    const glowR = r * (1.8 + Math.min(1, speed / 15));
    const gl = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, glowR);
    gl.addColorStop(0, rgb(col, 0.35));
    gl.addColorStop(1, rgb(col, 0));
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(t.a);
    const body = ctx.createRadialGradient(-5, -6, 2, 0, 0, r);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.7, '#e9ecf7');
    body.addColorStop(1, '#a9b0c9');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.clip();
    // coloured panels
    ctx.fillStyle = rgb(col, 0.9);
    for (let i = 0; i < 3; i++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(r * 0.4, -r * 0.3, r * 0.9, -r * 0.2, r * 1.1, r * 0.25);
      ctx.lineTo(r * 1.1, r * 0.6);
      ctx.bezierCurveTo(r * 0.7, r * 0.2, r * 0.3, r * 0.1, 0, 0);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(40,40,70,0.55)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(r * 0.4, -r * 0.3, r * 0.9, -r * 0.2, r * 1.1, r * 0.25);
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
    // specular (not rotating)
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(-5, -7, 5, 2.6, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,20,40,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawBonebreaker(ctx, p, alpha) {
    const t = this.xf(p.body, alpha);
    const r = 18;
    const remaining = p.life > 0 ? p.life - p.timer.currentCount : 0;
    const urgent = remaining <= 3;
    const blink = urgent ? 0.5 + 0.5 * Math.sin(this.time * 24) : 0.5 + 0.5 * Math.sin(this.time * 6);
    const eyeCol = teamColor(p.target.color);
    ctx.save();
    ctx.translate(t.x, t.y);
    // warning ring
    ctx.strokeStyle = `rgba(255,70,60,${0.25 + 0.4 * blink})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r + 10 + blink * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(t.a + this.time * 2);
    // spikes
    ctx.fillStyle = '#9aa3c4';
    for (let i = 0; i < 10; i++) {
      ctx.rotate((Math.PI * 2) / 10);
      ctx.beginPath();
      ctx.moveTo(r - 2, -4);
      ctx.lineTo(r + 9, 0);
      ctx.lineTo(r - 2, 4);
      ctx.closePath();
      ctx.fill();
    }
    const g = ctx.createRadialGradient(-6, -6, 2, 0, 0, r);
    g.addColorStop(0, '#8a93b8');
    g.addColorStop(0.6, '#3a405f');
    g.addColorStop(1, '#161a2c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // eye (always facing up)
    ctx.save();
    ctx.translate(t.x, t.y);
    const eg = ctx.createRadialGradient(0, 0, 0, 0, 0, 9);
    eg.addColorStop(0, '#fff');
    eg.addColorStop(0.35, urgent ? 'rgb(255,80,60)' : rgb(eyeCol));
    eg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(0, 0, 9 + blink * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // countdown
    if (remaining > 0 && remaining <= 5) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(remaining), 0, -r - 14);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- HUD (stage space)

  drawScoreboard(ctx, sim) {
    const cx = 300;
    const y = 10;
    const w = 150;
    const h = 46;
    ctx.save();
    // panel
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(14,18,40,0.92)');
    g.addColorStop(1, 'rgba(6,8,20,0.92)');
    ctx.fillStyle = g;
    roundRect(ctx, cx - w / 2, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,170,255,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const c1 = teamColor(sim.params.p1.color);
    const c2 = teamColor(sim.params.p2.color);
    // score digits
    drawSevenSeg(ctx, String(sim.point1), cx - 22, y + 6, 15, 24, c1, 'right');
    drawSevenSeg(ctx, String(sim.point2), cx + 22, y + 6, 15, 24, c2, 'left');
    ctx.fillStyle = 'rgba(200,210,255,0.5)';
    ctx.beginPath();
    ctx.arc(cx, y + 13, 1.8, 0, Math.PI * 2);
    ctx.arc(cx, y + 23, 1.8, 0, Math.PI * 2);
    ctx.fill();
    // status line (the original LCD messages)
    ctx.font = '700 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,214,120,0.95)';
    ctx.fillText(this.statusText(sim), cx, y + h - 7, w - 14);
    ctx.restore();

    // touch lamps (game.as danger lights)
    this.drawLamp(ctx, 210, 33, sim.lamps[0], c1);
    this.drawLamp(ctx, 390, 33, sim.lamps[1], c2);
  }

  statusText(sim) {
    const s = sim.scoreText;
    if (s.startsWith('level')) return t('hud.level', { n: sim.params.currentLevel }) + (sim.params.mode === '2p' ? ` · ${t('hud.twoPlayers')}` : '');
    if (s.endsWith(' s')) return t('hud.serveIn', { s: s.replace(' s', '') });
    if (s === 'win') return sim.params.mode === '2p' ? t('hud.gameOver') : t('hud.youWon');
    if (s === 'lose') return sim.params.mode === '2p' ? t('hud.gameOver') : t('hud.youLost');
    if (sim.goalSlowMo) return t('banner.point');
    return t('hud.upTo');
  }

  drawLamp(ctx, x, y, state, team) {
    let col = [60, 66, 96];
    let on = 0;
    if (state === 'danger') {
      on = Math.sin(this.time * 18) > -0.2 ? 1 : 0.25;
      col = [255, 60, 50];
    } else if (state === 'green') {
      on = 1;
      col = [80, 255, 120];
    }
    ctx.save();
    ctx.fillStyle = 'rgba(8,10,24,0.9)';
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgb(team, 0.7);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const g = ctx.createRadialGradient(x - 2, y - 2, 0, x, y, 8);
    g.addColorStop(0, rgb(lighten(col, 0.6 * on)));
    g.addColorStop(1, rgb(darken(col, 0.5 - 0.3 * on)));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 7.5, 0, Math.PI * 2);
    ctx.fill();
    if (on > 0.5) {
      ctx.globalCompositeOperation = 'lighter';
      const h = ctx.createRadialGradient(x, y, 0, x, y, 30);
      h.addColorStop(0, rgb(col, 0.45));
      h.addColorStop(1, rgb(col, 0));
      ctx.fillStyle = h;
      ctx.beginPath();
      ctx.arc(x, y, 30, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawBallPointer(ctx, sim, alpha) {
    const c = sim.ball.body.GetWorldCenter();
    if (c.y >= -11) return; // same threshold as game.update
    const t = this.xf(sim.ball.body, alpha);
    const x = worldToStageX(t.x);
    const height = Math.round((FLOOR_Y - t.y) / S);
    const tint = sim.ballTint();
    const col = tint === 0 ? [255, 214, 90] : teamColor(tint === 1 ? sim.params.p1.color : sim.params.p2.color);
    const bob = Math.sin(this.time * 10) * 1.5;
    ctx.save();
    ctx.translate(x, 64 + bob);
    ctx.fillStyle = rgb(col, 0.95);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(8, 2);
    ctx.lineTo(-8, 2);
    ctx.closePath();
    ctx.fill();
    ctx.font = '700 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(`${height} m`, 0, 13);
    ctx.restore();
  }

  drawPopups(ctx, dt) {
    for (const p of this.popups) p.t += dt;
    this.popups = this.popups.filter((p) => p.t < 1.6);
    ctx.save();
    ctx.textAlign = 'center';
    for (const p of this.popups) {
      const a = Math.min(1, 2 - p.t * 1.25);
      ctx.font = '900 34px system-ui, sans-serif';
      ctx.fillStyle = rgb(p.color, a);
      ctx.strokeStyle = `rgba(0,0,0,${0.6 * a})`;
      ctx.lineWidth = 6;
      const y = p.y - 40 - p.t * 60;
      ctx.strokeText(`${p.text} pts`, p.x, y);
      ctx.fillText(`${p.text} pts`, p.x, y);
    }
    ctx.restore();
  }

  drawBanner(ctx, dt) {
    const b = this.banner;
    if (!b) return;
    b.t += dt;
    if (b.t > b.dur) {
      this.banner = null;
      return;
    }
    const inT = Math.min(1, b.t / 0.25);
    const outT = b.dur - b.t < 0.3 ? (b.dur - b.t) / 0.3 : 1;
    const scale = 0.6 + 0.4 * easeOutBack(inT);
    ctx.save();
    ctx.translate(300, b.big ? 150 : 140);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(inT, outT);
    ctx.font = `900 ${b.big ? 54 : 46}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(5,6,18,0.85)';
    ctx.lineWidth = 10;
    ctx.strokeText(b.text, 0, 0, 560);
    const g = ctx.createLinearGradient(0, -26, 0, 26);
    g.addColorStop(0, rgb(lighten(b.color, 0.6)));
    g.addColorStop(1, rgb(b.color));
    ctx.fillStyle = g;
    ctx.fillText(b.text, 0, 0, 560);
    ctx.restore();
  }

  /**
   * Lowers the backing-store resolution when frames take clearly longer than the display's
   * refresh interval (fill-rate bound devices, software canvas). Never raised again in a session.
   */
  adaptQuality(dt) {
    const p = this.perf;
    if (!(dt > 0) || dt > 0.1) return; // paused, hidden tab or a hitch
    p.sum += dt;
    p.n++;
    if (p.n < 60) return;
    const avg = p.sum / p.n;
    p.sum = 0;
    p.n = 0;
    p.best = Math.min(p.best, avg);
    // slower than the best interval seen (≈ refresh rate) and below ~55 fps
    if (avg > p.best * 1.25 && avg > 1 / 55) p.strikes++;
    else p.strikes = 0;
    if (p.strikes >= 2 && this.quality > 0.55) {
      p.strikes = 0;
      this.quality = Math.max(0.55, this.quality - 0.15);
      this.resize();
    }
  }
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export { mix };

/** Fixed, seeded crowd: a back row and a front row of silhouettes with their own hop rhythm. */
function makeCrowd() {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const list = [];
  for (const row of [0, 1]) {
    const s = row === 0 ? 0.85 : 1;
    const by = FLOOR_Y + (row === 0 ? -22 : 5);
    for (let x = WALL_L - 6 + row * 9; x < WALL_R + 6; x += (row === 0 ? 15 : 17) + rnd() * 9) {
      const shade = row === 0 ? 0.75 : 1;
      const r0 = (10 + rnd() * 18) * shade;
      const g0 = (12 + rnd() * 18) * shade;
      const b0 = (38 + rnd() * 30) * shade;
      list.push({
        x,
        by,
        s,
        h: (40 + rnd() * 30) * s,
        r: (9 + rnd() * 3) * s,
        col: `rgb(${r0 | 0},${g0 | 0},${b0 | 0})`,
        rim: `rgba(150,175,255,${row === 0 ? 0.12 : 0.2})`,
        freq: 0.75 + rnd() * 0.65, // hops per second
        ph: rnd(), // hop phase, 0..1
        amp: (5 + rnd() * 6) * s,
        cheer: rnd() < 0.35 ? 1 : 0.25, // some fans throw their arms up on every hop
      });
    }
  }
  return list;
}
