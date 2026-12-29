import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { dice, nameOf, points } from './describe';
import {
  overshoot,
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
  const leftovers = settings.leftoverDice;
  const gift = overshoot(state);
  // Tied to this press, so any other change to the game closes the list.
  const [pickingAt, setPickingAt] = useState<number | null>(null);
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

  if (gift?.choose && pickingAt === log.length) {
    return (
      <section class="keypad picker" aria-label="Who gets the points">
        <h2>Tied for lowest. Who gets {points(gift.each)}?</h2>
        {gift.to.map((id) => (
          <button key={id} type="button" onClick={() => onPress({ type: 'bank', to: id })}>
            <span class="name">{nameOf(state, id)}</span>
            {gift.wins && <small>and wins</small>}
          </button>
        ))}
        <button type="button" class="cancel" onClick={() => setPickingAt(null)}>
          Cancel
        </button>
      </section>
    );
  }

  return (
    <section class="keypad" aria-label="Scoring">
      {meld({ kind: 'single', face: 1 }, '1', points(settings.single1))}
      {meld({ kind: 'single', face: 5 }, '5', points(settings.single5))}
      {turn.last === null && leftovers !== 'none'
        ? key(
            { type: 'steal' },
            leftovers === 'ride' ? 'Ride' : 'Steal',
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
      {gift ? (
        <button
          type="button"
          class="over"
          disabled={refusal(state, gift.choose ? { type: 'bank', to: gift.to[0]! } : { type: 'bank' }) !== null}
          onClick={() => (gift.choose ? setPickingAt(log.length) : onPress({ type: 'bank' }))}
        >
          Bank
          <small>over by {points(gift.over)}</small>
        </button>
      ) : (
        key({ type: 'bank' }, 'Bank', turn.total ? points(turn.total) : '', 'bank')
      )}
    </section>
  );
}
