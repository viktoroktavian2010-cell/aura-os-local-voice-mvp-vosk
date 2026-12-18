import type {
  AppSettings, BreathingSession, Budget, DailyTask, DayCenterState, FinanceCategory, HouseholdTask,
  FinanceTransaction, Goal, HealthLog, PantryItem, PlannedMeal, Reminder,
  SavingsAccount, ShoppingItem, ShoppingList, VoiceHistory
} from '../db/types';

export type AuraPhase = 'Idle' | 'Listening' | 'Processing' | 'Success' | 'Error' | 'Breathing In' | 'Breathing Out';

export type DashboardWidgetId = 'weather' | 'health' | 'finance' | 'analytics' | 'day-center' | 'shopping' | 'household' | 'sphere';
export type DashboardVoiceAction =
  | { type: 'weather.open' }
  | { type: 'weather.close' }
  | { type: 'summary.open' }
  | { type: 'summary.close' }
  | { type: 'dashboard.reset' }
  | { type: 'menu.open' }
  | { type: 'menu.close' }
  | { type: 'activity.period'; days: 7 | 30 }
  | { type: 'widget.focus'; widget: DashboardWidgetId }
  | { type: 'widget.clear-focus' };

export interface AuraEvents {
  AURA_STATE_CHANGED: { phase: AuraPhase };
  HEALTH_LOG_CREATED: { log: HealthLog };
  HEALTH_LOG_UPDATED: { log: HealthLog };
  HEALTH_LOG_DELETED: { id: string };
  WATER_ADDED: { log: HealthLog };
  SLEEP_LOGGED: { log: HealthLog };
  BREATHING_COMPLETED: { session: BreathingSession };
  TRANSACTION_CREATED: { transaction: FinanceTransaction };
  TRANSACTION_UPDATED: { transaction: FinanceTransaction };
  TRANSACTION_DELETED: { id: string };
  BUDGET_WARNING: { categoryId: string; amountMinor: number; limitMinor: number; currency: string };
  FINANCE_CATEGORY_CHANGED: { category: FinanceCategory };
  BUDGET_CHANGED: { budget: Budget };
  BUDGET_DELETED: { id: string };
  SAVINGS_UPDATED: { account: SavingsAccount };
  SAVINGS_DELETED: { id: string };
  SHOPPING_ITEM_ADDED: { item: ShoppingItem };
  SHOPPING_ITEM_TOGGLED: { item: ShoppingItem };
  SHOPPING_ITEM_UPDATED: { item: ShoppingItem };
  SHOPPING_ITEM_DELETED: { id: string };
  SHOPPING_LIST_CHANGED: { list: ShoppingList };
  GOAL_CREATED: { goal: Goal };
  GOAL_UPDATED: { goal: Goal };
  GOAL_DELETED: { id: string };
  GOAL_STEP_TOGGLED: { goal: Goal; stepId: string };
  MEAL_PLAN_CHANGED: { meal: PlannedMeal };
  PANTRY_CHANGED: { item: PantryItem };
  DAILY_TASK_CHANGED: { task: DailyTask };
  HOUSEHOLD_TASK_CHANGED: { task: HouseholdTask | null };
  REMINDER_CHANGED: { reminder: Reminder };
  REMINDER_DELETED: { id: string };
  DAY_CENTER_CHANGED: { state: DayCenterState };
  BACKUP_EXPORTED: { createdAt: string };
  BACKUP_IMPORTED: { importedAt: string };
  NAVIGATION_REQUESTED: { screen: string };
  DASHBOARD_CONTROL_REQUESTED: { action: DashboardVoiceAction; replyText: string };
  SYSTEM_ERROR: { message: string; source?: string };
  SETTINGS_UPDATED: { settings: AppSettings };
  VOICE_ENTRY_CREATED: { entry: VoiceHistory };
  AURA_SUCCESS: { source: string };
}
