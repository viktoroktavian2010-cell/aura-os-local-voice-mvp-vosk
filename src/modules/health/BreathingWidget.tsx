import { useEffect, useMemo, useRef, useState } from 'react';
import './breathing-widget.css';
import { startSceneMusic, stopSceneMusic } from '../../core/voice/sceneMusic';

type PhaseKey = 'inhale' | 'hold' | 'exhale' | 'pause';
type Timings = Record<PhaseKey, number>;
type ModeId = 'relax' | 'focus' | 'sleep' | 'custom';

type BreathMode = {
  id: Exclude<ModeId, 'custom'>;
  label: string;
  timings: Timings;
  description: string;
};

const MODES: BreathMode[] = [
  { id: 'relax', label: 'Расслабление', timings: { inhale: 4, hold: 4, exhale: 6, pause: 2 }, description: 'Мягкий ритм, чтобы отпустить напряжение.' },
  { id: 'focus', label: 'Концентрация', timings: { inhale: 4, hold: 4, exhale: 4, pause: 4 }, description: 'Ровный квадратный ритм для собранности.' },
  { id: 'sleep', label: 'Быстрый сон', timings: { inhale: 4, hold: 7, exhale: 8, pause: 0 }, description: 'Спокойный ритм перед отдыхом — без усилия.' },
];

const PHASES: { key: PhaseKey; label: string }[] = [
  { key: 'inhale', label: 'Вдох' },
  { key: 'hold', label: 'Задержка' },
  { key: 'exhale', label: 'Выдох' },
  { key: 'pause', label: 'Пауза' },
];

const PRESETS: { label: string; timings: Timings }[] = [
  { label: '4–4–4–4', timings: { inhale: 4, hold: 4, exhale: 4, pause: 4 } },
  { label: '4–7–8', timings: { inhale: 4, hold: 7, exhale: 8, pause: 0 } },
  { label: '5–5', timings: { inhale: 5, hold: 0, exhale: 5, pause: 0 } },
];

const phaseTitle = (key: PhaseKey) => PHASES.find(phase => phase.key === key)?.label ?? 'Вдох';
const formatTimings = (timings: Timings) => `${timings.inhale}–${timings.hold}–${timings.exhale}–${timings.pause}`;

