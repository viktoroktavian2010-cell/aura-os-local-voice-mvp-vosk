import manifest from '../../../docs/aura-voice-manifest.json';
import { auraUseCases } from '../db/useCases';
import { startSceneMusic, stopSceneMusic } from './sceneMusic';

export type AuraLocale = 'ru' | 'en';
export type AuraVoiceLineId = (typeof manifest.lines)[number]['id'];
export type AuraPlaybackResult = 'user-audio' | 'text-only';
export type AuraContextScenario = 'morning' | 'focus' | 'nutrition_shopping' | 'reminders_state' | 'evening';
export type AuraContextPlaybackResult = 'text-only' | 'suppressed';

export const AURA_SYSTEM_VOICE_ASSET = 'audio/aura-onboarding-first-greeting.mp3' as const;

type VoiceLine = (typeof manifest.lines)[number];
const recentLines = new Map<string, number>();
let activeVoiceAudio: HTMLAudioElement | null = null;

if (typeof window !== 'undefined') window.addEventListener('aura:stop-voice-playback', () => stopAuraVoicePlayback());

/** Resolves only the bundled, user-provided recording; no alternate voice is ever selected. */
export function getAuraSystemVoiceUrl(): string {
  const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
  return `${base}${AURA_SYSTEM_VOICE_ASSET}`;
}

/** True only while the fixed local user recording is playing. */
export const isAuraSpeaking = (): boolean => Boolean(activeVoiceAudio);

async function playFixedUserVoiceAsset(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof window.Audio !== 'function') return false;
  try {
    stopAuraVoicePlayback();
    const audio = new Audio(getAuraSystemVoiceUrl());
    activeVoiceAudio = audio;
    audio.addEventListener('ended', () => {
      if (activeVoiceAudio === audio) activeVoiceAudio = null;
      window.dispatchEvent(new Event('aura:assistant-audio-end'));
    }, { once: true });
    audio.addEventListener('error', () => {
      if (activeVoiceAudio === audio) activeVoiceAudio = null;
      window.dispatchEvent(new Event('aura:assistant-audio-end'));
    }, { once: true });
    window.dispatchEvent(new Event('aura:assistant-audio-start'));
    await audio.play();
    return true;
  } catch {
    stopAuraVoicePlayback();
    return false;
  }
}

/** Home greeting may play only the bundled user recording; personalization remains text-only. */
export async function playAuraHomeGreeting(_userName: string, _locale: AuraLocale, _firstGreeting: boolean): Promise<AuraPlaybackResult> {
  stopAuraVoicePlayback();
  startSceneMusic('greeting');
  const played = await playFixedUserVoiceAsset();
  if (!played) stopSceneMusic('greeting');
  return played ? 'user-audio' : 'text-only';
}

export function stopAuraVoicePlayback(): void {
  if (!activeVoiceAudio) return;
  activeVoiceAudio.pause();
  activeVoiceAudio.currentTime = 0;
  activeVoiceAudio = null;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('aura:assistant-audio-end'));
}

export interface AuraDayVoiceContext {
  mode?: 'morning' | 'focus' | 'evening' | 'recovery';
  energy?: number | null;
  waterMl?: number;
  morningMovementCompleted?: boolean;
  morningBreathingCompleted?: boolean;
  pendingTaskTitles?: string[];
  openTaskCount?: number;
  completedTaskCount?: number;
  pendingReminderTitles?: string[];
  plannedMealCount?: number;
  completedMealCount?: number;
  shoppingAdded?: number;
  shoppingItemNames?: string[];
  reminderTitle?: string;
  reminderAction?: 'done' | 'snoozed';
}

function claimCooldown(key: string, cooldownMs: number): boolean {
  if (typeof window === 'undefined') return true;
  const now = Date.now();
  const memoryTime = recentLines.get(key) ?? 0;
  let persistedTime = 0;
  try { persistedTime = Number(window.localStorage.getItem(`aura.voice.cooldown.${key}`)) || 0; } catch { /* Storage may be disabled. */ }
  if (now - Math.max(memoryTime, persistedTime) < cooldownMs) return false;
  recentLines.set(key, now);
  try { window.localStorage.setItem(`aura.voice.cooldown.${key}`, String(now)); } catch { /* Keep in-memory dedupe and text fallback. */ }
  return true;
}

function claimLinePlayback(id: AuraVoiceLineId, locale: AuraLocale, cooldownMs = 20 * 60_000): boolean {
  return claimCooldown(`${id}:${locale}`, cooldownMs);
}

export function getAuraVoiceLine(id: AuraVoiceLineId, locale: AuraLocale) {
  const line = (manifest.lines as readonly VoiceLine[]).find(item => item.id === id);
  return line?.audio[locale];
}

const count = (value: number | undefined) => Math.max(0, Math.floor(value ?? 0));
const sample = (values: string[] | undefined, fallback: string) => values?.filter(Boolean).slice(0, 2).join(', ') || fallback;

