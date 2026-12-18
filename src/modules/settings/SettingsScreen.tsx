import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { auraUseCases } from '../../core/db/useCases';
import { createBackup, restoreBackup, validateBackupText } from '../../core/db/backup';
import { derivePinHash, newPinSalt, validatePin } from '../../core/db/pinSecurity';
import { useUiStore } from '../../core/store/uiStore';
import { useResource } from '../../shared/utils/useResource';
import { ErrorState, GlassCard, GoldButton } from '../../shared/ui';
import { ScreenHeading } from '../../shared/ui/ScreenHeading';
import type { AuraLocale } from '../../core/voice/voicePlayback';
import { localDayKey } from '../../core/db/schema';

const loadSettings = () => auraUseCases.getSettings();
const tablesCount = (counts: Record<string, number>) => Object.entries(counts).map(([name, count]) => `${name}: ${count}`).join(' · ');

export function SettingsScreen({ revision }: { revision: number }) {
  const resource = useResource(loadSettings, revision);
  const [profileWeight, setProfileWeight] = useState('70');
  const [voice, setVoice] = useState(true);
  const [notice, setNotice] = useState('');
  const [autoLock, setAutoLock] = useState('0');
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [backupPassword, setBackupPassword] = useState('');
  const [encryptBackup, setEncryptBackup] = useState(false);
  const [backupContent, setBackupContent] = useState('');
  const [backupFileName, setBackupFileName] = useState('');
  const [userName, setUserName] = useState('');
  const [voiceLocale, setVoiceLocale] = useState<AuraLocale>('ru');
  const lockNow = useUiStore(state => state.setLocked);

  useEffect(() => {
    if (!resource.data) return;
    setProfileWeight(String(resource.data.profileWeightKg ?? 70));
    setVoice(resource.data.voiceEnabled);
    setAutoLock(String(resource.data.autoLockMinutes));
    setUserName(resource.data.userName ?? '');
    setVoiceLocale(resource.data.locale);
  }, [resource.data]);

  const weightKg = Number(profileWeight);
  const estimatedWaterGoalMl = Number.isFinite(weightKg) && weightKg >= 30 && weightKg <= 300 ? Math.round(weightKg * 30) : null;

  if (resource.error) return <><ScreenHeading eyebrow="SYSTEM / PREFERENCES" title="Настройки" description="Параметры Aura OS и сведения о локальном хранении."/><ErrorState message={resource.error} onRetry={resource.retry}/></>;

  const savePreferences = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const lockMinutes = Number(autoLock);
      if (!Number.isInteger(lockMinutes) || lockMinutes < 0 || lockMinutes > 1440) throw new Error('Автоблокировка: укажите от 0 до 1440 минут.');
      await auraUseCases.updateSettings({ voiceEnabled: voice, autoLockMinutes: lockMinutes });
      setNotice('Настройки сохранены на этом устройстве.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Не удалось сохранить настройки.'); }
  };

  const saveVoicePreferences = async () => {
    const cleanName = userName.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!Number.isFinite(weightKg) || weightKg < 30 || weightKg > 300) { setNotice('Введите вес профиля от 30 до 300 кг.'); return; }
    await auraUseCases.updateSettings({ userName: cleanName || null, locale: voiceLocale, profileWeightKg: weightKg });
    setNotice(`Профиль сохранён. Расчётная цель воды: ${Math.round(weightKg * 30)} мл/день.`);
  };
  const savePin = async () => {
    try {
      validatePin(pin);
      if (pin !== pinConfirm) throw new Error('PIN-коды не совпадают.');
      const salt = newPinSalt();
      const pinHash = await derivePinHash(pin, salt);
      await auraUseCases.updateSettings({ pinHash, pinSalt: salt });
      setPin(''); setPinConfirm(''); setNotice('PIN включён. Он блокирует интерфейс, но не шифрует локальную базу данных.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Не удалось сохранить PIN.'); }
  };

  const removePin = async () => {
    if (!window.confirm('Отключить PIN-блокировку интерфейса?')) return;
    await auraUseCases.updateSettings({ pinHash: null, pinSalt: null, autoLockMinutes: 0 });
    setAutoLock('0'); setNotice('PIN-блокировка отключена.');
  };

  const downloadBackup = async () => {
    try {
      if (encryptBackup && !backupPassword) throw new Error('Введите пароль для шифрования резервной копии.');
      if (encryptBackup && backupPassword.length < 8) throw new Error('Пароль резервной копии должен содержать не менее 8 символов.');
      const content = await createBackup(encryptBackup ? backupPassword : undefined);
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `aura-os-backup-${localDayKey()}.json`;
      document.body.append(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
      await auraUseCases.updateSettings({ lastBackupAt: new Date().toISOString() });
      setNotice(`Резервная копия ${encryptBackup ? 'зашифрована и ' : ''}скачана.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Не удалось создать резервную копию.'); }
  };

  const chooseBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file) return;
    setBackupFileName(file.name);
    try {
      if (file.size > 100 * 1024 * 1024) throw new Error('Файл превышает допустимый размер 100 МБ.');
      setBackupContent(await file.text()); setNotice('Файл загружен. Нажмите «Проверить и восстановить»: база не меняется до успешной проверки и отдельного подтверждения.');
    } catch (error) { setBackupContent(''); setNotice(error instanceof Error ? error.message : 'Не удалось прочитать файл.'); }
  };

  const importBackup = async () => {
    try {
      if (!backupContent) throw new Error('Сначала выберите JSON-файл резервной копии.');
      const summary = await validateBackupText(backupContent, backupPassword || undefined);
      const total = Object.values(summary.counts).reduce((sum, count) => sum + count, 0);
      const confirmed = window.confirm(`Проверка пройдена. Создана: ${new Date(summary.createdAt).toLocaleString()}. Записей: ${total}.\n${tablesCount(summary.counts)}\n\nВосстановление полностью заменит локальные данные. Продолжить?`);
      if (!confirmed) return;
      await restoreBackup(backupContent, backupPassword || undefined);
      setNotice(`Восстановлено записей: ${total}. Перезагрузите приложение, если экран не обновился автоматически.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Импорт отменён: данные не изменены.'); }
  };

  return <>
    <ScreenHeading eyebrow="SYSTEM / PREFERENCES" title="Настройки" description="Настройки, безопасность интерфейса и перенос локальных данных."/>
    <GlassCard className="panel-padding"><h2 className="section-title">Предпочтения</h2>{resource.loading ? <div className="loading-state">Читаем настройки…</div> : <form className="form-stack" onSubmit={savePreferences}>
      <p className="field-hint">Цель воды рассчитывается автоматически по весу в профиле: ориентир 30 мл/кг в день. Текущий расчёт: {estimatedWaterGoalMl === null ? '—' : `${estimatedWaterGoalMl} мл/день`}.</p>
      <label className="field-label">Автоблокировка при бездействии (минуты)<input className="field" type="number" min="0" max="1440" step="1" value={autoLock} onChange={e => setAutoLock(e.target.value)} disabled={!resource.data?.pinHash}/><span className="field-hint">0 — выключена. Требуется установленный PIN.</span></label>
      <label className="check-row"><input type="checkbox" checked={voice} onChange={e => setVoice(e.target.checked)}/>Разрешить голосовой ввод в интерфейсе</label>
      <GoldButton type="submit">Сохранить настройки</GoldButton>
    </form>}</GlassCard>

    <GlassCard className="panel-padding settings-section"><h2 className="section-title">Профиль и голос Aura</h2><div className="form-stack"><label className="field-label">Ваше имя<input className="field" value={userName} maxLength={60} onChange={e => setUserName(e.target.value)} placeholder="Например, Виктор"/></label><label className="field-label">Вес в профиле (кг)<input className="field" type="number" min="30" max="300" step="0.1" value={profileWeight} onChange={e => setProfileWeight(e.target.value)}/><span className="field-hint">Норма воды рассчитывается автоматически по ориентиру 30 мл/кг. Начальное значение — 70 кг; замените его своим весом.</span></label><label className="field-label">{voiceLocale === 'en' ? 'Voice language' : 'Язык голоса'}<select className="field" value={voiceLocale} onChange={e => setVoiceLocale(e.target.value as AuraLocale)}><option value="ru">Русский (RU)</option><option value="en">English (EN)</option></select></label><div className="form-actions"><GoldButton type="button" onClick={() => void saveVoicePreferences()}>Сохранить профиль и голос</GoldButton></div></div></GlassCard>

    <GlassCard className="panel-padding settings-section"><h2 className="section-title">PIN-блокировка</h2>
      <p className="field-hint">PIN хранится только как соль и производный PBKDF2-хеш в AppSettings. Это защита видимого интерфейса, а не шифрование IndexedDB: данные на устройстве не зашифрованы этим PIN.</p>
      {resource.data?.pinHash ? <div className="form-stack"><p className="field-hint" role="status">PIN включён. После перезагрузки приложение запросит его снова.</p><label className="field-label">Новый PIN (4–12 цифр)<input className="field" type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={e => setPin(e.target.value)} /></label><label className="field-label">Повторите PIN<input className="field" type="password" inputMode="numeric" autoComplete="new-password" value={pinConfirm} onChange={e => setPinConfirm(e.target.value)} /></label><div className="form-actions"><GoldButton type="button" onClick={savePin}>Сменить PIN</GoldButton><GoldButton type="button" variant="secondary" onClick={() => lockNow(true)}>Заблокировать сейчас</GoldButton><GoldButton type="button" variant="danger" onClick={removePin}>Отключить PIN</GoldButton></div></div> : <div className="form-stack"><label className="field-label">Новый PIN (4–12 цифр)<input className="field" type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={e => setPin(e.target.value)} /></label><label className="field-label">Повторите PIN<input className="field" type="password" inputMode="numeric" autoComplete="new-password" value={pinConfirm} onChange={e => setPinConfirm(e.target.value)} /></label><GoldButton type="button" onClick={savePin}>Установить PIN</GoldButton></div>}
    </GlassCard>

    <GlassCard className="panel-padding settings-section"><h2 className="section-title">Резервная копия JSON</h2><p className="field-hint">Экспорт включает все 11 таблиц, включая локальную историю и настройки. Импорт сначала проверяет версию, записи и SHA-256, затем требует отдельного подтверждения и заменяет все таблицы одной транзакцией.</p>
      <div className="form-stack"><label className="check-row"><input type="checkbox" checked={encryptBackup} onChange={e => setEncryptBackup(e.target.checked)}/>Зашифровать экспорт AES-GCM</label><label className="field-label">Пароль резервной копии {encryptBackup ? '(не сохраняется; минимум 8 символов)' : '(для расшифровки импорта)'}<input className="field" type="password" autoComplete="new-password" value={backupPassword} onChange={e => setBackupPassword(e.target.value)} /></label><GoldButton type="button" onClick={downloadBackup}>Скачать JSON-бэкап</GoldButton>
      <label className="field-label">Выбрать JSON-файл для восстановления<input className="field" type="file" accept=".json,application/json" onChange={chooseBackup}/></label>{backupFileName && <p className="field-hint">Выбран файл: {backupFileName}</p>}<GoldButton type="button" variant="secondary" disabled={!backupContent} onClick={importBackup}>Проверить и восстановить</GoldButton></div>
    </GlassCard>

    {notice && <p className="settings-notice" role="status">{notice}</p>}
    <GlassCard className="panel-padding settings-section"><h2 className="section-title">Конфиденциальность</h2><p className="field-hint">Личные записи сохраняются в IndexedDB этого браузера и не отправляются в Aura OS. Очистка данных сайта в настройках браузера удалит их. Храните резервные копии отдельно; шифрование применяется только к файлу экспорта.</p><p className="field-hint">Схема базы: {resource.data ? 'подключена' : '—'} · Режим: офлайн-first · Последняя резервная копия: {resource.data?.lastBackupAt ? new Date(resource.data.lastBackupAt).toLocaleString() : 'ещё не создан'}</p><p className="field-hint">Лицензия проекта: MIT.</p></GlassCard>
  </>;
}
