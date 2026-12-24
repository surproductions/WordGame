-- Players' answers. Tables live in a schema the API doesn't expose; the public
-- key can only call the two functions at the bottom.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.topics (id text primary key);
create table private.votes (            -- one per player, topic and pool; the first answer stands
  player uuid not null,
  topic text not null references private.topics (id),
  pool text not null check (pool in ('rare', 'common')),
  answer text not null check (answer ~ '^[a-z0-9]{1,50}$'),
  created_at timestamptz not null default now(),
  primary key (player, topic, pool)
);
create table private.counts (
  topic text not null references private.topics (id),
  pool text not null,
  answer text not null,
  n integer not null default 0,
  primary key (topic, pool, answer)
);
create index votes_topic on private.votes (topic);
-- Rate limiting: a salted hash of the address, deleted after two hours.
create table private.salt (value text not null default gen_random_uuid()::text);
create table private.rate (who text not null, hour timestamptz not null, n integer not null, primary key (who, hour));
insert into private.salt default values;

alter table private.topics enable row level security;
alter table private.votes enable row level security;
alter table private.counts enable row level security;
alter table private.salt enable row level security;
alter table private.rate enable row level security;

insert into private.topics (id) values
  ('farm'),
  ('wild'),
  ('bird'),
  ('sea'),
  ('insect'),
  ('dog'),
  ('fruit'),
  ('veg'),
  ('pizza'),
  ('icecream'),
  ('breakfast'),
  ('cheese'),
  ('herb'),
  ('drink'),
  ('sandwich'),
  ('candy'),
  ('country'),
  ('europe'),
  ('africa'),
  ('capital'),
  ('city'),
  ('sport'),
  ('instrument'),
  ('job'),
  ('kitchen'),
  ('bathroom'),
  ('school'),
  ('garage'),
  ('clothes'),
  ('colour'),
  ('flower'),
  ('tree'),
  ('body'),
  ('vehicle'),
  ('carbrand'),
  ('boardgame'),
  ('videogame'),
  ('superhero'),
  ('disney'),
  ('element'),
  ('president'),
  ('greek'),
  ('shakespeare'),
  ('dance'),
  ('beach'),
  ('winter'),
  ('space'),
  ('shop'),
  ('shape'),
  ('subject'),
  ('round'),
  ('fear'),
  ('pocket'),
  ('trait'),
  ('w:^qu'),
  ('w:^kn'),
  ('w:^un'),
  ('w:^str'),
  ('w:^z'),
  ('w:^y'),
  ('w:^v'),
  ('w:^sc'),
  ('w:^ph'),
  ('w:tion$'),
  ('w:ful$'),
  ('w:ock$'),
  ('w:ight$'),
  ('w:ism$'),
  ('w:ology$'),
  ('w:ump$'),
  ('w:o$'),
  ('w:ish$'),
  ('w:ous$'),
  ('w:x'),
  ('w:zz'),
  ('w:oo'),
  ('w:mm'),
  ('w:ear'),
  ('w:art'),
  ('w:cat'),
  ('w:ant'),
  ('w:ram'),
  ('w:^.{4}y$'),
  ('w:^b.{4}$'),
  ('w:^.{3}$'),
  ('w:^.{10,}$'),
  ('w:^[^aeiou]+$'),
  ('w:^[^aiou]*e[^aiou]*e[^aiou]*$'),
  ('w:[aeiou]{3}'),
  ('w:^(.).*\1$');

create function public.record_answer(p_player uuid, p_topic text, p_pool text, p_answer text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  h json := nullif(current_setting('request.headers', true), '')::json;
  k text;
  used integer;
begin
  if p_player is null or p_pool is null or p_pool not in ('rare', 'common')
     or p_answer is null or p_answer !~ '^[a-z0-9]{1,50}$'
     or not exists (select 1 from private.topics where id = p_topic) then
    return false;
  end if;
  select md5(s.value || coalesce(h ->> 'cf-connecting-ip', h ->> 'x-forwarded-for', 'unknown')) into k from private.salt s limit 1;
  insert into private.rate as r (who, hour, n) values (k, date_trunc('hour', now()), 1)
    on conflict (who, hour) do update set n = r.n + 1 returning r.n into used;
  if used = 1 then delete from private.rate where hour < now() - interval '2 hours'; end if;
  if used > 400 then return false; end if;

  insert into private.votes (player, topic, pool, answer) values (p_player, p_topic, p_pool, p_answer)
    on conflict do nothing;
  if not found then return false; end if;
  insert into private.counts as c (topic, pool, answer, n) values (p_topic, p_pool, p_answer, 1)
    on conflict (topic, pool, answer) do update set n = c.n + 1;
  return true;
end $$;

create function public.answer_counts(p_topics text[], p_pool text)
returns table (topic text, answer text, n integer, total integer) language sql stable security definer set search_path = '' as $$
  select t.id, c.answer, c.n, c.total
  from (select distinct unnest(p_topics[1:20]) as id) t
  cross join lateral (
    select x.answer, x.n, (sum(x.n) over ())::integer as total from private.counts x
    where x.topic = t.id and x.pool = p_pool order by x.n desc, x.answer limit 45
  ) c
$$;

revoke all on function public.record_answer(uuid, text, text, text) from public;
revoke all on function public.answer_counts(text[], text) from public;
grant execute on function public.record_answer(uuid, text, text, text) to anon, authenticated;
grant execute on function public.answer_counts(text[], text) to anon, authenticated;
