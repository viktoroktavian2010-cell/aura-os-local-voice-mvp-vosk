/**
 * Voice commands of the «Быт» block: pantry, home reminders and today's meals.
 * Input is the normalized (lower-case, punctuation-free) command text.
 */
import { dayCenterUseCases } from '../db/dayCenter';
import type { MealType } from '../db/types';

export type HouseholdAction =
  | { type: 'open' }
  | { type: 'pantry.list' }
  | { type: 'pantry.add'; name?: string; quantity: number; unit: string }
  | { type: 'reminder.list' }
  | { type: 'reminder.add'; title?: string; dueAt?: string }
  | { type: 'reminder.done'; title: string }
  | { type: 'meal.done'; mealType: MealType };

const PANTRY = '(?:кладовую|кладовку|кладовой|кладовке|кладовая|кладовка|запасы|запасах|комору|коморі|комора|pantry)';
const OPEN = '(?:открой|открыть|покажи|показать|зайди в|перейди в|перейди к|включи|відкрий|покажи|open|show)';
const ADD = '(?:добавь|добавить|запиши|положи|внеси|додай|додати|поклади|add|put)';

const numberValues: Record<string, number> = {
  один: 1, одна: 1, одну: 1, одно: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10,
  одиннадцать: 11, двенадцать: 12, пятнадцать: 15, двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, полтора: 1.5, полторы: 1.5
};
const toNumber = (token: string): number | undefined => {
  const value = numberValues[token] ?? (/^\d+(?:\.\d+)?$/.test(token) ? Number(token) : NaN);
  return Number.isFinite(value) ? value : undefined;
};

const units: Array<[RegExp, string]> = [
  [/^(?:кг|килограмм(?:а|ов)?|кило)$/u, 'кг'], [/^(?:г|гр|грамм(?:а|ов)?)$/u, 'г'], [/^(?:л|литр(?:а|ов)?)$/u, 'л'],
  [/^(?:мл|миллилитр(?:а|ов)?)$/u, 'мл'], [/^(?:шт|штук(?:а|и|у)?)$/u, 'шт'], [/^(?:пачк(?:а|и|у)|пачек)$/u, 'пачка'],
  [/^(?:бутылк(?:а|и|у)|бутылок)$/u, 'бутылка'], [/^(?:упаковк(?:а|и|у)|упаковок)$/u, 'упаковка'], [/^(?:банк(?:а|и|у)|банок)$/u, 'банка']
];
const toUnit = (token: string | undefined) => token ? units.find(([pattern]) => pattern.test(token))?.[1] : undefined;

/** «молоко 2 литра», «2 литра молока», «литр молока», «гречка» */
function parseStock(rest: string): HouseholdAction {
  const tokens = rest.split(' ').filter(Boolean);
  let quantity = 1;
  let unit = 'шт';
  const lastUnit = toUnit(tokens.at(-1));
  const tail = toNumber(tokens.at(lastUnit ? -2 : -1) ?? '');
  if (tail !== undefined) {
    quantity = tail; unit = lastUnit ?? unit;
    tokens.splice(lastUnit ? -2 : -1);
  } else {
    const head = toNumber(tokens[0] ?? '');
    if (head !== undefined) { quantity = head; tokens.shift(); }
    const headUnit = toUnit(tokens[0]);
    if (headUnit) { unit = headUnit; tokens.shift(); }
  }
  return { type: 'pantry.add', name: tokens.join(' ') || undefined, quantity, unit };
}

/** Pulls «через 30 минут», «завтра», «в 18:30», «в 6 вечера» out of the reminder text. */
function parseReminder(rest: string, now = new Date()): HouseholdAction {
  let text = ` ${rest} `;
  let due: Date | undefined;
  const relative = text.match(/ через (?:(\S+) )?(минут\S*|час\S*|полчаса) /u);
  if (relative) {
    const amount = relative[1] ? toNumber(relative[1]) : 1;
    if (amount !== undefined) {
      const minutes = relative[2] === 'полчаса' ? 30 : relative[2].startsWith('час') ? amount * 60 : amount;
      due = new Date(now.getTime() + minutes * 60_000);
      text = text.replace(relative[0], ' ');
    }
  }
  if (!due) {
    const day = text.match(/ (сегодня|завтра) /u)?.[1];
    if (day) text = text.replace(` ${day} `, ' ');
    const clock = text.match(/ в (\S+?)(?::(\d\d))?( (?:часов|часа|час))?( (?:утра|дня|вечера|ночи))?(?= )/u);
    let hour = clock ? toNumber(clock[1]) : undefined;
    // «в 2 магазинах» is not a time: require minutes, «часов», a part of day, or the end of the phrase.
    const isTime = clock && (clock[2] || clock[3] || clock[4] || text.trimEnd().endsWith(clock[0].trim()));
    if (clock && isTime && hour !== undefined && hour <= 23) {
      if (/дня|вечера/u.test(clock[4] ?? '') && hour < 12) hour += 12;
      due = new Date(now);
      due.setHours(hour, Number(clock[2] ?? 0), 0, 0);
      if (day === 'завтра' || (!day && due <= now)) due.setDate(due.getDate() + 1);
      text = text.replace(clock[0], '');
    } else if (day === 'завтра') {
      due = new Date(now); due.setDate(due.getDate() + 1); due.setHours(9, 0, 0, 0);
    }
  }
  const title = text.replace(/\s+/gu, ' ').trim();
  return { type: 'reminder.add', title: title || undefined, dueAt: due?.toISOString() };
}

