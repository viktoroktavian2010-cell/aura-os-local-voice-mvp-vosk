import type { VoiceHistory, VoiceSource, VoiceStatus } from '../db/types';
import { auraUseCases } from '../db/useCases';
import { formatMoneyMinor } from '../../shared/utils/format';
import { runHousehold } from './householdCommands';
import type { ScreenId } from '../store/uiStore';
import type { ParsedCommand } from './commandParser';

export interface CommandResult {
  status: VoiceStatus;
  replyText: string;
  parsedIntent: Record<string, unknown> | null;
  /** Screen to show after the command, if its answer is best seen there. */
  openScreen?: ScreenId;
  confirmLabel?: string;
  confirm?: () => Promise<string>;
}

const screenNames: Record<ScreenId, string> = {
  dashboard: 'Главная', health: 'Здоровье', finance: 'Финансы', analytics: 'Аналитика', 'voice-assistant': 'Голос',
  shopping: 'Покупки', goals: 'Цели', settings: 'Настройки', 'day-center': 'Центр дня', household: 'Быт'
};

export async function runCommand(command: ParsedCommand): Promise<CommandResult> {
  if (command.kind === 'unknown') return { status: 'clarification', replyText: 'Не распознал команду.', parsedIntent: null };
  if (command.kind === 'dashboard_control') {
    const action = command.action;
    const replyText = action.type === 'weather.open' ? 'Открываю подробный прогноз на главном экране.'
      : action.type === 'weather.close' ? 'Свернула подробный прогноз.'
      : action.type === 'summary.open' ? 'Открываю сводку дня на главном экране.'
      : action.type === 'summary.close' ? 'Закрываю сводку дня.'
      : action.type === 'dashboard.reset' ? 'Возвращаюсь на главный экран и сбрасываю фокус.'
      : action.type === 'menu.open' ? 'Открываю меню быстрых действий.'
      : action.type === 'menu.close' ? 'Закрываю меню быстрых действий.'
      : action.type === 'activity.period' ? `Показываю активность за ${action.days} дней на главном экране.`
      : action.type === 'widget.clear-focus' ? 'Сняла выделение с карточки главного экрана.'
      : `Выделяю карточку «${({ weather: 'Погода', health: 'Здоровье', finance: 'Финансы', analytics: 'Аналитика', 'day-center': 'Центр дня', shopping: 'Покупки', household: 'Быт', sphere: 'Aura' } as const)[action.widget]}».`;
    return { status: 'completed', replyText, parsedIntent: { type: 'dashboard_control', action } };
  }
  if (command.kind === 'navigate') return { status: 'completed', replyText: `Открываю раздел «${screenNames[command.screen]}».`, parsedIntent: { type: 'navigate', screen: command.screen } };
  if (command.kind === 'household') {
    const outcome = await runHousehold(command.action);
    return { status: outcome.done ? 'completed' : 'clarification', replyText: outcome.replyText, parsedIntent: { type: 'household', action: command.action }, openScreen: outcome.openScreen ? 'household' : undefined };
  }
  if (command.kind === 'add_water') {
    if (!command.amountMl) return { status: 'clarification', replyText: 'Сколько миллилитров воды записать?', parsedIntent: { type: 'add_water' } };
    if (command.amountMl < 1 || command.amountMl > 5000) return { status: 'clarification', replyText: 'Уточните объём воды от 1 до 5000 мл.', parsedIntent: { type: 'add_water' } };
    await auraUseCases.addWater(command.amountMl);
    return { status: 'completed', replyText: `Записано ${command.amountMl} мл воды.`, parsedIntent: { type: 'add_water', amountMl: command.amountMl } };
  }
  if (command.kind === 'transaction') {
    if (!command.title || !command.amountMinor) return { status: 'clarification', replyText: !command.title ? 'Как назвать операцию?' : 'Укажите сумму.', parsedIntent: { type: command.transactionKind, title: command.title, currency: command.currency } };
    await auraUseCases.createTransaction({ kind: command.transactionKind, title: command.title, amountMinor: command.amountMinor, currency: command.currency ?? 'USD' });
    return { status: 'completed', replyText: `${command.transactionKind === 'income' ? 'Доход' : 'Расход'} «${command.title}» сохранён: ${formatMoneyMinor(command.amountMinor, command.currency ?? 'USD')}.`, parsedIntent: { type: command.transactionKind, title: command.title, amountMinor: command.amountMinor, currency: command.currency ?? 'USD' } };
  }
  const transactions = await auraUseCases.listTransactions();
  const target = transactions.filter(row => row.kind === 'expense').sort((a,b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))[0];
  if (!target) return { status: 'clarification', replyText: 'В журнале пока нет расходов для удаления.', parsedIntent: { type: 'delete_last_transaction' } };
  return {
    status: 'needs_confirmation',
    replyText: `Удалить последний расход «${target.title}» на ${formatMoneyMinor(target.amountMinor, target.currency)}?`,
    parsedIntent: { type: 'delete_transaction', id: target.id },
    confirmLabel: 'Удалить расход',
    confirm: async () => { await auraUseCases.deleteTransaction(target.id); return `Расход «${target.title}» удалён.`; }
  };
}

export function createVoiceHistory(rawText: string, source: VoiceSource, result: CommandResult): Omit<VoiceHistory, 'id'> {
  return { source, rawText: rawText.trim(), parsedIntent: result.parsedIntent, status: result.status, replyText: result.replyText, createdAt: new Date().toISOString() };
}
