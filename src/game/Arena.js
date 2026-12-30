// Port of staff/ground.as (walls, ceiling, floor, net) and the wall buttons of staff/prizeButton.as.
import { b2BodyDef, b2PolygonDef } from '../physics/box2d.js';
import { BODY, PHYS_SCALE } from './constants.js';

const S = PHYS_SCALE;

/** Static geometry in world px, used by the renderer (centre x/y, half width/height). */
export const GEOMETRY = {
  wallLeft: { x: -265, y: -460 / 2, hw: 50, hh: 1300 / 2 },
  wallRight: { x: 890, y: -460 / 2, hw: 50, hh: 1300 / 2 },
  ceiling: { x: 640 / 2, y: -900, hw: 1200 / 2, hh: 50 },
  floor: { x: 640 / 2, y: 360 + 45, hw: 1200 / 2, hh: 50 },
  net: { x: 320, y: 281, hw: 1, hh: 75 },
  buttonLeft: { x: -211, y: -490 / 2, hw: 3, hh: 70 / 2 },
  buttonRight: { x: 837, y: -490 / 2, hw: 3, hh: 70 / 2 },
  hatchLeft: { x: 105, y: -120 },
  hatchRight: { x: 525, y: -120 },
};

/** The two wall buttons; created right after the ball, like in world.CreateLevel. */
export function createButtons(world) {
  const pd = new b2PolygonDef();
  const bd = new b2BodyDef();
  bd.position.Set(-211 / S, -490 / S / 2);
  pd.SetAsBox(3 / S, 70 / S / 2);
  pd.friction = 0.4;
  bd.userData = { kind: 'button', side: 1 };
  const b1 = world.CreateBody(bd);
  b1.CreateShape(pd);
  b1.SetMassFromShapes();
  b1.e_bodytype = BODY.BUTTON;
  bd.position.Set(837 / S, -490 / S / 2);
  pd.SetAsBox(3 / S, 70 / S / 2);
  pd.friction = 0.4;
  bd.userData = { kind: 'button', side: 2 };
  const b2 = world.CreateBody(bd);
  b2.CreateShape(pd);
  b2.SetMassFromShapes();
  b2.e_bodytype = BODY.BUTTON;
  return [b1, b2];
}

export function createGround(world) {
  const pd = new b2PolygonDef();
  const bd = new b2BodyDef();
  bd.position.Set(-265 / S, -460 / S / 2);
  pd.SetAsBox(50 / S, 1300 / S / 2);
  let b = world.CreateBody(bd);
  b.e_bodytype = BODY.WALL;
  b.CreateShape(pd);
  b.SetMassFromShapes();
  bd.position.Set(890 / S, -460 / S / 2);
  b = world.CreateBody(bd);
  b.e_bodytype = BODY.WALL;
  b.CreateShape(pd);
  b.SetMassFromShapes();
  bd.position.Set(640 / S / 2, -900 / S);
  pd.SetAsBox(1200 / S / 2, 50 / S);
  b = world.CreateBody(bd);
  b.CreateShape(pd);
  b.SetMassFromShapes();
  bd.position.Set(640 / S / 2, (360 + 45) / S);
  b = world.CreateBody(bd);
  b.e_bodytype = BODY.FLOOR;
  b.CreateShape(pd);
  b.SetMassFromShapes();

  const npd = new b2PolygonDef();
  const nbd = new b2BodyDef();
  nbd.position.Set(320 / S, 281 / S);
  npd.SetAsBox(1 / S, 75 / S);
  const net = world.CreateBody(nbd);
  npd.friction = 2.5;
  net.CreateShape(npd);
  net.SetMassFromShapes();
  net.e_bodytype = BODY.WALL;
}
