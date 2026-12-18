import Dexie, { type Table } from 'dexie';
import { AURA_SCHEMA, AURA_SCHEMA_V1, AURA_SCHEMA_V3, DATABASE_NAME, localDayKey, localDayKeyFor } from './schema';
import type {
  AppSettings, BreathingSession, Budget, DailyTask, DayCenterState, FinanceCategory,
  FinanceTransaction, Goal, HealthLog, PantryItem, PlannedMeal, Reminder,
  HouseholdTask, SavingsAccount, ShoppingItem, ShoppingList, VoiceHistory
} from './types';

export class AuraDatabase extends Dexie {
  healthLogs!: Table<HealthLog, string>;
  breathingSessions!: Table<BreathingSession, string>;
  financeTransactions!: Table<FinanceTransaction, string>;
  financeCategories!: Table<FinanceCategory, string>;
  budgets!: Table<Budget, string>;
  savingsAccounts!: Table<SavingsAccount, string>;
  shoppingLists!: Table<ShoppingList, string>;
  shoppingItems!: Table<ShoppingItem, string>;
  goals!: Table<Goal, string>;
  voiceHistory!: Table<VoiceHistory, string>;
  appSettings!: Table<AppSettings, 'default'>;
  mealPlans!: Table<PlannedMeal, string>;
  pantryItems!: Table<PantryItem, string>;
  dailyTasks!: Table<DailyTask, string>;
  reminders!: Table<Reminder, string>;
  dayCenterStates!: Table<DayCenterState, string>;
  householdTasks!: Table<HouseholdTask, string>;

  constructor(name = DATABASE_NAME) {
    super(name);
    this.version(1).stores(AURA_SCHEMA_V1);
    this.version(2).stores(AURA_SCHEMA).upgrade(async transaction => {
      const day = localDayKey();
      const logs = await transaction.table('healthLogs').toArray() as HealthLog[];
      const sessions = await transaction.table('breathingSessions').toArray() as BreathingSession[];
      const todaysLogs = logs.filter(log => localDayKeyFor(log.date, log.meta?.localDay) === day);
      const latest = (type: HealthLog['type']) => todaysLogs.filter(log => log.type === type).sort((a, b) => b.date.localeCompare(a.date))[0];
      const waterMl = todaysLogs.filter(log => log.type === 'water').reduce((sum, log) => sum + log.value, 0);
      const moodLog = latest('mood');
      const energyLog = latest('energy');
      const scale5 = (log?: HealthLog) => log ? Math.max(1, Math.min(5, Math.round(log.meta?.dayCenterScale === 5 ? log.value : log.value / 2))) : null;
      const existingSession = sessions.some(session => localDayKey(session.completedAt) === day);
      await transaction.table('dayCenterStates').put({
        id: day, day, mode: 'morning', modeManual: false, waterMl,
        mood: scale5(moodLog), energy: scale5(energyLog),
        morningMovementCompleted: false, morningBreathingCompleted: existingSession, morningPracticeSkipped: false,
        voiceCooldowns: {}, updatedAt: new Date().toISOString()
      } satisfies DayCenterState);
    });
    this.version(3).stores(AURA_SCHEMA_V3);
  }
}

export const db = new AuraDatabase();
