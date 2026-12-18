import { AuraBadge } from './components';

export function ScreenHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description?: string }) {
  return <header className="screen-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="screen-heading__description">{description}</p>}</div><AuraBadge tone="green">Работает локально</AuraBadge></header>;
}
