import { DICE, forecastFor, steps } from './rules';
import type { EventLog, Forecast, GameState, PlayerId, Settings, Step, TurnForecast } from './rules';

/** Choices that made a difference, and how many of them were the better one. */
export interface Skill {
  choices: number;
  good: number;
}

/** Options closer than this in chance of winning are a close call, which isn't rated. */
const CLOSE = 0.01;
/** Next was forgotten so often that the throws in a game can't be trusted. */
const MISSED = 0.1;

const forecasts = new Map<string, Forecast>();

function forecastOf(settings: Settings): Forecast {
  const key = JSON.stringify(settings);
  const forecast = forecasts.get(key) ?? forecastFor(settings);
  forecasts.set(key, forecast);
  return forecast;
}

/**
 * Rates these players' choices in one game by how likely each made them to win:
 * whether to take the points on offer, and whether to bank or throw again.
 */
export function rateGame(log: EventLog, ids: readonly PlayerId[]): Skill {
  const skill = { choices: 0, good: 0 };
  const all = steps(log);
  if (!throwsKnown(all)) return skill;
  const rate = (chosen: number, other: number) => {
    if (Math.abs(chosen - other) < CLOSE) return;
    skill.choices++;
    if (chosen > other) skill.good++;
  };

  let turns = -1;
  let forecast: TurnForecast;
  for (const { event, before } of all) {
    const { turn, phase, pool, settings } = before;
    if (!ids.includes(before.currentPlayerId!) || turn.fourTwos) continue;
    if (phase !== 'play' && phase !== 'finalRound') continue;
    const { type } = event;

    if (turn.last === null) {
      if (!pool || !mayTake(before) || !['steal', 'meld', 'bust'].includes(type)) continue;
      const take = forecastOf(settings).turn(before, pool).roll(pool.points, pool.diceLeft);
      const fresh = forecastOf(settings).turn(before, null).roll(0, DICE);
      if (type === 'steal') rate(take, fresh);
      else rate(fresh, take);
      continue;
    }

    // Going on after hot dice is a new throw, whether or not Next was pressed.
    const again =
      type === 'next' ||
      (turn.last === 'meld' && (type === 'bust' || (type === 'meld' && turn.diceLeft === DICE)));
    if ((!again && type !== 'bank') || !mayBank(before)) continue;
    if (turns !== before.turns.length) {
      turns = before.turns.length;
      forecast = forecastOf(settings).turn(before, turn.stolen);
    }
    const bank = forecast!.bank(turn.total, turn.diceLeft);
    const roll = forecast!.roll(turn.total, turn.diceLeft);
    if (again) rate(roll, bank);
    else rate(bank, roll);
  }
  return skill;
}

/** The app leaves this rule to the players, so a steal is only rated if it allows one. */
function mayTake({ players, currentPlayerId, pool, settings }: GameState): boolean {
  if (players.find((p) => p.id === currentPlayerId)!.onBoard) return true;
  const holder = players.find((p) => p.id === pool!.playerId);
  return settings.leftoverDice === 'steal' && !!holder && holder.turnsOnBoard >= settings.mercyTurns;
}

/** Whether there are enough points to open. At or past an exact target, there is nothing to choose. */
function mayBank({ players, currentPlayerId, phase, settings, turn }: GameState): boolean {
  const { score, onBoard } = players.find((p) => p.id === currentPlayerId)!;
  if (settings.targetMode === 'exact' && phase === 'play' && score + turn.total >= settings.target) {
    return false;
  }
  return onBoard || turn.total >= settings.openingScore;
}

/**
 * Whether Next was pressed between throws, judged by the times it shows either way:
 * a bust straight after a meld. After hot dice it isn't needed, as all six are thrown.
 */
export function throwsKnown(all: readonly Step[]): boolean {
  let pressed = 0;
  let missed = 0;
  for (const { event, before } of all) {
    if (event.type === 'next') pressed++;
    if (event.type !== 'bust' || before.turn.last !== 'meld' || before.turn.fourTwos) continue;
    if (before.turn.diceLeft < DICE) missed++;
  }
  return pressed > 0 && missed <= MISSED * (pressed + missed);
}
