-- 문장숲 Supabase 설정
-- Supabase SQL Editor에서 전체 파일을 실행하세요.
-- 교사 계정은 Supabase Dashboard > Authentication > Users에서 만든 뒤 아래 안내에 따라 등록합니다.

create extension if not exists pg_cron;

create table if not exists public.teacher_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '교사',
  created_at timestamptz not null default now()
);

create table if not exists public.class_settings (
  teacher_id uuid primary key references public.teacher_profiles(user_id) on delete cascade,
  topic text not null default '' check (char_length(topic) <= 160),
  goal text not null default '' check (char_length(goal) <= 240),
  updated_at timestamptz not null default now()
);

create table if not exists public.student_profiles (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 2 and 24),
  created_at timestamptz not null default now(),
  unique (teacher_id, nickname)
);

create table if not exists public.student_access_codes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  code_hash text not null unique,
  code_value text,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

-- 기존 프로젝트에서 이 스키마를 다시 실행해도 발급 코드를 교사가 계속 볼 수 있도록 보완합니다.
alter table public.student_access_codes add column if not exists code_value text;

create table if not exists public.student_access (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  linked_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  title text not null default '새 글쓰기',
  messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

create index if not exists conversations_student_updated_idx on public.conversations(student_id, updated_at desc);
create index if not exists conversations_expiry_idx on public.conversations(expires_at);
create index if not exists student_profiles_teacher_idx on public.student_profiles(teacher_id, created_at desc);

create or replace function public.set_conversation_expiry()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.expires_at := now() + interval '30 days';
  return new;
end;
$$;

drop trigger if exists conversations_set_expiry on public.conversations;
create trigger conversations_set_expiry
before insert or update on public.conversations
for each row execute function public.set_conversation_expiry();

create or replace function public.is_teacher_for_student(target_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.student_profiles s
    join public.teacher_profiles t on t.user_id = s.teacher_id
    where s.id = target_student and s.teacher_id = auth.uid()
  );
$$;

create or replace function public.is_linked_student(target_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.student_access a
    where a.student_id = target_student and a.auth_user_id = auth.uid()
  );
$$;

create or replace function public.redeem_student_code(p_code_hash text)
returns table(student_id uuid, nickname text, teacher_id uuid)
language plpgsql security definer set search_path = public as $$
declare
  found_student public.student_profiles%rowtype;
begin
  if auth.uid() is null then
    raise exception '접속을 시작할 수 없습니다.' using errcode = '28000';
  end if;
  select s.* into found_student
  from public.student_access_codes c
  join public.student_profiles s on s.id = c.student_id
  where c.code_hash = p_code_hash and c.revoked_at is null
  limit 1;
  if found_student.id is null then
    raise exception '접속 코드가 올바르지 않거나 폐기되었습니다.' using errcode = 'P0001';
  end if;
  insert into public.student_access(auth_user_id, student_id)
  values (auth.uid(), found_student.id)
  on conflict (auth_user_id) do update set student_id = excluded.student_id, linked_at = now();
  return query select found_student.id, found_student.nickname, found_student.teacher_id;
end;
$$;

create or replace function public.current_student_profile()
returns table(student_id uuid, nickname text, teacher_id uuid)
language sql stable security definer set search_path = public as $$
  select s.id, s.nickname, s.teacher_id
  from public.student_access a
  join public.student_profiles s on s.id = a.student_id
  where a.auth_user_id = auth.uid()
  limit 1;
$$;

-- RLS가 DELETE를 조용히 0행 처리해 성공으로 오인하지 않도록,
-- 로그인 교사와 대화 소유 학급을 확인한 뒤 서버에서 삭제 결과를 반환합니다.
create or replace function public.delete_teacher_conversation(target_conversation uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  deleted_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.teacher_profiles t where t.user_id = auth.uid()
  ) then
    raise exception '교사 로그인 권한을 확인할 수 없습니다.' using errcode = '42501';
  end if;

  delete from public.conversations c
  using public.student_profiles s
  where c.id = target_conversation
    and s.id = c.student_id
    and s.teacher_id = auth.uid()
  returning c.id into deleted_id;

  return deleted_id is not null;
end;
$$;

alter table public.teacher_profiles enable row level security;
alter table public.class_settings enable row level security;
alter table public.student_profiles enable row level security;
alter table public.student_access_codes enable row level security;
alter table public.student_access enable row level security;
alter table public.conversations enable row level security;

drop policy if exists "teachers can read own profile" on public.teacher_profiles;
create policy "teachers can read own profile" on public.teacher_profiles
for select to authenticated using (user_id = auth.uid());

drop policy if exists "teachers and linked students can read class settings" on public.class_settings;
create policy "teachers and linked students can read class settings" on public.class_settings
for select to authenticated using (
  teacher_id = auth.uid()
  or exists (
    select 1 from public.student_profiles s
    where s.teacher_id = class_settings.teacher_id and public.is_linked_student(s.id)
  )
);

drop policy if exists "teachers can insert own class settings" on public.class_settings;
create policy "teachers can insert own class settings" on public.class_settings
for insert to authenticated with check (
  teacher_id = auth.uid() and exists (select 1 from public.teacher_profiles t where t.user_id = auth.uid())
);

drop policy if exists "teachers can update own class settings" on public.class_settings;
create policy "teachers can update own class settings" on public.class_settings
for update to authenticated
using (teacher_id = auth.uid() and exists (select 1 from public.teacher_profiles t where t.user_id = auth.uid()))
with check (teacher_id = auth.uid() and exists (select 1 from public.teacher_profiles t where t.user_id = auth.uid()));

drop policy if exists "teachers and linked student can read student profile" on public.student_profiles;
create policy "teachers and linked student can read student profile" on public.student_profiles
for select to authenticated using (teacher_id = auth.uid() or public.is_linked_student(id));

drop policy if exists "teachers can add their students" on public.student_profiles;
create policy "teachers can add their students" on public.student_profiles
for insert to authenticated with check (
  teacher_id = auth.uid() and exists (select 1 from public.teacher_profiles t where t.user_id = auth.uid())
);

drop policy if exists "teachers can update their students" on public.student_profiles;
create policy "teachers can update their students" on public.student_profiles
for update to authenticated
using (teacher_id = auth.uid() and exists (select 1 from public.teacher_profiles t where t.user_id = auth.uid()))
with check (teacher_id = auth.uid() and exists (select 1 from public.teacher_profiles t where t.user_id = auth.uid()));

drop policy if exists "teachers can remove their students" on public.student_profiles;
create policy "teachers can remove their students" on public.student_profiles
for delete to authenticated
using (teacher_id = auth.uid() and exists (select 1 from public.teacher_profiles t where t.user_id = auth.uid()));

drop policy if exists "users can read own student link" on public.student_access;
create policy "users can read own student link" on public.student_access
for select to authenticated using (auth_user_id = auth.uid());

drop policy if exists "teachers manage access codes for their students" on public.student_access_codes;
create policy "teachers manage access codes for their students" on public.student_access_codes
for all to authenticated
using (public.is_teacher_for_student(student_id))
with check (public.is_teacher_for_student(student_id));

drop policy if exists "students and their teacher can read conversations" on public.conversations;
create policy "students and their teacher can read conversations" on public.conversations
for select to authenticated
using (expires_at > now() and (public.is_linked_student(student_id) or public.is_teacher_for_student(student_id)));

drop policy if exists "students can add their own conversations" on public.conversations;
create policy "students can add their own conversations" on public.conversations
for insert to authenticated
with check (public.is_linked_student(student_id));

drop policy if exists "students can update their own conversations" on public.conversations;
create policy "students can update their own conversations" on public.conversations
for update to authenticated
using (public.is_linked_student(student_id) and expires_at > now())
with check (public.is_linked_student(student_id));

drop policy if exists "teachers can delete their students conversations" on public.conversations;
create policy "teachers can delete their students conversations" on public.conversations
for delete to authenticated
using (public.is_teacher_for_student(student_id));

drop policy if exists "students can delete their own conversations" on public.conversations;
create policy "students can delete their own conversations" on public.conversations
for delete to authenticated
using (public.is_linked_student(student_id));

grant usage on schema public to anon, authenticated;
grant select on public.teacher_profiles to authenticated;
grant select, insert, update on public.class_settings to authenticated;
grant select, insert, update, delete on public.student_profiles to authenticated;
grant select, insert, update, delete on public.student_access_codes to authenticated;
grant select on public.student_access to authenticated;
grant select, insert, update, delete on public.conversations to authenticated;
revoke all on function public.is_teacher_for_student(uuid) from public;
revoke all on function public.is_linked_student(uuid) from public;
revoke all on function public.redeem_student_code(text) from public;
revoke all on function public.current_student_profile() from public;
revoke all on function public.delete_teacher_conversation(uuid) from public;
grant execute on function public.is_teacher_for_student(uuid) to authenticated;
grant execute on function public.is_linked_student(uuid) to authenticated;
grant execute on function public.redeem_student_code(text) to authenticated;
grant execute on function public.current_student_profile() to authenticated;
grant execute on function public.delete_teacher_conversation(uuid) to authenticated;

-- 대화가 마지막으로 수정된 시점부터 30일이 지나면 매일 새벽 실제 행을 삭제합니다.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'munjangsoop-delete-expired-conversations') then
    perform cron.unschedule('munjangsoop-delete-expired-conversations');
  end if;
  perform cron.schedule(
    'munjangsoop-delete-expired-conversations',
    '15 3 * * *',
    $job$delete from public.conversations where expires_at <= now();$job$
  );
end;
$$;

-- 교사 1회 설정:
-- 1) Supabase Dashboard > Authentication > Users에서 교사 이메일 계정을 추가합니다.
-- 2) 아래 SQL의 UUID와 표시 이름을 해당 사용자로 바꾸고 실행합니다.
-- insert into public.teacher_profiles(user_id, display_name)
-- values ('AUTH_USER_UUID_HERE', '교사');
