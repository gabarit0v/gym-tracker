# Лента и профили: настройка Supabase

Делается один раз, примерно 15 минут. Нужен только браузер. Всё можно запускать повторно: данные не пропадут.
Пока это не сделано, приложение работает как раньше, а в «Ленте» показывает, что раздел ещё не настроен.

Открой https://supabase.com/dashboard и выбери свой проект. Если написано, что проект на паузе (Paused), нажми **Restore** и подожди пару минут.

## Если всё уже настроено и вышло обновление

Запусти заново два файла, больше ничего не нужно, данные останутся:

1. **SQL Editor** → вставь целиком [`social.sql`](social.sql) → **Run** → `Success. No rows returned`.
2. Вставь целиком [`social_check.sql`](social_check.sql) → **Run** → в красном сообщении должно быть `ВСЁ ХОРОШО`.

## 1. Таблицы и правила доступа

1. Слева **SQL Editor** → **+** → **Create a new snippet**.
2. Открой файл [`social.sql`](social.sql), скопируй его целиком, вставь и нажми **Run**.
3. Supabase может предупредить о «destructive operations»: в скрипте есть `drop policy` и `drop view`, он пересоздаёт правила. Подтверди, таблицы с данными он не удаляет.
4. Должно быть: **Success. No rows returned**.

Скрипт сам создаёт и бакеты для фото. Проверь: слева **Storage**, там должны быть `posts` и `avatars`, оба **без** пометки Public.

`schema.sql` заново запускать не нужно: он уже выполнен.

## 2. Проверка правил

1. В новом сниппете вставь целиком [`social_check.sql`](social_check.sql) → **Run**.
2. Появится **красное сообщение, так и задумано**: ошибка в конце стирает тестовые данные. Важен его текст:
   - `ВСЁ ХОРОШО: … проверок доступа пройдено` — всё работает;
   - `ПРОБЛЕМА …` — скопируй текст и пришли Claude, людей пока не приглашай.

Скрипт по очереди притворяется посторонним, участником и подписчиком и пробует прочитать или испортить чужое.

## 3. Очистка постов старше 30 дней

1. Слева **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Имя функции ровно `cleanup`. Удали пример кода, вставь целиком [`functions/cleanup/index.ts`](functions/cleanup/index.ts) → **Deploy**.
3. Открой функцию `cleanup` → **Details** (или Settings) → **выключи** «Verify JWT» → сохрани.
   Почему: ночью функцию вызывает сама база, у неё нет логина. Вместо него функция проверяет пароль, который знает только база.
4. Секреты добавлять не нужно: Supabase сам даёт функции служебный ключ. Ключ `service_role` никуда не копируй.
5. **SQL Editor** → новый сниппет → вставь целиком [`cleanup_cron.sql`](cleanup_cron.sql) → **Run**. Скрипт включает расширения `pg_cron` и `pg_net` и ставит запуск каждую ночь в 03:17 UTC.
   Если он ругается на расширения: **Database → Extensions**, включи `pg_cron` и `pg_net` и запусти скрипт ещё раз.

**Проверка.** Запусти уборку сейчас:

```sql
do $$ begin execute (select command from cron.job where jobname = 'cleanup-posts'); end $$;
```

Подожди 10 секунд и посмотри ответ:

```sql
select created, status_code, content from net._http_response order by created desc limit 1;
```

- `200` и `{"posts":0,"photos":0}` — работает, удалять пока нечего.
- `401` — не выключен «Verify JWT» (пункт 3).
- `404` — функция названа не `cleanup`.
- `403` — запусти `cleanup_cron.sql` ещё раз.

## 4. Обновить функцию ИИ

Сейчас серверный ИИ доступен любому, у кого есть роль, и тратит твой ключ Gemini. Чтобы новые участники его не тратили:
**Edge Functions** → `ai` → **Code** → замени код на [`functions/ai/index.ts`](functions/ai/index.ts) → **Deploy**. Секреты остаются.

## 5. Регистрация закрыта

**Authentication → Sign In / Providers**: «Allow new users to sign up» и «Allow anonymous sign-ins» должны быть **выключены**.

## 6. Как пригласить человека

1. **Authentication → Users → Add user → Create new user**: почта, пароль, галочка **Auto Confirm User**.
2. **SQL Editor**, подставь почту:

```sql
insert into public.app_users (user_id, role)
  select id, 'member' from auth.users where email = 'ПОЧТА'
  on conflict (user_id) do update set role = excluded.role;
```

3. Передай человеку адрес сайта, почту и пароль. В приложении: Профиль → Настройки → Облако → Войти, затем создать профиль.

Роли: `owner` меняет общие упражнения, `admin` добавляет, `member` только читает их и пользуется лентой.

**Закрыть доступ** (данные остаются, но человек ничего не видит и не публикует):

```sql
delete from public.app_users where user_id = (select id from auth.users where email = 'ПОЧТА');
```

**Удалить совсем:** Authentication → Users → ⋯ → Delete user. Профиль, посты и подписки удалятся сразу, фото постов уберёт ночная очистка.

## Если нужно поменять срок 30 дней

Число стоит в двух местах: `post_retention_days()` в `social.sql` и `POST_RETENTION_DAYS` в `src/cloud/social.ts`. Поменяй оба (тест проверит, что они совпадают) и запусти `social.sql` ещё раз.
