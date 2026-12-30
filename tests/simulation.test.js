// Headless checks of the ported physics and match rules (run with `npm test`).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { b2AABB, b2BodyDef, b2CircleDef, b2PolygonDef, b2Vec2, b2World } from '../src/physics/box2d.js';
import { LEVELS } from '../src/game/levels.js';
import { Simulation } from '../src/game/Simulation.js';
import { Ball } from '../src/game/Ball.js';
import { createButtons, createGround } from '../src/game/Arena.js';

function params(level = 1, mode = 'cpu') {
  const L = LEVELS[level - 1];
  return {
    mode,
    currentLevel: L.level,
    bFirstExecuter: L.bFirstExecuter,
    myExSpeed: L.myExSpeed,
    compExSpeed: L.compExSpeed,
    AImaxSpeed: L.AImaxSpeed,
    myExLife: mode === '2p' ? 50 : L.myExLife,
    compExLife: mode === '2p' ? 50 : L.compExLife,
    p1: { color: [43, 43, 43], style: 1 },
    p2: { color: L.compColor, style: L.compStyle },
  };
}

/** Scripted input: `script(tick)` returns the set of held actions; jumps are taken once per press. */
function scripted(script) {
  let tick = 0;
  let held = new Set();
  let taken = new Set();
  return {
    next() {
      tick++;
      const now = script(tick);
      taken = new Set([...now].filter((a) => !held.has(a)));
      held = now;
    },
    held: (a) => held.has(a),
    take(a) {
      if (taken.has(a)) {
        taken.delete(a);
        return true;
      }
      return false;
    },
  };
}

function finite(sim) {
  for (let b = sim.world.m_bodyList; b; b = b.m_next) {
    const p = b.GetPosition();
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(b.GetAngle())) return false;
  }
  return true;
}

test('Box2D port: a ball dropped on the ground bounces and settles above it', () => {
  const aabb = new b2AABB();
  aabb.lowerBound.Set(-100, -100);
  aabb.upperBound.Set(100, 100);
  const world = new b2World(aabb, new b2Vec2(0, 10), true);
  const gd = new b2BodyDef();
  gd.position.Set(0, 10);
  const gp = new b2PolygonDef();
  gp.SetAsBox(50, 1);
  world.CreateBody(gd).CreateShape(gp);
  const bd = new b2BodyDef();
  bd.position.Set(0, 0);
  const cd = new b2CircleDef();
  cd.radius = 0.5;
  cd.density = 1;
  cd.restitution = 0.5;
  const ball = world.CreateBody(bd);
  ball.CreateShape(cd);
  ball.SetMassFromShapes();
  let minVy = 0;
  for (let i = 0; i < 300; i++) {
    world.Step(1 / 30, 10);
    minVy = Math.min(minVy, ball.GetLinearVelocity().y);
  }
  assert.ok(minVy < -1, 'ball bounced upwards at least once');
  assert.ok(Math.abs(ball.GetPosition().y - 8.5) < 0.05, `rests on the ground, y=${ball.GetPosition().y}`);
});

test('an idle player loses 0-10 against the computer (6 s serve rule)', () => {
  const events = [];
  const sim = new Simulation(params(1), (type, e) => events.push([type, e]));
  const idle = { held: () => false, take: () => false };
  let ticks = 0;
  while (!sim.over && ticks < 30 * 60 * 15) {
    sim.tick(idle);
    ticks++;
    assert.ok(finite(sim), `physics stayed finite at tick ${ticks}`);
  }
  assert.equal(sim.over, 2);
  assert.equal(sim.point1, 0);
  assert.equal(sim.point2, 10);
  assert.ok(events.some(([t]) => t === 'serve'), 'the computer served at least once');
  assert.ok(events.some(([t]) => t === 'gameover'));
});

test('serving releases the ball, which flies over to the right side', () => {
  const sim = new Simulation(params(1), () => {});
  const input = scripted((t) => (t >= 5 && t <= 8 ? new Set(['pass1']) : new Set()));
  let maxX = 0;
  for (let i = 0; i < 90; i++) {
    input.next();
    sim.tick(input);
    maxX = Math.max(maxX, sim.ball.body.GetWorldCenter().x);
    if (i === 10) {
      assert.equal(sim.ball.ballOfPlayer, 0, 'ball is free after the serve');
      assert.equal(sim.P1.contact, 3, 'the server may not touch the ball again (red lamp)');
    }
  }
  assert.ok(maxX > 10.7, `ball crossed the net, max x = ${maxX}`);
});

