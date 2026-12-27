# Hevy Pro: PWA-трекер тренировок (раньше «Зал»)

Личное приложение для двух человек (владелец и друг). Интерфейс на русском, терминология и код на английском. Владелец новичок в коде: объясняй коротко ПОЧЕМУ, код давай целиком и рабочим. ОС владельца Windows 10 (в PowerShell пиши `npm.cmd`).

## Стек и запуск
Vite + React 19 + TypeScript + Tailwind 4 + Dexie (IndexedDB) + Recharts + vite-plugin-pwa, Vitest. Hash-роутинг (`src/router.ts`).
- `npm.cmd install`, `npm.cmd run dev` (http://localhost:5173), `npx tsc -b`, `npx vitest run` (с `TZ=Europe/Kyiv`).
- Деплой: пуш в `main` -> GitHub Actions -> GitHub Pages (https://gabarit0v.github.io/gym-tracker/). Сайт обновляется сам за 1-2 минуты. Новая версия на телефоне применяется после двух перезапусков приложения.

## Что важно не сломать
- Все данные живут на устройстве (Dexie). Схема БД в `src/db/db.ts`; при смене схемы делай новую `version()` с миграцией, не трогай старые.
- Приложение работает офлайн. Облако (Supabase, `src/cloud/`) необязательное: общая библиотека упражнений, серверный ИИ, лента с профилями и подписками, бэкап. Публичный ключ в `src/cloud/config.ts` публичный по замыслу. Никаких секретных ключей (service_role, ключи Gemini и Resend) в репозиторий не добавлять.
- Социальный слой: SQL и правила доступа в `supabase/social.sql` (менять только там, скрипт можно запускать повторно), настройка в `supabase/SETUP.md`, правила проверяет `supabase/social.test.ts` на настоящем Postgres (PGlite). Код: `src/cloud/social.ts` (запросы), `outbox.ts` и `publish.ts` (очередь публикаций), `src/components/social/`. История для профиля и сравнения (`src/lib/training.ts`, `src/cloud/training.ts`, таблица `training`) отправляется только с согласия (`Settings.shareTraining`), без заметок и замеров, и не удаляется через 30 дней. Срок хранения постов: `POST_RETENTION_DAYS` в `social.ts` и `post_retention_days()` в SQL, меняй вместе.
- Аккаунты: регистрация посторонних в Supabase выключена и должна такой остаться. Заявку принимает Edge Function `register` (без роли в `app_users`), одобряет владелец через `admin`. SQL в `supabase/registration.sql`, функции проверяет `supabase/functions.test.ts` (настоящий код функций на PGlite). Состояния входа: `accessOf()` в `src/cloud/cloud.ts` (`out`, `waiting`, `closed`, `in`); `currentUserId()` отдаёт id только при `in`, поэтому без роли ничего не отправляется. Кнопка «Пропустить» на первом экране обязательна.
- Облачный бэкап: `supabase/backups.sql` (3 копии, по одной за день, до 5 МБ), `src/cloud/backup.ts` (когда и что отправлять), `src/lib/vault.ts` (сжатие и шифрование). Состояние лежит в `kv` (`cloudBackup`, `backupKey`), не в `Settings`: иначе восстановление его перезапишет. Пароль бэкапа нигде не хранится. Телефон, где тренировок стало вдвое меньше, не должен сам заменять копию.
- Тесты в `*.test.ts` рядом с кодом: прогрессия (`src/lib/progression`), статистика, импорт, ИИ, синхронизация. После правок логики запускай их.
- Дизайн: 6 тем, личная тема владельца «Рубин» (`owner` в `themes.ts`, видна только роли owner) и выбор акцента. Цвета только переменными в `src/index.css` (`@theme` и `[data-theme]`), список тем в `src/theme/themes.ts`; фон темы повторяется в `index.html` (первый кадр без мигания), совпадение и контраст AA проверяет `themes.test.ts`. Общие компоненты в `src/components/ui.tsx`, окна подтверждения в `dialog.tsx` (не `confirm`/`alert`). Анимации: только `transform` и `opacity`, классы в `src/index.css`. Телефон главный экран (iPhone Safari и Android Chrome): крупные цели нажатия, `safe-area`, без hover-зависимостей.
- Звук и вибрация таймера в Safari ограничены платформой, это не баг.

## Ветки и пуш
Работай в `main` небольшими коммитами. Если параллельно правит другая сессия Claude, сначала `git pull`.
