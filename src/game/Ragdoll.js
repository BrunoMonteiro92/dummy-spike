// Port of player/player.as. Body creation order, shapes, joint limits and the
// control impulses are kept exactly as in the original game.
import {
  b2BodyDef,
  b2CircleDef,
  b2PolygonDef,
  b2PrismaticJointDef,
  b2RevoluteJointDef,
  b2Vec2,
} from '../physics/box2d.js';
import { BODY, PHYS_SCALE } from './constants.js';

const S = PHYS_SCALE;
const RAD = 180 / Math.PI;

/** Part names in creation order, plus their render info (half extents in world px). */
export const PARTS = [
  'HandLeft', 'HandRight', 'ArmLeft', 'ArmRight', 'Tors', 'Head',
  'FingerLeft', 'FingerRight', 'FootLeft', 'FootRight', 'LegLeft', 'LegRight', 'Ass',
];

export class Ragdoll {
  /**
   * @param {import('./Simulation.js').Simulation} sim
   * @param {number} x  spawn x in world px
   * @param {number} y  spawn y in world px
   * @param {number} id 1 = left player, 2 = right player
   * @param {number} style visual style (1 or 2), purely cosmetic
   */
  constructor(sim, x, y, id, style) {
    const world = sim.world;
    this.sim = sim;
    this.world = world;
    this.id = id;
    this.style = style;
    this.contact = 0; // uint in AS3
    this.ballJoint = null;
    this.color = null;
    this.parts = {};

    const circle = new b2CircleDef();
    const poly = new b2PolygonDef();
    const rev = new b2RevoluteJointDef();
    let pri = new b2PrismaticJointDef();
    const friction = id === 1 ? 0.5 : 0.51;

    const box = (name, px, py, hw, hh, density) => {
      const bd = new b2BodyDef();
      bd.position.x = px / S;
      bd.position.y = py / S;
      bd.angularDamping = 0;
      bd.userData = { kind: 'part', part: name, owner: this };
      poly.SetAsOrientedBox(hw / S, hh / S, new b2Vec2(0, 0), 0);
      poly.density = density;
      poly.friction = friction;
      poly.restitution = 1;
      const b = world.CreateBody(bd);
      b.CreateShape(poly);
      b.SetMassFromShapes();
      b.e_bodytype = BODY.RAGDOLL;
      this.parts[name] = b;
      this[name] = b;
      return b;
    };

    box('HandLeft', x - 41, y + 18, 12, 4, 1);
    box('HandRight', x + 41, y + 18, 12, 4, 1);
    box('ArmLeft', x - 22, y + 18, 12, 4, 1);
    box('ArmRight', x + 22, y + 18, 12, 4, 1);
    box('Tors', x, y + 32, 10, 17, 0.1);
    {
      const bd = new b2BodyDef();
      bd.position.x = x / S;
      bd.position.y = (y + 2) / S;
      bd.userData = { kind: 'part', part: 'Head', owner: this };
      circle.radius = 10 / S;
      circle.density = 1;
      circle.friction = friction;
      circle.restitution = 1.2;
      const b = world.CreateBody(bd);
      b.CreateShape(circle);
      b.SetMassFromShapes();
      b.e_bodytype = BODY.RAGDOLL;
      this.parts.Head = b;
      this.Head = b;
    }
    box('FingerLeft', x - 54, y + 18, 4, 4, 1);
    box('FingerRight', x + 54, y + 18, 4, 4, 1);
    box('FootLeft', x - 7, y + 90, 5, 11, 1);
    box('FootRight', x + 7, y + 90, 5, 11, 1);
    box('LegLeft', x - 7, y + 69, 5, 13, 1);
    box('LegRight', x + 7, y + 69, 5, 13, 1);
    box('Ass', x, y + 50, 10, 6, 1);

    const joint = (b1, b2, ax, ay, lo, hi) => {
      rev.lowerAngle = lo / RAD;
      rev.upperAngle = hi / RAD;
      rev.Initialize(b1, b2, new b2Vec2(ax / S, ay / S));
      world.CreateJoint(rev);
    };
    rev.enableLimit = true;
    joint(this.Tors, this.Head, x, y + 10, -30, 30);
    joint(this.Ass, this.Tors, x, y + 45, -30, 30);
    joint(this.ArmRight, this.Tors, x + 12, y + 18, -100, 85);
    joint(this.ArmLeft, this.Tors, x - 12, y + 18, -85, 100);
    joint(this.ArmRight, this.HandRight, x + 31, y + 18, -10, 100);
    joint(this.ArmLeft, this.HandLeft, x - 31, y + 18, -100, 10);
    joint(this.FingerRight, this.HandRight, x + 53, y + 18, -10, 40);
    joint(this.FingerLeft, this.HandLeft, x - 53, y + 18, -40, 10);
    joint(this.LegLeft, this.Ass, x - 6, y + 56, -30, 3);
    joint(this.LegRight, this.Ass, x + 6, y + 56, -3, 30);
    joint(this.LegRight, this.FootRight, x + 6, y + 80, -10, 25);
    joint(this.LegLeft, this.FootLeft, x - 6, y + 80, -25, 10);

    // Invisible slider that keeps the head on its own half of the court.
    const sliderX = id === 1 ? 100 : 500;
    const bd = new b2BodyDef();
    bd.position.x = sliderX / S;
    bd.position.y = -645 / S;
    bd.angularDamping = 0;
    bd.fixedRotation = true;
    poly.SetAsOrientedBox(1 / S, 1 / S, new b2Vec2(0, 0), 0);
    poly.density = 1;
    poly.friction = 0.1;
    poly.restitution = 1;
    poly.isSensor = true;
    this.PrismBody = world.CreateBody(bd);
    this.PrismBody.CreateShape(poly);
    this.PrismBody.SetMassFromShapes();
    pri.Initialize(world.GetGroundBody(), this.PrismBody, this.PrismBody.GetWorldCenter(), new b2Vec2(1, 0));
    pri.lowerTranslation = id === 1 ? -13 : -4.4;
    pri.upperTranslation = id === 1 ? 5.8 : 14;
    pri.enableLimit = true;
    pri.maxMotorForce = 0;
    pri.motorSpeed = 0;
    pri.enableMotor = false;
    world.CreateJoint(pri);
    pri = new b2PrismaticJointDef();
    pri.Initialize(this.PrismBody, this.Head, this.Head.GetWorldCenter(), new b2Vec2(0, -1));
    pri.lowerTranslation = 0.2;
    pri.upperTranslation = 55;
    pri.enableLimit = true;
    pri.maxMotorForce = 0;
    pri.motorSpeed = 0;
    pri.enableMotor = false;
    world.CreateJoint(pri);
  }

