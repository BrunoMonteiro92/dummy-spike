// Values taken 1:1 from the original ActionScript (world.as, game.as, player.as, options.as).

/** World pixels per Box2D metre (world.m_physScale). */
export const PHYS_SCALE = 30;
/** The physics layer was drawn scaled by 0.56 and offset by (124, 180) on a 600x400 stage. */
export const WORLD_SCALE = 0.56;
export const WORLD_OFFSET_X = 124;
export const WORLD_OFFSET_Y = 180;
export const STAGE_W = 600;
export const STAGE_H = 400;

/** The SWF ran at 30 fps and stepped the physics once per frame. */
export const TICK_RATE = 30;
export const ITERATIONS = 10;
export const STEP_PLAY = 1 / 28;
export const STEP_GOAL = 1 / 200;

/** Points needed to win a match (options.gameSet). */
export const GAME_SET = 10;

/** Custom b2Body.e_bodytype tags used by the game. */
export const BODY = {
  RAGDOLL: 1,
  WALL: 2,
  BALL: 3,
  BUTTON: 7,
  FLOOR: 15,
  BONEBREAKER: 777,
};

/** Player shapes are told apart by their friction (0.5 = left player, 0.51 = right player). */
export const FRICTION_P1 = 0.5;
export const FRICTION_P2 = 0.51;
export const FRICTION_BALL = 0.05;

/** Net position in metres (ball.x < NET_X means "left side"). */
export const NET_X_SCORE = 10.6;
export const NET_X_PASS = 10.7;

/** Convert world pixels (physics metres * 30) to stage pixels. */
export const worldToStageX = (wx) => wx * WORLD_SCALE + WORLD_OFFSET_X;
export const worldToStageY = (wy) => wy * WORLD_SCALE + WORLD_OFFSET_Y;
