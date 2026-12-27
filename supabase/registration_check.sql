-- Checks the access rules of registration.sql and backups.sql. Run in SQL Editor after both, any number of times.
-- It creates test people, tries to break the rules as each of them, and always ends with an "error" on purpose:
-- that is what rolls every test row back. Read the text of the message:
--   "ВСЁ ХОРОШО ..."  = the rules work
--   "ПРОБЛЕМА ..."    = the list of rules that do not work
do $$
declare
  boss uuid := '00000000-0000-4000-a000-00000000001a'; -- owner
  deputy uuid := '00000000-0000-4000-a000-00000000001b'; -- admin
  mila uuid := '00000000-0000-4000-a000-00000000001c'; -- member with a backup
  newbie uuid := '00000000-0000-4000-a000-00000000001d'; -- waits for approval
  other uuid := '00000000-0000-4000-a000-00000000001e'; -- waits too
  save text := 'insert into public.backups (user_id, day, version, workouts, crypto, payload) values (%L, %L, 1, 5, null, ''x'') on conflict (user_id, day) do update set user_id = excluded.user_id, day = excluded.day, version = excluded.version, workouts = excluded.workouts, crypto = excluded.crypto, payload = excluded.payload';
  cases text[][];
  c text[];
  n int;
  err text;
  bad text := '';
