import type { ComponentChildren } from 'preact';
import { dice, points } from './describe';
import {
  refusal,
  undoTarget,
  type EventLog,
  type Face,
  type GameState,
  type Meld,
  type Request,
} from './rules';

interface Props {
  state: GameState;
  log: EventLog;
  onPress: (request: Request) => void;
  onUndo: () => void;
}

export function Keypad({ state, log, onPress, onUndo }: Props) {
  const { settings, turn, pool, phase } = state;
  const choosing = phase === 'lastSteal' && turn.last === null;

  const key = (request: Request, label: ComponentChildren, detail = '', style = '') => (
    <button
      type="button"
      class={style}
      disabled={refusal(state, request) !== null}
      onClick={() => onPress(request)}
    >
      {label}
      {detail && <small>{detail}</small>}
    </button>
  );
  const meld = (value: Meld, label: string, detail: string) =>
    key({ type: 'meld', meld: value }, label, detail);
  const triple = (face: Face) =>
    meld({ kind: 'triple', face }, String(face).repeat(3), points(settings.triples[face]));

  return (
    <section class="keypad" aria-label="Scoring">
      {meld({ kind: 'single', face: 1 }, '1', points(settings.single1))}
      {meld({ kind: 'single', face: 5 }, '5', points(settings.single5))}
      {turn.last === null
        ? key(
            { type: 'steal' },
            'Steal',
            pool ? `${points(pool.points)}, ${dice(pool.diceLeft)}` : '',
            'steal',
          )
        : key({ type: 'next' }, '→', 'next throw', 'next')}
      {triple(1)}
      {triple(2)}
      {triple(3)}
      {triple(4)}
      {triple(5)}
      {triple(6)}
      {meld({ kind: 'straight' }, 'Straight', points(settings.straight))}
      {meld({ kind: 'threePairs' }, '3 pairs', points(settings.threePairs))}
      {meld(
        { kind: 'extra' },
        '+die',
        turn.matching ? `another ${turn.matching.face}` : 'after a triple',
      )}
      <button type="button" disabled={undoTarget(log) === null} onClick={onUndo}>
        Undo
      </button>
      {choosing
        ? key({ type: 'pass' }, 'Pass', '', 'bust')
        : key({ type: 'bust' }, 'Bust', '', 'bust')}
      {key({ type: 'bank' }, 'Bank', turn.total ? points(turn.total) : '', 'bank')}
    </section>
  );
}
