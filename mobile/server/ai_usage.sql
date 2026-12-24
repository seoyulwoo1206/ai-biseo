-- AI 비서 · 공용 Haiku 하루 횟수 세기
-- 체크메이트 Supabase → SQL Editor 에 통째로 붙여 넣고 Run 한 번. (여러 번 실행해도 괜찮음)
-- ⚠️ 새 서버를 배포하기 "전에" 먼저 실행할 것. 이게 없으면 서버는 공용 Haiku 를 막는다.
-- 저장하는 것: 누구인지, 날짜, 횟수. 질문 내용은 저장하지 않는다.

create table if not exists public.aibiseo_ai_usage (
  user_id uuid primary key references auth.users (id) on delete cascade,
  day date not null,
  count integer not null default 0
);
-- 규칙을 하나도 안 만들어서, 로그인한 사람도 표를 직접 읽거나 고칠 수 없다 (아래 함수로만)
alter table public.aibiseo_ai_usage enable row level security;
revoke all on public.aibiseo_ai_usage from public, anon, authenticated;

-- 한 번 쓴다고 적고, 오늘 몇 번째인지 돌려준다. 이미 p_limit 번을 썼으면 null.
-- 횟수를 늘리기만 하므로 앱을 고쳐서 직접 불러도 자기 횟수만 줄어든다. 한 문장이라 동시에 여러 번 불러도 안 넘는다.
create or replace function public.aibiseo_ai_take(p_limit integer) returns integer
language sql volatile security definer set search_path = '' as $$
  insert into public.aibiseo_ai_usage as u (user_id, day, count)
  select auth.uid(), (now() at time zone 'Asia/Seoul')::date, 1
  where auth.uid() is not null and p_limit > 0
  on conflict (user_id) do update
    set count = case when u.day = excluded.day then u.count + 1 else 1 end,
        day = excluded.day
    where u.day <> excluded.day or u.count < p_limit
  returning count;
$$;
revoke all on function public.aibiseo_ai_take(integer) from public, anon;
grant execute on function public.aibiseo_ai_take(integer) to authenticated;