const mealWords: Record<string, MealType> = {
  завтрак: 'breakfast', позавтракал: 'breakfast', позавтракала: 'breakfast', обед: 'lunch', пообедал: 'lunch', пообедала: 'lunch',
  ужин: 'dinner', поужинал: 'dinner', поужинала: 'dinner', перекус: 'snack', перекусил: 'snack', перекусила: 'snack'
};

export function parseHousehold(text: string): HouseholdAction | null {
  const match = (source: string) => text.match(new RegExp(`^${source}$`, 'u'));

  if (match(`(?:(?:что|що)(?: есть| лежит)? (?:в|у) ${PANTRY}|какие (?:у меня )?запасы|${OPEN} (?:мою )?${PANTRY})`)) return { type: 'pantry.list' };
  const stock = match(`(?:${ADD} )?(?:в|во|до|to) ${PANTRY} (.+)`) ?? match(`${ADD} (.+) (?:в|во|до|to) ${PANTRY}`);
  if (stock) return parseStock(stock[1]);
  if (match(`${ADD} (?:в|во|до|to) ${PANTRY}`)) return { type: 'pantry.add', quantity: 1, unit: 'шт' };

  const done = match('(?:отметь|заверши|выполни|познач) напоминание (.+?)(?: (?:выполненным|выполнено|готово))?') ?? match('напоминание (.+) (?:выполнено|готово)');
  if (done) return { type: 'reminder.done', title: done[1] };
  if (match(`(?:(?:${OPEN}|какие|прочитай) )?(?:мои |у меня )?(?:напоминания|нагадування)(?: на сегодня)?`)) return { type: 'reminder.list' };
  const reminder = match('(?:напомни|напомнить|нагадай|remind|(?:создай|добавь|поставь|додай|створи) (?:напоминание|нагадування))(?: (?:мне|мені|me))?(?: (?:о том что|что|про|о|to))?(?: (.+))?');
  if (reminder) return parseReminder(reminder[1] ?? '');

  const meal = match('(?:я )?(позавтракала?|пообедала?|поужинала?|перекусила?)')
    ?? match('(?:отметь )?(завтрак|обед|ужин|перекус) (?:готов|готово|съеден|выполнен|выполненным|приготовлен)')
    ?? match('отметь (завтрак|обед|ужин|перекус)');
  if (meal) return { type: 'meal.done', mealType: mealWords[meal[1]] };

  if (match(`${OPEN} (?:раздел |блок )?(?:быт|быту|бит|быть|побут|бытовой блок|блок быт|домашние дела|питание)`)) return { type: 'open' };
  return null;
}

const mealNames: Record<MealType, string> = { breakfast: 'Завтрак', lunch: 'Обед', dinner: 'Ужин', snack: 'Перекус' };
const when = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export async function runHousehold(action: HouseholdAction): Promise<{ done: boolean; replyText: string; openScreen: boolean }> {
  const reply = (replyText: string, done = true, openScreen = false) => ({ done, replyText, openScreen });
  switch (action.type) {
    case 'open': return reply('Открываю «Быт».', true, true);
    case 'pantry.list': {
      const { pantry } = await dayCenterUseCases.snapshot();
      return reply(pantry.length ? `В кладовой: ${pantry.map(item => `${item.name} — ${item.quantity} ${item.unit}`).join(', ')}.` : 'Кладовая пока пуста.', true, true);
    }
    case 'pantry.add': {
      if (!action.name) return reply('Что добавить в кладовую?', false);
      const saved = await dayCenterUseCases.addPantryStock(action.name, action.quantity, action.unit);
      return reply(`В кладовой: ${saved.name} — ${saved.quantity} ${saved.unit}.`);
    }
    case 'reminder.list': {
      const { reminders } = await dayCenterUseCases.snapshot();
      return reply(reminders.length ? `Напоминания: ${reminders.map(item => item.title).join(', ')}.` : 'На сегодня напоминаний нет.', true, true);
    }
    case 'reminder.add': {
      if (!action.title) return reply('О чём напомнить?', false);
      await dayCenterUseCases.createReminder(action.title, action.dueAt);
      return reply(`Записала напоминание «${action.title}»${action.dueAt ? ` на ${when.format(new Date(action.dueAt))}` : ''}.`);
    }
    case 'reminder.done': {
      const { reminders } = await dayCenterUseCases.snapshot();
      const found = reminders.filter(item => item.title.toLowerCase().includes(action.title));
      if (found.length !== 1) return reply(found.length ? `Подходящих напоминаний несколько: ${found.map(item => item.title).join(', ')}. Назовите точнее.` : `Не нашла напоминание «${action.title}» на сегодня.`, false);
      await dayCenterUseCases.completeReminder(found[0].id);
      return reply(`Напоминание «${found[0].title}» выполнено.`);
    }
    case 'meal.done': {
      const { meals } = await dayCenterUseCases.snapshot();
      const meal = meals.find(item => item.mealType === action.mealType && !item.completedAt);
      if (!meal) return reply(`${mealNames[action.mealType]}: в плане на сегодня нет неотмеченного блюда.`, false);
      await dayCenterUseCases.completeMeal(meal.id);
      return reply(`${mealNames[action.mealType]} «${meal.title}» отмечен.`);
    }
  }
}
