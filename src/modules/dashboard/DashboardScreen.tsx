import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScreenId } from '../../core/store/uiStore';
import { auraUseCases } from '../../core/db/useCases';
import { dayCenterUseCases } from '../../core/db/dayCenter';
import { useUiStore } from '../../core/store/uiStore';
import { useResource } from '../../shared/utils/useResource';
import { AuraIcon, ErrorState } from '../../shared/ui';
import { useDashboardControlStore } from './dashboardControlStore';
import type { DashboardWidgetId } from '../../core/events/eventTypes';
import { dispatchCommand } from '../../core/commands/commandDispatcher';
import type { ParsedCommand } from '../../core/commands/commandParser';
import { auraVoice, resolveVoiceLocale } from '../../core/voice/auraVoiceInput';
import { getAuraSystemVoiceUrl } from '../../core/voice/voicePlayback';


interface OpenMeteoResponse {
  current: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    precipitation: number;
    weather_code: number;
    wind_speed_10m: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability: number[];
    weather_code: number[];
    wind_speed_10m: number[];
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    sunrise: string[];
    sunset: string[];
    precipitation_probability_max: number[];
  };
}

interface WeatherSnapshot {
  current: OpenMeteoResponse['current'];
  hourly: Array<{ time: string; temperature: number; precipitationProbability: number; weatherCode: number; windSpeed: number }>;
  daily: Array<{ date: string; weatherCode: number; temperatureMax: number; temperatureMin: number; sunrise: string; sunset: string; precipitationProbability: number }>;
  fetchedAt: string;
}

const ODESA_TIME_ZONE = 'Europe/Kyiv';

function weatherDescription(code: number | undefined): string {
  if (code === undefined) return 'Загрузка прогноза';
  if (code === 0) return 'Ясно';
  if (code === 1) return 'Преимущественно ясно';
  if (code === 2) return 'Переменная облачность';
  if (code === 3) return 'Пасмурно';
  if (code === 45 || code === 48) return 'Туман';
  if ([51, 53, 55, 56, 57].includes(code)) return 'Морось';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'Дождь';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Снег';
  if ([95, 96, 99].includes(code)) return 'Гроза';
  return 'Облачно';
}

function weatherSymbol(code: number | undefined): string {
  if (code === undefined) return '·';
  if (code === 0) return '☀';
  if (code === 1 || code === 2) return '◐';
  if (code === 45 || code === 48) return '≋';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return '☂';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return '❄';
  if ([95, 96, 99].includes(code)) return 'ϟ';
  return '☁';
}

function formatOdesaHour(value: string): string {
  return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: ODESA_TIME_ZONE }).format(new Date(value));
}

function formatOdesaDay(value: string): string {
  return new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'short', timeZone: ODESA_TIME_ZONE }).format(new Date(`${value}T12:00:00`));
}

