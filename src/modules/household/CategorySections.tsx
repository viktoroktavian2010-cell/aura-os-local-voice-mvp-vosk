import { useState, type FormEvent, type ReactNode } from 'react';
import { dayCenterUseCases } from '../../core/db/dayCenter';
import type { HouseholdArea } from '../../core/db/types';
import { auraUseCases } from '../../core/db/useCases';
import { useResource } from '../../shared/utils/useResource';
import { EmptyState, ErrorState, GlassCard, GoldButton } from '../../shared/ui';
import { ScreenHeading } from '../../shared/ui/ScreenHeading';

type Row = { id: string; title: string; note?: string; done: boolean; locked?: boolean };
type ListProps = {
  heading: string; placeholder: string; rows: Row[] | null; error: string | null; retry: () => void;
  onAdd: (title: string) => Promise<unknown>; onToggle: (row: Row) => Promise<unknown>; onDelete: (row: Row) => Promise<unknown>;
  extraField?: ReactNode;
};

const dayKey = (value: string | Date) => new Date(value).toLocaleDateString('sv-SE');
const message = (error: unknown) => error instanceof Error ? error.message : 'Не удалось сохранить.';
const dateTime = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

function TaskList({ heading, placeholder, rows, error, retry, onAdd, onToggle, onDelete, extraField }: ListProps) {
  const [title, setTitle] = useState('');
  const [notice, setNotice] = useState('');
  const run = async (action: () => Promise<unknown>) => {
    setNotice('');
    try { await action(); return true; } catch (failure) { setNotice(message(failure)); return false; }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (title.trim() && await run(() => onAdd(title.trim()))) setTitle('');
  };

  return <GlassCard className="panel-padding" style={{ marginTop: 14 }}>
    <h2 className="section-title">{heading}</h2>
    <form className="form-stack" onSubmit={submit}>
      <input className="field" value={title} onChange={event => setTitle(event.target.value)} placeholder={placeholder} aria-label={`${heading}: новая задача`} maxLength={120} required />
      {extraField}
      <GoldButton type="submit" disabled={!title.trim()}>Добавить</GoldButton>
    </form>
    {notice && <p className="notice" role="alert">{notice}</p>}
    {error ? <ErrorState message={error} onRetry={retry} />
      : !rows ? <div className="loading-state" role="status">Загрузка…</div>
      : !rows.length ? <EmptyState icon="household" title="Пока пусто" description="Добавьте первую задачу." />
      : <ul className="row-list">{rows.map(row => <li className={`data-row${row.done ? ' is-checked' : ''}`} key={row.id}>
        <label className="day-center-task"><input type="checkbox" checked={row.done} disabled={row.locked} onChange={() => void run(() => onToggle(row))} /><span><strong>{row.title}</strong>{row.note && <small>{row.note}</small>}</span></label>
        <GoldButton variant="danger" onClick={() => void run(() => onDelete(row))} aria-label={`Удалить: ${row.title}`}>Удалить</GoldButton>
      </li>)}</ul>}
  </GlassCard>;
}

const loadToday = () => Promise.all([dayCenterUseCases.listDailyTasks(), dayCenterUseCases.listCalendarEvents()]);

export function TodaySection({ revision }: { revision: number }) {
  const resource = useResource(loadToday, revision);
  const today = dayKey(new Date());
  // Unfinished tasks from earlier days stay visible so nothing gets lost.
  // Tasks created by a reminder are shown only in «Напоминания».
  const fromReminders = new Set(resource.data?.[1].map(item => item.taskId));
  const rows = resource.data?.[0]
    .filter(task => !fromReminders.has(task.id) && (task.day === today || (task.day < today && task.status === 'open')))
    .map(task => ({ id: task.id, title: task.title, note: task.day < today ? 'Перенесено с прошлых дней' : undefined, done: task.status === 'done', locked: task.status === 'done' }))
    .sort((a, b) => Number(a.done) - Number(b.done)) ?? null;
  return <>
    <ScreenHeading eyebrow="БЫТ / СЕГОДНЯ" title="Дела на сегодня" />
    <TaskList heading="Задачи" placeholder="Что нужно сделать сегодня?" rows={rows} error={resource.error} retry={resource.retry}
      onAdd={title => dayCenterUseCases.addDailyTask(title)} onToggle={row => dayCenterUseCases.completeTask(row.id)} onDelete={row => dayCenterUseCases.deleteDailyTask(row.id)} />
  </>;
}

function AreaList({ revision, area, heading, placeholder, daily }: { revision: number; area: HouseholdArea; heading: string; placeholder: string; daily?: boolean }) {
  const resource = useResource(auraUseCases.listHouseholdTasks, revision);
  const today = dayKey(new Date());
  // Routine checkmarks count only for the day they were made.
  const rows = resource.data
    ?.filter(task => task.area === area)
    .map(task => ({ id: task.id, title: task.title, done: task.done && (!daily || dayKey(task.updatedAt) === today) })) ?? null;
  return <TaskList heading={heading} placeholder={placeholder} rows={daily ? rows && [...rows].reverse() : rows} error={resource.error} retry={resource.retry}
    onAdd={title => auraUseCases.addHouseholdTask(title, area)} onToggle={row => auraUseCases.setHouseholdTaskDone(row.id, !row.done)} onDelete={row => auraUseCases.deleteHouseholdTask(row.id)} />;
}

export function CleaningSection({ revision }: { revision: number }) {
  return <>
    <ScreenHeading eyebrow="БЫТ / УБОРКА" title="Уборка" />
    <AreaList revision={revision} area="cleaning" heading="Задачи по уборке" placeholder="Например, вымыть пол" />
  </>;
}

export function RoutineSection({ revision }: { revision: number }) {
  return <>
    <ScreenHeading eyebrow="БЫТ / РУТИНА" title="Утренняя и вечерняя рутина" description="Отметки обнуляются каждый новый день." />
    <AreaList revision={revision} area="morning" heading="Утро" placeholder="Например, сделать зарядку" daily />
    <AreaList revision={revision} area="evening" heading="Вечер" placeholder="Например, подготовить одежду" daily />
  </>;
}

export function RemindersSection({ revision }: { revision: number }) {
  const resource = useResource(dayCenterUseCases.listCalendarEvents, revision);
  const [when, setWhen] = useState('');
  const rows = resource.data
    ?.map(item => ({ id: item.id, title: item.title, note: dateTime.format(new Date(item.dueAt)), done: item.status === 'done', locked: item.status === 'done' }))
    .sort((a, b) => Number(a.done) - Number(b.done)) ?? null;
  const add = async (title: string) => {
    await dayCenterUseCases.createCalendarEvent(title, when, 0);
    setWhen('');
  };
  const remove = async (row: Row) => {
    const taskId = resource.data?.find(item => item.id === row.id)?.taskId;
    await dayCenterUseCases.deleteCalendarEvent(row.id);
    if (taskId) await dayCenterUseCases.deleteDailyTask(taskId);
  };
  return <>
    <ScreenHeading eyebrow="БЫТ / НАПОМИНАНИЯ" title="Напоминания" />
    <TaskList heading="Мои напоминания" placeholder="О чём напомнить?" rows={rows} error={resource.error} retry={resource.retry}
      onAdd={add} onToggle={row => dayCenterUseCases.completeReminder(row.id)} onDelete={remove}
      extraField={<label className="field-label">Дата и время<input className="field" type="datetime-local" value={when} onChange={event => setWhen(event.target.value)} required /></label>} />
  </>;
}
