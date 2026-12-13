# 문장숲 Supabase 시작하기

앱 연결 정보는 `.env`에 저장되고 브라우저 앱에는 Supabase 공개용 anon/publishable key만 사용합니다. `service_role` 키를 앱이나 `.env`에 넣지 마세요.

## 1. 데이터베이스와 보안 규칙 만들기

Supabase 프로젝트의 SQL Editor를 열고 `supabase-schema.sql` 전체를 붙여넣어 실행합니다. 이 파일은 학생·교사 분리, 접속 코드 해시, 대화별 보안 규칙, 마지막 활동 30일 뒤 삭제 예약을 설정합니다.

## 2. 학생 익명 접속 켜기

Supabase Dashboard에서 Authentication 설정으로 이동해 Anonymous sign-ins를 켭니다. 학생은 이메일이나 실명 없이 익명 인증을 받은 다음, 교사가 발급한 무작위 접속 코드로 자기 기록에 연결됩니다.

## 3. 교사 계정 등록

Authentication > Users에서 교사 이메일과 비밀번호 계정을 만듭니다. 해당 사용자의 UUID를 확인한 뒤 SQL Editor에서 아래 명령을 실행하고 값을 실제 교사 정보로 바꿉니다.

```sql
insert into public.teacher_profiles(user_id, display_name)
values ('교사 사용자 UUID', '교사');
```

교사 등록을 마치면 앱의 `교사 로그인`에서 이메일과 비밀번호로 접속할 수 있습니다. 교사 계정 생성 기능은 공개 가입을 막기 위해 앱에 두지 않았습니다.

## 4. 접속 코드와 기록 보관

교사 대시보드에서 개인정보가 아닌 학생 닉네임으로 등록하면 무작위 접속 코드가 만들어집니다. 코드는 교사 전용 권한으로 보호된 테이블에 표시용 값과 검증용 해시로 저장되므로, 교사가 대시보드에서 계속 확인하고 복사할 수 있습니다. 접속 코드는 비밀번호처럼 취급하고 학생에게만 전달해 주세요. 분실 또는 노출 시 `코드 재발급`을 누르면 기존 코드는 즉시 폐기됩니다. 표시용 코드는 복사를 위해 데이터베이스에 저장되지만, RLS 정책상 해당 학생을 담당하는 로그인 교사만 읽을 수 있도록 제한되어야 합니다.

기존 데이터베이스를 이미 설정했다면 SQL Editor에서 아래 마이그레이션을 한 번 실행하세요. 기존 코드는 해시만 저장되어 있어 원래 값을 복원할 수 없으므로 학생별로 새 코드를 발급해야 합니다.

```sql
alter table public.student_access_codes add column if not exists code_value text;
```

대화는 마지막으로 수정한 때부터 30일 동안 보관됩니다. SQL의 `pg_cron` 예약 작업이 매일 새벽 만료된 대화를 실제 삭제하며, 교사는 대시보드에서 개별 대화를 바로 삭제할 수도 있습니다.

개별 삭제는 `public.delete_teacher_conversation(uuid)` 서버 함수를 사용합니다. 이 함수는 로그인한 사용자가 등록된 교사인지, 대화가 그 교사가 담당하는 학생의 것인지 확인한 뒤 실제 삭제 여부를 반환합니다. SQL 스키마를 처음 설치한 뒤에 이 함수를 추가했다면, `supabase-schema.sql`에서 `-- RLS가 DELETE를 조용히` 주석으로 시작하는 `create or replace function public.delete_teacher_conversation...` 블록과, `revoke all on function public.delete_teacher_conversation` 및 `grant execute on function public.delete_teacher_conversation` 두 줄을 SQL Editor에서 실행해 주세요.

## 5. 실제 Upstage AI 글쓰기 코치 연결

학생 질문은 `supabase/functions/writing-coach/index.ts` 함수로 전달됩니다. 이 함수는 학생 로그인을 확인한 뒤 Upstage Solar Pro 4에 질문을 보내고, 완성 문단 대신 단계별 힌트와 되묻는 질문을 돌려줍니다. Upstage 키는 브라우저 앱에서 사용하지 않습니다.

1. Supabase 대시보드에서 프로젝트의 `Edge Functions`로 이동합니다.
2. `Deploy a new function` → `Via Editor`를 선택하고 함수 이름을 `writing-coach`로 입력합니다.
3. 프로젝트의 `supabase/functions/writing-coach/index-ascii.ts` 파일 전체를 복사해 편집기에 붙여넣고 `Deploy function`을 누릅니다. 이 파일은 한글 문구를 ASCII-safe 방식으로 담아 대시보드 편집기에서 글자가 깨지는 문제를 피합니다. 개발 미리보기에서는 `/supabase/functions/writing-coach/index-ascii.ts`, 외부 배포 후에는 `/writing-coach-index-ascii.ts`로 열 수 있습니다. 이미 깨진 한글이 보이는 편집기 내용은 배포하지 말고, 새 ASCII 파일 내용으로 전체 교체하세요.
4. Supabase 프로젝트의 `Settings` → `Edge Functions` → `Secrets`에서 이름 `UPSTAGE_API_KEY`를 만들고, Upstage 키를 값으로 입력해 저장합니다. 이 값은 Supabase 서버에만 보관합니다. 작업공간의 `.env`에 저장된 값이 Supabase에 자동 복사되지는 않습니다.
5. Edge Function 설정에서 JWT 인증 검사가 켜져 있는지 확인합니다. 학생은 익명 로그인 세션으로 함수를 호출합니다.
6. 앱에서 학생 접속 코드로 로그인해 질문을 보내고, Solar가 학생 수준에 맞춰 질문과 힌트를 돌려주는지 확인합니다.

학생이 입력한 질문과 대화 맥락은 답변 생성을 위해 Upstage API로 전송됩니다. 실제 수업 전에 학교의 개인정보 처리 기준과 AI 서비스 사용 안내를 확인해 주세요. 응답 생성은 Upstage 사용량과 요금제에 따라 비용이 발생할 수 있습니다.

## 6. 수업 주제 설정 기능 추가

기존 Supabase 프로젝트라면 SQL Editor에서 `supabase-learning-features.sql` 전체를 한 번 실행합니다. 이 설정은 교사별 수업 주제·목표를 저장하고 담당 학생만 읽도록 RLS를 적용합니다. 외부 배포 자료 주소는 `/supabase-learning-features.sql`입니다.

교사용 대시보드의 `이번 수업 설정`에서 주제와 목표를 저장하면 학생 화면에 나타납니다. AI 코치도 이 수업 맥락을 참고하므로, Supabase `Edge Functions`에서 `writing-coach`를 열어 최신 `/writing-coach-index-ascii.ts` 코드로 교체하고 다시 배포해야 합니다. 이때 새 코드도 ASCII 문자만 포함되어 대시보드 편집기에서 한글이 깨지지 않습니다.

초안과 수정본은 대화의 `messages` JSON에 기록되어 기존 30일 만료·교사 삭제 규칙을 그대로 따릅니다. 학생은 저장본을 나란히 비교하고 `.txt` 파일로 내려받을 수 있습니다.

교사용 대시보드의 `학생별 성장 요약`에는 질문 수, 자주 도움받은 영역, 초안·수정본 저장 횟수, 최근 활동이 표시됩니다. 이 값은 기존 대화 기록을 읽어 계산하므로 별도 학생 정보 테이블을 추가하지 않습니다.

> 실제 학생 정보를 넣기 전에 학교의 개인정보 처리 기준과 Supabase 프로젝트의 지역·접근 정책을 확인해 주세요.
