import { useEffect, useSyncExternalStore } from 'react';
import { AuraIcon } from '../../shared/ui/components';
import { CleaningSection, RemindersSection, RoutineSection, TodaySection } from './CategorySections';
import './household.css';

const categories = [
  { id: 'today', label: 'Дела на сегодня', Section: TodaySection, icon: 'day-center' as const },
  { id: 'cleaning', label: 'Уборка', Section: CleaningSection, icon: 'household' as const },
  { id: 'routine', label: 'Утренняя и вечерняя рутина', Section: RoutineSection, icon: 'health' as const },
  { id: 'reminders', label: 'Напоминания', Section: RemindersSection, icon: 'day-center' as const },
];

const subscribe = (onChange: () => void) => {
  window.addEventListener('popstate', onChange);
  return () => window.removeEventListener('popstate', onChange);
};
const open = (path: string) => {
  window.history.pushState({ screen: 'household' }, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

export function HouseholdScreen({ revision }: { revision: number }) {
  const path = useSyncExternalStore(subscribe, () => window.location.pathname);
  const active = categories.find(item => path === `/household/${item.id}`);
  useEffect(() => { window.scrollTo(0, 0); }, [path]);

  if (active) return <div className="household-stage household-stage--section">
    <div className="household-inner">
      <button className="household-back" type="button" onClick={() => open('/household')} aria-label="Назад к задачам на период">← Назад</button>
      <active.Section revision={revision} />
    </div>
  </div>;

  return <div className="household-stage">
    <section className="household-inner" aria-labelledby="household-title">
      <h1 id="household-title" className="household-title">Задачи на период</h1>
      <div className="household-cards">
        {categories.map(item => <button key={item.id} className="household-card" type="button" onClick={() => open(`/household/${item.id}`)} aria-label={`Открыть раздел «${item.label}»`}>
          <span className="household-card__icon"><AuraIcon name={item.icon} size={35} /></span>
          <span className="household-card__label">{item.label}</span>
        </button>)}
      </div>
    </section>
  </div>;
}
