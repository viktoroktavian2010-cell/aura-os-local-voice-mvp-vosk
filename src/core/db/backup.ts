import { db } from './db';
import type { Table } from 'dexie';
import { eventBus } from '../events/eventBus';
import type { AppSettings, BreathingSession, Budget, DailyTask, DayCenterState, FinanceCategory, FinanceTransaction, Goal, HealthLog, HouseholdTask, PantryItem, PlannedMeal, Reminder, SavingsAccount, ShoppingItem, ShoppingList, VoiceHistory } from './types';

const FORMAT = 'obsidian-gold-aura-os-backup';
const ENCRYPTED_FORMAT = 'obsidian-gold-aura-os-encrypted-backup';
const VERSION = 3;
const ITERATIONS = 310_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

const tables = {
  healthLogs: db.healthLogs,
  breathingSessions: db.breathingSessions,
  financeTransactions: db.financeTransactions,
  financeCategories: db.financeCategories,
  budgets: db.budgets,
  savingsAccounts: db.savingsAccounts,
  shoppingLists: db.shoppingLists,
  shoppingItems: db.shoppingItems,
  goals: db.goals,
  voiceHistory: db.voiceHistory,
  appSettings: db.appSettings,
  mealPlans: db.mealPlans,
  pantryItems: db.pantryItems,
  dailyTasks: db.dailyTasks,
  reminders: db.reminders,
  dayCenterStates: db.dayCenterStates,
  householdTasks: db.householdTasks
};
type BackupTables = { healthLogs: HealthLog[]; breathingSessions: BreathingSession[]; financeTransactions: FinanceTransaction[]; financeCategories: FinanceCategory[]; budgets: Budget[]; savingsAccounts: SavingsAccount[]; shoppingLists: ShoppingList[]; shoppingItems: ShoppingItem[]; goals: Goal[]; voiceHistory: VoiceHistory[]; appSettings: AppSettings[]; mealPlans: PlannedMeal[]; pantryItems: PantryItem[]; dailyTasks: DailyTask[]; reminders: Reminder[]; dayCenterStates: DayCenterState[]; householdTasks: HouseholdTask[] };
type BackupPayload = { format: typeof FORMAT; version: 3; createdAt: string; tables: BackupTables; checksum: string };
const LEGACY_TABLES = ['healthLogs','breathingSessions','financeTransactions','financeCategories','budgets','savingsAccounts','shoppingLists','shoppingItems','goals','voiceHistory','appSettings'] as const;
const V2_TABLES = [...LEGACY_TABLES, 'mealPlans','pantryItems','dailyTasks','reminders','dayCenterStates'] as const;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (x: unknown): x is string => typeof x === 'string';
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const int = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x);
const nullableStr = (x: unknown): x is string | null => x === null || str(x);
const iso = (x: unknown): x is string => str(x) && Number.isFinite(Date.parse(x));
const oneOf = (x: unknown, vals: readonly string[]): x is string => str(x) && vals.includes(x);
const bufferSource = (bytes: Uint8Array): ArrayBuffer => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
function record(table: keyof BackupTables, value: unknown): boolean {
  if (!isObject(value)) return false;
  switch (table) {
    case 'healthLogs': return str(value.id) && oneOf(value.type, ['mood','energy','sleep','water','nutrition','activity']) && iso(value.date) && num(value.value) && str(value.unit) && (value.meta === undefined || isObject(value.meta)) && (value.note === undefined || str(value.note)) && iso(value.createdAt) && iso(value.updatedAt);
    case 'breathingSessions': return str(value.id) && str(value.technique) && int(value.durationSec) && value.durationSec > 0 && int(value.cyclesCompleted) && value.cyclesCompleted > 0 && iso(value.completedAt) && (value.note === undefined || str(value.note));
    case 'financeTransactions': return str(value.id) && oneOf(value.kind,['income','expense']) && int(value.amountMinor) && value.amountMinor > 0 && str(value.currency) && /^[A-Z]{3}$/.test(value.currency) && nullableStr(value.categoryId) && iso(value.date) && str(value.title) && (value.note === undefined || str(value.note)) && iso(value.createdAt) && iso(value.updatedAt);
    case 'financeCategories': return str(value.id) && str(value.name) && oneOf(value.kind,['income','expense']) && str(value.icon) && typeof value.isCustom === 'boolean' && iso(value.createdAt);
    case 'budgets': return str(value.id) && str(value.categoryId) && int(value.limitMinor) && value.limitMinor > 0 && str(value.currency) && /^[A-Z]{3}$/.test(value.currency) && oneOf(value.period,['weekly','monthly','yearly','custom']) && iso(value.startDate) && (value.endDate === null || iso(value.endDate)) && iso(value.updatedAt);
    case 'savingsAccounts': return str(value.id) && str(value.name) && typeof value.isReserve === 'boolean' && int(value.targetMinor) && value.targetMinor >= 0 && int(value.currentMinor) && value.currentMinor >= 0 && str(value.currency) && /^[A-Z]{3}$/.test(value.currency) && Array.isArray(value.history) && value.history.every(entry => isObject(entry) && str(entry.id) && oneOf(entry.kind,['deposit','withdrawal']) && int(entry.amountMinor) && entry.amountMinor > 0 && iso(entry.date) && (entry.note === undefined || str(entry.note))) && iso(value.updatedAt);
    case 'shoppingLists': return str(value.id) && str(value.title) && iso(value.createdAt) && iso(value.updatedAt) && typeof value.archived === 'boolean';
    case 'shoppingItems': return str(value.id) && str(value.listId) && str(value.name) && num(value.quantity) && value.quantity > 0 && str(value.unit) && str(value.category) && (value.estimatedPriceMinor === null || (int(value.estimatedPriceMinor) && value.estimatedPriceMinor >= 0)) && str(value.currency) && typeof value.checked === 'boolean' && (value.note === undefined || str(value.note)) && int(value.order) && iso(value.createdAt) && (value.purchaseTransactionId === undefined || str(value.purchaseTransactionId));
    case 'goals': return str(value.id) && str(value.title) && str(value.description) && str(value.category) && oneOf(value.status,['planned','active','paused','completed','cancelled']) && oneOf(value.priority,['low','medium','high']) && (value.startDate === null || iso(value.startDate)) && (value.targetDate === null || iso(value.targetDate)) && nullableStr(value.linkedSavingId) && Array.isArray(value.steps) && value.steps.every(step => isObject(step) && str(step.id) && str(step.title) && typeof step.completed === 'boolean' && int(step.order)) && iso(value.createdAt) && iso(value.updatedAt);
    case 'voiceHistory': return str(value.id) && oneOf(value.source,['voice','text']) && str(value.rawText) && (value.parsedIntent === null || isObject(value.parsedIntent)) && oneOf(value.status,['received','clarification','needs_confirmation','completed','error']) && str(value.replyText) && iso(value.createdAt);
    case 'appSettings': return value.id === 'default' && oneOf(value.locale,['ru','en']) && str(value.dateFormat) && oneOf(value.timeFormat,['12h','24h']) && int(value.waterGoalMl) && value.waterGoalMl >= 250 && value.waterGoalMl <= 10000 && (value.profileWeightKg === undefined || (num(value.profileWeightKg) && value.profileWeightKg >= 30 && value.profileWeightKg <= 300)) && typeof value.voiceEnabled === 'boolean' && num(value.voiceRate) && nullableStr(value.pinHash) && nullableStr(value.pinSalt) && int(value.autoLockMinutes) && value.autoLockMinutes >= 0 && nullableStr(value.lastBackupAt) && (value.userName === undefined || nullableStr(value.userName)) && (value.greetingAudioSource === undefined || nullableStr(value.greetingAudioSource)) && iso(value.updatedAt);
    case 'mealPlans': return str(value.id) && str(value.day) && oneOf(value.mealType,['breakfast','lunch','dinner','snack']) && str(value.title) && int(value.servings) && value.servings > 0 && Array.isArray(value.ingredients) && value.ingredients.every(item => isObject(item) && str(item.name) && num(item.quantityPerServing) && item.quantityPerServing > 0 && str(item.unit)) && nullableStr(value.completedAt) && iso(value.createdAt) && iso(value.updatedAt);
    case 'pantryItems': return str(value.id) && str(value.name) && num(value.quantity) && value.quantity >= 0 && str(value.unit) && iso(value.updatedAt);
    case 'dailyTasks': return str(value.id) && str(value.title) && str(value.day) && oneOf(value.priority,['low','medium','high']) && oneOf(value.status,['open','done']) && nullableStr(value.goalId) && nullableStr(value.goalStepId) && nullableStr(value.deferredFrom) && nullableStr(value.completedAt) && iso(value.createdAt) && iso(value.updatedAt);
    case 'reminders': return str(value.id) && str(value.title) && iso(value.dueAt) && oneOf(value.status,['pending','done']) && nullableStr(value.taskId) && nullableStr(value.snoozedUntil) && nullableStr(value.completedAt) && (value.notificationMinutesBefore === undefined || value.notificationMinutesBefore === null || (int(value.notificationMinutesBefore) && [0,10,60,1440].includes(value.notificationMinutesBefore))) && (value.notifiedAt === undefined || value.notifiedAt === null || iso(value.notifiedAt)) && iso(value.createdAt) && iso(value.updatedAt);
    case 'dayCenterStates': return str(value.id) && str(value.day) && oneOf(value.mode,['morning','focus','evening','recovery']) && typeof value.modeManual === 'boolean' && num(value.waterMl) && value.waterMl >= 0 && (value.mood === null || (int(value.mood) && value.mood >= 1 && value.mood <= 5)) && (value.energy === null || (int(value.energy) && value.energy >= 1 && value.energy <= 5)) && typeof value.morningMovementCompleted === 'boolean' && typeof value.morningBreathingCompleted === 'boolean' && isObject(value.voiceCooldowns) && Object.values(value.voiceCooldowns).every(iso) && iso(value.updatedAt);
    case 'householdTasks': return str(value.id) && str(value.title) && oneOf(value.area,['cleaning','kitchen','laundry','maintenance','morning','evening','other']) && typeof value.done === 'boolean' && iso(value.createdAt) && iso(value.updatedAt);
  }
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bufferSource(data));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
function canonical(value: unknown): string { return JSON.stringify(value); }
function bytesToBase64(bytes: Uint8Array): string { let binary=''; bytes.forEach(byte => binary += String.fromCharCode(byte)); return btoa(binary); }
function base64ToBytes(value: string): Uint8Array { const binary=atob(value); return Uint8Array.from(binary, char => char.charCodeAt(0)); }
async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  if (password.length < 8) throw new Error('Пароль резервной копии должен содержать не менее 8 символов.');
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name:'PBKDF2', salt:bufferSource(salt), iterations:ITERATIONS, hash:'SHA-256' }, material, { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']);
}

