-- Checks the access rules of social.sql. Run in SQL Editor after social.sql, any number of times.
-- It creates test people and posts, tries to break the rules as each of them, and always ends with an
-- "error" on purpose: that is what rolls every test row back. Read the text of the message:
--   "ВСЁ ХОРОШО ..."  = the rules work
--   "ПРОБЛЕМА ..."    = the list of rules that do not work
do $$
declare
  anna uuid := '00000000-0000-4000-a000-00000000000a'; -- private profile
  boris uuid := '00000000-0000-4000-a000-00000000000b'; -- open profile
  vera uuid := '00000000-0000-4000-a000-00000000000c'; -- accepted follower of anna
  guest uuid := '00000000-0000-4000-a000-00000000000d'; -- has a login but no role
  pa uuid := '00000000-0000-4000-b000-00000000000a';
  pb uuid := '00000000-0000-4000-b000-00000000000b';
  pf uuid := '00000000-0000-4000-b000-00000000000d'; -- open profile, post for followers only
  old uuid := '00000000-0000-4000-b000-00000000000c';
  s text := '''{"volume": 100, "exercises": []}''';
  cases text[][];
  c text[];
  n int;
  err text;
  bad text := '';
begin
  insert into auth.users (id, email) values (anna, 'a@test.invalid'), (boris, 'b@test.invalid'), (vera, 'v@test.invalid'), (guest, 'g@test.invalid');
  insert into public.app_users (user_id, role) values (anna, 'member'), (boris, 'member'), (vera, 'member');
  insert into public.profiles (user_id, username, is_private) values (anna, 'test_anna.x', true), (boris, 'test_boris.x', false), (vera, 'test_vera.x', false);
  insert into public.follows (follower_id, followee_id) values (vera, anna);
  update public.follows set status = 'accepted' where follower_id = vera and followee_id = anna;
  insert into public.posts (id, user_id, started_at, title, summary, photo_paths) values
    (pa, anna, now(), 'a', '{"volume": 100, "exercises": []}', array[anna || '/' || pa || '/1.webp']),
    (pb, boris, now(), 'b', '{"volume": 50, "exercises": []}', '{}');
  insert into public.posts (id, user_id, started_at, title, summary, created_at)
    values (old, boris, now(), 'old', '{"volume": 1, "exercises": []}', now() - interval '31 days');
  insert into public.posts (id, user_id, started_at, title, summary, photo_paths, visibility)
    values (pf, boris, now(), 'f', '{"volume": 7, "exercises": []}', array[boris || '/' || pf || '/1.webp'], 'followers');
  insert into storage.objects (bucket_id, name) values ('posts', boris || '/' || pf || '/1.webp');
  insert into storage.objects (bucket_id, name) values ('posts', anna || '/' || pa || '/1.webp'), ('avatars', anna || '/x.webp');
  insert into public.comments (post_id, user_id, text) values (pa, vera, 'hi');
  insert into public.training (user_id, overview, history) values (anna, '{}', '{}');

  -- who | what we try | rows we expect, or "нет" when it must be refused | what the rule says
  -- ! before the number: "rows" may also be refused (0 rows and a refusal are equally safe)
  cases := array[
    ['anon', 'select 1 from public.profiles', 'нет', 'аноним не читает профили'],
    ['anon', 'select 1 from public.follows', 'нет', 'аноним не читает подписки'],
    ['anon', 'select 1 from public.posts', 'нет', 'аноним не читает посты'],
    ['anon', 'select 1 from public.post_cards', 'нет', 'аноним не читает ленту'],
    ['anon', 'select 1 from public.likes', 'нет', 'аноним не читает лайки'],
    ['anon', 'select 1 from public.comments', 'нет', 'аноним не читает комментарии'],
    ['anon', 'select 1 from public.training', 'нет', 'аноним не читает историю тренировок'],
    ['anon', 'select 1 from public.app_users', 'нет', 'аноним не читает роли'],
    ['anon', 'select 1 from public.shared_exercises', 'нет', 'аноним не читает упражнения'],
    ['anon', format('select * from public.profile_stats(%L)', boris), 'нет', 'аноним не читает статистику'],
    ['anon', 'select 1 from storage.objects where bucket_id in (''posts'', ''avatars'')', '0', 'аноним не видит файлы'],
    [guest::text, 'select 1 from public.profiles', '0', 'без роли не видно профилей'],
    [guest::text, 'select 1 from public.posts', '0', 'без роли не видно постов'],
    [guest::text, 'select 1 from public.training', '0', 'без роли не видно истории тренировок'],
    [guest::text, format('select * from public.profile_stats(%L)', boris), '0', 'без роли не видно статистики'],
    [guest::text, 'insert into public.profiles (username) values (''test_guest.x'')', 'нет', 'без роли не создать профиль'],
    [guest::text, 'select 1 from storage.objects where bucket_id = ''avatars''', '0', 'без роли не видно аватаров'],

    [boris::text, format('select 1 from public.profiles where user_id = %L', anna), '1', 'профиль виден любому участнику'],
    [boris::text, format('select 1 from public.posts where user_id = %L', anna), '0', 'закрытые посты не видны посторонним'],
    [boris::text, format('select 1 from public.post_cards where user_id = %L', anna), '0', 'закрытые посты не видны и через ленту'],
    [boris::text, format('select 1 from public.comments where post_id = %L', pa), '0', 'комментарии закрытого поста не видны'],
    [boris::text, format('select 1 from storage.objects where bucket_id = ''posts'' and name like %L', anna || '/%'), '0', 'фото закрытого поста не видны'],
    [boris::text, format('select 1 from public.follows where followee_id = %L', anna), '0', 'подписчики закрытого профиля не видны'],
    [boris::text, format('select 1 from public.profile_stats(%L) where followers = 1 and workouts is null', anna), '1', 'статистика закрытого профиля скрыта'],
    [boris::text, format('insert into public.likes (post_id) values (%L)', pa), 'нет', 'невидимый пост не лайкнуть'],
    [boris::text, format('insert into public.comments (post_id, text) values (%L, ''x'')', pa), 'нет', 'невидимый пост не комментировать'],
    [vera::text, format('select 1 from public.posts where user_id = %L', anna), '1', 'подписчик видит закрытые посты'],
    [boris::text, format('select 1 from public.training where user_id = %L', anna), '0', 'история закрытого профиля не видна посторонним'],
    [vera::text, format('select 1 from public.training where user_id = %L', anna), '1', 'подписчик видит историю тренировок'],
    [boris::text, 'insert into public.training (overview, history) values (''{}'', ''{}'')', '1', 'своя история отправляется'],
    [vera::text, format('select 1 from public.training where user_id = %L', boris), '1', 'история открытого профиля видна участникам'],
    [boris::text, 'insert into public.training (user_id, overview, history) values (auth.uid(), ''{"a": 1}'', ''{}'') on conflict (user_id) do update set user_id = excluded.user_id, overview = excluded.overview, history = excluded.history', '1', 'своя история обновляется'],
    [vera::text, format('insert into public.training (user_id, overview, history) values (%L, ''{}'', ''{}'')', guest), 'нет', 'историю от чужого имени не отправить'],
    [boris::text, format('update public.training set user_id = %L', vera), 'нет', 'свою историю другому не подложить'],
    [vera::text, format('update public.training set overview = ''{}'' where user_id = %L', anna), '0', 'чужую историю не изменить'],
    [vera::text, format('delete from public.training where user_id = %L', anna), '0', 'чужую историю не удалить'],
    [boris::text, 'update public.training set updated_at = now() where user_id = auth.uid()', 'нет', 'дату обновления не подделать'],
    [boris::text, 'update public.training set overview = ''[]'' where user_id = auth.uid()', 'нет', 'кривая история не проходит'],
    [boris::text, 'delete from public.training where user_id = auth.uid()', '1', 'свою историю можно убрать'],
    [vera::text, 'select 1 from storage.objects where bucket_id = ''posts''', '1', 'подписчик видит фото'],
    [vera::text, format('select 1 from public.post_cards where in_feed and user_id = %L', anna), '1', 'пост есть в ленте подписчика'],
    [vera::text, format('select 1 from public.post_cards where in_feed and user_id = %L', boris), '0', 'в ленте нет тех, на кого не подписан'],
    [vera::text, format('select 1 from public.posts where user_id = %L', boris), '1', 'открытые посты видны, старше 30 дней нет'],
    [anna::text, format('select 1 from public.posts where user_id = %L', anna), '1', 'автор видит свои посты'],

    [vera::text, format('select 1 from public.posts where id = %L', pf), '0', 'пост для подписчиков не виден остальным'],
    [vera::text, format('select 1 from public.post_cards where id = %L', pf), '0', 'пост для подписчиков не виден остальным и через ленту'],
    [vera::text, format('select 1 from storage.objects where name like %L', '%/' || pf || '/%'), '0', 'фото поста для подписчиков не видны остальным'],
    [vera::text, format('insert into public.likes (post_id) values (%L)', pf), 'нет', 'пост для подписчиков остальным не лайкнуть'],
    [vera::text, format('select 1 from public.profile_stats(%L) where workouts = 1 and volume = 50', boris), '1', 'пост для подписчиков не попадает в чужую статистику'],
    [boris::text, format('select 1 from public.posts where id = %L', pf), '1', 'автор видит свой пост для подписчиков'],
    [boris::text, format('insert into public.posts (started_at, title, summary, visibility) values (now(), ''x'', %s, ''nobody'')', s), 'нет', 'неизвестная видимость не проходит'],
    [boris::text, format('update public.posts set visibility = ''all'' where id = %L', pf), 'нет', 'видимость опубликованного поста не меняется'],

    [boris::text, format('insert into public.posts (user_id, started_at, title, summary) values (%L, now(), ''x'', %s)', anna, s), 'нет', 'нельзя публиковать от чужого имени'],
    [boris::text, format('insert into public.posts (started_at, title, summary, created_at) values (now(), ''x'', %s, now() + interval ''1 year'')', s), 'нет', 'дату публикации не подделать'],
    [boris::text, format('insert into public.posts (started_at, title, summary, photo_paths) values (now(), ''x'', %s, array[%L])', s, anna || '/' || pa || '/1.webp'), 'нет', 'чужое фото не приложить'],
    [boris::text, 'insert into public.posts (started_at, title, summary) values (now(), ''x'', ''{"volume": "1", "exercises": []}'')', 'нет', 'кривой снимок не проходит'],
    [boris::text, format('insert into public.posts (started_at, title, summary) values (now(), ''x'', %s)', s), '1', 'свой пост публикуется'],
    [boris::text, format('delete from public.posts where id = %L', pa), '0', 'чужой пост не удалить'],
    [vera::text, format('delete from public.posts where id = %L', pa), '0', 'подписчик пост не удалит'],
    [boris::text, format('update public.posts set title = ''x'' where id = %L', pb), 'нет', 'посты не редактируются'],
    [boris::text, format('update public.profiles set bio = ''x'' where user_id = %L', anna), '0', 'чужой профиль не изменить'],
    [boris::text, format('update public.profiles set bio = ''x'' where user_id = %L', boris), '1', 'свой профиль меняется'],
    [boris::text, 'update public.profiles set username = ''TEST_ANNA.X'' where user_id = auth.uid()', 'нет', 'ник занят независимо от регистра'],

    [boris::text, format('insert into public.follows (follower_id, followee_id) values (%L, %L)', vera, boris), 'нет', 'нельзя подписать другого человека'],
    [boris::text, format('insert into public.follows (follower_id, followee_id, status) values (%L, %L, ''accepted'')', boris, anna), 'нет', 'статус подписки не подделать'],
    [boris::text, format('insert into public.follows (followee_id) values (%L)', anna), '1', 'запрос на подписку отправляется'],
    [boris::text, format('select 1 from public.follows where followee_id = %L and status = ''pending''', anna), '1', 'закрытый профиль получает запрос'],
    [boris::text, format('select 1 from public.posts where user_id = %L', anna), '0', 'до принятия запроса постов не видно'],
    [boris::text, format('update public.follows set status = ''accepted'' where followee_id = %L', anna), '0', 'свой запрос самому не принять'],
    [vera::text, format('update public.follows set status = ''accepted'' where followee_id = %L and follower_id = %L', anna, boris), '0', 'чужой запрос не принять'],
    [vera::text, format('select 1 from public.follows where follower_id = %L and status = ''pending''', boris), '0', 'чужие запросы не видны'],
    [anna::text, format('update public.follows set status = ''accepted'' where follower_id = %L', boris), '1', 'владелец профиля принимает запрос'],
    [boris::text, format('select 1 from public.posts where user_id = %L', anna), '1', 'после принятия посты видны'],
    [anna::text, format('delete from public.follows where follower_id = %L', boris), '1', 'подписчика можно убрать'],
    [boris::text, format('select 1 from public.posts where user_id = %L', anna), '0', 'после удаления посты снова скрыты'],
    [vera::text, format('insert into public.follows (followee_id) values (%L)', boris), '1', 'на открытый профиль можно подписаться'],
    [vera::text, format('select 1 from public.follows where followee_id = %L and status = ''accepted''', boris), '1', 'открытый профиль принимает сразу'],
    [vera::text, format('select 1 from public.posts where id = %L', pf), '1', 'подписчик видит пост для подписчиков'],
    [vera::text, format('select 1 from storage.objects where name like %L', '%/' || pf || '/%'), '1', 'подписчик видит фото поста для подписчиков'],

    [vera::text, format('insert into public.likes (post_id) values (%L)', pa), '1', 'видимый пост можно лайкнуть'],
    [vera::text, format('insert into public.likes (post_id, user_id) values (%L, %L)', pb, anna), 'нет', 'лайк от чужого имени не поставить'],
    [anna::text, format('delete from public.likes where post_id = %L', pa), '0', 'чужой лайк не снять'],
    [vera::text, format('insert into public.comments (post_id, user_id, text) values (%L, %L, ''x'')', pb, anna), 'нет', 'комментарий от чужого имени не оставить'],
    [anna::text, format('delete from public.comments where post_id = %L', pa), '1', 'автор поста удаляет комментарий'],

    [boris::text, format('insert into storage.objects (bucket_id, name) values (''posts'', %L)', anna || '/' || pa || '/2.webp'), 'нет', 'в чужую папку не загрузить'],
    [boris::text, format('insert into storage.objects (bucket_id, name) values (''posts'', %L)', boris || '/' || pb || '/evil.html'), 'нет', 'посторонний файл не загрузить'],
    [boris::text, format('insert into storage.objects (bucket_id, name) values (''posts'', %L)', boris || '/' || pb || '/1.jpg'), '1', 'фото в свою папку загружается'],
    [boris::text, format('insert into storage.objects (bucket_id, name) values (''avatars'', %L)', anna || '/y.webp'), 'нет', 'чужой аватар не загрузить'],
    [boris::text, 'insert into public.shared_exercises (name, muscle, equipment) values (''test x'', ''chest'', ''barbell'')', 'нет', 'участник не меняет общие упражнения'],
    [boris::text, 'update public.app_users set role = ''owner''', 'нет', 'роль себе не поднять'],
    [boris::text, 'select * from public.expired_posts(10)', 'нет', 'служебные функции закрыты'],
    [boris::text, 'select * from public.orphan_photos(10)', 'нет', 'служебные функции закрыты (фото)']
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
