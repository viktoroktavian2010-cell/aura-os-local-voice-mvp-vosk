export const DATABASE_NAME = 'obsidian-gold-aura-os';
export const DATABASE_VERSION = 3;

/** Dexie schema notation: the primary key is the first field in each declaration. */
export const AURA_SCHEMA_V1 = {
  healthLogs: 'id, type, date, createdAt, updatedAt',
  breathingSessions: 'id, technique, completedAt',
  financeTransactions: 'id, kind, categoryId, date, currency, createdAt, updatedAt',
  financeCategories: 'id, name, kind, isCustom, createdAt',
  budgets: 'id, categoryId, period, startDate, endDate, updatedAt',
  savingsAccounts: 'id, isReserve, currency, updatedAt',
  shoppingLists: 'id, title, archived, createdAt, updatedAt',
  shoppingItems: 'id, listId, checked, category, order, createdAt',
  goals: 'id, status, priority, targetDate, linkedSavingId, createdAt, updatedAt',
  voiceHistory: 'id, source, status, createdAt',
  appSettings: 'id, locale, updatedAt'
} as const;

export const AURA_SCHEMA = {
  ...AURA_SCHEMA_V1,
  mealPlans: 'id, day, mealType, completedAt, updatedAt',
  pantryItems: 'id, name, updatedAt',
  dailyTasks: 'id, day, status, priority, goalId, updatedAt',
  reminders: 'id, dueAt, status, taskId, snoozedUntil, updatedAt',
  dayCenterStates: 'id, day, mode, updatedAt'
} as const;

export const AURA_SCHEMA_V3 = {
  ...AURA_SCHEMA,
  householdTasks: 'id, area, done, createdAt, updatedAt'
} as const;

export const isLocalDayKey = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export const localDayKey = (value: Date | string = new Date()): string => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const localDateFromDayKey = (day: string): Date => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return new Date(Number.NaN);
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return localDayKey(date) === day ? date : new Date(Number.NaN);
};

export const addLocalDays = (day: string, amount: number): string => {
  const date = localDateFromDayKey(day);
  if (!Number.isFinite(date.getTime()) || !Number.isFinite(amount)) return day;
  date.setDate(date.getDate() + Math.trunc(amount));
  return localDayKey(date);
};

export const localDayKeyFor = (value: Date | string, explicitDay?: unknown): string =>
  isLocalDayKey(explicitDay) ? explicitDay : localDayKey(value);