test('the simulation is deterministic for the same inputs', () => {
  const run = () => {
    const sim = new Simulation(params(3), () => {});
    const input = scripted((t) => {
      const s = new Set();
      if (t % 90 < 20) s.add('right1');
      if (t % 90 > 50 && t % 90 < 60) s.add('left1');
      if (t % 45 === 0) s.add('jump1');
      if (t % 120 === 30) s.add('pass1');
      return s;
    });
    for (let i = 0; i < 30 * 40; i++) {
      input.next();
      sim.tick(input);
    }
    const out = [];
    for (let b = sim.world.m_bodyList; b; b = b.m_next) out.push(b.GetPosition().x, b.GetPosition().y, b.GetAngle());
    return { out, score: [sim.point1, sim.point2] };
  };
  const a = run();
  const b = run();
  assert.deepEqual(a.score, b.score);
  assert.deepEqual(a.out, b.out);
});

test('level 5 starts with a bonebreaker hunting player 1, and it explodes after its life time', () => {
  const events = [];
  const sim = new Simulation(params(5), (type, e) => events.push(type));
  const idle = { held: () => false, take: () => false };
  sim.tick(idle);
  assert.equal(sim.prize.prizes.length, 1);
  assert.equal(sim.prize.prizes[0].target.id, 1);
  assert.equal(sim.prize.prizes[0].life, 60);
  const first = sim.prize.prizes[0];
  let explodedAt = -1;
  for (let i = 0; i < 30 * 62 && explodedAt < 0; i++) {
    sim.tick(idle);
    if (!sim.prize.prizes.includes(first)) explodedAt = i;
  }
  assert.ok(events.includes('explosion'));
  // Timer(1000) fires 60 times -> removed after ~60 s (1800 ticks)
  assert.ok(Math.abs(explodedAt - 1799) <= 2, `exploded at tick ${explodedAt}`);
  assert.ok(finite(sim));
});

test('two-player mode: both dummies respond to their own controls', () => {
  const sim = new Simulation(params(1, '2p'), () => {});
  const x2 = sim.P2.Head.GetWorldCenter().x;
  const input = scripted(() => new Set(['left2']));
  for (let i = 0; i < 30; i++) {
    input.next();
    sim.tick(input);
  }
  assert.ok(sim.P2.Head.GetWorldCenter().x < x2 - 1, 'player 2 walked left');
  assert.equal(sim.ai, null);
});

test('the head sliders keep each dummy on its own side', () => {
  const sim = new Simulation(params(2, '2p'), () => {});
  const input = scripted((t) => new Set(t % 30 === 0 ? ['right1', 'left2', 'jump1', 'jump2'] : ['right1', 'left2']));
  for (let i = 0; i < 30 * 20; i++) {
    input.next();
    sim.tick(input);
    // prismatic limits: 100/30 + [-13, 5.8] and 500/30 + [-4.4, 14] (metres)
    assert.ok(sim.P1.PrismBody.GetWorldCenter().x < 100 / 30 + 5.8 + 0.6, "left slider limit (soft)");
    assert.ok(sim.P2.PrismBody.GetWorldCenter().x > 500 / 30 - 4.4 - 0.6, "right slider limit (soft)");
    assert.ok(sim.P1.Head.GetWorldCenter().x < 11.5 && sim.P2.Head.GetWorldCenter().x > 10, 'heads stay near their side');
  }
});

test('wall button: the face sends the ball straight back, a corner deflects it diagonally', () => {
  const run = (x, y, vx, vy) => {
    const aabb = new b2AABB();
    aabb.lowerBound.Set(-50, -50);
    aabb.upperBound.Set(84, 84);
    const world = new b2World(aabb, new b2Vec2(0, 0), true); // no gravity: isolate the contact normal
    const ball = new Ball(world, x, y);
    createButtons(world);
    createGround(world);
    ball.body.SetLinearVelocity(new b2Vec2(vx, vy));
    for (let i = 0; i < 20; i++) world.Step(1 / 28, 10);
    return ball.body.GetLinearVelocity();
  };
  // left button: box x -214..-208, y -280..-210 (world px); ball radius 15
  const face = run(-150, -245, -6, 0);
  assert.ok(face.x > 5 && Math.abs(face.y) < 0.01, `face hit ${face.x}, ${face.y}`);
  // aimed just above the top corner (-208, -280): leaves up and to the right
  const corner = run(-150, -287, -6, 0);
  assert.ok(corner.x > 0.5 && corner.y < -0.5, `corner hit ${corner.x}, ${corner.y}`);
  // the same shot aimed below the bottom corner (-208, -210) leaves down and to the right
  const bottom = run(-150, -203, -6, 0);
  assert.ok(bottom.x > 0.5 && bottom.y > 0.5, `bottom corner hit ${bottom.x}, ${bottom.y}`);
});

test('i18n: every language defines the same keys and placeholders', async () => {
  const { _STRINGS, LANGS } = await import('../src/i18n.js');
  const base = _STRINGS.pt;
  const holes = (str) => [...str.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const { code } of LANGS) {
    const dict = _STRINGS[code];
    assert.deepEqual(Object.keys(dict).sort(), Object.keys(base).sort(), `keys of ${code}`);
    for (const k of Object.keys(base)) assert.equal(holes(dict[k]), holes(base[k]), `placeholders of ${code}:${k}`);
  }
});
