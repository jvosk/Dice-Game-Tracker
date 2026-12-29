import { diceNeeded } from './melds';
import { overshoot } from './overshoot';
import { specialsOn } from './settings';
import type { Action, GameState, Meld, Request, Settings } from './types';

export const MAX_PLAYERS = 10;

/** Why the app must refuse this press or edit, or null if it is accepted. */
export function refusal(state: GameState, request: Request): string | null {
  const known = (id: string) => state.players.some((p) => p.id === id);
  switch (request.type) {
    case 'settings':
      return null;
    case 'renamePlayer':
      return known(request.playerId) ? null : 'No such player';
    case 'addPlayer':
      if (known(request.player.id)) return 'Already playing';
      if (state.players.length >= MAX_PLAYERS) return `A game has at most ${MAX_PLAYERS} players`;
      if (state.winningUnlessStolen) return 'No one can join during the last chance to steal';
      return state.phase === 'play' ? null : 'No one can join once the final round has started';
    case 'removePlayer':
      if (!known(request.playerId)) return 'No such player';
      return state.phase === 'over' ? 'The game is over' : null;
    default:
      return pressRefusal(state, request);
  }
}

function pressRefusal(state: GameState, action: Action): string | null {
  const { phase, turn, pool, tiebreak, settings } = state;
  const riding = settings.leftoverDice === 'ride';
  if (phase === 'over') return 'The game is over';
  if (turn.fourTwos) return action.type === 'bust' ? null : 'Four 2s: press Bust or Undo';

  const choosing = phase === 'lastSteal' && turn.last === null;
  if (action.type === 'pass') return choosing ? null : 'Nothing to pass on';
  if (choosing && action.type !== 'steal') return 'Steal or Pass';

  switch (action.type) {
    case 'steal':
      if (turn.last !== null) return `${riding ? 'Ride' : 'Steal'} comes before the first meld`;
      return pool ? null : `Nothing to ${riding ? 'ride' : 'steal'}`;
    case 'next':
      return turn.last === 'meld' ? null : 'Key a meld first';
    case 'bank': {
      if (turn.last !== 'meld') return 'Key a meld first, or press Bust';
      if (tiebreak && turn.total <= tiebreak.highScore) return 'Beat the high score to bank';
      const gift = overshoot(state);
      if (gift?.choose) return gift.to.includes(action.to!) ? null : 'Pick who gets the points';
      return action.to === undefined ? null : 'There is no one to pick';
    }
    case 'bust':
      return null;
    case 'meld':
      if (action.meld.kind === 'extra' && !turn.matching) return 'No triple to add to';
      if (switchedOff(action.meld, settings)) return 'That combination is switched off';
      return diceNeeded(action.meld) > turn.diceLeft ? 'Not enough dice left' : null;
  }
}

function switchedOff({ kind }: Meld, settings: Settings): boolean {
  switch (kind) {
    case 'threePairs':
    case 'twoTriples':
    case 'fourAndPair':
    case 'fullHouse':
      return !specialsOn(settings).includes(kind);
    default:
      return false;
  }
}
