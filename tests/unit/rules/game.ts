import {
  mississippiMarbles,
  refusal,
  replay,
  type Action,
  type Request,
  type EventBody,
  type Face,
  type GameEvent,
  type GameState,
  type Settings,
  type Special,
} from '../../../src/rules';

/**
 * Presses, written as the numpad keys in the spec:
 * 1-6 triple, 0 single 1, . single 5, * extra die, 7 straight, 8 three pairs.
 * `+` is spelled out as steal or next, because the log keeps them apart.
 */
export function action(key: string): Action {
  if (/^[1-6]$/.test(key)) {
    return { type: 'meld', meld: { kind: 'triple', face: Number(key) as Face } };
  }
  switch (key) {
    case '0':
      return { type: 'meld', meld: { kind: 'single', face: 1 } };
    case '.':
      return { type: 'meld', meld: { kind: 'single', face: 5 } };
    case '*':
      return { type: 'meld', meld: { kind: 'extra' } };
    case '7':
      return { type: 'meld', meld: { kind: 'straight' } };
    case '8':
      return { type: 'meld', meld: { kind: 'threePairs' } };
    case 'steal':
    case 'next':
    case 'bank':
    case 'bust':
    case 'pass':
      return { type: key };
    default:
      throw new Error(`Unknown key in test: ${key}`);
  }
}

/** For tests about something else, where the first bank of the game is stolen. */
export const anySteal = { stealOpeningTurns: true } as const;

/** Builds an event log. It knows no rules; every answer comes from replay. */
export class Game {
  readonly log: GameEvent[] = [];
  private applied: number[] = [];

  constructor(settings: Partial<Settings> = {}, ids: string[] = ['a', 'b', 'c']) {
    this.append({
      type: 'start',
      players: ids.map((id) => ({ id, name: id.toUpperCase() })),
      settings: { ...mississippiMarbles, ...settings },
    });
  }

  add(body: EventBody): this {
    this.applied.push(this.append(body));
    return this;
  }

  special(kind: Special): this {
    return this.add({ type: 'meld', meld: { kind } });
  }

  /** Space-separated keys, such as '6 * bank'. */
  press(keys: string): this {
    for (const key of keys.split(' ')) this.add(action(key));
    return this;
  }

  undo(times = 1): this {
    for (let i = 0; i < times; i++) {
      const undoes = this.applied.pop();
      if (undoes === undefined) throw new Error('Nothing to undo in test');
      this.append({ type: 'undo', undoes });
    }
    return this;
  }

  change(changes: Partial<Settings>): this {
    return this.add({ type: 'settings', changes });
  }

  remove(playerId: string): this {
    return this.add({ type: 'removePlayer', playerId });
  }

  get state(): GameState {
    return replay(this.log);
  }

  get scores(): Record<string, number> {
    return Object.fromEntries(this.state.players.map((p) => [p.id, p.score]));
  }

  player(id: string) {
    const found = this.state.players.find((p) => p.id === id);
    if (!found) throw new Error(`No player ${id}`);
    return found;
  }

  accepts(key: string): boolean {
    return this.allows(action(key));
  }

  allows(request: Request): boolean {
    return refusal(this.state, request) === null;
  }

  private append(body: EventBody): number {
    const id = this.log.length + 1;
    this.log.push({ id, at: 1_767_000_000_000 + id * 1_000, ...body });
    return id;
  }
}
