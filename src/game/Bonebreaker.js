// Port of staff/executer.as and staff/prizeButton.as (the homing "bonebreaker" ball and its traps).
import { b2BodyDef, b2CircleDef, b2MassData, b2Vec2 } from '../physics/box2d.js';
import { BODY, NET_X_PASS, PHYS_SCALE } from './constants.js';

export class Bonebreaker {
  constructor(sim, target) {
    this.sim = sim;
    this.target = target;
    this.life = 0; // int
    // new Timer(1000, Life) was created while Life was still 0 -> repeats forever.
    this.timer = sim.clock.create(1000, 0);
    this.timer.on((t) => this.onTimer(t));
    this.timer.start();
    const cd = new b2CircleDef();
    const bd = new b2BodyDef();
    bd.userData = { kind: 'bonebreaker', owner: this };
    const p = sim.params;
    if (target.id === 1) {
      this.life = Math.trunc(p.myExLife);
      bd.position.Set(3.5, -4);
    } else {
      this.life = Math.trunc(p.compExLife);
      bd.position.Set(17.5, -4);
    }
    this.maxLife = this.life;
    cd.radius = 18 / PHYS_SCALE;
    cd.friction = 0.3;
    cd.density = 1;
    cd.restitution = 1;
    this.body = sim.world.CreateBody(bd);
    this.body.CreateShape(cd);
    this.body.e_bodytype = BODY.BONEBREAKER;
    const md = new b2MassData();
    md.mass = 400;
    md.I = 0.1;
    this.body.SetMass(md);
    this.exploding = false;
  }

  update() {
    const t = this.target;
    const b = this.body;
    const v = new b2Vec2(t.Tors.GetWorldCenter().x - b.GetWorldCenter().x, t.Head.GetWorldCenter().y - b.GetWorldCenter().y);
    v.Normalize();
    const p = this.sim.params;
    if (t.id === 1) v.Multiply(p.myExSpeed);
    if (t.id === 2) v.Multiply(p.compExSpeed);
    const c = this.timer.currentCount;
    // Speed bursts per level; level 4 falls through into level 5 exactly like the original switch.
    switch (p.currentLevel) {
      case 2:
        if (c / 4 - Math.floor(c / 10) === 0) v.Multiply(2);
        break;
      case 3:
        if (c / 4 - Math.floor(c / 7) === 0) v.Multiply(2);
        break;
      case 4:
        if (c / 3 - Math.floor(c / 4) === 0) v.Multiply(2);
      // falls through
      case 5:
        if (c / 3 - Math.floor(c / 3) === 0) v.Multiply(2.5);
        break;
    }
    b.SetLinearVelocity(v);
  }

  onTimer(t) {
    if (t.currentCount === this.life) {
      this.life = -1;
      t.stop();
    }
    if (t.currentCount > this.life - 1) {
      this.exploding = true;
      this.sim.emit('sound', { name: 'EXPLOSION1', x: this.body.GetWorldCenter().x });
    }
  }
}

/** The two wall buttons and the trap hatches that release bonebreakers. */
export class PrizeButtons {
  constructor(sim) {
    this.sim = sim;
    this.prizes = [];
    this.disable = false;
    this.pressed = [false, false];
    this.hatchOpen = [false, false];
    this.timer = sim.clock.create(2000, 1).persistent();
    this.timer.on(() => this.onReenable());
  }

  sendPrize(p1, p2) {
    if (this.disable) return;
    this.timer.start();
    this.disable = true;
    if (!p1 || !p2) return;
    const x = this.sim.ball.body.GetWorldCenter().x;
    if (x < NET_X_PASS) {
      this.prizes.push(new Bonebreaker(this.sim, p1));
      this.pressed[0] = true;
      this.hatchOpen[0] = true;
      this.sim.emit('trap', { side: 1 });
    }
    if (x >= NET_X_PASS) {
      this.prizes.push(new Bonebreaker(this.sim, p2));
      this.pressed[1] = true;
      this.hatchOpen[1] = true;
      this.sim.emit('trap', { side: 2 });
    }
  }

  stopExecutors() {
    for (const p of this.prizes) p.timer.stop();
  }

  startExecutors() {
    for (const p of this.prizes) p.timer.start();
  }

  destroyAll() {
    for (const p of this.prizes) {
      p.timer.stop();
      this.sim.world.DestroyBody(p.body);
    }
    this.prizes.length = 0;
  }

  update() {
    // Same iteration as the original (an element following a removed one is skipped this frame).
    for (let i = 0; i < this.prizes.length; i++) {
      const p = this.prizes[i];
      p.update();
      if (p.life === -1) {
        p.timer.stop();
        const c = p.body.GetWorldCenter();
        this.sim.emit('explosion', { x: c.x, y: c.y, player: p.target.id });
        this.sim.world.DestroyBody(p.body);
        this.prizes.splice(i, 1);
      }
    }
  }

  onReenable() {
    this.disable = false;
    this.pressed[0] = this.pressed[1] = false;
    this.hatchOpen[0] = this.hatchOpen[1] = false;
  }
}
