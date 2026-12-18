import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { dayCenterUseCases } from '../../core/db/dayCenter';
import { auraUseCases } from '../../core/db/useCases';
import type { Reminder } from '../../core/db/types';
import { useResource } from '../../shared/utils/useResource';
import { ErrorState, GlassCard, GoldButton, Modal } from '../../shared/ui';
import { ScreenHeading } from '../../shared/ui/ScreenHeading';

const loadCalendar = async () => Promise.all([dayCenterUseCases.listCalendarEvents(), auraUseCases.getSettings()]);
const weekdayLabels = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const reminderOptions = [
  { value: '', label: 'Без напоминания' },
  { value: '0', label: 'В момент события' },
  { value: '10', label: 'За 10 минут' },
  { value: '60', label: 'За 1 час' },
  { value: '1440', label: 'За 1 день' }
];

type PermissionState = NotificationPermission | 'unsupported';

function getPermission(): PermissionState {
  if (typeof window === 'undefined' || !window.isSecureContext || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dateInputValue(key: string) {
  return `${key}T09:00`;
}

function holidayFor(date: Date, locale: string) {
  const month = date.getMonth();
  const day = date.getDate();
  const english = locale === 'en-US';
  if (month === 0 && day === 7) return { name: english ? 'Orthodox Christmas' : 'Рождество Христово', short: english ? 'Christmas' : 'Рождество' };
  if (month === 0 && (day <= 6 || day === 8)) return { name: english ? 'New Year holidays' : 'Новогодние каникулы', short: english ? 'New Year' : 'Новый год' };
  const fixed: Record<string, { ru: [string, string]; en: [string, string] }> = {
    '1-23': { ru: ['День защитника Отечества', '23 февраля'], en: ['Defender of the Fatherland Day', 'Feb 23'] },
    '2-8': { ru: ['Международный женский день', '8 марта'], en: ['International Women’s Day', 'Mar 8'] },
    '4-1': { ru: ['Праздник Весны и Труда', '1 мая'], en: ['Spring and Labour Day', 'May 1'] },
    '4-9': { ru: ['День Победы', 'День Победы'], en: ['Victory Day', 'Victory Day'] },
    '5-12': { ru: ['День России', 'День России'], en: ['Russia Day', 'Russia Day'] },
    '10-4': { ru: ['День народного единства', 'День единства'], en: ['National Unity Day', 'Unity Day'] }
  };
  const entry = fixed[`${month}-${day}`];
  if (!entry) return null;
  const [name, short] = english ? entry.en : entry.ru;
  return { name, short };
}

function makeMonthGrid(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const mondayOffset = (first.getDay() + 6) % 7;
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - mondayOffset);
  return Array.from({ length: 42 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index));
}

function localDateTime(value: string, locale: string, withTime = true) {
  const date = new Date(value);
  return new Intl.DateTimeFormat(locale, withTime
    ? { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

export function DayCenterScreen({ revision }: { revision: number }) {
  const resource = useResource(loadCalendar, revision);
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  const [modalOpen, setModalOpen] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDateTime, setEventDateTime] = useState(() => dateInputValue(dateKey(new Date())));
  const [reminderOffset, setReminderOffset] = useState('10');
  const [permission, setPermission] = useState<PermissionState>(getPermission);
  const [notice, setNotice] = useState('');
  const events = resource.data?.[0] ?? [];
  const locale = resource.data?.[1]?.locale === 'en' ? 'en-US' : 'ru-RU';

  const gridDates = useMemo(() => makeMonthGrid(month), [month]);
  const eventsByDate = useMemo(() => {
    const grouped = new Map<string, Reminder[]>();
    for (const reminder of events) {
      const key = dateKey(new Date(reminder.dueAt));
      grouped.set(key, [...(grouped.get(key) ?? []), reminder]);
    }
    return grouped;
  }, [events]);
  const selectedEvents = useMemo(() => [...(eventsByDate.get(selectedDate) ?? [])].sort((a, b) => a.dueAt.localeCompare(b.dueAt)), [eventsByDate, selectedDate]);
  const monthTitle = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(month);
  const selectedDateTitle = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${selectedDate}T12:00:00`));
  const selectedHoliday = holidayFor(new Date(`${selectedDate}T12:00:00`), locale);

  useEffect(() => {
    if (permission !== 'granted') return;
    let live = true;
    const inFlight = new Set<string>();
    const checkReminders = async () => {
      try {
        const rows = await dayCenterUseCases.listCalendarEvents();
        const now = Date.now();
        for (const reminder of rows) {
          if (!live || reminder.status !== 'pending' || reminder.notifiedAt || reminder.notificationMinutesBefore === undefined || reminder.notificationMinutesBefore === null || inFlight.has(reminder.id)) continue;
          const notificationTime = Date.parse(reminder.dueAt) - reminder.notificationMinutesBefore * 60_000;
          if (notificationTime > now) continue;
          inFlight.add(reminder.id);
          try {
            if (Date.parse(reminder.dueAt) < now) {
              await dayCenterUseCases.markCalendarNotificationSent(reminder.id);
              continue;
            }
            const notification = new Notification('Aura OS · Важная дата', {
              body: `${reminder.title} · ${localDateTime(reminder.dueAt, locale)}`
            });
            notification.onclick = () => { window.focus(); notification.close(); };
            await dayCenterUseCases.markCalendarNotificationSent(reminder.id);
          } catch {
            // Keep the date pending if the browser refused to display the notification.
          } finally {
            inFlight.delete(reminder.id);
          }
        }
      } catch {
        // Notification polling is best-effort; calendar data remains available locally.
      }
    };
    void checkReminders();
    const timer = window.setInterval(() => { void checkReminders(); }, 30_000);
    const onVisible = () => { if (document.visibilityState === 'visible') void checkReminders(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { live = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [permission, locale]);

  if (resource.error) return <><ScreenHeading eyebrow="AURA / КАЛЕНДАРЬ" title="Календарь"/><ErrorState message={resource.error} onRetry={resource.retry}/></>;

  const openNewEvent = () => {
    setEventTitle('');
    setEventDateTime(dateInputValue(selectedDate));
    setReminderOffset('10');
    setModalOpen(true);
  };

  const requestNotifications = async () => {
    if (getPermission() === 'unsupported') {
      setPermission('unsupported');
      setNotice('В этом браузере уведомления недоступны.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      setNotice(result === 'granted' ? 'Напоминания включены для этого браузера.' : result === 'denied' ? 'Разрешите уведомления для Aura OS в настройках браузера.' : 'Разрешение на уведомления пока не выдано.');
    } catch {
      setNotice('Не удалось запросить разрешение. Проверьте настройки браузера.');
    }
  };

  const submitEvent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedDate = new Date(eventDateTime);
    if (!Number.isFinite(parsedDate.getTime())) {
      setNotice('Проверьте дату и время события.');
      return;
    }
    const offset = reminderOffset === '' ? null : Number(reminderOffset);
    if (offset !== null && parsedDate.getTime() - offset * 60_000 <= Date.now()) {
      setNotice('Чтобы поставить напоминание, выберите дату и время в будущем.');
      return;
    }
    const needsPermission = offset !== null && getPermission() === 'default';
    const permissionRequest = needsPermission ? Notification.requestPermission().catch(() => 'denied' as NotificationPermission) : null;
    try {
      const saved = await dayCenterUseCases.createCalendarEvent(eventTitle, parsedDate.toISOString(), offset);
      const nextPermission = permissionRequest ? await permissionRequest : getPermission();
      setPermission(nextPermission);
      setSelectedDate(dateKey(new Date(saved.dueAt)));
      const savedMonth = new Date(saved.dueAt);
      setMonth(new Date(savedMonth.getFullYear(), savedMonth.getMonth(), 1));
      setModalOpen(false);
      setNotice(offset === null
        ? 'Важная дата сохранена.'
        : nextPermission === 'granted'
          ? 'Важная дата сохранена, напоминание включено.'
          : 'Дата сохранена. Чтобы получать напоминания, разрешите уведомления в браузере.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Не удалось сохранить важную дату.');
    }
  };

  const changeMonth = (amount: number) => {
    const next = new Date(month.getFullYear(), month.getMonth() + amount, 1);
    setMonth(next);
    setSelectedDate(dateKey(next));
  };

  const completeEvent = async (reminder: Reminder) => {
    try {
      await dayCenterUseCases.completeReminder(reminder.id);
      setNotice('Дата отмечена как выполненная.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Не удалось обновить дату.');
    }
  };

  const deleteEvent = async (reminder: Reminder) => {
    try {
      await dayCenterUseCases.deleteCalendarEvent(reminder.id);
      setNotice('Важная дата удалена.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Не удалось удалить дату.');
    }
  };

  return <>
    <ScreenHeading eyebrow="AURA / КАЛЕНДАРЬ" title="Календарь" description="Важные даты и напоминания — в одном месте."/>
    {resource.loading && !resource.data ? <div className="loading-state" role="status" aria-live="polite">Загружаем календарь…</div> : <GlassCard className="panel-padding calendar-shell">
      <div className="calendar-toolbar">
        <div className="calendar-month-heading"><span className="eyebrow">ВАШИ ДАТЫ</span><h2>{monthTitle}</h2></div>
        <div className="calendar-toolbar__actions">
          <GoldButton variant="quiet" aria-label="Предыдущий месяц" onClick={() => changeMonth(-1)}>‹</GoldButton>
          <GoldButton variant="secondary" onClick={() => { const now = new Date(); setMonth(new Date(now.getFullYear(), now.getMonth(), 1)); setSelectedDate(dateKey(now)); }}>Сегодня</GoldButton>
          <GoldButton variant="quiet" aria-label="Следующий месяц" onClick={() => changeMonth(1)}>›</GoldButton>
          <GoldButton onClick={openNewEvent}>＋ Добавить дату</GoldButton>
        </div>
      </div>

      <div className="calendar-notification-bar" role="status">
        <p>{permission === 'granted'
          ? 'Напоминания включены · Aura OS покажет уведомление, пока приложение открыто.'
          : permission === 'denied'
            ? 'Уведомления заблокированы. Разрешите их для Aura OS в настройках браузера.'
            : permission === 'unsupported'
              ? 'Уведомления браузера недоступны в этой среде.'
              : 'Разрешите браузеру показывать напоминания о важных датах.'}</p>
        {permission !== 'granted' && permission !== 'unsupported' && <GoldButton variant="secondary" onClick={() => void requestNotifications()}>Включить напоминания</GoldButton>}
      </div>

      <div className="calendar-grid" role="grid" aria-label={`Календарь: ${monthTitle}`}>
        {weekdayLabels.map((day, index) => <div className={`calendar-weekday ${index >= 5 ? 'is-weekend' : ''}`} role="columnheader" key={day}>{day}</div>)}
        {gridDates.map(day => {
          const key = dateKey(day);
          const count = eventsByDate.get(key)?.length ?? 0;
          const isCurrentMonth = day.getMonth() === month.getMonth();
          const isToday = key === dateKey(new Date());
          const isWeekend = day.getDay() === 0 || day.getDay() === 6;
          const holiday = holidayFor(day, locale);
          const accessibleDate = `${day.toLocaleDateString(locale)}${isWeekend ? locale === 'en-US' ? ', weekend' : ', выходной' : ''}${holiday ? `, ${holiday.name}` : ''}${count ? `, ${count} дат` : ''}`;
          return <button type="button" role="gridcell" key={key} aria-selected={selectedDate === key} aria-label={accessibleDate} title={holiday?.name} className={`calendar-day ${isCurrentMonth ? '' : 'is-outside'} ${isToday ? 'is-today' : ''} ${isWeekend ? 'is-weekend' : ''} ${holiday ? 'is-holiday' : ''} ${selectedDate === key ? 'is-selected' : ''} ${count ? 'has-events' : ''}`} onClick={() => setSelectedDate(key)}>
            <span>{day.getDate()}</span>{holiday && <small className="calendar-day__holiday">{holiday.short}</small>}{count > 0 && <i aria-hidden="true">{count > 1 ? count : '•'}</i>}
          </button>;
        })}
      </div>

      <div className="calendar-agenda">
        <div className="calendar-agenda__heading"><div><span className="eyebrow">ПЛАН НА ДЕНЬ</span><h3>{selectedDateTitle}</h3></div><GoldButton variant="secondary" onClick={openNewEvent}>Добавить</GoldButton></div>
        {selectedHoliday && <div className="calendar-holiday-note"><span>ПРАЗДНИК</span><strong>{selectedHoliday.name}</strong></div>}
        {selectedEvents.length === 0 ? <p className="calendar-empty">На эту дату пока ничего не запланировано.</p> : <ul className="calendar-event-list">{selectedEvents.map(reminder => <li className={`calendar-event ${reminder.status === 'done' ? 'is-done' : ''}`} key={reminder.id}>
          <div className="calendar-event__time">{new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(reminder.dueAt))}</div>
          <div className="calendar-event__body"><strong>{reminder.title}</strong><small>{reminder.status === 'done' ? 'Выполнено' : reminder.notificationMinutesBefore == null ? 'Без напоминания' : `Напоминание ${reminder.notificationMinutesBefore === 0 ? 'в момент события' : `за ${reminder.notificationMinutesBefore >= 1440 ? '1 день' : reminder.notificationMinutesBefore === 60 ? '1 час' : `${reminder.notificationMinutesBefore} мин.`}`}`}</small></div>
          <div className="calendar-event__actions">{reminder.status === 'pending' && <GoldButton variant="secondary" onClick={() => void completeEvent(reminder)}>Готово</GoldButton>}<GoldButton variant="quiet" aria-label={`Удалить: ${reminder.title}`} onClick={() => void deleteEvent(reminder)}>Удалить</GoldButton></div>
        </li>)}</ul>}
      </div>
      {notice && <p className="notice" role="status" aria-live="polite">{notice}</p>}
    </GlassCard>}

    <Modal open={modalOpen} title="Добавить важную дату" onClose={() => setModalOpen(false)}>
      <form className="form-stack calendar-event-form" onSubmit={submitEvent}>
        <label className="field-label">Название<input className="field" value={eventTitle} onChange={event => setEventTitle(event.target.value)} placeholder="Например, годовщина" maxLength={120} required autoFocus/></label>
        <label className="field-label">Дата и время<input className="field" type="datetime-local" value={eventDateTime} onChange={event => setEventDateTime(event.target.value)} required/></label>
        <label className="field-label">Напоминание<select className="field" value={reminderOffset} onChange={event => setReminderOffset(event.target.value)}>{reminderOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <p className="field-hint">Напоминания показываются браузером, пока Aura OS открыта. Для выбранного напоминания потребуется разрешение на уведомления.</p>
        <div className="form-actions"><GoldButton type="button" variant="quiet" onClick={() => setModalOpen(false)}>Отмена</GoldButton><GoldButton type="submit">Сохранить дату</GoldButton></div>
      </form>
    </Modal>
  </>;
}