/** Build short, data-aware lines without changing the stable RU/EN manifest catalog. */
export function buildAuraContextLine(scenario: AuraContextScenario, locale: AuraLocale, context: AuraDayVoiceContext = {}): string {
  const tasks = count(context.openTaskCount);
  const completedTasks = count(context.completedTaskCount);
  const meals = count(context.plannedMealCount);
  const completedMeals = count(context.completedMealCount);
  const water = count(context.waterMl);
  const energy = context.energy;
  const focus = sample(context.pendingTaskTitles, locale === 'en' ? 'one small step' : 'одного небольшого шага');
  const reminders = sample(context.pendingReminderTitles, locale === 'en' ? 'no urgent reminders' : 'срочных напоминаний нет');
  const shopping = sample(context.shoppingItemNames, locale === 'en' ? 'the planned ingredients' : 'продукты из плана');

  if (locale === 'en') {
    switch (scenario) {
      case 'morning': {
        const practice = context.morningMovementCompleted && context.morningBreathingCompleted ? 'Your morning practices are done.' : 'There is still room for a gentle morning practice.';
        return `Good morning. ${practice} You have ${tasks} open ${tasks === 1 ? 'task' : 'tasks'}; start with ${focus}.${energy != null ? ` Your energy is ${energy} out of 5.` : ''}`;
      }
      case 'focus':
        return energy != null && energy <= 2
          ? `Your energy is ${energy} out of 5, so keep today light. Choose just ${focus}; moving other tasks can wait.`
          : `A steady focus is enough. You have ${tasks} open ${tasks === 1 ? 'task' : 'tasks'}; begin with ${focus}.`;
      case 'nutrition_shopping':
        return context.shoppingAdded != null
          ? context.shoppingAdded > 0 ? `I added ${context.shoppingAdded} missing ${context.shoppingAdded === 1 ? 'item' : 'items'} for ${meals} planned meals to your shopping list.` : `Your planned meals are covered by current pantry stock and shopping items.`
          : `For your planned meals, keep an eye on ${shopping}.`;
      case 'reminders_state':
        if (context.reminderTitle) return context.reminderAction === 'done' ? `“${context.reminderTitle}” is marked done. One less thing to hold in mind.` : `“${context.reminderTitle}” is postponed for 30 minutes. You can return to it later.`;
        return `Your reminders are up to date. Next to keep in view: ${reminders}.`;
      case 'evening':
        return `As the day winds down, ${completedTasks} ${completedTasks === 1 ? 'task is' : 'tasks are'} complete${meals ? ` and ${completedMeals} of ${meals} planned meals are marked` : ''}. You logged ${water} millilitres of water. Let the rest wait until tomorrow.`;
    }
  }

  switch (scenario) {
    case 'morning': {
      const practice = context.morningMovementCompleted && context.morningBreathingCompleted ? 'Утренние практики уже отмечены.' : 'Для утренней практики ещё есть время.';
      return `Доброе утро. ${practice} Открытых задач: ${tasks}; можно начать с «${focus}».${energy != null ? ` Энергия сейчас — ${energy} из 5.` : ''}`;
    }
    case 'focus':
      return energy != null && energy <= 2
        ? `Энергия сейчас ${energy} из 5 — сегодня можно оставить только главное: «${focus}». Остальное можно перенести без спешки.`
        : `Сохраним спокойный фокус. Открытых задач: ${tasks}; начните с «${focus}».`;
    case 'nutrition_shopping':
      return context.shoppingAdded != null
        ? context.shoppingAdded > 0 ? `Для ${meals} запланированных блюд в список покупок добавлено позиций: ${context.shoppingAdded}.` : 'Запланированные блюда уже покрыты запасами и текущим списком покупок.'
        : `Для запланированных блюд проверьте: ${shopping}.`;
    case 'reminders_state':
      if (context.reminderTitle) return context.reminderAction === 'done' ? `Напоминание «${context.reminderTitle}» отмечено как выполненное. Можно отпустить его из внимания.` : `Напоминание «${context.reminderTitle}» отложено на 30 минут. К нему можно вернуться позже.`;
      return `Состояние напоминаний: следующим стоит держать в виду — ${reminders}.`;
    case 'evening':
      return `День постепенно завершается. Выполнено задач: ${completedTasks}${meals ? `; отмечено приёмов пищи: ${completedMeals} из ${meals}` : ''}; воды записано ${water} мл. Остальное можно спокойно оставить на завтра.`;
  }
}

export async function playAuraContextualScenario(
  scenario: AuraContextScenario,
  locale: AuraLocale,
  context: AuraDayVoiceContext = {},
  cooldownMs = 20 * 60_000
): Promise<{ line: string; result: AuraContextPlaybackResult }> {
  const line = buildAuraContextLine(scenario, locale, context);
  if (!claimCooldown(`context:${scenario}:${locale}`, cooldownMs)) return { line, result: 'suppressed' };
  return { line, result: 'text-only' };
}

/** Plays the one fixed user-provided recording, or returns text-only if unavailable. */
export async function playAuraVoiceLine(id: AuraVoiceLineId, locale: AuraLocale): Promise<AuraPlaybackResult> {
  const localizedLine = getAuraVoiceLine(id, locale);
  if (!localizedLine || localizedLine.audioFile !== AURA_SYSTEM_VOICE_ASSET) return 'text-only';
  const isHomeGreeting = id === 'screen.dashboard';
  if (isHomeGreeting) stopAuraVoicePlayback();
  if (!isHomeGreeting && !(await auraUseCases.getSettings()).voiceEnabled) return 'text-only';
  if (!claimLinePlayback(id, locale)) return 'text-only';

  if (isHomeGreeting) startSceneMusic('greeting');
  const played = await playFixedUserVoiceAsset();
  if (!played && isHomeGreeting) stopSceneMusic('greeting');
  return played ? 'user-audio' : 'text-only';
}