  setLinVelZero() {
    for (const n of ['Tors', 'Ass', 'Head', 'ArmRight', 'ArmLeft', 'FootLeft', 'FootRight', 'LegLeft', 'LegRight', 'HandRight', 'HandLeft', 'FingerLeft', 'FingerRight', 'PrismBody']) {
      this[n].SetLinearVelocity(new b2Vec2(0, 0));
    }
  }

  /** Movement used by the computer player. */
  turnComp(v) {
    this.Ass.SetLinearVelocity(new b2Vec2(0, 0));
    this.Head.SetLinearVelocity(new b2Vec2(0, 0));
    if (this.Head.GetWorldCenter().y * S > 200) {
      this.Head.ApplyImpulse(new b2Vec2(v.x * 0.5, v.y * 0.5), this.Head.GetWorldCenter());
      this.Ass.ApplyImpulse(new b2Vec2(v.x * 0.5, v.y * 0.5), this.Ass.GetWorldCenter());
    } else {
      this.Ass.ApplyImpulse(v, this.Ass.GetWorldCenter());
    }
  }

  jump() {
    if (this.Ass.GetWorldCenter().y > 296 / S) {
      const d = new b2Vec2(this.Head.GetWorldCenter().x, this.Head.GetWorldCenter().y);
      d.Subtract(this.Tors.GetWorldCenter());
      d.Normalize();
      d.Multiply(13);
      this.Ass.SetLinearVelocity(new b2Vec2(0, 0));
      this.Head.SetLinearVelocity(new b2Vec2(0, 0));
      this.Head.ApplyImpulse(new b2Vec2(0, -4), this.Head.GetWorldCenter());
      this.Head.ApplyImpulse(d, this.FingerLeft.GetWorldCenter());
      this.Head.ApplyImpulse(d, this.FingerRight.GetWorldCenter());
      this.Ass.ApplyImpulse(new b2Vec2(0, -4), this.Head.GetWorldCenter());
      this.sim.emit('jump', { player: this.id });
    }
  }

