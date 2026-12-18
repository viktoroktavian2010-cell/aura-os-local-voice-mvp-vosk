export type EntityId = string;
export type HealthLogType = 'mood' | 'energy' | 'sleep' | 'water' | 'nutrition' | 'activity';
export type TransactionKind = 'income' | 'expense';
export type GoalStatus = 'planned' | 'active' | 'paused' | 'completed' | 'cancelled';
export type GoalPriority = 'low' | 'medium' | 'high';
export type VoiceSource = 'voice' | 'text';
export type VoiceStatus = 'received' | 'clarification' | 'needs_confirmation' | 'completed' | 'error';
export type DayMode = 'morning' | 'focus' | 'evening' | 'recovery';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type TaskPriority = 'low' | 'medium' | 'high';
export type DailyTaskStatus = 'open' | 'done';
export type ReminderStatus = 'pending' | 'done';

export interface HealthLog {
  id: EntityId;
  type: HealthLogType;
  date: string;
  value: number;
  unit: string;
  meta?: Record<string, unknown>;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BreathingSession {
  id: EntityId;
  technique: string;
  durationSec: number;
  cyclesCompleted: number;
  completedAt: string;
  note?: string;
}

export interface FinanceTransaction {
  id: EntityId;
  kind: TransactionKind;
  amountMinor: number;
  currency: string;
  categoryId: EntityId | null;
  date: string;
  title: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceCategory {
  id: EntityId;
  name: string;
  kind: TransactionKind;
  icon: string;
  isCustom: boolean;
  createdAt: string;
}

export interface Budget {
  id: EntityId;
  categoryId: EntityId;
  limitMinor: number;
  currency: string;
  period: 'weekly' | 'monthly' | 'yearly' | 'custom';
  startDate: string;
  endDate: string | null;
  updatedAt: string;
}

export interface SavingsHistoryEntry {
  id: EntityId;
  kind: 'deposit' | 'withdrawal';
  amountMinor: number;
  date: string;
  note?: string;
}

export interface SavingsAccount {
  id: EntityId;
  name: string;
  isReserve: boolean;
  targetMinor: number;
  currentMinor: number;
  currency: string;
  history: SavingsHistoryEntry[];
  updatedAt: string;
}

export interface ShoppingList {
  id: EntityId;
  title: string;
  createdAt: string;
  updatedAt: string;
  archived: boolean;
}

export interface ShoppingItem {
  id: EntityId;
  listId: EntityId;
  name: string;
  quantity: number;
  unit: string;
  category: string;
  estimatedPriceMinor: number | null;
  currency: string;
  checked: boolean;
  note?: string;
  order: number;
  createdAt: string;
  purchaseTransactionId?: EntityId;
}

export interface GoalStep {
  id: EntityId;
  title: string;
  completed: boolean;
  order: number;
  completedAt?: string;
}

export interface Goal {
  id: EntityId;
  title: string;
  description: string;
  category: string;
  status: GoalStatus;
  priority: GoalPriority;
  startDate: string | null;
  targetDate: string | null;
  linkedSavingId: EntityId | null;
  steps: GoalStep[];
  createdAt: string;
  updatedAt: string;
}

export interface MealIngredient {
  name: string;
  quantityPerServing: number;
  unit: string;
}

export interface PlannedMeal {
  id: EntityId;
  day: string;
  mealType: MealType;
  title: string;
  servings: number;
  ingredients: MealIngredient[];
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PantryItem {
  id: EntityId;
  name: string;
  quantity: number;
  unit: string;
  updatedAt: string;
}

export interface DailyTask {
  id: EntityId;
  title: string;
  day: string;
  priority: TaskPriority;
  status: DailyTaskStatus;
  goalId: EntityId | null;
  goalStepId: EntityId | null;
  deferredFrom: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type HouseholdArea = 'cleaning' | 'kitchen' | 'laundry' | 'maintenance' | 'morning' | 'evening' | 'other';

export interface HouseholdTask {
  id: EntityId;
  title: string;
  area: HouseholdArea;
  done: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Reminder {
  id: EntityId;
  title: string;
  dueAt: string;
  notificationMinutesBefore?: number | null;
  notifiedAt?: string | null;
  status: ReminderStatus;
  taskId: EntityId | null;
  snoozedUntil: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DayCenterState {
  id: string;
  day: string;
  mode: DayMode;
  modeManual: boolean;
  waterMl: number;
  mood: number | null;
  energy: number | null;
  morningMovementCompleted: boolean;
  morningBreathingCompleted: boolean;
  morningPracticeSkipped?: boolean;
  voiceCooldowns: Record<string, string>;
  updatedAt: string;
}

export interface VoiceHistory {
  id: EntityId;
  source: VoiceSource;
  rawText: string;
  parsedIntent: Record<string, unknown> | null;
  status: VoiceStatus;
  replyText: string;
  createdAt: string;
}

export interface AppSettings {
  id: 'default';
  locale: 'ru' | 'en';
  dateFormat: string;
  timeFormat: '12h' | '24h';
  waterGoalMl: number;
  profileWeightKg: number;
  medicalContraindications: string;
  voiceEnabled: boolean;
  voiceRate: number;
  pinHash: string | null;
  pinSalt: string | null;
  autoLockMinutes: number;
  lastBackupAt: string | null;
  userName: string | null;
  auraIntroDone?: boolean;
  greetingAudioSource: string | null;
  updatedAt: string;
}

export interface DashboardSnapshot {
  healthLogs: number;
  financeTransactions: number;
  goals: number;
  breathingSessions: number;
  shoppingItems: number;
  waterTodayMl: number;
  financeByCurrency: Array<{ currency: string; incomeMinor: number; expenseMinor: number }>;
}
