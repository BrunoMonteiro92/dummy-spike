// Port of staff/ball.as (physics part).
import { b2BodyDef, b2CircleDef, b2MassData, b2Vec2 } from '../physics/box2d.js';
import { BODY, PHYS_SCALE } from './constants.js';

export class Ball {
  constructor(world, x, y) {
    this.ballOfPlayer = 0; // uint: 0 = free, 1/2 = held by that player
    const cd = new b2CircleDef();
    const bd = new b2BodyDef();
    bd.position.x = x / PHYS_SCALE;
    bd.position.y = y / PHYS_SCALE;
    bd.angularDamping = 0;
    bd.linearDamping = 0;
    bd.isBullet = true;
    bd.userData = { kind: 'ball' };
    cd.radius = 15 / PHYS_SCALE;
    cd.density = 0.1;
    cd.friction = 0.05;
    cd.restitution = 1;
    this.body = world.CreateBody(bd);
    this.body.CreateShape(cd);
    this.body.e_bodytype = BODY.BALL;
    const md = new b2MassData();
    md.mass = 0.1;
    md.I = 0.01;
    this.body.SetMass(md);
  }

  /** Velocity clamp applied once per frame (ball.update). */
  update() {
    const b = this.body;
    if (b.GetLinearVelocity().y > 20) b.SetLinearVelocity(new b2Vec2(b.GetLinearVelocity().x, 20));
    if (b.GetLinearVelocity().y < -20) b.SetLinearVelocity(new b2Vec2(b.GetLinearVelocity().x, -20));
    if (b.GetLinearVelocity().x > 15) b.SetLinearVelocity(new b2Vec2(15, b.GetLinearVelocity().y));
    if (b.GetLinearVelocity().x < -15) b.SetLinearVelocity(new b2Vec2(-15, b.GetLinearVelocity().y));
  }
}
