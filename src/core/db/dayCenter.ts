import { db } from './db';
import { addLocalDays, localDateFromDayKey, localDayKey, localDayKeyFor } from './schema';
import type { DailyTask, DayCenterState, DayMode, HealthLog, MealIngredient, MealType, PantryItem, PlannedMeal, Reminder, ShoppingItem, TaskPriority } from './types';
import { newId } from '../../shared/utils/format';
import { eventBus } from '../events/eventBus';

const nowIso = () => new Date().toISOString();
const todayKey = () => localDayKey();
const norm = (value: string) => value.trim().toLocaleLowerCase('ru-RU').replace(/\s+/g, ' ');
const freshState = (day: string): DayCenterState => ({ id: day, day, mode: 'morning', modeManual: false, waterMl: 0, mood: null, energy: null, morningMovementCompleted: false, morningBreathingCompleted: false, morningPracticeSkipped: false, voiceCooldowns: {}, updatedAt: nowIso() });
export const shouldSuggestMorningPracticeRelief = (state: Pick<DayCenterState, 'morningMovementCompleted' | 'morningBreathingCompleted' | 'morningPracticeSkipped'>, hour = new Date().getHours()) =>
  hour >= 11 && !state.morningPracticeSkipped && (!state.morningMovementCompleted || !state.morningBreathingCompleted);
const automaticMode = (state: DayCenterState, date = new Date()): DayMode => {
  const hour = date.getHours();
  if (state.energy !== null && state.energy <= 2) return 'recovery';
  if (shouldSuggestMorningPracticeRelief(state, hour)) return 'recovery';
  if (hour < 11) return 'morning';
  if (hour < 16) return 'focus';
  if (hour < 20) return 'evening';
  return 'recovery';
};

async function ensureState(day = todayKey()): Promise<DayCenterState> {
  let state = await db.dayCenterStates.get(day);
  if (!state) {
    state = freshState(day);
    await db.dayCenterStates.put(state);
  }
  return state;
}

async function getState(day = todayKey()): Promise<DayCenterState> {
  const [stored, logs, sessions] = await Promise.all([
    ensureState(day), db.healthLogs.toArray(), db.breathingSessions.toArray()
  ]);
  const todayLogs = logs.filter(log => localDayKeyFor(log.date, log.meta?.localDay) === day);
  const latest = (type: HealthLog['type']) => todayLogs.filter(log => log.type === type).sort((a, b) => b.date.localeCompare(a.date))[0];
  const waterMl = todayLogs.filter(log => log.type === 'water').reduce((sum, log) => sum + log.value, 0);
  const toFive = (log?: HealthLog) => log ? Math.max(1, Math.min(5, Math.round(log.meta?.dayCenterScale === 5 ? log.value : log.value / 2))) : null;
  const derived: DayCenterState = {
    ...stored,
    waterMl,
    mood: toFive(latest('mood')),
    energy: toFive(latest('energy')),
    morningPracticeSkipped: stored.morningPracticeSkipped ?? false,
    morningBreathingCompleted: stored.morningBreathingCompleted || sessions.some(session => localDayKey(session.completedAt) === day)
  };
  return { ...derived, mode: derived.modeManual ? derived.mode : automaticMode(derived) };
}

async function saveState(patch: Partial<DayCenterState>, day = todayKey()): Promise<DayCenterState> {
  const current = await ensureState(day);
  const saved = { ...current, ...patch, id: day, day, updatedAt: nowIso() };
  await db.dayCenterStates.put(saved);
  eventBus.emit('DAY_CENTER_CHANGED', { state: saved });
  return saved;
}

const emitTask = (task: DailyTask) => eventBus.emit('DAILY_TASK_CHANGED', { task });
const emitReminder = (reminder: Reminder) => eventBus.emit('REMINDER_CHANGED', { reminder });
const emitMeal = (meal: PlannedMeal) => eventBus.emit('MEAL_PLAN_CHANGED', { meal });
const emitHealth = (log: HealthLog) => { eventBus.emit('HEALTH_LOG_CREATED', { log }); if (log.type === 'water') eventBus.emit('WATER_ADDED', { log }); };