export async function createBackup(encryptionPassword?: string): Promise<string> {
  const entries = await Promise.all(Object.entries(tables).map(async ([name, table]) => [name, await table.toArray()] as const));
  const data = Object.fromEntries(entries) as BackupTables;
  const unsigned: Omit<BackupPayload, 'checksum'> = { format: FORMAT, version: VERSION, createdAt: new Date().toISOString(), tables: data };
  const payload: BackupPayload = { ...unsigned, checksum: await sha256Hex(encoder.encode(canonical(unsigned))) };
  const json = canonical(payload);
  if (!encryptionPassword) { eventBus.emit('BACKUP_EXPORTED', { createdAt: payload.createdAt }); return json; }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(encryptionPassword, salt);
  const ciphertext = await crypto.subtle.encrypt({ name:'AES-GCM', iv:bufferSource(iv) }, key, bufferSource(encoder.encode(json)));
  eventBus.emit('BACKUP_EXPORTED', { createdAt: payload.createdAt });
  return canonical({ format: ENCRYPTED_FORMAT, version: VERSION, algorithm:'AES-GCM', kdf:'PBKDF2-SHA-256', iterations:ITERATIONS, salt:bytesToBase64(salt), iv:bytesToBase64(iv), ciphertext:bytesToBase64(new Uint8Array(ciphertext)) });
}

