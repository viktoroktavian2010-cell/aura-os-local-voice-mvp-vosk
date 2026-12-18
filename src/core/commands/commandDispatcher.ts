import type { VoiceHistory, VoiceSource } from '../db/types';
import { auraUseCases } from '../db/useCases';
import { eventBus } from '../events/eventBus';
import { toMinor } from '../../shared/utils/format';
import { isRubleCurrencyToken, parseSupportedCurrency } from '../currency';
import { joinNumberWords, parseCommand, type ParsedCommand } from './commandParser';
import { runCommand, type CommandResult } from './commandRegistry';

/**
 * The single entry point for every user command, spoken or typed, from any screen.
 * Aura (the sphere) and the voice assistant screen both go through here, so parsing,
 * execution, history and navigation behave identically everywhere.
 */
export interface DispatchRequest {
  text: string;
  source: VoiceSource;
  locale?: 'ru' | 'en';
  /** Pending follow-up question from a previous dispatch, if any. */
  clarification?: ParsedCommand | null;
  /** When false (no confirmation UI on this surface) destructive commands are not executed. */
  interactive?: boolean;
}

export interface DispatchOutcome {
  ok: boolean;
  status: 'completed' | 'clarification' | 'needs_confirmation' | 'conversation' | 'error';
  replyText: string;
  command: ParsedCommand | null;
  /** The command to keep asking about, or null when nothing is pending. */
  clarification: ParsedCommand | null;
  result: CommandResult | null;
  entry: VoiceHistory | null;
}

/** Turns the user's answer to a clarifying question into a runnable command. */
export function resolveClarification(pending: ParsedCommand | null | undefined, text: string): ParsedCommand {
  // A complete new command must never be swallowed as an "answer" to the previous question.
  const fresh = parseCommand(text);
  if (fresh.kind !== 'unknown') return fresh;
  if (pending?.kind === 'household') {
    const answer = text.trim().replace(/[.!?]+$/u, '');
    if (pending.action.type === 'reminder.add' && !pending.action.title) return { kind: 'household', action: { ...pending.action, title: answer } };
    if (pending.action.type === 'pantry.add' && !pending.action.name) return parseCommand(`добавь в кладовую ${answer}`);
  }
  if (pending?.kind === 'add_water') {
    const amount = Number(joinNumberWords(text.trim().toLowerCase().replace(/[.!?]+$/u, '').replace(/\s*мл$/u, '')));
    return { kind: 'add_water', amountMl: Number.isSafeInteger(amount) ? amount : undefined };
  }
  if (pending?.kind === 'transaction') {
    const normalized = text.normalize('NFKC').trim().replace(/[.,!?;:]+$/u, '');
    const match = normalized.match(/(\d+(?:[.,]\d{1,2})?)(?:\s*([^\s]+))?/u);
    const currencyToken = match?.[2]?.replace(/[.,!?;:]+$/u, '');
    if (currencyToken && isRubleCurrencyToken(currencyToken)) return { kind: 'unknown' };
    const currency = currencyToken ? parseSupportedCurrency(currencyToken) : undefined;
    if (pending.title && !pending.amountMinor) return { ...pending, amountMinor: match ? toMinor(match[1]) : undefined, currency: currency ?? pending.currency };
    if (!pending.title && pending.amountMinor) return { ...pending, title: text.trim() };
    if (!pending.title && !pending.amountMinor && match) return { ...pending, title: normalized.replace(match[0], '').trim() || undefined, amountMinor: toMinor(match[1]), currency: currency ?? 'USD' };
  }
  return fresh;
}

export async function dispatchCommand(request: Parameters<typeof execute>[0]): ReturnType<typeof execute> {
  // Replies are returned to the interface as text. Dynamic text is never synthesized into audio.
  return execute(request);
}

async function execute(request: DispatchRequest): Promise<DispatchOutcome> {
  const text = request.text.trim();
  const interactive = request.interactive ?? true;
  const empty = { command: null, clarification: null, result: null, entry: null } as const;
  if (!text) return { ok: false, status: 'error', replyText: 'Команда пустая. Скажите или введите команду.', ...empty };

  try {
    const pending = request.clarification ?? null;
    const command = pending ? resolveClarification(pending, text) : parseCommand(text);

    // This build is browser-only; unrecognized text never leaves the device.
    if (!pending && command.kind === 'unknown') {
      return { ok: false, status: 'error', replyText: `Команда не распознана: «${text}».`, command, clarification: null, result: null, entry: null };
    }

    const result = await runCommand(command);

    // Screen changes happen at once; the history write must not hold them back.
    if (command.kind === 'navigate' || command.kind === 'dashboard_control') {
      if (command.kind === 'navigate') eventBus.emit('NAVIGATION_REQUESTED', { screen: command.screen });
      else eventBus.emit('DASHBOARD_CONTROL_REQUESTED', { action: command.action, replyText: result.replyText });
      void auraUseCases.saveVoiceEntry(text, request.source, result).catch(error => console.warn('Aura: history was not saved.', error));
      return { ok: true, status: 'completed', replyText: result.replyText, command, clarification: null, result, entry: null };
    }

    // Surfaces without a confirm button must not leave a half-finished destructive action behind.
    if (result.status === 'needs_confirmation' && !interactive) {
      const replyText = 'Действие не выполнено: для него требуется подтверждение.';
      const entry = await auraUseCases.saveVoiceEntry(text, request.source, { status: 'received', replyText, parsedIntent: result.parsedIntent });
      return { ok: true, status: 'clarification', replyText, command, clarification: null, result, entry };
    }

    const entry = await auraUseCases.saveVoiceEntry(text, request.source, result);
    const status = result.status === 'needs_confirmation' ? 'needs_confirmation' : result.status === 'clarification' ? 'clarification' : 'completed';
    return { ok: true, status, replyText: result.replyText, command, clarification: status === 'clarification' && !(command.kind === 'household' && (command.action.type === 'meal.done' || command.action.type === 'reminder.done')) ? command : null, result, entry };
  } catch (error) {
    return { ok: false, status: 'error', replyText: error instanceof Error ? error.message : 'Не удалось выполнить команду.', ...empty };
  }
}