begin
  insert into auth.users (id, email) values (boss, 'o@test.invalid'), (deputy, 'd@test.invalid'), (mila, 'm@test.invalid'), (newbie, 'n@test.invalid'), (other, 'x@test.invalid');
  insert into public.app_users (user_id, role) values (boss, 'owner'), (deputy, 'admin'), (mila, 'member');
  insert into public.signup_requests (user_id, username) values (newbie, 'test_newbie.x'), (other, 'test_other.x');
  insert into public.backups (user_id, day, version, payload) values (mila, '2020-01-01', 1, 'secret');

  -- who | what we try | rows we expect, or "нет" when it must be refused | what the rule says
  cases := array[
    ['anon', 'select 1 from public.signup_requests', 'нет', 'аноним не читает заявки'],
    ['anon', 'select 1 from public.signup_attempts', 'нет', 'аноним не читает счётчики попыток'],
    ['anon', 'select 1 from public.backups', 'нет', 'аноним не читает бэкапы'],
    ['anon', 'insert into public.signup_requests (user_id, username) values (gen_random_uuid(), ''hack'')', 'нет', 'аноним не пишет заявки мимо функции'],
    ['anon', 'select public.my_role()', 'нет', 'аноним не спрашивает роль'],
    ['anon', 'select * from public.signup_list()', 'нет', 'аноним не видит список заявок с почтой'],
    ['anon', format('select public.signup_approve(%L)', newbie), 'нет', 'аноним не одобряет заявки'],
    ['anon', 'select public.signup_start(''a'', ''b'', ''nick'')', 'нет', 'аноним не трогает счётчики'],

    [newbie::text, 'select 1 from public.signup_requests', '1', 'новичок видит только свою заявку'],
    [newbie::text, 'update public.signup_requests set status = ''approved''', 'нет', 'новичок не одобряет себя'],
    [newbie::text, 'insert into public.app_users (user_id, role) values (auth.uid(), ''owner'')', 'нет', 'новичок не выдаёт себе роль'],
    [newbie::text, format('select public.signup_approve(%L)', newbie), 'нет', 'новичок не вызывает одобрение'],
    [newbie::text, 'select 1 from public.profiles', '0', 'до одобрения не видно профилей'],
    [newbie::text, 'select 1 from public.shared_exercises', '0', 'до одобрения не видно упражнений'],
    [newbie::text, format(save, newbie, '2020-01-02'), 'нет', 'до одобрения бэкап не сохранить'],

    [mila::text, 'select 1 from public.signup_requests', '0', 'участник не видит заявки'],
    [mila::text, 'select 1 from public.signup_attempts', 'нет', 'участник не читает счётчики попыток'],
    [mila::text, 'select * from public.signup_list()', 'нет', 'участник не видит почту заявок'],
    [mila::text, 'select * from public.member_list()', 'нет', 'участник не видит почту людей'],
    [mila::text, format('select public.signup_approve(%L)', newbie), 'нет', 'участник не одобряет заявки'],
    [mila::text, format('select public.signup_can_reject(%L)', newbie), 'нет', 'участник не отклоняет заявки'],
    [mila::text, 'select public.member_set_role(auth.uid(), ''admin'')', 'нет', 'участник не меняет роли'],
    [mila::text, 'update public.app_users set role = ''owner''', 'нет', 'участник не меняет роль напрямую'],
    [deputy::text, 'select 1 from public.signup_requests', '0', 'админ не видит заявки'],
    [deputy::text, format('select public.signup_approve(%L)', newbie), 'нет', 'админ не одобряет заявки'],
    [boss::text, format('select 1 from public.signup_requests where user_id in (%L, %L)', newbie, other), '2', 'владелец видит заявки'],
    [boss::text, 'select * from public.signup_list()', 'нет', 'почта отдаётся только через функцию admin'],

    [mila::text, 'select 1 from public.backups', '1', 'свой бэкап виден'],
    [boss::text, format('select 1 from public.backups where user_id = %L', mila), '0', 'владелец не видит чужой бэкап в приложении'],
    [deputy::text, format('select 1 from public.backups where user_id = %L', mila), '0', 'чужой бэкап не виден'],
    [deputy::text, format('update public.backups set payload = ''x'' where user_id = %L', mila), '0', 'чужой бэкап не испортить'],
    [deputy::text, format('delete from public.backups where user_id = %L', mila), '0', 'чужой бэкап не удалить'],
    [deputy::text, format(save, mila, '2020-01-01'), 'нет', 'чужой бэкап не заменить'],
    [mila::text, format('update public.backups set user_id = %L', deputy), 'нет', 'свой бэкап другому не подложить'],
    [mila::text, 'insert into public.backups (day, version, payload) values (''2020-02-01'', 1, repeat(''x'', 5242881))', 'нет', 'бэкап больше 5 МБ не принимается'],
    [mila::text, format(save, mila, '2020-01-01'), '1', 'копия за тот же день заменяется'],
    [mila::text, 'select 1 from public.backups where payload = ''x''', '1', 'после замены копия одна'],
    [mila::text, format(save, mila, '2020-01-02'), '1', 'вторая копия сохраняется'],
    [mila::text, format(save, mila, '2020-01-03'), '1', 'третья копия сохраняется'],
    [mila::text, format(save, mila, '2020-01-04'), '1', 'четвёртая копия сохраняется'],
    [mila::text, 'select 1 from public.backups where day > ''2020-01-01''', '3', 'остаются последние 3 копии'],
    [mila::text, 'select 1 from public.backups', '3', 'старая копия удаляется'],
    [mila::text, 'delete from public.backups where day = ''2020-01-04''', '1', 'свою копию можно удалить']
  ];

  foreach c slice 1 in array cases loop
    perform set_config('request.jwt.claims', case when c[1] = 'anon' then '{"role":"anon"}' else json_build_object('sub', c[1], 'role', 'authenticated')::text end, true);
    perform set_config('request.jwt.claim.sub', case when c[1] = 'anon' then '' else c[1] end, true);
    perform set_config('role', case when c[1] = 'anon' then 'anon' else 'authenticated' end, true);
    err := null;
    begin
      execute c[2];
      get diagnostics n = row_count;
    exception when others then
      err := sqlerrm;
    end;
    perform set_config('role', 'none', true);
    if (c[3] = 'нет') <> (err is not null) or (err is null and n <> c[3]::int) then
      bad := bad || E'\n- ' || c[4] || ' (вышло: ' || coalesce(err, n || ' строк') || ')';
    end if;
  end loop;

  if bad = '' then
    raise exception 'ВСЁ ХОРОШО: % проверок доступа пройдено. Это не ошибка, тестовые данные удалены.', array_length(cases, 1);
  end if;
  raise exception 'ПРОБЛЕМА, пришли этот текст:%', bad;
end $$;
