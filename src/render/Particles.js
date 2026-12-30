// Lightweight particle effects (purely visual, never touch the physics).
import { rgb } from './palette.js';

export class Particles {
  constructor() {
    this.list = [];
    this.rings = [];
  }

  burst(x, y, { count = 10, color = [255, 255, 255], speed = 150, life = 0.5, size = 3, kind = 'spark', up = false }) {
    for (let i = 0; i < count; i++) {
      const a = up ? -Math.PI * (0.1 + 0.8 * Math.random()) : Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.8);
      this.list.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - (kind === 'confetti' ? speed * 0.6 : 0),
        life: life * (0.6 + Math.random() * 0.6),
        age: 0,
        size: size * (0.6 + Math.random() * 0.8),
        color,
        kind,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 12,
        hue: Math.random(),
      });
    }
    if (this.list.length > 700) this.list.splice(0, this.list.length - 700);
  }

  ring(x, y, color, radius) {
    this.rings.push({ x, y, color, radius, age: 0, life: 0.35 });
  }

  update(dt) {
    for (const p of this.list) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.kind === 'confetti') {
        p.vy += 420 * dt;
        p.vx *= 1 - 1.5 * dt;
        p.vy *= 1 - 1.2 * dt;
      } else if (p.kind === 'smoke') {
        p.vy -= 30 * dt;
        p.vx *= 1 - 2 * dt;
        p.vy *= 1 - 2 * dt;
      } else if (p.kind === 'dust') {
        p.vy += 200 * dt;
        p.vx *= 1 - 3 * dt;
      } else {
        p.vy += 300 * dt;
      }
      if (p.y > 352 && p.kind !== 'smoke') {
        p.y = 352;
        p.vy *= -0.3;
        p.vx *= 0.6;
      }
    }
    this.list = this.list.filter((p) => p.age < p.life);
    for (const r of this.rings) r.age += dt;
    this.rings = this.rings.filter((r) => r.age < r.life);
  }

  draw(ctx) {
    ctx.save();
    for (const r of this.rings) {
      const t = r.age / r.life;
      ctx.strokeStyle = rgb(r.color, 0.8 * (1 - t));
      ctx.lineWidth = 4 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius * (0.4 + t), 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const p of this.list) {
      const t = p.age / p.life;
      const a = 1 - t;
      if (p.kind === 'smoke') {
        ctx.fillStyle = rgb(p.color, 0.35 * a);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + t * 2), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'confetti') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        const c = p.hue < 0.5 ? p.color : [255, 255, 255];
        ctx.fillStyle = rgb(c, Math.min(1, a * 2));
        ctx.fillRect(-p.size, -p.size * 0.4, p.size * 2, p.size * 0.8 * Math.abs(Math.cos(p.rot * 1.7)) + 0.5);
        ctx.restore();
      } else if (p.kind === 'dust') {
        ctx.fillStyle = rgb(p.color, 0.4 * a);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + t), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgb(p.color, a);
        ctx.lineWidth = p.size * a + 0.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.restore();
  }
}
