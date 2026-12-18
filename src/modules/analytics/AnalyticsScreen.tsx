import { auraUseCases } from '../../core/db/useCases';
import { useResource } from '../../shared/utils/useResource';
import { ChartCard, EmptyState, ErrorState, MetricCard } from '../../shared/ui';
import { ScreenHeading } from '../../shared/ui/ScreenHeading';
import { formatMoneyMinor } from '../../shared/utils/format';
import { localDateFromDayKey } from '../../core/db/schema';

const dateValue = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? localDateFromDayKey(value) : new Date(value);
const dateLabel = (value: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(dateValue(value));
const dayNumber = (value: string) => Number(value.slice(-2));
const loadAnalytics = () => auraUseCases.loadAnalytics(30);
export function AnalyticsScreen({ revision }: { revision: number }) {
  const resource = useResource(loadAnalytics, revision);
  if (resource.error) return <><ScreenHeading eyebrow="INSIGHTS / ACTIVITY" title="Аналитика" description="Сравнение локальных периодов по фактическим данным."/><ErrorState message={resource.error} onRetry={resource.retry}/></>;
  const data = resource.data;
  const activityTotal = (data?.current.dayActivity ?? []).reduce((sum, day) => sum + day.tasks + day.goalSteps + day.reminders + day.meals + day.practices + day.waterMl, 0);
  const totalRows = data ? data.current.health.count + data.previous.health.count + data.current.finance.reduce((n,r)=>n+r.count,0) + data.previous.finance.reduce((n,r)=>n+r.count,0) + data.current.goals.created + data.previous.goals.created + activityTotal : 0;
  const currencyRows = data ? [...new Set([...data.current.finance.map(r=>r.currency),...data.previous.finance.map(r=>r.currency)])].map(currency=>({ currency, current:data.current.finance.find(r=>r.currency===currency), previous:data.previous.finance.find(r=>r.currency===currency) })) : [];
  const maxDaily = Math.max(1, ...(data?.current.health.daily.map(d=>d.count) ?? []));
  const activityScore = (day: NonNullable<typeof data>['current']['dayActivity'][number]) => day.tasks + day.goalSteps + day.reminders + day.meals + day.practices;
  const maxActivity = Math.max(1, ...(data?.current.dayActivity.map(activityScore) ?? []));
  const maxWater = Math.max(1, ...(data?.current.dayActivity.map(day => day.waterMl) ?? []));
  return <><ScreenHeading eyebrow="INSIGHTS / ACTIVITY" title="Аналитика" description="Последние 30 дней в сравнении с предыдущими 30; агрегаты строятся из сохранённых локальных записей."/>
    {resource.loading ? <div className="loading-state" role="status" aria-live="polite">Считаем локальную аналитику…</div> : !data ? null : totalRows === 0 ? <ChartCard title="Пока недостаточно данных" description="Графики появятся после первых действий. Здесь не создаются условные демонстрационные данные."><EmptyState title="Нет записей" description="Отмечайте задачи, здоровье, практики, питание или финансовые операции." icon="analytics"/></ChartCard> : <>
      <div className="metric-grid"><MetricCard label="Здоровье · 30 дней" value={data.current.health.count} caption={`Предыдущие 30 дней: ${data.previous.health.count}`} icon="health"/><MetricCard label="Операции · 30 дней" value={data.current.finance.reduce((n,r)=>n+r.count,0)} caption={`Предыдущие 30 дней: ${data.previous.finance.reduce((n,r)=>n+r.count,0)}`} icon="finance"/><MetricCard label="Новые цели · 30 дней" value={data.current.goals.created} caption={`Предыдущие 30 дней: ${data.previous.goals.created}`} icon="goals"/></div>
      <div className="section-grid" style={{marginTop:14}}><ChartCard title="Здоровье · записи по дням" description={`${dateLabel(data.current.from)} — ${dateLabel(data.current.to)} · реальные локальные записи`}>
        {data.current.health.count === 0 ? <p className="field-hint">За текущий период записей здоровья нет. За предыдущий период: {data.previous.health.count}.</p> : <><div className="analytics-bars" role="img" aria-label="Количество записей здоровья по дням за последние 30 дней">{data.current.health.daily.map(day=><div key={day.date} className="analytics-bar" title={`${dateLabel(day.date)}: ${day.count}`}><span style={{height:`${day.count ? Math.max(4,day.count/maxDaily*100) : 0}%`}}/><small>{dayNumber(day.date) % 5 === 0 ? dayNumber(day.date) : ''}</small></div>)}</div><p className="field-hint">Самочувствие в среднем: {data.current.health.moodAverage?.toFixed(1) ?? 'нет данных'} · энергия: {data.current.health.energyAverage?.toFixed(1) ?? 'нет данных'}.</p></>}
      </ChartCard>
      <ChartCard title="Активность по дням" description="Каждая сохранённая отметка учитывается один раз: задачи, шаги целей, напоминания, приёмы пищи и практики; вода показана отдельно.">
        <div className="analytics-bars day-activity-bars" role="img" aria-label="Выполненные задачи, шаги целей, напоминания, питание и практики по дням">{data.current.dayActivity.map(day=>{const total=activityScore(day);return <div key={day.date} className="analytics-bar" title={`${dateLabel(day.date)} · задачи ${day.tasks} · шаги целей ${day.goalSteps} · напоминания ${day.reminders} · питание ${day.meals} · практики ${day.practices} · вода ${day.waterMl} мл`}><span style={{height:`${total ? Math.max(4,total/maxActivity*100) : 0}%`}}/><small>{dayNumber(day.date) % 5 === 0 ? dayNumber(day.date) : ''}</small></div>;})}</div>
        <details className="analytics-details"><summary>Показать значения по датам</summary><div className="analytics-table-wrap"><table><thead><tr><th>Дата</th><th>Задачи</th><th>Шаги целей</th><th>Напоминания</th><th>Питание</th><th>Практики</th><th>Вода</th></tr></thead><tbody>{data.current.dayActivity.map(day=><tr key={day.date}><td>{dateLabel(day.date)}</td><td>{day.tasks}</td><td>{day.goalSteps}</td><td>{day.reminders}</td><td>{day.meals}</td><td>{day.practices}</td><td>{day.waterMl} мл</td></tr>)}</tbody></table></div></details>
        <div className="analytics-day-summary">{data.current.dayActivity.slice(-7).map(day=><div key={day.date}><strong>{dateLabel(day.date)}</strong><span>Задачи {day.tasks} · шаги {day.goalSteps} · напоминания {day.reminders}</span><span>Питание {day.meals} · практики {day.practices} · вода {day.waterMl} мл</span></div>)}</div>
      </ChartCard></div>
      <ChartCard title="Вода · объём по дням" description={`Потребление воды отдельно от счётных активностей · последние 30 дней · ${dateLabel(data.current.from)} — ${dateLabel(data.current.to)}`}>
        <div className="analytics-bars day-activity-bars" role="img" aria-label="Объём выпитой воды по дням за последние 30 дней">{data.current.dayActivity.map(day=><div key={day.date} className="analytics-bar" title={`${dateLabel(day.date)}: ${day.waterMl} мл`}><span style={{height:`${day.waterMl ? Math.max(4,day.waterMl/maxWater*100) : 0}%`}}/><small>{dayNumber(day.date) % 5 === 0 ? dayNumber(day.date) : ''}</small></div>)}</div>
        <details className="analytics-details"><summary>Показать значения по датам</summary><div className="analytics-table-wrap"><table><thead><tr><th>Дата</th><th>Вода</th></tr></thead><tbody>{data.current.dayActivity.map(day=><tr key={day.date}><td>{dateLabel(day.date)}</td><td>{day.waterMl} мл</td></tr>)}</tbody></table></div></details>
      </ChartCard>
      <ChartCard title="Цели · сравнение периодов" description="Создание и завершение целей учитываются по временным меткам; прогресс шагов показан для целей, созданных в периоде.">
        <div className="analytics-compare"><div><strong>Предыдущие 30 дней</strong><span>Новых: {data.previous.goals.created} · завершено: {data.previous.goals.completed} · прогресс шагов: {data.previous.goals.stepProgress}%</span></div><div><strong>Последние 30 дней</strong><span>Новых: {data.current.goals.created} · завершено: {data.current.goals.completed} · прогресс шагов: {data.current.goals.stepProgress}%</span></div></div>
      </ChartCard>
      <ChartCard title="Финансы · без смешивания валют" description="Доходы и расходы сравниваются отдельно для каждой валюты; суммы хранятся без ошибок округления.">
        {currencyRows.length === 0 ? <p className="field-hint">Операций за сравниваемые периоды нет.</p> : <div className="analytics-currency">{currencyRows.map(row=><div className="analytics-currency__row" key={row.currency}><strong>{row.currency}</strong><div><span>Предыдущие 30 дней</span><b>+{formatMoneyMinor(row.previous?.incomeMinor ?? 0,row.currency)} · −{formatMoneyMinor(row.previous?.expenseMinor ?? 0,row.currency)}</b></div><div><span>Последние 30 дней</span><b>+{formatMoneyMinor(row.current?.incomeMinor ?? 0,row.currency)} · −{formatMoneyMinor(row.current?.expenseMinor ?? 0,row.currency)}</b></div></div>)}</div>}
      </ChartCard>
    </>}
  </>;
}
