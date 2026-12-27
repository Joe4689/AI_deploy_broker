import { updateDb, getDb } from '../mocks/db';
import { aiOff, getViewRole, read, write } from '../mocks/flags';
import { readyTagIntents, thesisPoints, user } from '../mocks/seed';
import { READY_TAGS, type IntentCode, type NewNoteTag, type NoteTag, type NoteTags, type TagMatch, type TagReview } from '../types';
import { copy, NotFoundError } from './shared';

/** The team already has a tag with this name. */
export class TagExistsError extends Error {
  constructor() {
    super('The team already has this tag');
    this.name = 'TagExistsError';
  }
}

const LIMIT = 20;

const pointsOf = (intent: IntentCode | null): number => Math.max(-LIMIT, Math.min(LIMIT, (intent && thesisPoints.intents[intent]) ?? 0));

// Stands in for the model of the real service
const MEANINGS: [RegExp, IntentCode][] = [
  [/bonus|later|wait|after|postpone|مستني|بعد|أجل/i, 'timeline_postponement'],
  [/visit|see the unit|يعاين|معاينة/i, 'viewing_request'],
  [/wife|husband|father|family|مرات|جوز|أهل/i, 'decision_maker_blocker'],
];

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const noteTags = {
  list: (): Promise<NoteTags> =>
    read(() => ({
      ready: READY_TAGS.map((code) => ({ code, intent: readyTagIntents[code], points: pointsOf(readyTagIntents[code]) })),
      custom: copy(getDb().noteTags.filter((tag) => tag.status !== 'removed')),
      canManage: getViewRole() === 'team_leader',
      canCreate: true,
      limit: LIMIT,
    })),

  /** What a new tag would count as, and the tags that already say it. */
  match: (tag: Pick<NewNoteTag, 'name' | 'description'>): Promise<TagMatch> =>
    write(() => {
      const text = `${tag.name} ${tag.description}`;
      const intent = aiOff() ? null : (MEANINGS.find(([words]) => words.test(text))?.[1] ?? null);
      return {
        intent,
        sure: intent !== null,
        available: !aiOff(),
        similar: copy(getDb().noteTags.filter((known) => known.status !== 'removed' && sameName(known.name, tag.name))),
        similarReady: READY_TAGS.find((code) => readyTagIntents[code] === intent) ?? null,
      };
    }),

  /** Own points wait for the team leader, unless the team leader adds them. */
  create: (input: NewNoteTag): Promise<NoteTag> =>
    write(() =>
      updateDb((db) => {
        if (db.noteTags.some((tag) => tag.status !== 'removed' && sameName(tag.name, input.name))) throw new TagExistsError();
        const waits = input.points !== undefined && getViewRole() !== 'team_leader';
        const tag: NoteTag = {
          id: `tag-${Date.now().toString(36)}`,
          name: input.name.trim(),
          description: input.description.trim(),
          intent: input.intent ?? null,
          points: waits ? 0 : (input.points ?? pointsOf(input.intent ?? null)),
          ownPoints: input.points ?? null,
          reason: input.reason ?? null,
          closestIntent: input.suggestedIntent ?? null,
          closestPoints: input.suggestedIntent ? pointsOf(input.suggestedIntent) : null,
          status: waits ? 'waiting' : 'active',
          createdBy: user.name,
        };
        db.noteTags.push(tag);
        return copy(tag);
      }),
    ),

  /** The team leader approves, changes or rejects a tag. It applies to every lead that has it. */
  review: (id: string, { status, intent, points }: TagReview): Promise<NoteTag> =>
    write(() =>
      updateDb((db) => {
        const tag = db.noteTags.find((known) => known.id === id);
        if (!tag) throw new NotFoundError(`Tag ${id}`);
        tag.status = status;
        if (intent !== undefined) Object.assign(tag, { intent, ownPoints: null });
        if (points !== undefined) Object.assign(tag, { intent: null, ownPoints: points });
        tag.points = status === 'active' ? (tag.ownPoints ?? pointsOf(tag.intent)) : 0;
        setStatusOnNotes(db.leads, tag);
        return copy(tag);
      }),
    ),

  /** Nobody can pick it any more, and its notes stay with 0 points. */
  remove: (id: string): Promise<void> =>
    write(() =>
      updateDb((db) => {
        const tag = db.noteTags.find((known) => known.id === id);
        if (!tag) throw new NotFoundError(`Tag ${id}`);
        tag.status = 'removed';
        setStatusOnNotes(db.leads, tag);
      }),
    ),
};

function setStatusOnNotes(leads: ReturnType<typeof getDb>['leads'], { id, status }: NoteTag): void {
  for (const note of leads.flatMap((lead) => lead.notes)) {
    if (note.tag?.id === id) note.tag.status = status;
  }
}