export function BreathingWidget({ enabled }: { enabled: boolean }) {
  const [mode, setMode] = useState<ModeId>('relax');
  const [timings, setTimings] = useState<Timings>(MODES[0].timings);
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<PhaseKey>('inhale');
  const [countdown, setCountdown] = useState(timings.inhale);
  const [reducedMotion, setReducedMotion] = useState(false);
  const sphereRef = useRef<HTMLDivElement>(null);
  const elapsedRef = useRef(0);

  const activeMode = MODES.find(item => item.id === mode);
  const cyclePhases = useMemo(() => PHASES
    .filter(({ key }) => timings[key] > 0)
    .map(({ key, label }) => ({ key, label, duration: timings[key] * 1000 })), [timings]);
  const cycleDuration = cyclePhases.reduce((total, item) => total + item.duration, 0);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    if (running && enabled && cycleDuration > 0) startSceneMusic('breathing');
    else stopSceneMusic('breathing');
    return () => stopSceneMusic('breathing');
  }, [running, enabled, cycleDuration]);

  useEffect(() => {
    if (!running || !enabled || cycleDuration <= 0) return;
    let frame = 0;
    let lastSecond = -1;
    let lastPhase: PhaseKey | null = null;
    let startAt = performance.now() - elapsedRef.current;

    const tick = (now: number) => {
      const elapsed = Math.max(0, now - startAt);
      elapsedRef.current = elapsed;
      let withinCycle = elapsed % cycleDuration;
      let active = cyclePhases[0];
      for (const item of cyclePhases) {
        if (withinCycle < item.duration) { active = item; break; }
        withinCycle -= item.duration;
      }
      const progress = Math.min(1, Math.max(0, withinCycle / active.duration));
      const smooth = (1 - Math.cos(Math.PI * progress)) / 2;
      let scale = 0.72;
      if (active.key === 'inhale') scale = 0.72 + 0.28 * smooth;
      else if (active.key === 'hold') scale = 1;
      else if (active.key === 'exhale') scale = 1 - 0.28 * smooth;
      else scale = 0.72;

      if (sphereRef.current && !reducedMotion) sphereRef.current.style.setProperty('--breath-scale', String(scale));
      else if (sphereRef.current) sphereRef.current.style.setProperty('--breath-scale', active.key === 'hold' ? '1' : '0.86');

      const secondsLeft = Math.max(1, Math.ceil((active.duration - withinCycle) / 1000));
      if (active.key !== lastPhase) { lastPhase = active.key; setPhase(active.key); }
      if (secondsLeft !== lastSecond) { lastSecond = secondsLeft; setCountdown(secondsLeft); }
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running, enabled, cycleDuration, cyclePhases, reducedMotion]);

  const selectMode = (next: BreathMode) => {
    elapsedRef.current = 0;
    setMode(next.id);
    setTimings(next.timings);
    setPhase('inhale');
    setCountdown(next.timings.inhale);
    setRunning(true);
  };

  const changeTiming = (key: PhaseKey, rawValue: string) => {
    const value = rawValue === '' ? 0 : Math.min(30, Math.max(0, Math.round(Number(rawValue) || 0)));
    elapsedRef.current = 0;
    setMode('custom');
    const next = { ...timings, [key]: value };
    const first = PHASES.find(item => next[item.key] > 0);
    setTimings(next);
    setPhase(first?.key ?? 'inhale');
    setCountdown(first ? next[first.key] : 0);
    sphereRef.current?.style.setProperty('--breath-scale', '0.72');
  };

  const applyPreset = (preset: Timings) => {
    elapsedRef.current = 0;
    setMode('custom');
    setTimings(preset);
    setPhase('inhale');
    setCountdown(preset.inhale);
  };

  const toggleRunning = () => {
    if (running) {
      setRunning(false);
      setCountdown(value => value || timings.inhale);
    } else {
      if (cycleDuration <= 0) return;
      setRunning(true);
    }
  };

  const reset = () => {
    setRunning(false);
    elapsedRef.current = 0;
    const first = cyclePhases[0];
    setPhase(first?.key ?? 'inhale');
    setCountdown(first ? timings[first.key] : 0);
    sphereRef.current?.style.setProperty('--breath-scale', '0.72');
  };

  return (
    <section className="breath-widget" aria-labelledby="breath-widget-title">
      <div className="breath-widget__heading">
        <div>
          <p className="breath-widget__eyebrow">Дыхательный блок · интерактивная практика</p>
          <h3 id="breath-widget-title">Выберите ритм дыхания</h3>
        </div>
        <span className="breath-widget__cycle">Вдох · задержка · выдох · пауза</span>
      </div>

      <div className="breath-widget__tabs" role="tablist" aria-label="Режим дыхания" onKeyDown={event => {
        const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
        const currentIndex = tabs.indexOf(document.activeElement as HTMLButtonElement);
        let nextIndex = currentIndex;
        if (event.key === 'ArrowRight') nextIndex = (Math.max(currentIndex, 0) + 1) % tabs.length;
        else if (event.key === 'ArrowLeft') nextIndex = (Math.max(currentIndex, 0) - 1 + tabs.length) % tabs.length;
        else if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = tabs.length - 1;
        if (nextIndex !== currentIndex && tabs[nextIndex]) {
          event.preventDefault();
          tabs[nextIndex].focus();
          const nextMode = MODES.find(item => item.id === tabs[nextIndex].dataset.mode);
          if (nextMode) selectMode(nextMode);
        }
      }}>
        {MODES.map((item, index) => (
          <button
            key={item.id}
            id={`breath-tab-${item.id}`}
            data-mode={item.id}
            type="button"
            role="tab"
            aria-selected={mode === item.id}
            aria-controls="breath-mode-panel"
            tabIndex={mode === item.id || (mode === 'custom' && index === 0) ? 0 : -1}
            className={mode === item.id ? 'is-active' : ''}
            onClick={() => selectMode(item)}
          >
            <span>{item.label}</span>
            <small>{formatTimings(item.timings)}</small>
          </button>
        ))}
      </div>

      <div className="breath-widget__main">
        <div className="breath-widget__visual" aria-hidden="true">
          <div className="breath-widget__gold-ring"><div className="breath-widget__sphere" ref={sphereRef} /></div>
          <div className="breath-widget__orbit breath-widget__orbit--one" />
          <div className="breath-widget__orbit breath-widget__orbit--two" />
        </div>
        <div className="breath-widget__readout" id="breath-mode-panel" role="tabpanel" aria-labelledby={mode !== 'custom' ? `breath-tab-${mode}` : undefined}>
          <p className="breath-widget__mode">{activeMode?.label ?? 'Своя настройка'}</p>
          <p className="breath-widget__phase" aria-live="polite">{phaseTitle(phase)}</p>
          <p className="breath-widget__countdown" aria-label={`${countdown} секунд`}>{String(countdown).padStart(2, '0')}<span>с</span></p>
          <p className="breath-widget__hint">{activeMode?.description ?? 'Настройте длительность каждой фазы под себя.'}</p>
          <p className="breath-widget__status">{running ? 'Идёт цикл дыхания' : 'Пауза'} · ритм {formatTimings(timings)}</p>
          <div className="breath-widget__controls">
            <button type="button" className="breath-widget__primary" onClick={toggleRunning} disabled={cycleDuration <= 0}>
              {running ? 'Пауза' : 'Старт'}
            </button>
            <button type="button" className="breath-widget__secondary" onClick={reset}>Сброс</button>
          </div>
        </div>
      </div>

      <div className="breath-widget__settings">
        <div className="breath-widget__settings-head">
          <div><strong>Настройка ритма</strong><span>0–30 секунд на фазу; ноль отключает фазу</span></div>
          <div className="breath-widget__presets" role="group" aria-label="Готовые ритмы">
            {PRESETS.map(preset => <button key={preset.label} type="button" onClick={() => applyPreset(preset.timings)}>{preset.label}</button>)}
          </div>
        </div>
        <div className="breath-widget__fields">
          {PHASES.map(item => (
            <label key={item.key}>
              <span>{item.label}</span>
              <span className="breath-widget__input-wrap">
                <input type="number" inputMode="numeric" min="0" max="30" step="1" value={timings[item.key]} aria-label={`${item.label}, секунд`} onChange={event => changeTiming(item.key, event.target.value)} />
                <small>сек</small>
              </span>
            </label>
          ))}
        </div>
      </div>
      <p className="breath-widget__safety">Дышите без усилия. При головокружении, нехватке воздуха или любом дискомфорте остановитесь и вернитесь к естественному дыханию. Задержки можно сократить или отключить.</p>
    </section>
  );
}
