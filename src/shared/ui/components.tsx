import { useEffect, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import type { ScreenId } from '../../core/store/uiStore';

export type IconName = 'dashboard' | 'day-center' | 'health' | 'finance' | 'analytics' | 'voice-assistant' | 'shopping' | 'goals' | 'settings' | 'more' | 'home' | 'help' | 'household' | 'plus' | 'drop' | 'wallet';

const iconPaths: Record<IconName, string> = {
  dashboard: 'M3 3h8v8H3z M13 3h8v5h-8z M13 10h8v11h-8z M3 13h8v8H3z',
  'day-center': 'M4 5h16v16H4z M8 3v4 M16 3v4 M4 9h16 M8 13h.01 M12 13h.01 M16 13h.01 M8 17h.01 M12 17h.01',
  health: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8ZM3.5 12h4l2-4 3 8 2-4h6',
  finance: 'M3 6h18v14H3z M3 6l3-3h15 M16 13h5 M17 16h1',
  analytics: 'M4 19V5 M4 19h17 M8 15l3-4 3 2 5-7',
  'voice-assistant': 'M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M8 22h8',
  shopping: 'M5 8h14l-1 13H6L5 8Zm4 0V6a3 3 0 0 1 6 0v2',
  goals: 'M12 3v18 M3 12h18 M5.6 5.6l12.8 12.8 M18.4 5.6 5.6 18.4 M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-6v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1m0-14.2L17 7M7 17l-2.1 2.1',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  home: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1V10Z',
  help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm-2.5-13a2.5 2.5 0 1 1 4.2 1.8c-1.2 1.1-1.7 1.4-1.7 2.7m0 3.5h.01',
  household: 'M4 11h16v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6Z M2 11h20 M8 7c0-1.5 1-2 1-3.5 M12 7c0-1.5 1-2 1-3.5 M16 7c0-1.5 1-2 1-3.5',
  plus: 'M12 5v14M5 12h14',
  drop: 'M12 3s6 6.2 6 10.5a6 6 0 0 1-12 0C6 9.2 12 3 12 3Z',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4 M3 7v11a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Z M16.5 14.5h.01'
};

export function AuraIcon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]} /></svg>;
}

export function GlassCard({ children, className = '', ...props }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLElement>) {
  return <section className={`glass-card ${className}`} {...props}>{children}</section>;
}

interface GoldButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
}
export function GoldButton({ variant = 'primary', className = '', ...props }: GoldButtonProps) {
  return <button className={`gold-button gold-button--${variant} ${className}`} {...props} />;
}

export function MetricCard({ label, value, caption, icon }: { label: string; value: string | number; caption?: string; icon?: IconName }) {
  return <GlassCard className="metric-card"><div className="metric-card__top"><span>{label}</span>{icon && <AuraIcon name={icon} size={17} />}</div><strong className="metric-card__value">{value}</strong>{caption && <span className="metric-card__caption">{caption}</span>}</GlassCard>;
}

export function AuraBadge({ children, tone = 'gold' }: { children: ReactNode; tone?: 'gold' | 'blue' | 'green' | 'red' }) {
  return <span className={`aura-badge aura-badge--${tone}`}><i />{children}</span>;
}

export function ProgressRing({ value, max, label }: { value: number; max: number; label: string }) {
  const percent = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return <div className="progress-ring" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max || 1} aria-valuenow={Math.min(value, max || 0)} style={{ '--ring-progress': `${percent * 3.6}deg` } as CSSProperties}><span>{Math.round(percent)}%</span></div>;
}

export function ChartCard({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <GlassCard className="chart-card"><div className="chart-card__head"><div><h3>{title}</h3>{description && <p>{description}</p>}</div></div>{children}</GlassCard>;
}

export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);
  if (!open) return null;
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-card__head"><h2 id="modal-title">{title}</h2><GoldButton variant="quiet" aria-label="Закрыть окно" onClick={onClose}>×</GoldButton></div>{children}</section></div>;
}

export function EmptyState({ title, description, actionLabel, onAction, icon = 'dashboard' }: { title: string; description: string; actionLabel?: string; onAction?: () => void; icon?: IconName }) {
  return <div className="empty-state"><div className="empty-state__icon"><AuraIcon name={icon} size={24} /></div><h3>{title}</h3><p>{description}</p>{actionLabel && onAction && <GoldButton variant="secondary" onClick={onAction}>{actionLabel}</GoldButton>}</div>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="error-state" role="alert"><AuraBadge tone="red">Ошибка чтения</AuraBadge><h3>Не удалось загрузить локальные данные</h3><p>{message}</p><GoldButton variant="secondary" onClick={onRetry}>Повторить</GoldButton></div>;
}

