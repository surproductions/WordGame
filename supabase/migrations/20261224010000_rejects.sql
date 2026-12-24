-- Answers the game turned down, so good ones can be added to the lists.
create table private.rejects (
  player uuid not null,
  topic text not null references private.topics (id),
  answer text not null check (answer ~ '^[a-z0-9]{2,40}$'),
  created_at timestamptz not null default now(),
  primary key (topic, answer, player)
);
create index rejects_age on private.rejects (created_at);
alter table private.rejects enable row level security;

-- For reading in the SQL editor: what players try most that isn't on a list.
create view private.wanted with (security_invoker = true) as
  select topic, answer, count(*)::integer as players, max(created_at) as last_tried
  from private.rejects group by topic, answer order by players desc, last_tried desc;

create function public.record_reject(p_player uuid, p_topic text, p_answer text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  h json := nullif(current_setting('request.headers', true), '')::json;
  k text;
  used integer;
begin
  if p_player is null or p_answer is null or p_answer !~ '^[a-z0-9]{2,40}$'
     or not exists (select 1 from private.topics where id = p_topic) then
    return false;
  end if;
  -- Counted apart from answers, so wrong guesses never use up someone's real ones.
  select 'r' || md5(s.value || coalesce(h ->> 'cf-connecting-ip', h ->> 'x-forwarded-for', 'unknown')) into k from private.salt s limit 1;
  insert into private.rate as r (who, hour, n) values (k, date_trunc('hour', now()), 1)
    on conflict (who, hour) do update set n = r.n + 1 returning r.n into used;
  if used = 1 then
    delete from private.rate where hour < now() - interval '2 hours';
    delete from private.rejects where created_at < now() - interval '180 days';
  end if;
  if used > 200 then return false; end if;
  insert into private.rejects (player, topic, answer) values (p_player, p_topic, p_answer) on conflict do nothing;
  return found;
end $$;
revoke all on function public.record_reject(uuid, text, text) from public;
grant execute on function public.record_reject(uuid, text, text) to anon, authenticated;
