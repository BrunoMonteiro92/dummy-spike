// One match. Port of world/world.as (CreateLevel/Update) and game.as (rules, scoring, timers).
// Everything that influences the physics is kept identical to the original; only the
// presentation is reported through events so the renderer/audio can make it look and sound new.
import { b2AABB, b2ContactListener, b2Vec2, b2World } from '../physics/box2d.js';
import { AI } from './AI.js';
import { createButtons, createGround } from './Arena.js';
import { Ball } from './Ball.js';
import { PrizeButtons } from './Bonebreaker.js';
import {
  BODY, FRICTION_BALL, FRICTION_P1, FRICTION_P2, GAME_SET, ITERATIONS, NET_X_SCORE, PHYS_SCALE, STEP_GOAL, STEP_PLAY,
} from './constants.js';
import { Ragdoll } from './Ragdoll.js';
import { TimerClock } from './Timer.js';

/** Contact listener of libs/MyContactListener.as */
class GameContactListener extends b2ContactListener {
  constructor(sim) {
    super();
    this.sim = sim;
  }

  Result(r) {
    const sim = this.sim;
    if (r.shape1.m_friction === FRICTION_BALL || r.shape2.m_friction === FRICTION_BALL) {
      sim.bYesContact = true;
      const t1 = r.shape1.GetBody().e_bodytype;
      const t2 = r.shape2.GetBody().e_bodytype;
      const ball = sim.ball.body;
      if (t1 === BODY.BUTTON || t2 === BODY.BUTTON) {
        sim.bYesPrize = true;
        ball.SetLinearVelocity(new b2Vec2(ball.GetLinearVelocity().x * 0.4, ball.GetLinearVelocity().y));
        // presentation only: where the ball touched the button (corner hits deflect along the corner normal)
        sim.emit('buttonhit', { x: r.position.x, y: r.position.y, nx: r.normal.x, ny: r.normal.y });
      }
      if (t1 === BODY.WALL || t2 === BODY.WALL) {
        if (Math.abs(ball.GetLinearVelocity().x) > 2) sim.emit('sound', { name: 'W1', x: ball.GetWorldCenter().x, strength: Math.abs(ball.GetLinearVelocity().x) });
        ball.SetLinearVelocity(new b2Vec2(ball.GetLinearVelocity().x * 0.6, ball.GetLinearVelocity().y));
      }
      if (t1 === BODY.FLOOR || t2 === BODY.FLOOR) {
        if (Math.abs(ball.GetLinearVelocity().y) > 1) sim.emit('sound', { name: 'W1', x: ball.GetWorldCenter().x, strength: Math.abs(ball.GetLinearVelocity().y) });
        sim.onBallDown = true;
      }
    }
  }
}

/**
 * @typedef {object} MatchParams
 * @property {'cpu'|'2p'} mode
 * @property {number} currentLevel
 * @property {number} myExSpeed
 * @property {number} compExSpeed
 * @property {number} AImaxSpeed
 * @property {number} myExLife
 * @property {number} compExLife
 * @property {boolean} bFirstExecuter
 * @property {{color:number[], style:number}} p1
 * @property {{color:number[], style:number}} p2
 */

export class Simulation {
  /** @param {MatchParams} params */
  constructor(params, emit = () => {}) {
    this.params = params;
    this.emit = emit;
    this.clock = new TimerClock();
    this.tickCount = 0;

    const aabb = new b2AABB();
    aabb.lowerBound.Set(-1500, -1500);
    aabb.upperBound.Set(2500, 2500);
    this.world = new b2World(aabb, new b2Vec2(0, 10), true);
    this.timeStep = STEP_PLAY;

    // Creation order matches world.CreateLevel: ball, buttons, ground, player 1, player 2.
    this.ball = new Ball(this.world, 200, 20);
    this.buttons = createButtons(this.world);
    this.prize = new PrizeButtons(this);
    createGround(this.world);
    this.P1 = new Ragdoll(this, 100, 256, 1, params.p1.style);
    this.P2 = new Ragdoll(this, 500, 256, 2, params.p2.style);
    this.P1.setColor(params.p1.color);
    this.P2.setColor(params.p2.color);
    this.ai = params.mode === 'cpu' ? new AI(this, this.P2, this.ball) : null;
    this.P1.takeBall(this.ball.body);
    this.ball.ballOfPlayer = 1;

    // --- game.as state ---
    this.point1 = 0;
    this.point2 = 0;
    this.win1 = false;
    this.bYesContact = false;
    this.bYesPrize = false;
    this.bContact1 = false;
    this.bContact2 = false;
    this.onBallDown = false;
    this.disableUpdate = false;
    this.lamps = ['off', 'off']; // 'off' | 'danger' | 'green'
    this.scoreText = `level ${params.currentLevel}`;
    this.over = null; // 1 = left player won, 2 = right player won
    this.lastToucher = 0;
    this.goalSlowMo = false;

    this.delayTimer = this.clock.create(1000, 6).persistent();
    this.delayTimer.on((t) => this.onDelay(t));
    this.contactTimer1 = this.clock.create(200, 1).persistent();
    this.contactTimer1.on(() => this.onContact());
    this.contactTimer2 = this.clock.create(200, 1).persistent();
    this.contactTimer2.on(() => this.onContact());
    this.goalTimer = this.clock.create(2000, 1).persistent();
    this.goalTimer.on(() => this.onGoal());

    this.delayTimer.reset();
    this.delayTimer.start();
    this.world.SetContactListener(new GameContactListener(this));
    this.bYesPrize = params.bFirstExecuter;

    this.keys = new Set();
    this.consumed = new Set();
  }

