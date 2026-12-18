import { db } from './db';
import type {
  AppSettings, BreathingSession, Budget, FinanceCategory, FinanceTransaction,
  Goal, HealthLog, HouseholdTask, SavingsAccount, ShoppingItem, ShoppingList, VoiceHistory
} from './types';
import { eventBus } from '../events/eventBus';
import { newId } from '../../shared/utils/format';
import { addLocalDays, localDateFromDayKey, localDayKey, localDayKeyFor } from './schema';

const now = () => new Date().toISOString();
const defaultSettings: AppSettings = {
  id: 'default', locale: 'ru', dateFormat: 'dd.MM.yyyy', timeFormat: '24h',
  waterGoalMl: 2000, profileWeightKg: 70, medicalContraindications: '', voiceEnabled: true, voiceRate: 1, pinHash: null, pinSalt: null,
  autoLockMinutes: 0, lastBackupAt: null, userName: null, greetingAudioSource: null, updatedAt: now()
};

export const repositories = {
  dashboard: {
    async snapshot() {
      const [healthLogs, financeRows, goals, breathingSessions, shoppingItems] = await Promise.all([
        db.healthLogs.toArray(), db.financeTransactions.toArray(), db.goals.count(),
        db.breathingSessions.count(), db.shoppingItems.count()
      ]);
      const today = localDayKey();
      const waterTodayMl = healthLogs.filter(log => log.type === 'water' && localDayKeyFor(log.date, log.meta?.localDay) === today).reduce((total, log) => total + log.value, 0);
      const currencies = new Map<string, { currency: string; incomeMinor: number; expenseMinor: number }>();
      const monthPrefix = today.slice(0, 7);
      for (const row of financeRows.filter(item => localDayKey(item.date).slice(0, 7) === monthPrefix)) {
        const entry = currencies.get(row.currency) ?? { currency: row.currency, incomeMinor: 0, expenseMinor: 0 };
        if (row.kind === 'income') entry.incomeMinor += row.amountMinor; else entry.expenseMinor += row.amountMinor;
        currencies.set(row.currency, entry);
      }
      return { healthLogs: healthLogs.length, financeTransactions: financeRows.length, goals, breathingSessions, shoppingItems, waterTodayMl, financeByCurrency: [...currencies.values()] };
    }
  },
  analytics: {
    async comparePeriods(days = 30) {
      const periodDays = Number.isFinite(days) ? Math.max(1, Math.trunc(days)) : 30;
      const [health, finance, goals, tasks, reminders, meals, breathing, dayStates] = await Promise.all([
        db.healthLogs.toArray(), db.financeTransactions.toArray(), db.goals.toArray(), db.dailyTasks.toArray(),
        db.reminders.toArray(), db.mealPlans.toArray(), db.breathingSessions.toArray(), db.dayCenterStates.toArray()
      ]);
      const today = localDayKey();
      const currentStartDay = addLocalDays(today, 1 - periodDays);
      const previousStartDay = addLocalDays(currentStartDay, -periodDays);
      const tomorrow = addLocalDays(today, 1);
      const currentStart = localDateFromDayKey(currentStartDay);
      const previousStart = localDateFromDayKey(previousStartDay);
      const now = new Date();
      const inDayRange = (day: string, start: string, exclusiveEnd: string) => day >= start && day < exclusiveEnd;
      const daysFrom = (start: string) => Array.from({ length: periodDays }, (_, index) => addLocalDays(start, index));
      const healthDay = (row: HealthLog) => localDayKeyFor(row.date, row.meta?.localDay);
      const summarizeHealth = (start: string, exclusiveEnd: string) => {
        const rows = health.filter(row => inDayRange(healthDay(row), start, exclusiveEnd));
        const average = (type: HealthLog['type']) => { const items = rows.filter(row => row.type === type); return items.length ? items.reduce((sum, row) => sum + row.value, 0) / items.length : null; };
        return { count: rows.length, moodAverage: average('mood'), energyAverage: average('energy'), daily: daysFrom(start).map(day => ({ date: day, count: rows.filter(row => healthDay(row) === day).length })) };
      };
      const summarizeFinance = (start: string, exclusiveEnd: string) => {
        const rows = finance.filter(row => inDayRange(localDayKey(row.date), start, exclusiveEnd)); const map = new Map<string,{currency:string;incomeMinor:number;expenseMinor:number;count:number}>();
        rows.forEach(row => { const entry = map.get(row.currency) ?? { currency:row.currency, incomeMinor:0, expenseMinor:0, count:0 }; if(row.kind==='income') entry.incomeMinor+=row.amountMinor; else entry.expenseMinor+=row.amountMinor; entry.count++; map.set(row.currency,entry); });
        return [...map.values()];
      };
      const summarizeGoals = (start: string, exclusiveEnd: string) => {
        const created = goals.filter(goal => inDayRange(localDayKey(goal.createdAt),start,exclusiveEnd));
        const completed = goals.filter(goal => goal.status==='completed' && inDayRange(localDayKey(goal.updatedAt),start,exclusiveEnd));
        const stepTotal = created.reduce((sum, goal) => sum + goal.steps.length, 0);
        const done = created.reduce((sum, goal) => sum + goal.steps.filter(step=>step.completed).length, 0);
        return { created:created.length, completed:completed.length, stepProgress:stepTotal?Math.round(done/stepTotal*100):0 };
      };
      const summarizeDayActivity = (period: string[]) => period.map(day => {
        const inDay = (value?: string | null) => Boolean(value && localDayKey(value) === day);
        const doneTasks = tasks.filter(task => task.status === 'done' && inDay(task.completedAt)).length;
        const goalSteps = goals.reduce((sum, goal) => sum + goal.steps.filter(step => inDay(step.completedAt)).length, 0);
        const doneReminders = reminders.filter(reminder => reminder.status === 'done' && inDay(reminder.completedAt)).length;
        const eatenMeals = meals.filter(meal => inDay(meal.completedAt)).length;
        const waterMl = health.filter(log => log.type === 'water' && localDayKeyFor(log.date, log.meta?.localDay) === day).reduce((sum, log) => sum + log.value, 0);
        const breathingCount = breathing.filter(session => inDay(session.completedAt)).length;
        const movementCount = dayStates.some(state => state.day === day && state.morningMovementCompleted) ? 1 : 0;
        return { date: day, tasks: doneTasks, goalSteps, reminders: doneReminders, meals: eatenMeals, waterMl, practices: breathingCount + movementCount };
      });
      const currentDays = daysFrom(currentStartDay);
      const previousDays = daysFrom(previousStartDay);
      return {
        current:{from:currentStart.toISOString(),to:now.toISOString(),health:summarizeHealth(currentStartDay,tomorrow),finance:summarizeFinance(currentStartDay,tomorrow),goals:summarizeGoals(currentStartDay,tomorrow),dayActivity:summarizeDayActivity(currentDays)},
        previous:{from:previousStart.toISOString(),to:currentStart.toISOString(),health:summarizeHealth(previousStartDay,currentStartDay),finance:summarizeFinance(previousStartDay,currentStartDay),goals:summarizeGoals(previousStartDay,currentStartDay),dayActivity:summarizeDayActivity(previousDays)}
      };
    }
  },
  healthLogs: {
    list: () => db.healthLogs.orderBy('date').reverse().toArray(),
    add: async (log: HealthLog) => {
      await db.healthLogs.add(log);
      eventBus.emit('HEALTH_LOG_CREATED', { log });
      if (log.type === 'water') eventBus.emit('WATER_ADDED', { log });
      if (log.type === 'sleep') eventBus.emit('SLEEP_LOGGED', { log });
      return log;
    },
    update: async (log: HealthLog) => { await db.healthLogs.put(log); eventBus.emit('HEALTH_LOG_UPDATED', { log }); if(log.type==='water')eventBus.emit('WATER_ADDED',{log}); if(log.type==='sleep')eventBus.emit('SLEEP_LOGGED',{log}); return log; },
    remove: async (id: string) => { await db.healthLogs.delete(id); eventBus.emit('HEALTH_LOG_DELETED', { id }); }
  },
  breathingSessions: {
    list: () => db.breathingSessions.orderBy('completedAt').reverse().toArray(),
    add: async (session: BreathingSession) => { await db.breathingSessions.add(session); eventBus.emit('BREATHING_COMPLETED', { session }); return session; }
  },
  financeTransactions: {
    list: () => db.financeTransactions.orderBy('date').reverse().toArray(),
    add: async (transaction: FinanceTransaction) => { await db.financeTransactions.add(transaction); eventBus.emit('TRANSACTION_CREATED', { transaction }); await repositories.budgets.checkWarnings(transaction); return transaction; },
    update: async (transaction: FinanceTransaction) => { await db.financeTransactions.put(transaction); eventBus.emit('TRANSACTION_UPDATED', { transaction }); await repositories.budgets.checkWarnings(transaction); return transaction; },
    remove: async (id: string) => { await db.financeTransactions.delete(id); eventBus.emit('TRANSACTION_DELETED', { id }); }
  },
  financeCategories: {
    list: () => db.financeCategories.orderBy('name').toArray(),
    add: async (category: FinanceCategory) => { await db.financeCategories.add(category); eventBus.emit('FINANCE_CATEGORY_CHANGED', { category }); return category; },
    update: async (category: FinanceCategory) => { await db.financeCategories.put(category); eventBus.emit('FINANCE_CATEGORY_CHANGED', { category }); return category; },
    remove: async (id: string) => { await db.transaction('rw', db.financeCategories, db.financeTransactions, async () => { await db.financeCategories.delete(id); const affected = await db.financeTransactions.where('categoryId').equals(id).toArray(); await Promise.all(affected.map(row => db.financeTransactions.put({ ...row, categoryId: null }))); }); eventBus.emit('FINANCE_CATEGORY_CHANGED', { category: {id, name:'', kind:'expense', icon:'', isCustom:true, createdAt:now()} }); }
  },
  budgets: {
    list: () => db.budgets.toArray(),
    add: async (budget: Budget) => { await db.budgets.add(budget); eventBus.emit('BUDGET_CHANGED', { budget }); return budget; },
    update: async (budget: Budget) => { await db.budgets.put(budget); eventBus.emit('BUDGET_CHANGED', { budget }); return budget; },
    remove: async (id: string) => { await db.budgets.delete(id); eventBus.emit('BUDGET_DELETED', { id }); },
    async checkWarnings(transaction: FinanceTransaction) {
      if (transaction.kind !== 'expense' || !transaction.categoryId) return;
      const budgets = await db.budgets.where('categoryId').equals(transaction.categoryId).toArray();
      const matching = budgets.filter(budget => budget.currency === transaction.currency && transaction.date >= budget.startDate && (!budget.endDate || transaction.date <= budget.endDate));
      const txs = await db.financeTransactions.where('categoryId').equals(transaction.categoryId).toArray();
      for (const budget of matching) {
        const spent = txs.filter(tx => tx.kind === 'expense' && tx.currency === budget.currency && tx.date >= budget.startDate && (!budget.endDate || tx.date <= budget.endDate)).reduce((sum, tx) => sum + tx.amountMinor, 0);
        if (spent > budget.limitMinor) eventBus.emit('BUDGET_WARNING', { categoryId: budget.categoryId, amountMinor: spent, limitMinor: budget.limitMinor, currency: budget.currency });
      }
    }
  },
  savingsAccounts: {
    list: () => db.savingsAccounts.toArray(),
    add: async (account: SavingsAccount) => { await db.savingsAccounts.add(account); eventBus.emit('SAVINGS_UPDATED', { account }); return account; },
    update: async (account: SavingsAccount) => { await db.savingsAccounts.put(account); eventBus.emit('SAVINGS_UPDATED', { account }); return account; },
    remove: async (id: string) => { await db.savingsAccounts.delete(id); eventBus.emit('SAVINGS_DELETED', { id }); },
    async move(id: string, kind: 'deposit' | 'withdrawal', amountMinor: number, note = '') {
      let saved!: SavingsAccount;
      await db.transaction('rw', db.savingsAccounts, async () => {
        const account = await db.savingsAccounts.get(id);
        if (!account) throw new Error('Счёт накоплений не найден.');
        const next = account.currentMinor + (kind === 'deposit' ? amountMinor : -amountMinor);
        if (next < 0) throw new Error('Недостаточно средств на счёте.');
        saved = { ...account, currentMinor: next, history: [...account.history, { id: newId(), kind, amountMinor, date: now(), note }], updatedAt: now() };
        await db.savingsAccounts.put(saved);
      });
      eventBus.emit('SAVINGS_UPDATED', { account: saved }); return saved;
    }
  },
  shoppingLists: {
    list: () => db.shoppingLists.orderBy('updatedAt').reverse().toArray(),
    async createNext(title: string) {
      let created!: ShoppingList;
      let carried: ShoppingItem[] = [];
      await db.transaction('rw', db.shoppingLists, db.shoppingItems, async () => {
        const active = await db.shoppingLists.where('archived').equals(0).toArray();
        const previous = active.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
        const timestamp = now();
        if (previous) {
          const oldItems = await db.shoppingItems.where('listId').equals(previous.id).toArray();
          carried = oldItems.filter(item => !item.checked).map((item, order) => ({ ...item, id: newId(), listId: '', checked: false, order, createdAt: timestamp, purchaseTransactionId: undefined }));
          await db.shoppingLists.update(previous.id, { archived: true, updatedAt: timestamp });
        }
        created = { id: newId(), title, createdAt: timestamp, updatedAt: timestamp, archived: false };
        await db.shoppingLists.add(created);
        for (const item of carried) await db.shoppingItems.add({ ...item, listId: created.id });
      });
      eventBus.emit('SHOPPING_LIST_CHANGED', { list: created });
      carried.forEach(item => eventBus.emit('SHOPPING_ITEM_ADDED', { item: { ...item, listId: created.id } }));
      return created;
    }
  },
  shoppingItems: {
    list: () => db.shoppingItems.orderBy('order').toArray(),
    addToCurrentList: async (input: Omit<ShoppingItem, 'id' | 'listId' | 'checked' | 'order' | 'createdAt'>) => {
      let created!: ShoppingItem;
      await db.transaction('rw', db.shoppingLists, db.shoppingItems, async () => {
        let list = await db.shoppingLists.where('archived').equals(0).first(); const timestamp = now();
        if (!list) { list = { id: newId(), title: 'Покупки', createdAt: timestamp, updatedAt: timestamp, archived: false }; await db.shoppingLists.add(list); }
        const order = await db.shoppingItems.where('listId').equals(list.id).count();
        created = { ...input, id: newId(), listId: list.id, checked: false, order, createdAt: timestamp };
        await db.shoppingItems.add(created); await db.shoppingLists.update(list.id, { updatedAt: timestamp });
      });
      eventBus.emit('SHOPPING_ITEM_ADDED', { item: created }); return created;
    },
    update: async (item: ShoppingItem) => { const updated = { ...item }; await db.shoppingItems.put(updated); eventBus.emit('SHOPPING_ITEM_UPDATED', { item: updated }); return updated; },
    remove: async (id: string) => { await db.shoppingItems.delete(id); eventBus.emit('SHOPPING_ITEM_DELETED', { id }); },
    toggle: async (id: string) => { const item = await db.shoppingItems.get(id); if (!item) throw new Error('Пункт списка покупок не найден.'); const updated = { ...item, checked: !item.checked }; await db.shoppingItems.put(updated); eventBus.emit('SHOPPING_ITEM_TOGGLED', { item: updated }); return updated; }
  },
  householdTasks: {
    list: () => db.householdTasks.orderBy('createdAt').reverse().toArray(),
    add: async (task: HouseholdTask) => { await db.householdTasks.add(task); eventBus.emit('HOUSEHOLD_TASK_CHANGED', { task }); return task; },
    update: async (task: HouseholdTask) => { await db.householdTasks.put(task); eventBus.emit('HOUSEHOLD_TASK_CHANGED', { task }); return task; },
    remove: async (id: string) => { await db.householdTasks.delete(id); eventBus.emit('HOUSEHOLD_TASK_CHANGED', { task: null }); }
  },
  goals: {
    list: () => db.goals.orderBy('createdAt').reverse().toArray(),
    add: async (goal: Goal) => { await db.goals.add(goal); eventBus.emit('GOAL_CREATED', { goal }); return goal; },
    update: async (goal: Goal) => { await db.goals.put(goal); eventBus.emit('GOAL_UPDATED', { goal }); return goal; },
    remove: async (id: string) => { await db.goals.delete(id); eventBus.emit('GOAL_DELETED', { id }); }
  },
  voiceHistory: {
    list: () => db.voiceHistory.orderBy('createdAt').reverse().toArray(),
    add: async (entry: VoiceHistory) => { await db.voiceHistory.add(entry); eventBus.emit('VOICE_ENTRY_CREATED', { entry }); return entry; },
    update: async (entry: VoiceHistory) => { await db.voiceHistory.put(entry); eventBus.emit('VOICE_ENTRY_CREATED', { entry }); return entry; }
  },
  appSettings: {
    async get() { const current = await db.appSettings.get('default'); if (current) { const migrated = { ...defaultSettings, ...current, userName: current.userName ?? null, greetingAudioSource: current.greetingAudioSource ?? null }; if (current.userName === undefined || current.greetingAudioSource === undefined || current.profileWeightKg === undefined || current.medicalContraindications === undefined) await db.appSettings.put(migrated); return migrated; } const settings = { ...defaultSettings, updatedAt: now() }; await db.appSettings.add(settings); return settings; },
    async update(patch: Partial<Omit<AppSettings, 'id'>>) { const current = await repositories.appSettings.get(); const updated = { ...current, ...patch, id: 'default' as const, updatedAt: now() }; await db.appSettings.put(updated); eventBus.emit('SETTINGS_UPDATED', { settings: updated }); return updated; }
  }
};
