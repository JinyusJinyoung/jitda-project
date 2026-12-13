-- 수업 주제·목표 저장을 위한 추가 설정
-- Supabase SQL Editor에서 한 번 실행합니다.
create table if not exists public.class_settings (
  teacher_id uuid primary key references public.teacher_profiles(user_id) on delete cascade,
  topic text not null default '' check (char_length(topic) <= 160),
  goal text not null default '' check (char_length(goal) <= 240),
  updated_at timestamptz not null default now()
);

alter table public.class_settings enable row level security;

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

grant select, insert, update on public.class_settings to authenticated;
