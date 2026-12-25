import type { CurrentUser, UserSettings, WhatsAppStatus } from '../../types';
import { readPreferences, writePreferences, type PreferencesPatch } from './preferences';
import { session } from './session';

const GUEST_USER: CurrentUser = {
  id: '',
  name: { en: 'User', ar: 'مستخدم' },
  gender: 'male',
  role: 'broker',
  title: { en: 'Broker', ar: 'بروكر' },
  team: { en: 'Team', ar: 'الفريق' },
};

export const settings = {
  get: async (): Promise<UserSettings> => Promise.resolve(readPreferences()),
  getSync: (): UserSettings => readPreferences(),
  update: async (patch: PreferencesPatch): Promise<UserSettings> => Promise.resolve(writePreferences(patch)),
  updateSync: (patch: PreferencesPatch): UserSettings => writePreferences(patch),
  whatsapp: async (): Promise<WhatsAppStatus> => Promise.resolve({ connected: false, phone: '', templates: [] }),
  me: async (): Promise<CurrentUser> => session.loadMe(),
  meSync: (): CurrentUser => session.getUser() ?? GUEST_USER,
};
