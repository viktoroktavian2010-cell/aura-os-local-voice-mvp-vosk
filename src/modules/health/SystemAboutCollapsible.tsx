import { useId, useState, type ReactNode } from 'react';

type SystemAboutCollapsibleProps = { children: ReactNode };

export function SystemAboutCollapsible({ children }: SystemAboutCollapsibleProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const triggerId = `system-about-trigger-${id}`;
  const panelId = `system-about-panel-${id}`;

  return (
    <section className="about-collapsible" aria-label="О системе">
      <button
        className="about-collapsible__trigger"
        id={triggerId}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(value => !value)}
      >
        <span className="about-collapsible__icon" aria-hidden="true">✦</span>
        <span className="about-collapsible__label">
          <span className="about-collapsible__eyebrow">AURA OS</span>
          <span className="about-collapsible__title">О системе</span>
        </span>
        <span className="about-collapsible__chevron" aria-hidden="true">⌄</span>
      </button>
      <div
        className="about-collapsible__panel"
        id={panelId}
        role="region"
        aria-labelledby={triggerId}
        hidden={!open}
      >
        {children}
      </div>
    </section>
  );
}
