import { Service, effect, inject, signal } from '@angular/core';
import { LocalStorage } from '../../../core/storage/local-storage';
import { parseList } from '../../../core/storage/parse';
import { ReactionSession, parseReactionSession } from '../model/reaction-session';

const HISTORY_KEY = 'reaction-test.v1';
const MAX_SESSIONS = 300;

/** Finished reaction tests, oldest first. */
@Service()
export class ReactionHistory {
  private readonly storage = inject(LocalStorage);
  private readonly _sessions = signal(
    parseList(this.storage.read(HISTORY_KEY), parseReactionSession),
  );
  readonly sessions = this._sessions.asReadonly();

  constructor() {
    effect(() => this.storage.write(HISTORY_KEY, this._sessions()));
  }

  add(session: ReactionSession): void {
    this._sessions.update((sessions) => [...sessions, session].slice(-MAX_SESSIONS));
  }
}