export function VoiceControl({ listening, supported, onToggle }: { listening: boolean; supported: boolean; onToggle: () => void }) {
  return <div className="voice-control"><GoldButton type="button" className={listening ? 'voice-control__button is-listening' : 'voice-control__button'} disabled={!supported} onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); onToggle(); }}><AuraIcon name="voice-assistant" size={22} />{listening ? 'Остановить диктовку' : 'Начать диктовку'}</GoldButton><p role="status" aria-live="polite">{supported ? (listening ? 'Идёт распознавание речи браузером…' : 'Голос обрабатывается в браузере и не сохраняется как аудиозапись.') : 'В этом браузере нет Web Speech API. Используйте текстовый ввод.'}</p></div>;
}

export interface NavigationItem { id: ScreenId; label: string; icon: IconName; }
/** Persistent left navigation; Calendar sits directly after Home. */
export const navigationItems: NavigationItem[] = [
  { id: 'dashboard', label: 'Главная', icon: 'home' },
  { id: 'day-center', label: 'Календарь', icon: 'day-center' },
  { id: 'household', label: 'Быт', icon: 'household' },
  { id: 'shopping', label: 'Покупки', icon: 'shopping' },
  { id: 'health', label: 'Здоровье', icon: 'health' },
  { id: 'finance', label: 'Финансы', icon: 'finance' },
  { id: 'analytics', label: 'Аналитика', icon: 'analytics' },
  { id: 'settings', label: 'Настройки', icon: 'settings' }
];
/** Bottom navigation excludes Calendar; the sidebar is its navigation entry. */
const mobileNavigationItems: NavigationItem[] = [
  ...navigationItems.filter(item => item.id !== 'day-center'),
  { id: 'voice-assistant', label: 'Голос', icon: 'voice-assistant' },
  { id: 'goals', label: 'Цели', icon: 'goals' }
];

export function Sidebar({ active, collapsed, onNavigate, onToggle }: { active: ScreenId; collapsed: boolean; onNavigate: (id: ScreenId) => void; onToggle: () => void }) {
  const items = navigationItems;
  return <aside className={`sidebar ${collapsed ? 'is-collapsed' : ''}`}><a className="brand-lockup" href="#dashboard" onClick={(event) => { event.preventDefault(); onNavigate('dashboard'); }}><span className="brand-mark">A</span><span className="brand-copy"><b>AURA OS</b><small>OBSIDIAN GOLD</small></span></a><div className="sidebar-label">ПРОСТРАНСТВО</div><nav aria-label="Основная навигация">{items.map(item => <button className={`nav-link ${active === item.id ? 'is-active' : ''}`} key={item.id} onClick={() => onNavigate(item.id)} aria-current={active === item.id ? 'page' : undefined} title={collapsed ? item.label : undefined}><AuraIcon name={item.icon} /><span>{item.label}</span></button>)}</nav><div className="sidebar-foot"><AuraBadge tone="green">Локальный режим</AuraBadge><GoldButton variant="quiet" className="sidebar-toggle" onClick={onToggle} aria-label={collapsed ? 'Развернуть меню' : 'Свернуть меню'}>{collapsed ? '→' : '←'}</GoldButton></div></aside>;
}

const primaryMobile: ScreenId[] = ['dashboard', 'health', 'voice-assistant'];
export function BottomNavigation({ active, moreOpen, onNavigate, onToggleMore }: { active: ScreenId; moreOpen: boolean; onNavigate: (id: ScreenId) => void; onToggleMore: () => void }) {
  const primary = mobileNavigationItems.filter(item => primaryMobile.includes(item.id));
  const secondary = mobileNavigationItems.filter(item => !primaryMobile.includes(item.id));
  return <div className="bottom-navigation-wrap"><div className={`more-menu ${moreOpen ? 'is-open' : ''}`} aria-hidden={!moreOpen}>{secondary.map(item => <button key={item.id} onClick={() => onNavigate(item.id)} aria-current={active === item.id ? 'page' : undefined}><AuraIcon name={item.icon} /><span>{item.label}</span></button>)}</div><nav className="bottom-navigation" aria-label="Мобильная навигация">{primary.map(item => <button key={item.id} className={active === item.id ? 'is-active' : ''} onClick={() => onNavigate(item.id)} aria-current={active === item.id ? 'page' : undefined}><AuraIcon name={item.icon} /><span>{item.label}</span></button>)}<button className={moreOpen || secondary.some(item => item.id === active) ? 'is-active' : ''} onClick={onToggleMore} aria-expanded={moreOpen}><AuraIcon name="more" /><span>Ещё</span></button></nav></div>;
}
