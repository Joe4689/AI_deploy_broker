import { getDb, updateDb } from '../mocks/db';
import { read, write } from '../mocks/flags';
import { templates, user, whatsapp } from '../mocks/seed';
import type { CurrentUser, UserSettings, WhatsAppStatus } from '../types';
import { copy } from './shared';

type SettingsPatch = Partial<Omit<UserSettings, 'notifications' | 'numerals' | 'priceStyle'>> & {
  notifications?: Partial<UserSettings['notifications']>;
  numerals?: Partial<UserSettings['numerals']>;
  priceStyle?: Partial<UserSettings['priceStyle']>;
};

/** Settings are local-first: `getSync` lets the app start in the right language and theme. */
export const settings = {
  get: (): Promise<UserSettings> => write(() => copy(getDb().settings)),
  getSync: (): UserSettings => copy(getDb().settings),
  update: (patch: SettingsPatch): Promise<UserSettings> =>
    write(() =>
      updateDb((db) => {
        db.settings = {
          ...db.settings,
          ...patch,
          notifications: { ...db.settings.notifications, ...patch.notifications },
          numerals: { ...db.settings.numerals, ...patch.numerals },
          priceStyle: { ...db.settings.priceStyle, ...patch.priceStyle },
        };
        return copy(db.settings);
      }),
    ),
  updateSync: (patch: SettingsPatch): UserSettings =>
    updateDb((db) => {
      db.settings = {
        ...db.settings,
        ...patch,
        notifications: { ...db.settings.notifications, ...patch.notifications },
        numerals: { ...db.settings.numerals, ...patch.numerals },
        priceStyle: { ...db.settings.priceStyle, ...patch.priceStyle },
      };
      return copy(db.settings);
    }),
  whatsapp: (): Promise<WhatsAppStatus> => read(() => ({ ...whatsapp, templates: copy(templates) })),
  me: (): Promise<CurrentUser> => write(() => copy(user)),
  meSync: (): CurrentUser => copy(user),
};
