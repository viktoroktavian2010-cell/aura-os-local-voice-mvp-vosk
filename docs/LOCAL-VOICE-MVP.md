# Локальный голосовой ввод (Vosk)

## Путь данных

Микрофон → `getUserMedia` (моно, echo cancellation, noise suppression и auto gain запрашиваются у браузера/ОС) → AudioWorklet `voice-pcm-resampler` (`public/voice-capture-worklet.js`) → кадры Float32 по 20 мс (320 отсчётов, 16 кГц) → `VoicePipeline` (пачки по 100 мс) → `KaldiRecognizer` из `vosk-browser` в Web Worker → точный текст → `dispatchCommand`. Формат кадров задаёт `src/core/voice/voiceContract.ts`.

Фильтра по громкости (VAD) нет: все отсчёты уходят в Vosk, границы реплики определяет сам распознаватель. Пока модель загружается, кадры ждут в очереди и потом передаются по порядку, поэтому начало фразы не теряется.

## Модули

| Файл | Роль |
|---|---|
| `speechEngine.ts` | Единственный движок (`vosk`) и пути к моделям для `ru`, `en`, `uk` |
| `voskRuntime.ts` | Единственная точка импорта `vosk-browser`, ленивая загрузка (~5,8 МБ) и кэш моделей в памяти |
| `localVoiceCapture.ts` | Захват микрофона и AudioWorklet |
| `localVoicePipeline.ts` | Очередь, пачки, передача в распознаватель, события |
| `auraVoiceCore.ts` | Сессия: частичный и финальный текст, остановка, ошибки, таймауты |
| `auraVoiceInput.ts` | Фасад `auraVoice` и `resolveVoiceLocale`; интерфейс `AuraVoiceSession` не менялся, добавлен необязательный `onStatus` для состояния загрузки модели |

## Модели

Модели не хранятся в git. `npm run models:fetch` (его же запускают `predev` и `prebuild`) скачивает zip с alphacephei.com, сверяет SHA-256 с `docs/aura-system-rules.json`, перепаковывает в `tar.gz` (файлы модели в корне архива) и кладёт в `public/models/`.

При первой настройке хеши ещё не закреплены (`zipSha256: null`): выполните один раз `npm run models:pin` с доступом в сеть и закоммитьте изменённый `docs/aura-system-rules.json`. Для локального опыта без закрепления можно задать `AURA_VOSK_ALLOW_UNPINNED=1`.

Размеры: русская ≈45 МБ, английская ≈40 МБ, украинская nano ≈73 МБ; каждой малой модели нужно около 300 МБ памяти при работе. Модель загружается при первом включении микрофона для выбранного языка, дальше берётся из кэша сервис-воркера (`aura-vosk-models`) и из памяти. Сервер должен отдавать `.tar.gz` без `Content-Encoding: gzip`.

## Ограничения

- Требуются HTTPS или localhost, WebAssembly, Web Worker и AudioWorklet.
- Для языка без файла модели показывается явная ошибка, переключения на другой язык или движок нет.
- Распознавание не отправляет звук во внешние сервисы; из сети загружаются только файлы приложения и модель.

## Проверка

```sh
npm run test:voice-lock        # голос ассистента: единственный mp3, нет синтезаторов
npm run test:voice-routes      # парсер команд
npm run test:voice-pipeline    # каждый отсчёт доходит до распознавателя без изменений
npm run test:voice-recognition # контракт сессии на фейковой модели
npm run test:vosk-models       # список моделей и перепаковка zip -> tar.gz
npm run test:system-rules      # правила V1–V7, S1–S7, M1
npm run build
```
