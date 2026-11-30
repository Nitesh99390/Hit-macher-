import { MACHAR, SHEET_COLUMNS, VIEW } from './config.js';
import { aimDirection, rayEnd } from './game.js';

const TAU = Math.PI * 2;
const INK = '#17130f';

// Draws game state onto the canvas. Reads state only and never changes it.
export function createRenderer(canvas, images) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const shakeAllowed = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const bedCell = {
    w: images.bed.width / SHEET_COLUMNS,
    h: images.bed.height / SHEET_COLUMNS,
  };
  const macharCell = {
    w: images.machar.width / SHEET_COLUMNS,
    h: images.machar.height / SHEET_COLUMNS,
  };

  function draw(game) {
    const { layout } = game;
    if (!layout || !canvas.width || !canvas.height) return;
    const { scale, virtH, bedOffset, origin } = layout;

    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, VIEW.width, virtH);

    ctx.save();
    if (shakeAllowed && game.shake > 0) {
      const amount = game.shake;
      ctx.translate((Math.random() * 2 - 1) * amount, (Math.random() * 2 - 1) * amount);
    }

    drawBed(game.bedFrame(), bedOffset);
    if (game.aimGuideVisible) drawAimGuide(game, origin, virtH);
    if (game.enemy) drawMachar(game.enemy, game.time);
    drawLasers(game.lasers, origin);
    drawRings(game.rings);
    drawParticles(game.particles);
    drawPops(game.pops);

    ctx.restore();
  }

  function drawBed(frame, offsetY) {
    const sx = (frame % SHEET_COLUMNS) * bedCell.w;
    const sy = Math.floor(frame / SHEET_COLUMNS) * bedCell.h;
    ctx.drawImage(images.bed, sx, sy, bedCell.w, bedCell.h, 0, offsetY, VIEW.width, VIEW.height);
  }

  function drawAimGuide(game, origin, virtH) {
    const dir = aimDirection(origin, game.aim);
    const end = rayEnd(origin, dir, VIEW.width, virtH);

    ctx.save();
    ctx.strokeStyle = 'rgba(23, 19, 15, 0.85)';
    ctx.fillStyle = INK;
    ctx.lineWidth = 9;
    ctx.setLineDash([34, 26]);
    ctx.lineDashOffset = -game.time * 160;
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(game.aim.x, game.aim.y, 26, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(game.aim.x, game.aim.y, 6, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawMachar(enemy, time) {
    const frame = Math.floor(Math.max(0, time - enemy.animStart) * MACHAR.fps) % MACHAR.frames;
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.scale(enemy.facing === 1 ? -1 : 1, 1); // the sprite faces left by default
    ctx.rotate(Math.sin(time * 4 + enemy.phase) * 0.06);
    ctx.drawImage(
      images.machar,
      (frame % SHEET_COLUMNS) * macharCell.w,
      Math.floor(frame / SHEET_COLUMNS) * macharCell.h,
      macharCell.w,
      macharCell.h,
      -enemy.size / 2,
      -enemy.size / 2,
      enemy.size,
      enemy.size,
    );
    ctx.restore();
  }

  function strokeBeam(origin, laser, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(laser.x, laser.y);
    ctx.stroke();
  }

  function drawLasers(lasers, origin) {
    ctx.lineCap = 'round';
    for (const laser of lasers) {
      const a = 1 - laser.t / laser.duration;
      strokeBeam(origin, laser, `rgba(255, 59, 48, ${0.45 * a})`, 34 * a + 8);
      strokeBeam(origin, laser, `rgba(255, 140, 0, ${0.8 * a})`, 18 * a + 4);
      strokeBeam(origin, laser, `rgba(255, 255, 255, ${a})`, 8 * a + 2);

      ctx.fillStyle = `rgba(255, 210, 63, ${0.9 * a})`;
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, 42 * a, 0, TAU);
      ctx.fill();

      if (laser.hit) drawImpact(laser, a);
    }
  }

  function drawImpact(laser, a) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${a})`;
    ctx.lineWidth = 6;
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * TAU + laser.t * 10;
      const inner = 20;
      const outer = 60 * a + 20;
      ctx.beginPath();
      ctx.moveTo(laser.x + Math.cos(angle) * inner, laser.y + Math.sin(angle) * inner);
      ctx.lineTo(laser.x + Math.cos(angle) * outer, laser.y + Math.sin(angle) * outer);
      ctx.stroke();
    }
  }

  function drawRings(rings) {
    for (const ring of rings) {
      const k = ring.t / ring.duration;
      ctx.strokeStyle = `rgba(255, 180, 60, ${1 - k})`;
      ctx.lineWidth = 14 * (1 - k) + 2;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, 20 + k * 250, 0, TAU);
      ctx.stroke();
    }
  }

  function drawParticles(particles) {
    for (const p of particles) {
      ctx.globalAlpha = 1 - p.life / p.max;
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.square) {
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawPops(pops) {
    ctx.font = '70px Bangers, Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    for (const pop of pops) {
      ctx.globalAlpha = 1 - pop.t / 0.8;
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = INK;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;
  }

  return { draw };
}
