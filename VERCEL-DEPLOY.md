# 문장숲을 Vercel에 배포하기

## 배포 전에 확인

- Supabase SQL 설정과 `writing-coach` Edge Function이 이미 적용되어 있어야 합니다.
- Upstage 비밀 키 `UPSTAGE_API_KEY`는 Supabase Edge Function Secrets에만 저장합니다.
- 브라우저 공개 변수는 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` 두 개뿐입니다. 공개 anon/publishable key는 브라우저에 포함되므로, 데이터 접근은 Supabase RLS 정책으로 제한되어 있어야 합니다.

## 배포 순서

1. 프로젝트 파일을 GitHub 저장소로 연결합니다. 이 작업공간에서 제공하는 GitHub 버튼을 사용할 수 있습니다.
2. [Vercel](https://vercel.com/)에 로그인하고 `Add New…` → `Project`에서 문장숲 저장소를 가져옵니다.
3. Framework Preset이 `Vite`, Build Command가 `npm run build`, Output Directory가 `dist`인지 확인합니다. `vercel.json`에 이미 설정되어 있습니다.
4. `Environment Variables`에서 아래 두 변수를 추가합니다.
   - `VITE_SUPABASE_URL`: Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY`: Supabase의 공개 anon/publishable key
5. `Deploy`를 누릅니다. 빌드가 끝나면 Vercel이 공개 주소를 제공합니다.
6. 공개 주소에서 교사 로그인, 학생 접속 코드 입장, AI 질문, 대화 조회·삭제를 점검합니다.

## 보안 주의

- `UPSTAGE_API_KEY`, Supabase `service_role` 또는 Secret API key는 Vercel의 `VITE_` 변수로 등록하지 마세요. 이 접두사가 붙은 변수는 브라우저로 공개됩니다.
- Vercel 환경 변수를 바꾼 뒤에는 새 배포가 필요합니다.
- 공개 주소를 실제 학생에게 공유하기 전에 학교의 개인정보·AI 이용 기준, 학생 안내, 접속 코드 전달 방식을 확인해 주세요.

## 배포 후 제공 파일

`/supabase-schema.sql`, `/supabase-delete-function.sql`, `/supabase-learning-features.sql`, `/writing-coach-index-ascii.ts`, `/writing-coach-edge-function.txt` 경로는 설정 도움 자료로 공개됩니다. 여기에는 비밀 키가 포함되지 않습니다.
