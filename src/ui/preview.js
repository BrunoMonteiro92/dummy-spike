// Small static dummy preview for the options screen.
import { darken, lighten, rgb, SKIN, teamColor } from '../render/palette.js';

export function drawPreview(canvas, style, offsets, id) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = 64;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const team = teamColor(offsets);
  const skin = SKIN[style] || SKIN[1];
  ctx.translate(32, 14);
  ctx.scale(0.5, 0.5);
  const cap = (x, y, w, h, c, r = Math.min(w, h) / 2) => {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, rgb(lighten(c, 0.25)));
    g.addColorStop(1, rgb(darken(c, 0.25)));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
    ctx.fill();
  };
  // legs
  cap(-12, 48, 10, 26, skin.base);
  cap(2, 48, 10, 26, skin.base);
  cap(-12, 72, 10, 22, skin.base);
  cap(2, 72, 10, 22, skin.base);
  ctx.fillStyle = '#151827';
  ctx.fillRect(-14, 88, 14, 7);
  ctx.fillRect(0, 88, 14, 7);
  cap(-10, 40, 20, 12, darken(team, 0.35), 4);
  cap(-10, 10, 20, 34, team, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = '900 13px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText(String(id), 0, 32);
  // arms (T pose)
  cap(-56, 12, 46, 8, skin.base);
  cap(10, 12, 46, 8, skin.base);
  ctx.fillStyle = rgb(team);
  ctx.beginPath();
  ctx.arc(-58, 16, 5, 0, Math.PI * 2);
  ctx.arc(58, 16, 5, 0, Math.PI * 2);
  ctx.fill();
  // head
  if (style === 2) {
    ctx.fillStyle = rgb(darken(team, 0.45));
    ctx.beginPath();
    ctx.moveTo(-6, -12);
    ctx.quadraticCurveTo(-20, -10, -16, 6);
    ctx.quadraticCurveTo(-10, -4, -3, -8);
    ctx.fill();
  }
  const g = ctx.createRadialGradient(-3, -9, 1, 0, -5, 12);
  g.addColorStop(0, rgb(lighten(skin.base, 0.35)));
  g.addColorStop(1, rgb(skin.shade));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, -5, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = style === 1 ? rgb(team) : rgb(darken(team, 0.45));
  ctx.beginPath();
  ctx.arc(0, -5, 10, Math.PI * 1.08, Math.PI * 1.92);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#121423';
  ctx.beginPath();
  ctx.arc(-3.4, -3.5, 1.6, 0, Math.PI * 2);
  ctx.arc(3.4, -3.5, 1.6, 0, Math.PI * 2);
  ctx.fill();
}
