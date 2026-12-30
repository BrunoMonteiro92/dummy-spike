// Tournament settings from world/playgameMenu.as (setOptions / click_level2players).
// `compColor` is the opponent's outfit colour (the original ColorTransform offsets).

export const LEVELS = [
  { level: 1, compStyle: 1, bFirstExecuter: false, myExSpeed: 1.3, compExSpeed: 1.3, AImaxSpeed: 6, myExLife: 15, compExLife: 20, compColor: [29, 153, 235] },
  { level: 2, compStyle: 2, bFirstExecuter: false, myExSpeed: 1.5, compExSpeed: 1.3, AImaxSpeed: 7.8, myExLife: 30, compExLife: 25, compColor: [30, 109, 10] },
  { level: 3, compStyle: 1, bFirstExecuter: false, myExSpeed: 1.7, compExSpeed: 1.3, AImaxSpeed: 9, myExLife: 40, compExLife: 25, compColor: [255, 9, 9] },
  { level: 4, compStyle: 2, bFirstExecuter: false, myExSpeed: 2, compExSpeed: 2, AImaxSpeed: 10, myExLife: 50, compExLife: 25, compColor: [31, 32, 241] },
  { level: 5, compStyle: 1, bFirstExecuter: true, myExSpeed: 3, compExSpeed: 3, AImaxSpeed: 11, myExLife: 60, compExLife: 25, compColor: [250, 250, 250] },
];

/** Settings used by "2 players" mode. The bonebreaker pattern follows the highest unlocked level (max 4). */
export function twoPlayerParams(access) {
  return {
    currentLevel: access === 5 ? 4 : access, // the original only capped 5 -> 4
    bFirstExecuter: false,
    myExSpeed: 2,
    compExSpeed: 2,
    AImaxSpeed: 10,
    myExLife: 50,
    compExLife: 50,
  };
}

/** Points a level result is worth: 100 per scored point, -25 per conceded point, times the level. */
export function levelPoints(levelIndex, score1, score2) {
  return score1 * 100 * (levelIndex + 1) - score2 * 25 * (levelIndex + 1);
}

/** Hue slider of staff/color_changer.as: x in [0, 60] -> RGB offsets with max 175. */
export function sliderColor(x) {
  const m = 175;
  if (x <= 0) return [0, 0, 0];
  if (x <= 10) return [m, (m * x) / 10, 0];
  if (x <= 20) return [m - (m * (x - 10)) / 10, m, 0];
  if (x <= 30) return [0, m, (m * (x - 20)) / 10];
  if (x <= 40) return [0, m - (m * (x - 30)) / 10, m];
  if (x <= 50) return [(m * (x - 40)) / 10, 0, m];
  return [m, 0, m - (m * (x - 50)) / 10];
}