  // ------------------------------------------------------------------ input (input/control.as)

  /** Keyboard state: `down` is a set of KeyboardEvent.code values; `pressed` are fresh presses (incl. auto-repeat). */
  applyControls(player, input) {
    if (!player) return;
    if (player.id === 1) {
      if (input.take('jump1')) player.jump();
      if (input.held('down1')) player.turnDown();
      if (input.held('left1')) player.turn(new b2Vec2(-4, 0));
      if (input.held('right1')) player.turn(new b2Vec2(4, 0));
      if (input.held('pass1') || input.take('pass1')) player.pas(this.ball); // a quick tap between frames still serves
    } else {
      if (input.take('jump2')) player.jump();
      if (input.held('down2')) player.turnDown();
      if (input.held('left2')) player.turn(new b2Vec2(-4, 0));
      if (input.held('right2')) player.turn(new b2Vec2(4, 0));
      if (input.held('pass2') || input.take('pass2')) player.pas(this.ball);
    }
  }

  // ------------------------------------------------------------------ frame (world.Update)

  /** Advance exactly one original frame (1/30 s of wall time). */
  tick(input) {
    this.tickCount++;
    this.clock.tick();
    this.world.Step(this.timeStep, ITERATIONS);
    this.applyControls(this.P1, input);
    if (this.params.mode === '2p') this.applyControls(this.P2, input);
    this.update();
    this.prize.update();
    if (this.ai) this.ai.update();
    this.ball.update();
  }

  // ------------------------------------------------------------------ game.as

  onDelay(t) {
    if (t.currentCount > 2) {
      this.scoreText = `${6 - t.currentCount} s`;
      this.emit('countdown', { value: 6 - t.currentCount, holder: this.ball.ballOfPlayer });
      if (t.currentCount === 6) {
        const body = this.ball.body;
        if (this.ball.ballOfPlayer === 1) {
          if (body.m_jointList !== null) this.world.DestroyJoint(body.m_jointList.joint);
          this.P1.contact = 4;
          this.P2.contact = 0;
        }
        if (this.ball.ballOfPlayer === 2) {
          if (body.m_jointList !== null) this.world.DestroyJoint(body.m_jointList.joint);
          this.P2.contact = 4;
          this.P1.contact = 0;
        }
      }
    }
    if (this.ball.ballOfPlayer === 0) {
      t.stop();
      this.scoreText = `${this.point1} - ${this.point2}`;
    }
  }

  viewGoal() {
    if (this.ai) this.ai.disableAI = true;
    this.goalTimer.start();
    this.disableUpdate = true;
    this.timeStep = STEP_GOAL;
    this.goalSlowMo = true;
  }

  onContact() {
    this.bContact1 = false;
    this.bContact2 = false;
  }

  onGoal() {
    if (this.ai) this.ai.disableAI = false;
    if (this.point1 === GAME_SET || this.point2 === GAME_SET) {
      this.disableUpdate = true;
      if (this.ai) this.ai.disableAI = true;
      this.timeStep = STEP_GOAL;
      this.endGame(this.point1 === GAME_SET ? 1 : 2);
      return;
    }
    this.newRound();
    this.disableUpdate = false;
    this.timeStep = STEP_PLAY;
    this.goalSlowMo = false;
  }

  endGame(winner) {
    this.delayTimer.stop();
    this.lamps = ['off', 'off'];
    this.over = winner;
    this.scoreText = winner === 1 ? 'win' : 'lose';
    this.emit('gameover', { winner, point1: this.point1, point2: this.point2 });
  }

  newRound() {
    this.P1.standPlayer(100, 256);
    this.P2.standPlayer(500, 256);
    this.lamps = ['off', 'off'];
    this.P1.contact = 0;
    this.P2.contact = 0;
    if (this.win1) {
      this.P1.takeBall(this.ball.body);
      this.ball.ballOfPlayer = this.P1.id;
    } else {
      this.P2.takeBall(this.ball.body);
      this.ball.ballOfPlayer = this.P2.id;
    }
    this.delayTimer.reset();
    this.delayTimer.start();
    this.emit('newround', { holder: this.ball.ballOfPlayer });
  }

