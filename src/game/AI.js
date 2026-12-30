// Port of player/AI.as. The computer always plays the right side (player id 2).
import { b2Vec2 } from '../physics/box2d.js';

export class AI {
  constructor(sim, computer, ball) {
    this.sim = sim;
    this.computer = computer;
    this.ball = ball;
    this.maxSpeed = Math.floor(sim.params.AImaxSpeed) >>> 0; // uint in AS3 (7.8 -> 7)
    this.disableAI = false;
    this.actCount = 0; // uint
    this.disableMoveAfterPas = false;
    this.pasTimer = sim.clock.create(700, 5).persistent();
    this.pasTimer.on(() => this.onPasTimer());
  }

  onPasTimer() {
    if (this.ball.ballOfPlayer === 2 || this.disableMoveAfterPas === true) this.actCount++;
    switch (this.actCount) {
      case 2:
        this.computer.jump();
        break;
      case 3:
        this.computer.pas(this.ball);
        this.computer.turn(new b2Vec2(16, 0));
        if (this.ball.ballOfPlayer === 2) {
          this.actCount = 1;
          break;
        }
        this.disableMoveAfterPas = true;
        break;
      case 4:
        this.pasTimer.reset();
        this.disableMoveAfterPas = false;
        this.actCount = 0;
        break;
    }
  }

  goToXPlace(x, speed) {
    const hx = this.computer.Head.GetWorldCenter().x;
    if (hx > x) this.computer.turn(new b2Vec2(-speed, 0));
    if (hx < x) this.computer.turn(new b2Vec2(speed, 0));
  }

  update() {
    if (this.disableAI) return;
    const ball = this.ball;
    const comp = this.computer;
    const bc = ball.body.GetWorldCenter();
    if (ball.ballOfPlayer === 2 && this.actCount === 0) {
      if (ball.body.GetWorldCenter().x < 11) comp.turn(new b2Vec2(1, 0));
      else this.pasTimer.start();
    }
    const d = new b2Vec2(bc.x, bc.y);
    d.Subtract(comp.Head.GetWorldCenter());
    if (ball.body.GetWorldCenter().x > 10 && ball.ballOfPlayer !== 2 && !this.disableMoveAfterPas) {
      let s = Math.abs(ball.body.GetLinearVelocity().x);
      if (Math.abs(d.x) > 1 && Math.abs(s) < 4) s *= 2;
      if (s > this.maxSpeed) s = this.maxSpeed;
      if (s < -this.maxSpeed) s = -this.maxSpeed;
      if (comp.Head.GetWorldCenter().x < ball.body.GetWorldCenter().x + 0.3) comp.turnComp(new b2Vec2(s, 0));
      else comp.turnComp(new b2Vec2(-s, 0));
    }
    switch (comp.contact) {
      case 0:
        if (ball.body.GetWorldCenter().x < 10.7) {
          if (d.x > -7 && d.x < 0 && d.y > -7 && d.y < 0 && ball.ballOfPlayer === 0) comp.jump();
          else this.goToXPlace(12.7, 2);
        }
        if (ball.body.GetWorldCenter().x > 10) {
          if (d.y > -3 && ball.ballOfPlayer !== 2) comp.turnDown();
        }
        break;
      case 2:
        if (d.x < 1.5 && d.x > 0.5 && ball.body.GetWorldCenter().x > 9) comp.turnComp(new b2Vec2(1.5, 0));
        if (d.x > -1.5 && d.x < 0 && d.y > -2.5 && d.y < 0) comp.jump();
        break;
      case 1:
        if (d.x > -1.5 && d.x < 0 && d.y > -5.5 && d.y < 0) comp.jump();
        break;
    }
  }
}
