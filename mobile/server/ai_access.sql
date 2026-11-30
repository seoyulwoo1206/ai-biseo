-- AI 비서 · 공용 Haiku 신청·승인 표
-- 체크메이트 Supabase → SQL Editor 에 통째로 붙여 넣고 Run 한 번. (여러 번 실행해도 괜찮음)
-- ⚠️ 맨 아래 '관리자 이메일' 부분만 내 체크메이트 로그인 이메일로 바꿔서 실행할 것.

-- 1) 관리자 목록 (아무도 직접 못 읽음. 아래 함수만 들여다본다)
create table if not exists public.aibiseo_ai_admins (email text primary key);
alter table public.aibiseo_ai_admins enable row level security;

-- 2) 지금 로그인한 사람이 관리자인지
create or replace function public.aibiseo_ai_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.aibiseo_ai_admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.aibiseo_ai_is_admin() from public, anon;
grant execute on function public.aibiseo_ai_is_admin() to authenticated;

-- 3) 신청 표: 한 사람에 한 줄
create table if not exists public.aibiseo_ai_access (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  email text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table public.aibiseo_ai_access enable row level security;

-- 자기 신청만 보이고, 관리자는 다 보인다
drop policy if exists "aibiseo read" on public.aibiseo_ai_access;
create policy "aibiseo read" on public.aibiseo_ai_access for select to authenticated
  using (user_id = auth.uid() or public.aibiseo_ai_is_admin());

-- 신청은 자기 이름으로, '기다리는 중' 상태로만 (스스로 승인 못 함)
drop policy if exists "aibiseo request" on public.aibiseo_ai_access;
create policy "aibiseo request" on public.aibiseo_ai_access for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- 신청 취소는 자기 것만, 관리자는 누구 것이든
drop policy if exists "aibiseo cancel" on public.aibiseo_ai_access;
create policy "aibiseo cancel" on public.aibiseo_ai_access for delete to authenticated
  using (user_id = auth.uid() or public.aibiseo_ai_is_admin());

-- 승인·거절은 관리자만
drop policy if exists "aibiseo decide" on public.aibiseo_ai_access;
create policy "aibiseo decide" on public.aibiseo_ai_access for update to authenticated
  using (public.aibiseo_ai_is_admin()) with check (public.aibiseo_ai_is_admin());

grant select, insert, update, delete on public.aibiseo_ai_access to authenticated;

-- 4) 관리자 등록: 따옴표 안을 내 체크메이트 로그인 이메일로 바꾸기
insert into public.aibiseo_ai_admins (email) values ('관리자 이메일') on conflict do nothing;
