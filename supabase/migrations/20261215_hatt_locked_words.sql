-- Lapp i hatt: locked names and words (Ellen, 8 and 15 Dec 2026; mock-up "Locked games", option C).
-- Names and words now arrive locked on the phones (AES-GCM, "e1." + base64url), with a key that never reaches
-- this database: the last six characters of the 12-character game code. So:
--   * the length checks are widened to fit locked text (a 20-character name is at most ~150 characters locked,
--     a 40-character word at most ~260); the phones still keep names to 20 and words to 40;
--   * hatt_create takes an optional p_code: the host's phone picks the 6-character game code itself, because it
--     needs the code before creating the game (the code is the lock's salt, and the host's name is locked first).
--     A taken code answers 'hatt:taken' and the phone tries another. Without p_code it works as before.
-- Backward compatible: phones still on the old version keep working, with readable names and words.

alter table public.hatt_players drop constraint hatt_players_name_check,
  add constraint hatt_players_name_check check (char_length(name) between 1 and 200);
alter table public.hatt_words drop constraint hatt_words_word_check,
  add constraint hatt_words_word_check check (char_length(word) between 1 and 300);

drop function public.hatt_create(text, jsonb, text, text[]);
create function public.hatt_create(p_lang text, p_settings jsonb, p_name text, p_extra text[] default '{}', p_code text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare g hatt_games; pl hatt_players; c text; n int := 0; w text; s jsonb; nm text;
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  delete from hatt_games where expires_at < now();
  if (select count(*) from hatt_games) >= 2000 then raise exception 'hatt:busy'; end if;
  nm := left(hatt_clean_name(p_name), 200);
  if nm is null then raise exception 'hatt:name'; end if;
  s := jsonb_build_object(
    'seconds', greatest(15, least(120, coalesce((p_settings->>'seconds')::int, 45) / 15 * 15)),
    'skips', greatest(0, least(3, coalesce((p_settings->>'skips')::int, 0))),
    'round4', coalesce((p_settings->>'round4')::boolean, false),
    'teams', case when p_settings->>'teams' = 'choose' then 'choose' else 'scramble' end);
  if p_code is not null then
    c := upper(btrim(p_code));
    if c !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{6}$' then raise exception 'hatt:badcode'; end if;
    begin
      insert into hatt_games(code, lang, settings) values (c, case when p_lang = 'en' then 'en' else 'sv' end, s) returning * into g;
    exception when unique_violation then raise exception 'hatt:taken';
    end;
  else
    loop
      c := '';
      for i in 1..6 loop c := c || substr(alphabet, 1 + floor(random() * 32)::int, 1); end loop;
      begin
        insert into hatt_games(code, lang, settings) values (c, case when p_lang = 'en' then 'en' else 'sv' end, s) returning * into g;
        exit;
      exception when unique_violation then n := n + 1; if n > 5 then raise; end if;
      end;
    end loop;
  end if;
  insert into hatt_players(game_id, name) values (g.id, nm) returning * into pl;
  n := 0;
  foreach w in array coalesce(p_extra, '{}') loop
    w := left(hatt_clean_name(w), 300);
    if w is not null and n < 30 then insert into hatt_words(game_id, player_id, word) values (g.id, null, w); n := n + 1; end if;
  end loop;
  return jsonb_build_object('code', g.code, 'token', pl.token, 'player', pl.id);
end $$;
revoke all on function public.hatt_create(text, jsonb, text, text[], text) from public;
grant execute on function public.hatt_create(text, jsonb, text, text[], text) to anon, authenticated;

create or replace function public.hatt_join(p_code text, p_name text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare g hatt_games; pl hatt_players; nm text;
begin
  select * into g from hatt_games where code = upper(btrim(p_code)) and expires_at > now() for update;
  if not found then raise exception 'hatt:nogame'; end if;
  if g.status <> 'lobby' then raise exception 'hatt:started'; end if;
  if (select count(*) from hatt_players where game_id = g.id) >= 16 then raise exception 'hatt:full'; end if;
  nm := left(hatt_clean_name(p_name), 200);
  if nm is null then raise exception 'hatt:name'; end if;
  insert into hatt_players(game_id, name) values (g.id, nm) returning * into pl;
  update hatt_games set version = version + 1 where id = g.id;
  return jsonb_build_object('code', g.code, 'token', pl.token, 'player', pl.id);
end $$;

create or replace function public.hatt_add_word(p_code text, p_token uuid, p_word text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare g hatt_games; p hatt_players; w text;
begin
  p := hatt_me(p_code, p_token); select * into g from hatt_games where id = p.game_id;
  if g.status <> 'lobby' then raise exception 'hatt:started'; end if;
  w := left(hatt_clean_name(p_word), 300);
  if w is null then return; end if;
  perform 1 from hatt_players where id = p.id for update;
  if (select count(*) from hatt_words where player_id = p.id) >= 5 then raise exception 'hatt:maxwords'; end if;
  -- Locked words never match each other (each is locked with its own random iv): the phones check duplicates.
  if exists (select 1 from hatt_words where player_id = p.id and lower(word) = lower(w)) then return; end if;
  insert into hatt_words(game_id, player_id, word) values (g.id, p.id, w);
  update hatt_games set version = version + 1 where id = g.id;
end $$;
