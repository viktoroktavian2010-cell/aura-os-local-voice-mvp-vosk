import { repositories } from './repositories';
import { eventBus } from '../events/eventBus';
import type { AppSettings, Budget, BreathingSession, FinanceCategory, FinanceTransaction, Goal, HealthLog, HouseholdArea, HouseholdTask, SavingsAccount, ShoppingItem, VoiceHistory } from './types';
import { newId } from '../../shared/utils/format';
import { localDayKey } from './schema';
const stamp = () => new Date().toISOString();
const requireName = (value: string, label: string) => { const name = value.trim(); if (!name) throw new Error(`${label}: обязательное поле.`); return name; };
const requireMinor = (value: number) => { if (!Number.isSafeInteger(value) || value <= 0) throw new Error('Сумма должна быть положительным целым числом минимальных единиц валюты.'); return value; };
export const auraUseCases = {
  loadOverview: () => repositories.dashboard.snapshot(),
  loadAnalytics: (days = 30) => repositories.analytics.comparePeriods(days),
  listHealth: () => repositories.healthLogs.list(),
  saveHealthLog: async (input: { id?: string; type: HealthLog['type']; date: string; value: number; unit: string; note?: string; meta?: Record<string, unknown> }) => {
    if (!Number.isFinite(input.value) || input.value <= 0) throw new Error('Значение должно быть больше нуля.');
    if ((input.type === 'mood' || input.type === 'energy') && (input.value < 1 || input.value > 10)) throw new Error('Оценка самочувствия и энергии — от 1 до 10.');
    if (input.type === 'sleep' && input.value > 24) throw new Error('Длительность сна не может превышать 24 часа.');
    if (input.type === 'sleep' && input.meta?.quality !== undefined && (!Number.isInteger(input.meta.quality) || Number(input.meta.quality) < 1 || Number(input.meta.quality) > 5)) throw new Error('Оценка сна должна быть от 1 до 5.');
    const date = new Date(input.date); if (!Number.isFinite(date.getTime())) throw new Error('Укажите корректную дату.');
    const timestamp = stamp();
    const previous = input.id ? (await repositories.healthLogs.list()).find(row => row.id === input.id) : undefined;
    const log: HealthLog = { id: input.id ?? newId(), type: input.type, date: date.toISOString(), value: input.value, unit: requireName(input.unit, 'Единица измерения'), note: input.note?.trim(), meta: input.meta, createdAt: previous?.createdAt ?? timestamp, updatedAt: timestamp };
    if (input.id) await repositories.healthLogs.update(log); else await repositories.healthLogs.add(log);
    return log;
  },
  addWater: async (amountMl = 250, date = stamp()) => {
    if (!Number.isFinite(amountMl) || amountMl <= 0) throw new Error('Объём воды должен быть больше нуля.');
    return auraUseCases.saveHealthLog({ type: 'water', date, value: amountMl, unit: 'ml', meta: { localDay: localDayKey(date) } });
  },
  updateHealthLog: async (log: HealthLog) => { if (!Number.isFinite(log.value) || log.value <= 0) throw new Error('Значение должно быть больше нуля.'); const updated = { ...log, updatedAt: stamp() }; await repositories.healthLogs.update(updated); return updated; },
  deleteHealthLog: (id: string) => repositories.healthLogs.remove(id),
  listBreathingSessions: () => repositories.breathingSessions.list(),
  completeBreathingSession: async (technique: string, durationSec: number, cyclesCompleted: number) => {
    if (!Number.isInteger(durationSec) || durationSec < 1 || !Number.isInteger(cyclesCompleted) || cyclesCompleted < 1) throw new Error('Параметры дыхательной сессии некорректны.');
    const session: BreathingSession = { id: newId(), technique: requireName(technique, 'Техника'), durationSec, cyclesCompleted, completedAt: stamp() };
    return repositories.breathingSessions.add(session);
  },
  listTransactions: () => repositories.financeTransactions.list(),
  createTransaction: async (input: { kind: FinanceTransaction['kind']; amountMinor: number; currency: string; title: string; categoryId?: string | null; date?: string; note?: string }) => {
    const amountMinor = requireMinor(input.amountMinor); const currency = requireName(input.currency.toUpperCase(), 'Валюта'); if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Код валюты должен состоять из 3 букв.');
    const transaction: FinanceTransaction = { id: newId(), kind: input.kind, amountMinor, currency, title: requireName(input.title, 'Название'), categoryId: input.categoryId || null, date: input.date ? new Date(input.date).toISOString() : stamp(), note: input.note?.trim(), createdAt: stamp(), updatedAt: stamp() };
    return repositories.financeTransactions.add(transaction);
  },
  updateTransaction: async (row: FinanceTransaction) => { requireMinor(row.amountMinor); const updated = { ...row, currency: row.currency.toUpperCase(), title: requireName(row.title, 'Название'), updatedAt: stamp() }; if (!/^[A-Z]{3}$/.test(updated.currency)) throw new Error('Некорректная валюта.'); return repositories.financeTransactions.update(updated); },
  deleteTransaction: (id: string) => repositories.financeTransactions.remove(id),
  addExpense: async (title: string, amountMajor: number, currency = 'USD') => { if (!Number.isFinite(amountMajor) || amountMajor <= 0) throw new Error('Сумма должна быть больше нуля.'); return auraUseCases.createTransaction({ kind: 'expense', amountMinor: Math.round(amountMajor * 100), currency, title }); },
  listCategories: () => repositories.financeCategories.list(),
  saveCategory: async (input: { id?: string; name: string; kind: FinanceCategory['kind']; icon?: string }) => { const category: FinanceCategory = { id: input.id ?? newId(), name: requireName(input.name, 'Категория'), kind: input.kind, icon: input.icon ?? '•', isCustom: true, createdAt: stamp() }; return input.id ? repositories.financeCategories.update(category) : repositories.financeCategories.add(category); },
  deleteCategory: (id: string) => repositories.financeCategories.remove(id),
  listBudgets: () => repositories.budgets.list(),
  saveBudget: async (input: { id?: string; categoryId: string; limitMinor: number; currency: string; period?: Budget['period']; startDate: string; endDate?: string | null }) => {
    requireMinor(input.limitMinor); if (!input.categoryId) throw new Error('Выберите категорию.'); const budget: Budget = { id: input.id ?? newId(), categoryId: input.categoryId, limitMinor: input.limitMinor, currency: input.currency.toUpperCase(), period: input.period ?? 'monthly', startDate: new Date(input.startDate).toISOString(), endDate: input.endDate ? new Date(input.endDate).toISOString() : null, updatedAt: stamp() };
    return input.id ? repositories.budgets.update(budget) : repositories.budgets.add(budget);
  },
  deleteBudget: (id: string) => repositories.budgets.remove(id),
  listSavings: () => repositories.savingsAccounts.list(),
  createSavingsAccount: async (name: string, targetMinor: number, currency: string, isReserve = false) => { if (!Number.isSafeInteger(targetMinor) || targetMinor < 0) throw new Error('Цель должна быть положительным целым количеством минимальных единиц.'); const account: SavingsAccount = { id: newId(), name: requireName(name, 'Название счёта'), isReserve, targetMinor, currentMinor: 0, currency: currency.toUpperCase(), history: [], updatedAt: stamp() }; return repositories.savingsAccounts.add(account); },
  updateSavingsAccount: async (id: string, patch: { name: string; targetMinor: number }) => { if (!Number.isSafeInteger(patch.targetMinor) || patch.targetMinor < 0) throw new Error('Цель должна быть неотрицательным целым числом в единицах хранения.'); const current=(await repositories.savingsAccounts.list()).find(account=>account.id===id); if(!current)throw new Error('Счёт накоплений не найден.'); return repositories.savingsAccounts.update({...current,name:requireName(patch.name,'Название'),targetMinor:patch.targetMinor,updatedAt:stamp()}); },
  moveSavings: async (id: string, kind: 'deposit' | 'withdrawal', amountMinor: number, note = '') => repositories.savingsAccounts.move(id, kind, requireMinor(amountMinor), note.trim()),
  deleteSavingsAccount: (id: string) => repositories.savingsAccounts.remove(id),
  listShoppingLists: () => repositories.shoppingLists.list(),
  createShoppingList: async (title: string) => repositories.shoppingLists.createNext(requireName(title, 'Название списка')),
  listShoppingItems: (listId?: string) => repositories.shoppingItems.list().then(rows => listId ? rows.filter(row => row.listId === listId) : rows),
  addShoppingItem: async (name: string, quantity = 1, unit = 'шт.', estimatedPriceMinor: number | null = null, currency = 'USD') => { const cleanName = requireName(name, 'Название товара'); if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Количество должно быть больше нуля.'); if (estimatedPriceMinor !== null) requireMinor(estimatedPriceMinor); const item: Omit<ShoppingItem, 'id' | 'listId' | 'checked' | 'order' | 'createdAt'> = { name: cleanName, quantity, unit: requireName(unit, 'Единица'), category: '', estimatedPriceMinor, currency: currency.toUpperCase() }; return repositories.shoppingItems.addToCurrentList(item); },
  updateShoppingItem: async (item: ShoppingItem) => { if (!Number.isFinite(item.quantity) || item.quantity <= 0) throw new Error('Количество должно быть больше нуля.'); if (item.estimatedPriceMinor !== null) requireMinor(item.estimatedPriceMinor); return repositories.shoppingItems.update({ ...item, name: requireName(item.name, 'Название товара'), unit: requireName(item.unit, 'Единица'), currency: item.currency.toUpperCase() }); },
  deleteShoppingItem: (id: string) => repositories.shoppingItems.remove(id),
  toggleShoppingItem: (id: string) => repositories.shoppingItems.toggle(id),
  recordShoppingPurchase: async (item: ShoppingItem) => {
    if (!item.checked) throw new Error('Сначала отметьте товар как купленный.');
    if (item.purchaseTransactionId) throw new Error('Для этого товара уже создана финансовая операция.');
    if (!item.estimatedPriceMinor || !Number.isSafeInteger(item.estimatedPriceMinor)) throw new Error('Для финансовой записи нужна положительная ориентировочная цена.');
    const transaction = await auraUseCases.createTransaction({ kind: 'expense', amountMinor: Math.round(item.estimatedPriceMinor * item.quantity), currency: item.currency, title: `Покупка: ${item.name}` });
    await repositories.shoppingItems.update({ ...item, purchaseTransactionId: transaction.id });
    return transaction;
  },
  listHouseholdTasks: () => repositories.householdTasks.list(),
  addHouseholdTask: async (title: string, area: HouseholdArea = 'other') => {
    const timestamp = stamp();
    const task: HouseholdTask = { id: newId(), title: requireName(title, 'Домашнее дело'), area, done: false, createdAt: timestamp, updatedAt: timestamp };
    return repositories.householdTasks.add(task);
  },
  toggleHouseholdTask: async (id: string) => {
    const task = (await repositories.householdTasks.list()).find(row => row.id === id);
    if (!task) throw new Error('Домашнее дело не найдено.');
    return repositories.householdTasks.update({ ...task, done: !task.done, updatedAt: stamp() });
  },
  setHouseholdTaskDone: async (id: string, done: boolean) => {
    const task = (await repositories.householdTasks.list()).find(row => row.id === id);
    if (!task) throw new Error('Дело не найдено.');
    return repositories.householdTasks.update({ ...task, done, updatedAt: stamp() });
  },
  deleteHouseholdTask: (id: string) => repositories.householdTasks.remove(id),
  listGoals: () => repositories.goals.list(),
  addGoal: async (title: string) => { const cleanTitle = requireName(title, 'Название цели'); const timestamp = stamp(); const goal: Goal = { id: newId(), title: cleanTitle, description: '', category: '', status: 'planned', priority: 'medium', startDate: null, targetDate: null, linkedSavingId: null, steps: [], createdAt: timestamp, updatedAt: timestamp }; return repositories.goals.add(goal); },
  saveGoal: async (goal: Goal) => repositories.goals.update({ ...goal, title: requireName(goal.title, 'Название цели'), steps: [...goal.steps].sort((a, b) => a.order - b.order), updatedAt: stamp() }),
  deleteGoal: (id: string) => repositories.goals.remove(id),
  addGoalStep: async (goalId: string, title: string) => { const goal = (await repositories.goals.list()).find(row => row.id === goalId); if (!goal) throw new Error('Цель не найдена.'); const step = { id: newId(), title: requireName(title, 'Шаг'), completed: false, order: goal.steps.length }; return auraUseCases.saveGoal({ ...goal, steps: [...goal.steps, step] }); },
  toggleGoalStep: async (goalId: string, stepId: string) => { const goal = (await repositories.goals.list()).find(row => row.id === goalId); if (!goal) throw new Error('Цель не найдена.'); const timestamp = stamp(); const steps = goal.steps.map(step => step.id === stepId ? { ...step, completed: !step.completed, completedAt: !step.completed ? timestamp : undefined } : step); const saved = await auraUseCases.saveGoal({ ...goal, steps }); eventBus.emit('GOAL_STEP_TOGGLED', { goal: saved, stepId }); return saved; },
  moveGoalStep: async (goalId: string, stepId: string, direction: -1 | 1) => { const goal = (await repositories.goals.list()).find(row => row.id === goalId); if (!goal) throw new Error('Цель не найдена.'); const steps = [...goal.steps].sort((a,b) => a.order-b.order); const index = steps.findIndex(s => s.id === stepId); const next = index + direction; if (index < 0 || next < 0 || next >= steps.length) return goal; [steps[index], steps[next]] = [steps[next], steps[index]]; return auraUseCases.saveGoal({ ...goal, steps: steps.map((step, order) => ({ ...step, order })) }); },
  listVoiceHistory: () => repositories.voiceHistory.list(),
  saveVoiceEntry: async (rawText: string, source: VoiceHistory['source'], result?: { status: VoiceHistory['status']; replyText: string; parsedIntent?: Record<string, unknown> | null }) => {
    const text = requireName(rawText, 'Команда');
    const entry: VoiceHistory = { id: newId(), source, rawText: text, parsedIntent: result?.parsedIntent ?? null, status: result?.status ?? 'received', replyText: result?.replyText ?? 'Команда сохранена в истории.', createdAt: stamp() };
    return repositories.voiceHistory.add(entry);
  },
  updateVoiceEntry: async (entry: VoiceHistory) => repositories.voiceHistory.update({ ...entry }),
  getSettings: () => repositories.appSettings.get(),
  updateSettings: (patch: Partial<Omit<AppSettings, 'id'>>) => repositories.appSettings.update(patch)
};