  takeBall(ballBody) {
    if (ballBody.m_jointList !== null) return;
    const rj = new b2RevoluteJointDef();
    const hand = this.id === 1 ? this.FingerRight : this.FingerLeft;
    ballBody.SetXForm(new b2Vec2(hand.GetWorldCenter().x, hand.GetWorldCenter().y), 0);
    rj.lowerAngle = -40 / RAD;
    rj.upperAngle = 40 / RAD;
    rj.Initialize(hand, ballBody, ballBody.GetWorldCenter());
    this.ballJoint = this.world.CreateJoint(rj);
  }

  setColor(color) {
    this.color = color;
  }

  standPlayer(x, y) {
    const set = (b, px, py) => b.SetXForm(new b2Vec2(px / S, py / S), 0);
    this.setLinVelZero();
    set(this.Head, x, y + 2);
    set(this.Tors, x, y + 28);
    set(this.ArmRight, x + 22, y + 18);
    set(this.ArmLeft, x - 22, y + 18);
    set(this.HandRight, x + 41, y + 18);
    set(this.HandLeft, x - 41, y + 18);
    set(this.FingerRight, x + 54, y + 18);
    set(this.FingerLeft, x - 54, y + 18);
    set(this.Ass, x, y + 47);
    set(this.LegLeft, x - 7, y + 69);
    set(this.LegRight, x + 7, y + 69);
    set(this.FootLeft, x - 7, y + 90);
    // The original also placed the right foot at x - 7; kept for identical physics.
    set(this.FootRight, x - 7, y + 90);
    this.setLinVelZero();
  }

  turn(v) {
    this.Ass.SetLinearVelocity(new b2Vec2(0, 0));
    if (this.Head.GetWorldCenter().y * S > 200) {
      this.Ass.ApplyImpulse(v, this.Ass.GetWorldCenter());
    } else {
      this.Head.ApplyImpulse(v, this.Head.GetWorldCenter());
    }
  }

  /** Serve / release the ball ("pas"). */
  pas(ball) {
    const body = ball.body;
    if (body.m_jointList === null || body.m_jointList.joint === null) return;
    const timer = this.sim.clock.create(50, 1);
    const onTimer = (t) => {
      if (this.contact !== 0) this.contact = 3;
      t.off(onTimer);
    };
    timer.on(onTimer);
    if (this.id === 1) {
      if (ball.ballOfPlayer === 1 && body.GetWorldCenter().x < 10.7) {
        this.world.DestroyJoint(body.m_jointList.joint);
        this.FingerRight.ApplyImpulse(new b2Vec2(1, -1.5), this.FingerRight.GetWorldCenter());
        body.ApplyImpulse(new b2Vec2(0.7, -0.5), body.GetWorldCenter());
        ball.ballOfPlayer = 0;
        this.contact = 2;
        timer.start();
        this.sim.emit('sound', { name: 'VH1', x: body.GetWorldCenter().x });
        this.sim.emit('serve', { player: 1 });
      }
    } else if (this.id === 2) {
      if (ball.ballOfPlayer === 2 && body.GetWorldCenter().x > 10.7) {
        this.world.DestroyJoint(body.m_jointList.joint);
        this.FingerLeft.ApplyImpulse(new b2Vec2(-1, -1.5), this.FingerLeft.GetWorldCenter());
        body.ApplyImpulse(new b2Vec2(-0.7, -0.5), body.GetWorldCenter());
        ball.ballOfPlayer = 0;
        this.contact = 2;
        timer.start();
        this.sim.emit('sound', { name: 'VH1', x: body.GetWorldCenter().x });
        this.sim.emit('serve', { player: 2 });
      }
    }
  }

  turnDown() {
    this.FootLeft.ApplyImpulse(new b2Vec2(0, 1), this.FootLeft.GetWorldCenter());
    this.FootRight.ApplyImpulse(new b2Vec2(0, 1), this.FootRight.GetWorldCenter());
  }
}