  /** "Play again" button on the end screen (gameMenu.click_playAgain). */
  playAgain() {
    this.newRound();
    this.disableUpdate = false;
    this.timeStep = STEP_PLAY;
    this.goalSlowMo = false;
    this.point1 = 0;
    this.point2 = 0;
    this.over = null;
    if (this.params.currentLevel === 5 && this.params.mode === 'cpu') this.bYesPrize = true;
    if (this.ai) this.ai.disableAI = false;
    this.scoreText = `level ${this.params.currentLevel}`;
    this.prize.destroyAll();
  }

  /** Pausing is only allowed while the computer is not holding the ball and the match is running. */
  canPause() {
    return this.ball.ballOfPlayer !== 2 && this.over === null;
  }

  scoreFor(side, reason) {
    const c = this.ball.body.GetWorldCenter();
    this.emit('score', { side, reason, x: c.x, y: c.y, point1: this.point1, point2: this.point2 });
    this.emit('sound', { name: 'SCORE3', x: c.x });
  }

  update() {
    if (this.disableUpdate) return;
    const P1 = this.P1;
    const P2 = this.P2;
    const ball = this.ball;
    const body = ball.body;
    if (P1.contact === 3) this.lamps[0] = 'danger';
    if (P2.contact === 3) this.lamps[1] = 'danger';

    if (body.m_contactList !== null && this.bYesContact && ball.ballOfPlayer === 0) {
      const name = 'VH' + String(Math.round(Math.random() * 2) + 1);
      this.bYesContact = false;
      const c = body.m_contactList.contact;
      // Operator precedence kept from the original: A || (B && !bContact)
      if (c.m_shape2.m_friction === FRICTION_P1 || (c.m_shape1.m_friction === FRICTION_P1 && !this.bContact1)) {
        this.emit('sound', { name, x: body.GetWorldCenter().x });
        this.emit('touch', { player: 1, x: body.GetWorldCenter().x, y: body.GetWorldCenter().y, count: P1.contact + 1 });
        P1.contact++;
        P2.contact = 0;
        this.lamps[1] = 'off';
        if (body.m_jointList === null) body.ApplyImpulse(new b2Vec2(0, -1), body.GetWorldCenter());
        this.contactTimer1.start();
        this.bContact1 = true;
        this.lastToucher = 1;
      }
      if (c.m_shape2.m_friction === FRICTION_P2 || (c.m_shape1.m_friction === FRICTION_P2 && !this.bContact2)) {
        this.emit('sound', { name, x: body.GetWorldCenter().x });
        this.emit('touch', { player: 2, x: body.GetWorldCenter().x, y: body.GetWorldCenter().y, count: P2.contact + 1 });
        P2.contact++;
        P1.contact = 0;
        this.lamps[0] = 'off';
        if (body.m_jointList === null) body.ApplyImpulse(new b2Vec2(0, -1), body.GetWorldCenter());
        this.contactTimer2.start();
        this.bContact2 = true;
        this.lastToucher = 2;
      }
      if (body.m_jointList !== null) {
        P2.contact = 0;
        P1.contact = 0;
        this.lamps = ['off', 'off'];
      }
    }

    if (P1.contact > 3) {
      this.lamps = ['danger', 'green'];
      this.viewGoal();
      this.win1 = false;
      this.point2++;
      this.scoreFor(2, 'touches');
      this.scoreText = `${this.point1} - ${this.point2}`;
      return;
    }
    if (P2.contact > 3) {
      this.lamps = ['green', 'danger'];
      this.viewGoal();
      this.win1 = true;
      this.point1++;
      this.scoreFor(1, 'touches');
      this.scoreText = `${this.point1} - ${this.point2}`;
      return;
    }
    if (this.onBallDown && body.m_jointList === null) {
      if (body.GetWorldCenter().x < NET_X_SCORE) {
        this.point2++;
        this.lamps = ['off', 'green'];
        this.win1 = false;
        this.scoreFor(2, 'floor');
      }
      if (body.GetWorldCenter().x > NET_X_SCORE) {
        this.point1++;
        this.lamps = ['green', 'off'];
        this.win1 = true;
        this.scoreFor(1, 'floor');
      }
      this.viewGoal();
      P2.contact = 0;
      P1.contact = 0;
      this.scoreText = `${this.point1} - ${this.point2}`;
    }
    if (this.bYesPrize) {
      this.prize.sendPrize(P1, P2);
      this.emit('sound', { name: 'EX1', x: body.GetWorldCenter().x });
      this.bYesPrize = false;
    }
    this.onBallDown = false;
  }

  // ------------------------------------------------------------------ helpers for presentation

  /** Which player colour the ball currently shows (ball.as colour logic), 0 = neutral. */
  ballTint() {
    let t = this.ballTintState || 0;
    if (this.bContact1 || this.ball.ballOfPlayer === 1) t = 1;
    if (this.bContact2 || this.ball.ballOfPlayer === 2) t = 2;
    this.ballTintState = t;
    return t;
  }

  /** All dynamic bodies that the renderer should interpolate. */
  forEachBody(fn) {
    for (let b = this.world.m_bodyList; b; b = b.m_next) fn(b);
  }

  physScale() {
    return PHYS_SCALE;
  }
}