async function decodeBackup(text: string, password?: string): Promise<unknown> {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new Error('Файл резервной копии не является корректным JSON.'); }
  if (isObject(parsed) && parsed.format === ENCRYPTED_FORMAT) {
    if (![1, 2, VERSION].includes(Number(parsed.version)) || parsed.algorithm !== 'AES-GCM' || parsed.kdf !== 'PBKDF2-SHA-256' || parsed.iterations !== ITERATIONS || !str(parsed.salt) || !str(parsed.iv) || !str(parsed.ciphertext)) throw new Error('Формат зашифрованной резервной копии не поддерживается или повреждён.');
    if (!password) throw new Error('Укажите пароль для расшифровки резервной копии.');
    try {
      const key = await deriveAesKey(password, base64ToBytes(parsed.salt));
      parsed = JSON.parse(decoder.decode(await crypto.subtle.decrypt({ name:'AES-GCM', iv:bufferSource(base64ToBytes(parsed.iv)) }, key, bufferSource(base64ToBytes(parsed.ciphertext)))));
    } catch { throw new Error('Не удалось расшифровать резервную копию: неверный пароль или повреждённый файл.'); }
  }
  return parsed;
}

export async function validateBackupText(text: string, password?: string): Promise<{ createdAt: string; counts: Record<keyof BackupTables, number> }> {
  if (text.length > 100_000_000) throw new Error('Файл превышает допустимый размер 100 МБ.');
  const parsed = await decodeBackup(text, password);
  if (!isObject(parsed) || parsed.format !== FORMAT || ![1, 2, VERSION].includes(Number(parsed.version)) || !iso(parsed.createdAt) || !isObject(parsed.tables) || !str(parsed.checksum)) throw new Error('Версия или структура резервной копии не поддерживается.');
  const names = (parsed.version === 1 ? LEGACY_TABLES : parsed.version === 2 ? V2_TABLES : Object.keys(tables)) as (keyof BackupTables)[];
  const rawTables = parsed.tables as Record<string, unknown>;
  if (Object.keys(rawTables).length !== names.length || names.some(name => !Array.isArray(rawTables[name]))) throw new Error(`Резервная копия версии ${parsed.version} должна содержать все ${names.length} таблиц.`);
  const content = { format: parsed.format, version: parsed.version, createdAt: parsed.createdAt, tables: rawTables };
  if (await sha256Hex(encoder.encode(canonical(content))) !== parsed.checksum) throw new Error('Контрольная сумма не совпадает: файл повреждён или изменён.');
  const allNames = Object.keys(tables) as (keyof BackupTables)[];
  const counts = Object.fromEntries(allNames.map(name => [name, 0])) as Record<keyof BackupTables, number>;
  for (const name of names) {
    const rows = rawTables[name] as unknown[];
    const ids = new Set<string>();
    for (const row of rows) {
      if (!record(name, row)) throw new Error(`Некорректная запись в таблице «${name}». База не изменена.`);
      const id = (row as { id: string }).id;
      if (ids.has(id)) throw new Error(`Повторяющийся ID в таблице «${name}». База не изменена.`);
      ids.add(id);
    }
    counts[name] = rows.length;
  }
  if (counts.appSettings > 1) throw new Error('В резервной копии обнаружены повторные настройки.');
  const rows = Object.fromEntries(allNames.map(name => [name, (rawTables[name] ?? []) as Array<Record<string, unknown>>])) as Record<keyof BackupTables, Array<Record<string, unknown>>>;
  const referencesExist = (source: Array<Record<string, unknown>>, field: string, target: Array<Record<string, unknown>>) => source.every(row => row[field] === null || row[field] === undefined || target.some(candidate => candidate.id === row[field]));
  if (!referencesExist(rows.financeTransactions, 'categoryId', rows.financeCategories)) throw new Error('В резервной копии есть финансовые операции с отсутствующей категорией.');
  if (!referencesExist(rows.budgets, 'categoryId', rows.financeCategories)) throw new Error('В резервной копии есть бюджет с отсутствующей категорией.');
  if (!referencesExist(rows.shoppingItems, 'listId', rows.shoppingLists)) throw new Error('В резервной копии есть товар без списка покупок.');
  if (!referencesExist(rows.shoppingItems, 'purchaseTransactionId', rows.financeTransactions)) throw new Error('В резервной копии есть товар со ссылкой на отсутствующую финансовую операцию.');
  if (!referencesExist(rows.goals, 'linkedSavingId', rows.savingsAccounts)) throw new Error('В резервной копии есть цель со ссылкой на отсутствующий счёт накоплений.');
  if (!referencesExist(rows.dailyTasks, 'goalId', rows.goals)) throw new Error('В резервной копии есть задача со ссылкой на отсутствующую цель.');
  if (!referencesExist(rows.reminders, 'taskId', rows.dailyTasks)) throw new Error('В резервной копии есть напоминание без связанной задачи.');
  return { createdAt: parsed.createdAt, counts };
}

export async function restoreBackup(text: string, password?: string): Promise<{ createdAt: string; counts: Record<keyof BackupTables, number> }> {
  const summary = await validateBackupText(text, password);
  const parsed = await decodeBackup(text, password) as Omit<BackupPayload, 'tables'> & { version: number; tables: Partial<BackupTables> };
  const transact = db.transaction.bind(db) as unknown as (mode: 'rw', ...args: unknown[]) => Promise<void>;
  await transact('rw', ...Object.values(tables), async () => {
    for (const table of Object.values(tables)) await table.clear();
    for (const [name, table] of Object.entries(tables)) {
      const rows = (parsed.tables[name as keyof BackupTables] ?? []) as never[];
      if (rows.length) await (table as unknown as Table<never, never>).bulkAdd(rows);
    }
  });
  eventBus.emit('BACKUP_IMPORTED', { importedAt: new Date().toISOString() });
  return summary;
}
