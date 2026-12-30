import type { EventLog, PlayerId } from './rules';
import { rateGame, type Skill } from './skill';

export interface SkillRequest {
  log: EventLog;
  seats: PlayerId[];
}

/** The rating so far, sent after each game. */
export interface SkillProgress extends Skill {
  games: number;
}

// Rating many games takes seconds on a phone, so it happens off the page's own thread.
self.onmessage = ({ data }: MessageEvent<SkillRequest[]>) => {
  const sum: SkillProgress = { choices: 0, good: 0, games: 0 };
  for (const { log, seats } of data) {
    const { choices, good } = rateGame(log, seats);
    sum.choices += choices;
    sum.good += good;
    sum.games++;
    self.postMessage(sum);
  }
};