function extractNameFromSpeech(transcript: string): string {
  let candidate = transcript.trim().replace(/^(?:(?:ну|да|конечно|привет|здравствуйте|hello|hi)[,，.!?\s]+)+/iu, '');
  candidate = candidate.split(/[,.!?;:]/u, 1)[0] ?? '';
  candidate = candidate.replace(/^(?:меня\s+зовут|моё\s+имя|мое\s+имя|зови\s+меня|называй\s+меня|я|это|my\s+name\s+is|call\s+me|i\s+am|i'm|this\s+is)\s+/iu, '');
  candidate = candidate.replace(/\s+(?:очень\s+приятно.*|приятно\s+познакомиться.*|nice\s+to\s+meet\s+you.*|pleased\s+to\s+meet\s+you.*)$/iu, '');
  const name = candidate.replace(/[^\p{L}\p{M}'’ -]/gu, '').trim().replace(/\s+/g, ' ').split(' ').filter(Boolean).slice(0, 3).join(' ').slice(0, 60);
  return /\p{L}/u.test(name) ? name : '';
}

const extraDestinations: Array<{ label: string; screen: ScreenId }> = [
  { label: 'Финансы', screen: 'finance' },
  { label: 'Цели', screen: 'goals' },
  { label: 'Голосовой раздел', screen: 'voice-assistant' }
];

const MODE_LABELS: Record<string, string> = { morning: 'Утро', focus: 'Фокус', evening: 'Вечер', recovery: 'Восстановление' };

/** One read for all six tiles: every number on the dashboard comes from local data, nothing is hard-coded. */
async function loadTiles(days: 7 | 30) {
  const [overview, day, analytics, settings] = await Promise.all([auraUseCases.loadOverview(), dayCenterUseCases.snapshot(), auraUseCases.loadAnalytics(days), auraUseCases.getSettings()]);
  return { overview, day, analytics, waterGoalMl: Math.round((settings.profileWeightKg ?? 70) * 30) };
}
type TilesData = Awaited<ReturnType<typeof loadTiles>>;

const activityScore = (period: TilesData['analytics']['current']) => period.health.daily.map((entry, index) => {
  const day = period.dayActivity[index];
  return entry.count + (day ? day.tasks + day.goalSteps + day.reminders + day.meals + day.practices : 0);
});

const money = (minor: number, currency: string) => {
  try { return new Intl.NumberFormat('ru-RU', { style: 'currency', currency, maximumFractionDigits: 0 }).format(minor / 100); }
  catch { return `${Math.round(minor / 100)} ${currency}`; }
};

function Ring({ value }: { value: number }) {
  const r = 17; const c = 2 * Math.PI * r;
  return <svg className="dg-ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r={r} fill="none" stroke="rgb(255 255 255 / 10%)" strokeWidth="4" /><circle cx="22" cy="22" r={r} fill="none" stroke="#f3d98e" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(Math.min(100, value) / 100) * c} ${c}`} transform="rotate(-90 22 22)" /></svg>;
}

const Bar = ({ value, tone = 'gold' }: { value: number; tone?: 'gold' | 'green' | 'red' }) => <span className={`dg-meter dg-meter--${tone}`} aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></span>;

const sphereGranules = Array.from({ length: 620 }, (_, index) => {
  const seed = (value: number) => {
    const n = Math.sin(value * 127.1 + 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const angle = seed(index + 1) * Math.PI * 2;
  const distance = Math.sqrt(seed(index + 319)) * .405;
  return {
    x: .5 + Math.cos(angle) * distance,
    y: .5 + Math.sin(angle) * distance,
    rx: .8 + seed(index + 641) * 1.8,
    ry: .45 + seed(index + 887) * 1.2,
    phase: seed(index + 1201) * Math.PI * 2,
    warm: seed(index + 1559)
  };
});

const sphereAmbientParticles = Array.from({ length: 240 }, (_, index) => {
  const seed = (value: number) => {
    const n = Math.sin(value * 91.73 + 191.19) * 24634.6345;
    return n - Math.floor(n);
  };
  const angle = seed(index + 37) * Math.PI * 2;
  const direction = seed(index + 421) * Math.PI * 2;
  const speed = .12 + seed(index + 823) * .36;
  const distance = 1.04 + seed(index + 1193) * .62;
  return {
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance,
    vx: Math.cos(direction) * speed,
    vy: Math.sin(direction) * speed,
    angle,
    spread: seed(index + 1601) * .095,
    phase: seed(index + 1987) * Math.PI * 2,
    size: 1.1 + seed(index + 2357) * 2.15,
    warm: seed(index + 2711)
  };
});

export function DashboardScreen({ revision, savedUserName = '' }: { revision: number; savedUserName?: string }) {
  const summaryDays = useDashboardControlStore(state => state.summaryDays);
  const loadDashboardTiles = useCallback(() => loadTiles(summaryDays), [summaryDays]);
  const resource = useResource(loadDashboardTiles, revision);
  const navigate = useUiStore(state => state.navigate);
  const setModal = useUiStore(state => state.setModal);
  const isExpanded = useDashboardControlStore(state => state.isExpanded);
  const toggleExpanded = useDashboardControlStore(state => state.toggleExpanded);
  const setExpanded = useDashboardControlStore(state => state.setExpanded);
  const moreOpen = useDashboardControlStore(state => state.isMoreOpen);
  const setMoreOpen = useDashboardControlStore(state => state.setMoreOpen);
  const toggleMoreOpen = useDashboardControlStore(state => state.toggleMoreOpen);
  const focusedWidget = useDashboardControlStore(state => state.focusedWidget);
  const focusRevision = useDashboardControlStore(state => state.focusRevision);
  const dashboardVoiceStatus = useDashboardControlStore(state => state.voiceStatus);
  const clearDashboardVoiceStatus = useDashboardControlStore(state => state.clearVoiceStatus);
  const [now, setNow] = useState(() => new Date());
  const [weather] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState('');
  const [notice, setNotice] = useState('');
  const [nameListening, setNameListening] = useState(false);
  const [nameCaptureStatus, setNameCaptureStatus] = useState('');
  const [userName, setUserName] = useState(() => {
    try { return window.localStorage.getItem('aura.profile.userName')?.trim() ?? ''; }
    catch { return ''; }
  });
  const [voiceProfileReady, setVoiceProfileReady] = useState(false);
  const [auraIntroDone, setAuraIntroDone] = useState(false);
  const introStartingRef = useRef(false);
  const [isSphereActive, setIsSphereActive] = useState(false);
  const [commandListening, setCommandListening] = useState(false);
  const dashboardStageRef = useRef<HTMLElement | null>(null);
  const dashboardSolarCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dashboardAmbientCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const clarificationRef = useRef<ParsedCommand | null>(null);
  const localeRef = useRef<'ru' | 'uk' | 'en'>('ru');
  const commandHeardRef = useRef(false);
  const mountedRef = useRef(false);
  const retryNameCaptureRef = useRef(false);

  useEffect(() => {
    if (!savedUserName.trim()) return;
    setUserName(savedUserName.trim());
    setNameCaptureStatus('');
    retryNameCaptureRef.current = false;
    auraVoice.stop();
    setNameListening(false);
    useUiStore.getState().setListening(false);
  }, [savedUserName]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      auraVoice.stop();
      useUiStore.getState().setListening(false);
    };
  }, []);


  useEffect(() => {
    let alive = true;
    void auraUseCases.getSettings().then(settings => {
      if (!alive) return;
      localeRef.current = resolveVoiceLocale(settings.locale);
      const savedName = settings.userName?.trim();
      let cachedName = '';
      let cachedDone = false;
      try {
        cachedName = window.localStorage.getItem('aura.profile.userName')?.trim() ?? '';
        cachedDone = window.localStorage.getItem('aura.profile.introDone') === '1';
      } catch { /* Browser storage may be unavailable. */ }
      const resolvedName = savedName || cachedName;
      // A saved name from an earlier build also means the introduction is complete.
      const completed = Boolean(settings.auraIntroDone || cachedDone || resolvedName);
      setAuraIntroDone(completed);
      if (resolvedName) {
        setUserName(resolvedName);
        try {
          window.localStorage.setItem('aura.profile.userName', resolvedName);
          if (completed) window.localStorage.setItem('aura.profile.introDone', '1');
        } catch { /* IndexedDB remains the persistent source of truth. */ }
      }
      if (resolvedName && (!savedName || !settings.auraIntroDone)) {
        void auraUseCases.updateSettings({ userName: resolvedName, auraIntroDone: completed }).catch(() => {});
      }
      setVoiceProfileReady(true);
    }).catch(() => {
      let cachedName = '';
      let cachedDone = false;
      try {
        cachedName = window.localStorage.getItem('aura.profile.userName')?.trim() ?? '';
        cachedDone = window.localStorage.getItem('aura.profile.introDone') === '1';
      } catch { /* Browser storage may be unavailable. */ }
      if (cachedName) setUserName(cachedName);
      setAuraIntroDone(cachedDone || Boolean(cachedName));
      setVoiceProfileReady(true);
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setWeatherLoading(false);
    setWeatherError('Прогноз погоды отключён в автономной статической версии.');
  }, []);

  useEffect(() => {
    const canvas = dashboardSolarCanvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: true });
    if (!canvas || !ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let height = 0;
    let dpr = 1;
    let frame = 0;
    let startTime = 0;

    const resize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const clear = () => ctx.clearRect(0, 0, width, height);
    const draw = (timestamp: number) => {
      const time = (timestamp - startTime) / 1000;
      const cx = width / 2;
      const cy = height / 2;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(width, height) * .42, 0, Math.PI * 2);
      ctx.clip();
      for (const grain of sphereGranules) {
        const shimmer = .5 + .5 * Math.sin(time * (isSphereActive ? .68 : .22) + grain.phase);
        const alpha = (isSphereActive ? .12 : .075) + shimmer * (isSphereActive ? .16 : .085);
        const x = grain.x * width;
        const y = grain.y * height;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, grain.rx * 1.9);
        glow.addColorStop(0, grain.warm > .47 ? `rgba(255,240,158,${alpha})` : `rgba(255,117,24,${alpha})`);
        glow.addColorStop(.55, grain.warm > .47 ? `rgba(255,211,94,${alpha * .56})` : `rgba(255,92,16,${alpha * .56})`);
        glow.addColorStop(1, 'rgba(255,142,38,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(x, y, grain.rx * (1 + shimmer * .18), grain.ry * (1 + shimmer * .12), grain.phase, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      ctx.restore();
      frame = window.requestAnimationFrame(draw);
    };

    const start = () => {
      window.cancelAnimationFrame(frame);
      clear();
      if (reducedMotion.matches || !width || !height) return;
      startTime = performance.now();
      frame = window.requestAnimationFrame(draw);
    };

    resize();
    const observer = new ResizeObserver(() => { resize(); start(); });
    observer.observe(canvas);
    reducedMotion.addEventListener('change', start);
    start();
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      reducedMotion.removeEventListener('change', start);
      clear();
    };
  }, [isSphereActive]);

  useEffect(() => {
    const canvas = dashboardAmbientCanvasRef.current;
    const stage = dashboardStageRef.current;
    const sphere = stage?.querySelector<HTMLElement>('.dashboard-sun-system');
    const ctx = canvas?.getContext('2d', { alpha: true });
    if (!canvas || !stage || !sphere || !ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const particles = sphereAmbientParticles.map(particle => ({ ...particle }));
    let width = 0;
    let height = 0;
    let dpr = 1;
    let centerX = 0;
    let centerY = 0;
    let sphereRadius = 0;
    let frame = 0;
    let startTime = 0;
    let lastTime = 0;

    const resize = () => {
      const stageRect = stage.getBoundingClientRect();
      const sphereRect = sphere.getBoundingClientRect();
      width = stageRect.width;
      if (!width) return;
      sphereRadius = sphereRect.width * .42;
      const particleReach = sphereRadius * 1.8 + 12;
      const sphereCenterY = sphereRect.top + sphereRect.height / 2;
      const canvasTop = Math.min(stageRect.top, sphereCenterY - particleReach);
      const canvasBottom = Math.max(stageRect.bottom, sphereCenterY + particleReach);
      height = canvasBottom - canvasTop;
      canvas.style.inset = 'auto';
      canvas.style.top = `${canvasTop - stageRect.top}px`;
      canvas.style.left = '0px';
      canvas.style.right = 'auto';
      canvas.style.bottom = 'auto';
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      centerX = sphereRect.left - stageRect.left + sphereRect.width / 2;
      centerY = sphereCenterY - canvasTop;
    };

    const draw = (timestamp: number) => {
      const elapsed = Math.max(0, (timestamp - startTime) / 1000);
      const delta = Math.min(.05, Math.max(0, (timestamp - (lastTime || timestamp)) / 1000));
      lastTime = timestamp;
      const breath = .5 - .5 * Math.cos((elapsed / 7.8) * Math.PI * 2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.filter = isSphereActive ? 'blur(1.5px)' : 'none';

      for (let index = 0; index < particles.length; index += 1) {
        const particle = particles[index];
        if (!isSphereActive) {
          particle.x += particle.vx * delta;
          particle.y += particle.vy * delta;
          const distance = Math.hypot(particle.x, particle.y);
          if (distance > 1.68) {
            const nx = particle.x / distance;
            const ny = particle.y / distance;
            const dot = particle.vx * nx + particle.vy * ny;
            particle.vx -= 2 * dot * nx;
            particle.vy -= 2 * dot * ny;
            particle.x = nx * 1.675;
            particle.y = ny * 1.675;
          }
        }

        const twinkle = .5 + .5 * Math.sin(elapsed * (isSphereActive ? .72 : .43) + particle.phase);
        const angle = isSphereActive
          ? particle.angle + Math.sin(elapsed * .25 + particle.phase) * .012
          : 0;
        const activeRadius = sphereRadius * (1.045 + particle.spread + breath * .065);
        const x = centerX + (isSphereActive ? Math.cos(angle) * activeRadius : particle.x * sphereRadius);
        const y = centerY + (isSphereActive ? Math.sin(angle) * activeRadius : particle.y * sphereRadius);
        const particleRadius = particle.size * (isSphereActive ? 1.15 + breath * .24 : 1);
        const alpha = isSphereActive ? .2 + twinkle * .16 : .14 + twinkle * .16;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, particleRadius * (isSphereActive ? 3.8 : 2.7));
        glow.addColorStop(0, particle.warm > .53
          ? `rgba(255,247,197,${alpha})`
          : `rgba(255,184,66,${alpha})`);
        glow.addColorStop(.34, `rgba(255,126,31,${alpha * .58})`);
        glow.addColorStop(1, 'rgba(255,72,16,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, particleRadius * (isSphereActive ? 3.8 : 2.7), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      if (!reducedMotion.matches) frame = window.requestAnimationFrame(draw);
    };

    const start = () => {
      window.cancelAnimationFrame(frame);
      resize();
      startTime = performance.now();
      lastTime = 0;
      frame = window.requestAnimationFrame(draw);
    };

    const observer = new ResizeObserver(start);
    observer.observe(stage);
    observer.observe(sphere);
    start();
    reducedMotion.addEventListener('change', start);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      reducedMotion.removeEventListener('change', start);
      ctx.clearRect(0, 0, width, height);
    };
  }, [isSphereActive]);

  useEffect(() => () => setExpanded(false), [setExpanded]);

  useEffect(() => {
    if (!focusedWidget) return;
    const targets: Record<DashboardWidgetId, string> = {
      weather: 'dashboard-weather-expanded', health: 'dashboard-health', finance: 'dashboard-finance',
      analytics: 'dashboard-analytics', 'day-center': 'dashboard-day-center', shopping: 'dashboard-shopping',
      household: 'dashboard-household', sphere: 'dashboard-sphere-voice'
    };
    const target = document.getElementById(targets[focusedWidget]);
    if (!(target instanceof HTMLElement)) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.focus({ preventScroll: true });
  }, [focusedWidget, focusRevision]);

  useEffect(() => {
    if (!dashboardVoiceStatus) return;
    const timer = window.setTimeout(clearDashboardVoiceStatus, 5000);
    return () => window.clearTimeout(timer);
  }, [dashboardVoiceStatus, clearDashboardVoiceStatus]);

  useEffect(() => {
    if (!isExpanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExpanded, setExpanded]);

  const goTo = (screen: ScreenId) => {
    const path = screen === 'dashboard' ? '/' : `/${screen}`;
    if (window.location.pathname !== path) window.history.pushState({ screen }, '', path);
    navigate(screen);
    setMoreOpen(false);
  };

  const setUiPhase = (next: 'Processing' | 'Success' | 'Error' | 'Idle') => {
    useUiStore.getState().setAuraPhase(next);
  };

  const quickWater = async () => {
    setUiPhase('Processing');
    try {
      await auraUseCases.addWater(250);
      setUiPhase('Success');
      setNotice('Добавлено 250 мл воды.');
      window.setTimeout(() => setUiPhase('Idle'), 1000);
    } catch (error) {
      setUiPhase('Error');
      setNotice(error instanceof Error ? error.message : 'Не удалось добавить воду.');
      window.setTimeout(() => setUiPhase('Idle'), 1600);
    }
  };

  const openExpense = () => {
    setModal('finance-entry');
    goTo('finance');
  };

  const startNameRecognition = () => {
    if (!mountedRef.current || nameListening) return;
    if (!auraVoice.isSupported()) {
      retryNameCaptureRef.current = false;
      setNameCaptureStatus('Распознавание речи не поддерживается этим браузером. Введите имя вручную.');
      return;
    }

    let recognized = false;
    let failed = false;
    setNameCaptureStatus('Слушаю. Скажите, как к вам обращаться.');
    setNameListening(true);
    useUiStore.getState().setListening(true);
    void auraVoice.start({
      locale: localeRef.current,
      onInterim: transcript => {
        if (mountedRef.current) setNameCaptureStatus(`Распознаю: «${transcript}»…`);
      },
      onTranscript: transcript => {
        const name = extractNameFromSpeech(transcript);
        if (!name) {
          retryNameCaptureRef.current = true;
          setNameCaptureStatus('Не удалось распознать имя. Нажмите на сферу, чтобы попробовать ещё раз.');
          return;
        }
        recognized = true;
        retryNameCaptureRef.current = false;
        setNameCaptureStatus(`Приятно познакомиться, ${name}. Сохраняю имя…`);
        // Persist first; only then set the local one-time lock.
        void auraUseCases.updateSettings({ userName: name, auraIntroDone: true }).then(() => {
          try {
            window.localStorage.setItem('aura.profile.userName', name);
            window.localStorage.setItem('aura.profile.introDone', '1');
          } catch { /* IndexedDB is the persistent source of truth. */ }
          setUserName(name);
          setAuraIntroDone(true);
          retryNameCaptureRef.current = false;
          if (mountedRef.current) setNameCaptureStatus(`Приятно познакомиться, ${name}. Имя сохранено.`);
        }).catch(() => {
          if (mountedRef.current) setNameCaptureStatus('Не удалось сохранить имя. Повторите знакомство нажатием на Ауру.');
          retryNameCaptureRef.current = true;
        });
      },
      onError: message => {
        failed = true;
        retryNameCaptureRef.current = true;
        if (mountedRef.current) setNameCaptureStatus(message);
      },
      onEnd: () => {
        useUiStore.getState().setListening(false);
        if (!mountedRef.current) return;
        setNameListening(false);
        if (!recognized && !failed) {
          retryNameCaptureRef.current = true;
          setNameCaptureStatus('Имя не распознано. Нажмите на сферу, чтобы попробовать ещё раз.');
        }
      }
    });
  };

  /**
   * Aura is the primary voice-command handler: a click on the sphere opens the microphone,
   * the transcript goes through the shared dispatcher (same parser, executor, history and
   * navigation as the voice screen), and the sphere shows what Aura heard and did.
   */
  const handleCommandTranscript = async (text: string) => {
    commandHeardRef.current = true;
    if (mountedRef.current) setNameCaptureStatus(`Слышу: «${text}»…`);
    setUiPhase('Processing');
    const outcome = await dispatchCommand({ text, source: 'voice', locale: localeRef.current === 'en' ? 'en' : 'ru', clarification: clarificationRef.current, interactive: false });
    clarificationRef.current = outcome.clarification;
    if (mountedRef.current) setNameCaptureStatus(outcome.replyText);
    setUiPhase(outcome.ok ? 'Success' : 'Error');
    // Do not override «Listening» if the next command has already started.
    window.setTimeout(() => { if (!auraVoice.isListening()) setUiPhase('Idle'); }, outcome.ok ? 1100 : 1600);
  };

  const toggleCommandListening = () => {
    if (auraVoice.isListening() || commandListening) { auraVoice.stop(); return; }
    commandHeardRef.current = false;
    let failed = false;
    setCommandListening(true);
    useUiStore.getState().setListening(true);
    setIsSphereActive(true);
    setNameCaptureStatus(clarificationRef.current ? 'Слушаю ваш ответ…' : 'Слушаю. Скажите команду.');
    useUiStore.getState().setAuraPhase('Listening');
    void auraVoice.start({
      locale: localeRef.current,
      onInterim: text => { if (mountedRef.current) setNameCaptureStatus(`Распознаю: «${text}»…`); },
      onTranscript: text => { void handleCommandTranscript(text); },
      onStatus: message => { if (message && mountedRef.current) setNameCaptureStatus(message); },
      onError: message => {
        failed = true;
        if (mountedRef.current) setNameCaptureStatus(message);
        setUiPhase('Error');
        window.setTimeout(() => setUiPhase('Idle'), 1600);
      },
      onEnd: () => {
        useUiStore.getState().setListening(false);
        if (!mountedRef.current) return;
        setCommandListening(false);
        setIsSphereActive(false);
        if (!failed && !commandHeardRef.current) {
          setNameCaptureStatus('Не услышала команду. Нажмите на сферу и повторите.');
          if (useUiStore.getState().auraPhase === 'Listening') setUiPhase('Idle');
        }
      }
    });
  };

  const introAudioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { introAudioRef.current?.pause(); }, []);
  const handleSphereClick = () => {
    if (introAudioRef.current || introStartingRef.current || nameListening) return;
    if (!voiceProfileReady) return;
    if (auraIntroDone || userName.trim() || savedUserName.trim()) {
      toggleCommandListening();
      return;
    }
    // The first user gesture is the sole entry point to the introduction.
    introStartingRef.current = true;
    setIsSphereActive(true);
    const audio = new Audio(getAuraSystemVoiceUrl());
    introAudioRef.current = audio;
    const finish = () => {
      if (introAudioRef.current !== audio) return;
      introAudioRef.current = null;
      introStartingRef.current = false;
      if (mountedRef.current) startNameRecognition();
    };
    audio.onended = finish;
    audio.onerror = finish;
    void audio.play().catch(finish);
  };


  const greeting = now.getHours() < 12 ? 'Доброе утро' : now.getHours() < 18 ? 'Добрый день' : 'Добрый вечер';
  const dateLabel = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: ODESA_TIME_ZONE }).format(now);
  const timeLabel = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: ODESA_TIME_ZONE }).format(now);
  const weatherCode = weather?.current.weather_code;
  const tiles = resource.data;
  const ov = tiles?.overview;
  const total = ov ? ov.healthLogs + ov.financeTransactions + ov.goals + ov.breathingSessions + ov.shoppingItems : 0;
  const day = tiles?.day;
  const overview = tiles?.overview;
  const tasksDone = day?.tasks.filter(task => task.status === 'done').length ?? 0;
  const tasksTotal = day?.tasks.length ?? 0;
  const water = overview?.waterTodayMl ?? 0;
  const waterGoalMl = tiles?.waterGoalMl ?? 2100;
  const waterPct = Math.round(Math.min(100, (water / waterGoalMl) * 100));
  const finance = [...(overview?.financeByCurrency ?? [])].sort((a, b) => (b.incomeMinor + b.expenseMinor) - (a.incomeMinor + a.expenseMinor))[0];
  const series = tiles ? activityScore(tiles.analytics.current) : [];
  const currentTotal = series.reduce((sum, value) => sum + value, 0);
  const previousTotal = tiles ? activityScore(tiles.analytics.previous).reduce((sum, value) => sum + value, 0) : 0;
  const activityDelta = previousTotal > 0 ? Math.round(((currentTotal - previousTotal) / previousTotal) * 100) : null;
  const activityPeriodLabel = `Активность за ${summaryDays} дней`;
  const shopping = day?.shoppingItems ?? [];
  const shoppingOpen = shopping.filter(item => !item.checked).length;
  const orbLabel = commandListening ? 'Остановить прослушивание Aura' : nameListening ? 'Aura слушает ваше имя' : userName ? 'Нажмите, чтобы сказать команду Aura' : 'Познакомиться с Aura';
  const loading = resource.loading && !tiles;

  return (
    <section className="dg-screen" aria-label="Главная панель Aura OS">
      <header className="dg-header">
        <div className="dg-header__copy">
          <p className="dg-eyebrow">AURA OS <span>·</span> OBSIDIAN GOLD</p>
          <h1>{userName ? `${greeting}, ${userName}` : greeting}</h1>
          <p className="dg-header__sub">Ваш личный ассистент Aura</p>
  
          <div className="dashboard-online dg-online" aria-label="Статус онлайн"><i aria-hidden="true" /> ONLINE</div>
        </div>
        <button
          type="button"
          id="dashboard-weather"
          className={`dashboard-weather${isExpanded ? ' is-expanded' : ''}${focusedWidget === 'weather' ? ' is-voice-focused' : ''}`}
          onClick={toggleExpanded}
          aria-label={isExpanded ? 'Свернуть подробную сводку времени и погоды в Одессе' : 'Открыть подробную сводку времени и погоды в Одессе'}
          aria-expanded={isExpanded}
          aria-controls="dashboard-weather-expanded"
          title={isExpanded ? 'Свернуть сводку' : 'Подробности времени и погоды'}
        >
          <span className="dashboard-weather__date">{dateLabel}</span>
          <strong className="dashboard-weather__time">{timeLabel}</strong>
          <span className="dashboard-weather__conditions">
            <span className="dashboard-weather__icon dashboard-weather__icon--symbol" aria-hidden="true">{weatherSymbol(weatherCode)}</span>
            <span className="dashboard-weather__summary">
              <strong>{weather ? `${Math.round(weather.current.temperature_2m)}°C` : '—'}</strong>
              <small>{weatherDescription(weatherCode).toLocaleUpperCase('ru-RU')}</small>
              {weather && <small className="dashboard-weather__extra">ОЩУЩАЕТСЯ {Math.round(weather.current.apparent_temperature)}° · ВЕТЕР {Math.round(weather.current.wind_speed_10m)}</small>}
            </span>
          </span>
        </button>
      </header>

      {resource.error && <ErrorState message={resource.error} onRetry={resource.retry} />}

      <div className="dg-main">
       <div className="dg-grid">
        <div className="dg-col dg-col--left">
        <button id="dashboard-health" type="button" className={`dg-tile dg-tile--health${focusedWidget === 'health' ? ' is-voice-focused' : ''}`} onClick={() => goTo('health')} aria-label={`Здоровье: ${water} мл воды сегодня, ${waterPct}% от цели`}>
          <span className="dg-tile__in">
          <span className="dg-tile__head"><span className="dg-tile__icon"><AuraIcon name="health" size={20} /></span><span className="dg-tile__title">Здоровье</span><span className="dg-tile__go" aria-hidden="true">↗</span></span>
            <span className="dg-tile__body"><strong className="dg-tile__value">{loading ? '…' : water}<small>мл</small></strong><span className="dg-tile__caption">Вода сегодня · цель {waterGoalMl} мл</span></span>
            <span className="dg-tile__visual dg-tile__visual--row"><Ring value={waterPct} /></span>
          </span>
        </button>
        <button id="dashboard-analytics" type="button" className={`dg-tile dg-tile--analytics${focusedWidget === 'analytics' ? ' is-voice-focused' : ''}`} onClick={() => goTo('analytics')} aria-label={`Открыть аналитику за ${summaryDays} дней`}>
          <span className="dg-tile__in">
          <span className="dg-tile__head"><span className="dg-tile__icon"><AuraIcon name="analytics" size={20} /></span><span className="dg-tile__title">Аналитика</span><span className="dg-tile__go" aria-hidden="true">↗</span></span>
            <span className="dg-tile__body"><strong className="dg-tile__value">{loading ? '…' : activityDelta === null ? currentTotal : `${activityDelta > 0 ? '+' : ''}${activityDelta}`}<small>{activityDelta === null ? 'действий' : '%'}</small></strong><span className="dg-tile__caption">{activityDelta === null ? activityPeriodLabel : `Изменение за ${summaryDays} дней к предыдущему периоду`}</span></span>
            <span className="dg-tile__visual" />
          </span>
        </button>
        </div>

        <div className="dg-mid">
          <button id="dashboard-finance" type="button" className={`dg-tile dg-tile--finance${focusedWidget === 'finance' ? ' is-voice-focused' : ''}`} onClick={() => goTo('finance')} aria-label="Открыть финансы">
            <span className="dg-tile__in">
            <span className="dg-tile__head"><span className="dg-tile__icon"><AuraIcon name="finance" size={20} /></span><span className="dg-tile__title">Финансы</span><span className="dg-tile__go" aria-hidden="true">↗</span></span>
            <span className="dg-tile__body"><strong className="dg-tile__value">{loading ? '…' : finance ? money(finance.incomeMinor - finance.expenseMinor, finance.currency) : '—'}</strong>{finance && <span className="dg-tile__caption">Баланс месяца</span>}</span>
            <span className="dg-tile__visual">{finance ? <><span className="dg-tile__line"><b>Доход</b><Bar tone="green" value={finance.incomeMinor + finance.expenseMinor ? (finance.incomeMinor / (finance.incomeMinor + finance.expenseMinor)) * 100 : 0} /><em>{money(finance.incomeMinor, finance.currency)}</em></span><span className="dg-tile__line"><b>Расход</b><Bar tone="red" value={finance.incomeMinor + finance.expenseMinor ? (finance.expenseMinor / (finance.incomeMinor + finance.expenseMinor)) * 100 : 0} /><em>{money(finance.expenseMinor, finance.currency)}</em></span></> : null}</span>
            </span>
          </button>

          <section ref={dashboardStageRef} className={`dg-core dashboard-planet-stage${isSphereActive ? ' is-active' : ''}`} aria-label="Золотое ядро Aura. Нажмите на сферу, чтобы сказать команду">
            <div className="dashboard-sun-system">
              <div className="dashboard-sun-corona" aria-hidden="true" />
              <div className="dashboard-sun-core" aria-hidden="true" />
              <canvas ref={dashboardSolarCanvasRef} className="dashboard-solar-plasma" aria-hidden="true" />
              <button id="dashboard-sphere-voice" type="button" className={`dashboard-planet-stage__voice${focusedWidget === 'sphere' ? ' is-voice-focused' : ''}`} onClick={handleSphereClick} aria-label={orbLabel} title={orbLabel} aria-pressed={commandListening} aria-busy={nameListening || commandListening} />
            </div>
            <canvas ref={dashboardAmbientCanvasRef} className="dashboard-atmosphere" aria-hidden="true" />
            {(nameCaptureStatus || notice || dashboardVoiceStatus) && <p className="dashboard-planet-stage__status" role="status" aria-live="polite">{nameCaptureStatus || notice || dashboardVoiceStatus}</p>}
          </section>
          <button id="dashboard-day-center" type="button" className={`dg-tile dg-tile--day${focusedWidget === 'day-center' ? ' is-voice-focused' : ''}`} onClick={() => goTo('day-center')} aria-label="Открыть Центр дня">
            <span className="dg-tile__in">
            <span className="dg-tile__head"><span className="dg-tile__icon"><AuraIcon name="day-center" size={20} /></span><span className="dg-tile__title">Центр дня</span><span className="dg-tile__go" aria-hidden="true">↗</span></span>
              <span className="dg-tile__body"><strong className="dg-tile__value">{loading ? '…' : `${tasksDone}/${tasksTotal}`}<small>задач</small></strong><span className="dg-tile__caption">Режим дня: {MODE_LABELS[day?.state.mode ?? 'focus'] ?? 'Фокус'}</span></span>
              <span className="dg-tile__visual"><Bar value={tasksTotal ? (tasksDone / tasksTotal) * 100 : 0} /></span>
            </span>
          </button>
        </div>

        <div className="dg-col dg-col--right">
        <button id="dashboard-shopping" type="button" className={`dg-tile dg-tile--shopping${focusedWidget === 'shopping' ? ' is-voice-focused' : ''}`} onClick={() => goTo('shopping')} aria-label={`Покупки: осталось ${shoppingOpen} из ${shopping.length}`}>
          <span className="dg-tile__in">
          <span className="dg-tile__head"><span className="dg-tile__icon"><AuraIcon name="shopping" size={20} /></span><span className="dg-tile__title">Покупки</span><span className="dg-tile__go" aria-hidden="true">↗</span></span>
            <span className="dg-tile__body"><strong className="dg-tile__value">{loading ? '…' : shoppingOpen}<small>купить</small></strong><span className="dg-tile__caption">{shopping.length ? `из ${shopping.length} · «${day?.shoppingListTitle}»` : 'Список пуст'}</span></span>
            <span className="dg-tile__visual"><Bar value={shopping.length ? ((shopping.length - shoppingOpen) / shopping.length) * 100 : 0} /></span>
          </span>
        </button>
        <button id="dashboard-household" type="button" className={`dg-tile dg-tile--household${focusedWidget === 'household' ? ' is-voice-focused' : ''}`} onClick={() => goTo('household')} aria-label="Открыть раздел «Быт»">
          <span className="dg-tile__in">
          <span className="dg-tile__head"><span className="dg-tile__icon"><AuraIcon name="household" size={20} /></span><span className="dg-tile__title">Быт</span><span className="dg-tile__go" aria-hidden="true">↗</span></span>
            <span className="dg-tile__body"><strong className="dg-tile__value">{loading ? '…' : day?.pantry.length ?? 0}<small>в кладовой</small></strong><span className="dg-tile__caption">Запасы и питание на сегодня</span></span>
          </span>
        </button>
        </div>
       </div>
      </div>

      <footer className="dg-dock">
        <nav className="dg-bar" aria-label="Быстрые действия">
          <button type="button" className={`dg-orb${commandListening ? ' is-listening' : ''}`} onClick={handleSphereClick} aria-label={orbLabel} title={orbLabel} aria-pressed={commandListening}>
            <span className="dg-orb__core" aria-hidden="true" /><span className="dg-orb__icon" aria-hidden="true"><AuraIcon name="voice-assistant" size={24} /></span><small>Голос</small>
          </button>
          <button type="button" className="dg-action" onClick={() => goTo('day-center')} aria-label="Настроить режим дня"><span className="dg-action__dome"><span className="dg-sun" aria-hidden="true">☼</span></span><small>Режим</small></button>
          <div className="dg-more-wrap">
            <button id="dashboard-more-actions-button" type="button" className="dg-action" aria-expanded={moreOpen} aria-haspopup="menu" onClick={toggleMoreOpen} aria-label="Показать дополнительные действия"><span className="dg-action__dome"><AuraIcon name="more" size={21} /></span><small>Ещё</small></button>
            {moreOpen && <div className="dg-more-menu" role="menu">
              {extraDestinations.map(item => <button type="button" role="menuitem" key={item.screen} onClick={() => goTo(item.screen)}>{item.label}<span aria-hidden="true">↗</span></button>)}
              <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); void quickWater(); }}>Отметить воду · 250 мл</button>
              <button type="button" role="menuitem" onClick={openExpense}>Добавить расход</button>
            </div>}
          </div>
        </nav>
        <div className="dashboard-local-status dg-local"><i aria-hidden="true" /> {resource.loading ? 'Читаем IndexedDB…' : `Локальных записей: ${total} · данные остаются на этом устройстве`}</div>
      </footer>

      {isExpanded && <section id="dashboard-weather-expanded" className="dashboard-weather-overlay" role="region" aria-labelledby="dashboard-weather-expanded-title" tabIndex={-1}>
        <div className="dashboard-weather-panel">
          <p className="dashboard-weather-panel__eyebrow">AURA OS · ОДЕССА · OPEN-METEO</p>
          <h2 id="dashboard-weather-expanded-title">Погода в Одессе</h2>
          <p className="dashboard-weather-panel__intro">Почасовой прогноз на полные 24 часа и прогноз на неделю с понедельника по воскресенье. Данные обновляются каждые 15 минут.</p>
          <section className="dashboard-weather-forecast" aria-labelledby="dashboard-weather-hourly-title">
            <h3 id="dashboard-weather-hourly-title">Погода на сутки</h3>
            {weather?.hourly.length ? <div className="dashboard-weather-forecast__list dashboard-weather-forecast__list--hourly">
              {weather.hourly.map((hour, index) => <article className="dashboard-weather-hour-card" key={hour.time}>
                <time dateTime={hour.time}>{index === 0 ? 'Сейчас' : formatOdesaHour(hour.time)}</time>
                <span className="dashboard-weather-forecast__symbol" aria-hidden="true">{weatherSymbol(hour.weatherCode)}</span>
                <strong>{Math.round(hour.temperature)}°</strong>
                <small>{hour.precipitationProbability}% осадки</small>
                <small>Ветер {Math.round(hour.windSpeed)} км/ч</small>
              </article>)}
            </div> : <p className="dashboard-weather-forecast__empty">{weatherError || (weatherLoading ? 'Загружаем прогноз…' : 'Почасовой прогноз пока недоступен.')}</p>}
          </section>
          <section className="dashboard-weather-forecast" aria-labelledby="dashboard-weather-daily-title">
            <h3 id="dashboard-weather-daily-title">Погода на неделю · понедельник—воскресенье</h3>
            {weather?.daily.length ? <div className="dashboard-weather-forecast__list dashboard-weather-forecast__list--daily">
              {weather.daily.map(day => <article className="dashboard-weather-day-card" key={day.date}>
                <strong>{formatOdesaDay(day.date)}</strong>
                <span className="dashboard-weather-forecast__symbol" aria-hidden="true">{weatherSymbol(day.weatherCode)}</span>
                <span>{Math.round(day.temperatureMax)}° / {Math.round(day.temperatureMin)}°</span>
                <small>{weatherDescription(day.weatherCode)}</small>
              </article>)}
            </div> : <p className="dashboard-weather-forecast__empty">{weatherError || (weatherLoading ? 'Загружаем прогноз…' : 'Прогноз на неделю пока недоступен.')}</p>}
          </section>
          <p className="dashboard-weather-panel__note" role="status">{weatherError || (weather ? `Обновлено ${formatOdesaHour(weather.fetchedAt)} по времени Одессы.` : weatherLoading ? 'Загружаем актуальные данные…' : 'Нет актуальных данных погоды.')}</p>
          <button type="button" className="dashboard-weather-panel__close" onClick={() => setExpanded(false)}>Свернуть сводку</button>
        </div>
      </section>}
    </section>
  );
}
