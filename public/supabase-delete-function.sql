create or replace function public.delete_teacher_conversation(target_conversation uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.teacher_profiles t
    where t.user_id = auth.uid()
  ) then
    raise exception '교사 로그인 권한을 확인할 수 없습니다.'
      using errcode = '42501';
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

revoke all on function public.delete_teacher_conversation(uuid) from public;
grant execute on function public.delete_teacher_conversation(uuid) to authenticated;
