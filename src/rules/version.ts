/**
 * The version of the rules code, saved in each new game's start event. Raise it
 * when a change would make any saved game replay differently, or be refused, and
 * keep the old behaviour for games with a lower number.
 *
 * New settings don't need it: `complete` fills them in for older games.
 */
export const RULES_VERSION = 1;
