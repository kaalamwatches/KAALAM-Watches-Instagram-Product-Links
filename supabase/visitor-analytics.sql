create table if not exists public.daily_visitors (
    visit_date date not null,
    visitor_hash text not null check (char_length(visitor_hash) = 64),
    created_at timestamptz not null default now(),
    primary key (visit_date, visitor_hash)
);

create table if not exists public.visitor_ip_exclusions (
    visitor_hash text primary key check (char_length(visitor_hash) = 64),
    created_at timestamptz not null default now()
);

alter table public.daily_visitors enable row level security;
alter table public.visitor_ip_exclusions enable row level security;
revoke all on public.daily_visitors from public, anon, authenticated;
revoke all on public.visitor_ip_exclusions from public, anon, authenticated;
grant all on public.daily_visitors, public.visitor_ip_exclusions to service_role;

create or replace function public.get_daily_visitor_counts(p_days integer default 30)
returns table (visit_date date, visitors bigint)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
    v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
    v_today date := (now() at time zone 'utc')::date;
begin
    if not exists (
        select 1
        from public.admin_users
        where user_id = auth.uid()
    ) then
        raise exception 'Administrator access required' using errcode = '42501';
    end if;

    return query
    select
        day_series.day_start::date,
        count(daily.visitor_hash)::bigint
    from generate_series(
        (v_today - (v_days - 1))::timestamp,
        v_today::timestamp,
        interval '1 day'
    ) as day_series(day_start)
    left join public.daily_visitors as daily
        on daily.visit_date = day_series.day_start::date
        and not exists (
            select 1
            from public.visitor_ip_exclusions as excluded
            where excluded.visitor_hash = daily.visitor_hash
        )
    group by day_series.day_start
    order by day_series.day_start desc;
end;
$$;

revoke all on function public.get_daily_visitor_counts(integer) from public, anon;
grant execute on function public.get_daily_visitor_counts(integer) to authenticated;