async function completeTaskInTransaction(taskId: string, timestamp: string): Promise<DailyTask> {
  const task = await db.dailyTasks.get(taskId);
  if (!task) throw new Error('Задача не найдена.');
  const completed: DailyTask = { ...task, status: 'done', completedAt: timestamp, updatedAt: timestamp };
  await db.dailyTasks.put(completed);
  if (task.goalId && task.goalStepId) {
    const goal = await db.goals.get(task.goalId);
    if (goal) {
      const step = goal.steps.find(item => item.id === task.goalStepId);
      if (step && !step.completed) {
        const steps = goal.steps.map(item => item.id === step.id ? { ...item, completed: true, completedAt: timestamp } : item);
        await db.goals.put({ ...goal, steps, updatedAt: timestamp });
      }
    }
  }
  return completed;
}

function validateIngredients(ingredients: MealIngredient[]) {
  if (!ingredients.length) throw new Error('Укажите хотя бы один ингредиент.');
  for (const ingredient of ingredients) {
    if (!ingredient.name.trim() || !ingredient.unit.trim() || !Number.isFinite(ingredient.quantityPerServing) || ingredient.quantityPerServing <= 0) throw new Error('Проверьте название, количество и единицу каждого ингредиента.');
  }
}

export const dayCenterUseCases = {
  async listCalendarEvents() {
    return db.reminders.orderBy('dueAt').toArray();
  },

  async createCalendarEvent(title: string, dueAt: string, notificationMinutesBefore: number | null) {
    const cleanTitle = title.trim();
    const dueDate = new Date(dueAt);
    if (!cleanTitle) throw new Error('Введите название важной даты.');
    if (!Number.isFinite(dueDate.getTime())) throw new Error('Укажите корректную дату и время.');
    if (notificationMinutesBefore !== null && ![0, 10, 60, 1440].includes(notificationMinutesBefore)) throw new Error('Выберите допустимое время напоминания.');
    if (notificationMinutesBefore !== null && dueDate.getTime() - notificationMinutesBefore * 60_000 <= Date.now()) throw new Error('Для напоминания выберите дату и время в будущем.');
    const timestamp = nowIso();
    const reminder: Reminder = {
      id: newId(), title: cleanTitle, dueAt: dueDate.toISOString(), notificationMinutesBefore,
      notifiedAt: null, status: 'pending', taskId: null, snoozedUntil: null,
      completedAt: null, createdAt: timestamp, updatedAt: timestamp
    };
    await db.reminders.add(reminder);
    emitReminder(reminder);
    return reminder;
  },

  async markCalendarNotificationSent(id: string) {
    const reminder = await db.reminders.get(id);
    if (!reminder) throw new Error('Важная дата не найдена.');
    const saved = { ...reminder, notifiedAt: nowIso(), updatedAt: nowIso() };
    await db.reminders.put(saved);
    emitReminder(saved);
    return saved;
  },

  async deleteCalendarEvent(id: string) {
    await db.reminders.delete(id);
    eventBus.emit('REMINDER_DELETED', { id });
  },

  async snapshot(day = todayKey()) {
    const [state, tasks, reminders, meals, pantry, goals, lists, items] = await Promise.all([
      getState(day), db.dailyTasks.where('day').equals(day).toArray(), db.reminders.toArray(), db.mealPlans.where('day').equals(day).toArray(),
      db.pantryItems.toArray(), db.goals.toArray(), db.shoppingLists.toArray(), db.shoppingItems.toArray()
    ]);
    const activeList = lists.filter(list => !list.archived).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    const dayEndExclusive = localDateFromDayKey(addLocalDays(day, 1)).getTime();
    const visibleReminders = reminders.filter(item => item.status === 'pending' && Date.parse(item.dueAt) < dayEndExclusive).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    return { state, tasks: tasks.sort((a, b) => priorityScore(b.priority) - priorityScore(a.priority) || a.createdAt.localeCompare(b.createdAt)), reminders: visibleReminders, meals: meals.sort((a, b) => a.mealType.localeCompare(b.mealType)), pantry: pantry.sort((a, b) => a.name.localeCompare(b.name)), goals, shoppingItems: items.filter(item => item.listId === activeList?.id), shoppingListTitle: activeList?.title ?? 'Покупки' };
  },

  async setMode(mode: DayMode, automatic = false, day = todayKey()) {
    const current = await ensureState(day);
    const saved = await saveState({ mode, modeManual: !automatic }, day);
    return { ...saved, mode: automatic ? automaticMode({ ...current, ...saved, modeManual: false }) : mode };
  },

  async refreshAutomaticMode(day = todayKey()) {
    const current = await ensureState(day);
    if (current.modeManual) return getState(day);
    const mode = automaticMode(current);
    if (current.mode !== mode) return saveState({ mode, modeManual: false }, day);
    return getState(day);
  },

  async addWater(amountMl = 250, day = todayKey()) {
    if (!Number.isFinite(amountMl) || amountMl <= 0 || amountMl > 2000) throw new Error('Объём воды должен быть от 1 до 2000 мл.');
    const date = nowIso();
    const log: HealthLog = { id: newId(), type: 'water', date, value: amountMl, unit: 'ml', note: '', meta: { localDay: day, dayCenter: true }, createdAt: date, updatedAt: date };
    await db.transaction('rw', db.healthLogs, db.dayCenterStates, async () => {
      await db.healthLogs.add(log);
      const state = await ensureState(day);
      await db.dayCenterStates.put({ ...state, waterMl: state.waterMl + amountMl, updatedAt: date });
    });
    emitHealth(log); eventBus.emit('DAY_CENTER_CHANGED', { state: await getState(day) });
    return await getState(day);
  },

  async setWellbeing(kind: 'mood' | 'energy', value: number, day = todayKey()) {
    if (!Number.isInteger(value) || value < 1 || value > 5) throw new Error('Оценка должна быть от 1 до 5.');
    const timestamp = nowIso();
    const log: HealthLog = { id: newId(), type: kind, date: timestamp, value, unit: 'балл из 5', note: '', meta: { localDay: day, dayCenterScale: 5 }, createdAt: timestamp, updatedAt: timestamp };
    await db.transaction('rw', db.healthLogs, db.dayCenterStates, async () => {
      await db.healthLogs.add(log);
      const state = await ensureState(day);
      await db.dayCenterStates.put({ ...state, [kind]: value, updatedAt: timestamp });
    });
    emitHealth(log); eventBus.emit('DAY_CENTER_CHANGED', { state: await getState(day) });
    return log;
  },

  async markMorningMovement(day = todayKey()) {
    const state = await saveState({ morningMovementCompleted: true, morningPracticeSkipped: false }, day);
    return { ...state, mode: state.modeManual ? state.mode : automaticMode(state) };
  },

  async skipMorningPractice(day = todayKey()) {
    return saveState({ morningPracticeSkipped: true }, day);
  },

  async clearMorningPracticeSkip(day = todayKey()) {
    return saveState({ morningPracticeSkipped: false }, day);
  },

  async listDailyTasks() {
    return db.dailyTasks.orderBy('updatedAt').reverse().toArray();
  },

  async deleteDailyTask(id: string) {
    const task = await db.dailyTasks.get(id);
    if (!task) return;
    let linked: string[] = [];
    await db.transaction('rw', db.dailyTasks, db.reminders, async () => {
      linked = (await db.reminders.where('taskId').equals(id).primaryKeys()) as string[];
      await db.reminders.bulkDelete(linked);
      await db.dailyTasks.delete(id);
    });
    linked.forEach(reminderId => eventBus.emit('REMINDER_DELETED', { id: reminderId }));
    emitTask(task);
  },

  async addDailyTask(title: string, options: { day?: string; priority?: TaskPriority; goalId?: string | null; goalStepId?: string | null } = {}) {
    const cleanTitle = title.trim();
    if (!cleanTitle) throw new Error('Введите название задачи.');
    const day = options.day ?? todayKey();
    if (options.goalId && options.goalStepId) {
      const goal = await db.goals.get(options.goalId);
      if (!goal?.steps.some(step => step.id === options.goalStepId)) throw new Error('Связанный шаг цели не найден.');
    }
    const timestamp = nowIso();
    const task: DailyTask = { id: newId(), title: cleanTitle, day, priority: options.priority ?? 'medium', status: 'open', goalId: options.goalId ?? null, goalStepId: options.goalStepId ?? null, deferredFrom: null, completedAt: null, createdAt: timestamp, updatedAt: timestamp };
    await db.dailyTasks.add(task); emitTask(task); return task;
  },

  async completeTask(id: string) {
    const timestamp = nowIso();
    let task!: DailyTask;
    await db.transaction('rw', db.dailyTasks, db.goals, async () => { task = await completeTaskInTransaction(id, timestamp); });
    emitTask(task);
    if (task.goalId) { const goal = await db.goals.get(task.goalId); if (goal) eventBus.emit('GOAL_UPDATED', { goal }); }
    return task;
  },

  async deferTask(id: string, days = 1) {
    const task = await db.dailyTasks.get(id);
    if (!task) throw new Error('Задача не найдена.');
    const newDay = addLocalDays(task.day, Math.max(1, Math.trunc(days))); const timestamp = nowIso();
    const saved = { ...task, day: newDay, deferredFrom: task.deferredFrom ?? task.day, status: 'open' as const, completedAt: null, updatedAt: timestamp };
    await db.dailyTasks.put(saved); emitTask(saved); return saved;
  },

  async updateTaskPriority(id: string, priority: TaskPriority) {
    const task = await db.dailyTasks.get(id); if (!task) throw new Error('Задача не найдена.');
    const saved = { ...task, priority, updatedAt: nowIso() }; await db.dailyTasks.put(saved); emitTask(saved); return saved;
  },

  async createReminder(title: string, dueAt = nowIso()) {
    const cleanTitle = title.trim(); if (!cleanTitle) throw new Error('Введите текст напоминания.');
    const timestamp = nowIso(); const task: DailyTask = { id: newId(), title: cleanTitle, day: localDayKey(dueAt), priority: 'medium', status: 'open', goalId: null, goalStepId: null, deferredFrom: null, completedAt: null, createdAt: timestamp, updatedAt: timestamp };
    const reminder: Reminder = { id: newId(), title: cleanTitle, dueAt: new Date(dueAt).toISOString(), status: 'pending', taskId: task.id, snoozedUntil: null, completedAt: null, createdAt: timestamp, updatedAt: timestamp };
    await db.transaction('rw', db.dailyTasks, db.reminders, async () => { await db.dailyTasks.add(task); await db.reminders.add(reminder); });
    emitTask(task); emitReminder(reminder); return reminder;
  },

  async completeReminder(id: string) {
    const timestamp = nowIso(); let reminder!: Reminder; let task: DailyTask | null = null;
    await db.transaction('rw', db.reminders, db.dailyTasks, db.goals, async () => {
      const found = await db.reminders.get(id); if (!found) throw new Error('Напоминание не найдено.');
      reminder = { ...found, status: 'done', completedAt: timestamp, snoozedUntil: null, updatedAt: timestamp }; await db.reminders.put(reminder);
      if (found.taskId) task = await completeTaskInTransaction(found.taskId, timestamp);
    });
    emitReminder(reminder); if (task) emitTask(task);
    return reminder;
  },

  async snoozeReminder(id: string, minutes = 30) {
    const reminder = await db.reminders.get(id); if (!reminder) throw new Error('Напоминание не найдено.');
    const snoozedUntil = new Date(Date.now() + Math.max(15, Math.min(120, minutes)) * 60_000).toISOString();
    const saved = { ...reminder, dueAt: snoozedUntil, snoozedUntil, updatedAt: nowIso() }; await db.reminders.put(saved); emitReminder(saved); return saved;
  },

  async addMeal(input: { day?: string; mealType: MealType; title: string; servings: number; ingredients: MealIngredient[] }) {
    validateIngredients(input.ingredients); if (!Number.isInteger(input.servings) || input.servings < 1 || input.servings > 20) throw new Error('Количество порций должно быть от 1 до 20.');
    const timestamp = nowIso(); const meal: PlannedMeal = { id: newId(), day: input.day ?? todayKey(), mealType: input.mealType, title: input.title.trim(), servings: input.servings, ingredients: input.ingredients.map(item => ({ ...item, name: item.name.trim(), unit: item.unit.trim() })), completedAt: null, createdAt: timestamp, updatedAt: timestamp };
    if (!meal.title) throw new Error('Введите название блюда.');
    await db.mealPlans.add(meal); emitMeal(meal); return meal;
  },

  async completeMeal(id: string) {
    const timestamp = nowIso(); let meal!: PlannedMeal; let log!: HealthLog;
    await db.transaction('rw', db.mealPlans, db.healthLogs, db.pantryItems, async () => {
      const found = await db.mealPlans.get(id); if (!found) throw new Error('Блюдо не найдено.');
      if (found.completedAt) throw new Error('Этот приём пищи уже отмечен.');
      meal = { ...found, completedAt: timestamp, updatedAt: timestamp }; await db.mealPlans.put(meal);
      log = { id: newId(), type: 'nutrition', date: timestamp, value: 1, unit: 'приём пищи', note: found.title, meta: { localDay: found.day, mealPlanId: found.id, servings: found.servings }, createdAt: timestamp, updatedAt: timestamp };
      await db.healthLogs.add(log);
      for (const ingredient of found.ingredients) {
        const stock = await db.pantryItems.toArray(); const matching = stock.find(item => norm(item.name) === norm(ingredient.name) && norm(item.unit) === norm(ingredient.unit));
        if (matching) await db.pantryItems.put({ ...matching, quantity: Math.max(0, matching.quantity - ingredient.quantityPerServing * found.servings), updatedAt: timestamp });
      }
    });
    emitMeal(meal); emitHealth(log); eventBus.emit('DAY_CENTER_CHANGED', { state: await getState(meal.day) }); return meal;
  },

  async addPantryStock(name: string, quantity: number, unit: string) {
    const cleanName = name.trim(); const cleanUnit = unit.trim();
    if (!cleanName || !cleanUnit || !Number.isFinite(quantity) || quantity <= 0) throw new Error('Укажите продукт, количество и единицу запаса.');
    const timestamp = nowIso(); let saved!: PantryItem;
    await db.transaction('rw', db.pantryItems, async () => {
      const rows = await db.pantryItems.toArray(); const old = rows.find(row => norm(row.name) === norm(cleanName) && norm(row.unit) === norm(cleanUnit));
      saved = old ? { ...old, quantity: old.quantity + quantity, updatedAt: timestamp } : { id: newId(), name: cleanName, quantity, unit: cleanUnit, updatedAt: timestamp };
      await db.pantryItems.put(saved);
    });
    eventBus.emit('PANTRY_CHANGED', { item: saved }); return saved;
  },

  async addMissingMealNeedsToShopping(days = 7) {
    const start = todayKey(); const windowDays = Number.isFinite(days) ? Math.max(1, Math.trunc(days)) : 7; const end = addLocalDays(start, windowDays - 1);
    const meals = (await db.mealPlans.toArray()).filter(meal => !meal.completedAt && meal.day >= start && meal.day <= end);
    const demand = new Map<string, { name: string; unit: string; quantity: number }>();
    for (const meal of meals) for (const ingredient of meal.ingredients) {
      const key = `${norm(ingredient.name)}\u0000${norm(ingredient.unit)}`; const item = demand.get(key) ?? { name: ingredient.name, unit: ingredient.unit, quantity: 0 };
      item.quantity += ingredient.quantityPerServing * meal.servings; demand.set(key, item);
    }
    let added = 0;
    const shoppingChanges: Array<{ type: 'added' | 'updated'; item: ShoppingItem }> = [];
    await db.transaction('rw', db.pantryItems, db.shoppingLists, db.shoppingItems, async () => {
      const pantry = await db.pantryItems.toArray(); const activeLists = (await db.shoppingLists.toArray()).filter(item => !item.archived).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
      let list = activeLists[0]; const timestamp = nowIso();
      if (!list) { list = { id: newId(), title: 'Покупки', createdAt: timestamp, updatedAt: timestamp, archived: false }; await db.shoppingLists.add(list); }
      const current = await db.shoppingItems.where('listId').equals(list.id).toArray();
      for (const ingredient of demand.values()) {
        const keyMatches = (name: string, unit: string) => norm(name) === norm(ingredient.name) && norm(unit) === norm(ingredient.unit);
        const onHand = pantry.filter(item => keyMatches(item.name, item.unit)).reduce((sum, item) => sum + item.quantity, 0);
        const lines = current.filter(item => keyMatches(item.name, item.unit));
        const alreadyListed = lines.reduce((sum, item) => sum + item.quantity, 0); // Checked quantities already represent purchased stock; count them to avoid re-adding them.
        const missing = ingredient.quantity - onHand - alreadyListed;
        if (missing <= 0) continue;
        const editable = lines.find(item => !item.checked);
        if (editable) {
          const updated = { ...editable, quantity: editable.quantity + missing };
          await db.shoppingItems.put(updated); Object.assign(editable, updated); shoppingChanges.push({ type: 'updated', item: updated });
        } else {
          const created = { id: newId(), listId: list.id, name: ingredient.name, quantity: missing, unit: ingredient.unit, category: 'Рацион', estimatedPriceMinor: null, currency: 'USD', checked: false, order: current.length, createdAt: timestamp };
          await db.shoppingItems.add(created); current.push(created); shoppingChanges.push({ type: 'added', item: created });
        }
        added++;
      }
      await db.shoppingLists.update(list.id, { updatedAt: timestamp });
    });
    for (const change of shoppingChanges) {
      if (change.type === 'added') eventBus.emit('SHOPPING_ITEM_ADDED', { item: change.item });
      else eventBus.emit('SHOPPING_ITEM_UPDATED', { item: change.item });
    }
    return { positions: added, plannedMeals: meals.length };
  },

  async claimVoiceCooldown(key: string, minutes = 20) {
    const day = todayKey(); let claimed = false; let saved!: DayCenterState;
    await db.transaction('rw', db.dayCenterStates, async () => {
      const state = await ensureState(day); const previous = Date.parse(state.voiceCooldowns[key] ?? '');
      if (Number.isFinite(previous) && Date.now() - previous < minutes * 60_000) { saved = state; return; }
      saved = { ...state, voiceCooldowns: { ...state.voiceCooldowns, [key]: nowIso() }, updatedAt: nowIso() };
      await db.dayCenterStates.put(saved); claimed = true;
    });
    if (claimed) eventBus.emit('DAY_CENTER_CHANGED', { state: saved });
    return claimed;
  }
};

function priorityScore(priority: TaskPriority) { return priority === 'high' ? 3 : priority === 'medium' ? 2 : 1; }
