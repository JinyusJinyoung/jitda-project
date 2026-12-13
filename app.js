const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const STUDENT_AUTH_KEY = 'munjangsoop_student_auth_v1';
const TEACHER_AUTH_KEY = 'munjangsoop_teacher_auth_v1';
const chat = document.getElementById('chat');
const welcome = document.getElementById('welcome');
const input = document.getElementById('question');
const historyEl = document.getElementById('history');
let activeRole = 'student';
let authSession = null;
let student = null;
let teacher = null;
let sessions = [];
let students = [];
let lessonSetting = { topic: '', goal: '' };
let activeId = null;
let dashboardSelectedId = null;
let teacherMode = false;

const $ = (id) => document.getElementById(id);
const readAuth = (role) => {
  try { return JSON.parse(localStorage.getItem(role === 'teacher' ? TEACHER_AUTH_KEY : STUDENT_AUTH_KEY) || 'null'); }
  catch { return null; }
};
const saveAuth = (role, session) => localStorage.setItem(role === 'teacher' ? TEACHER_AUTH_KEY : STUDENT_AUTH_KEY, JSON.stringify(session));
const removeAuth = (role) => localStorage.removeItem(role === 'teacher' ? TEACHER_AUTH_KEY : STUDENT_AUTH_KEY);

function showNotice(message, kind = 'error') {
  const node = document.createElement('div');
  node.setAttribute('role', 'status');
  node.textContent = message;
  node.style.cssText = `position:fixed;z-index:50;left:50%;bottom:24px;transform:translateX(-50%);max-width:min(560px,calc(100vw - 28px));padding:12px 16px;border-radius:12px;background:${kind === 'success' ? '#edf7e7' : '#fff0eb'};color:${kind === 'success' ? '#3d6335' : '#8e4638'};border:1px solid ${kind === 'success' ? '#d6e9ca' : '#f1d1c9'};box-shadow:0 8px 28px rgba(22,39,47,.12);font-size:13px;line-height:1.5`;
  document.body.appendChild(node);
  window.setTimeout(() => node.remove(), 4500);
}

function messageFrom(error) {
  const text = String(error?.message || error || '알 수 없는 오류가 발생했습니다.');
  if (/Failed to fetch|NetworkError/i.test(text)) return '서버에 연결되지 않았어요. 인터넷과 Supabase 프로젝트 주소를 확인해 주세요.';
  if (/delete_teacher_conversation|schema cache/i.test(text)) return 'Supabase에 삭제 권한 설정이 아직 적용되지 않았습니다. 삭제 기능 SQL을 SQL Editor에서 실행해 주세요.';
  if (/class_settings/i.test(text)) return '수업 주제 기능을 위한 Supabase 설정이 필요합니다. supabase-learning-features.sql을 SQL Editor에서 실행해 주세요.';
  if (/Could not find the table|Could not find the function|does not exist/i.test(text)) return 'Supabase 설정이 아직 적용되지 않았어요. 프로젝트에서 supabase-schema.sql을 실행해 주세요.';
  if (/Failed to send a request to the Edge Function|Function not found|writing-coach/i.test(text)) return 'AI 기능이 아직 Supabase에 배포되지 않았습니다. writing-coach 함수를 배포해 주세요.';
  if (/Invalid login credentials|invalid_credentials|invalid_grant|user_not_found/i.test(text)) return '이메일 또는 비밀번호가 맞지 않습니다. Supabase Authentication > Users에 계정이 있는지, 입력값과 비밀번호를 확인해 주세요.';
  if (/Email not confirmed|email_not_confirmed/i.test(text)) return '이메일 확인이 아직 끝나지 않았습니다. Supabase Authentication > Users에서 계정을 확인하거나 인증 메일을 다시 보내 주세요.';
  if (/Signup is disabled|signup_disabled/i.test(text)) return 'Supabase에서 교사 계정 로그인을 확인할 수 없습니다. Authentication > Users에 등록된 계정인지 확인해 주세요.';
  if (/교사 로그인 권한|42501|insufficient_privilege|permission denied/i.test(text)) return '대화 삭제 권한이 없습니다. 해당 학생을 담당하는 교사 계정으로 로그인했는지 확인해 주세요.';
  if (/Anonymous sign-ins are disabled|anonymous/i.test(text)) return 'Supabase에서 익명 로그인을 켜야 학생 접속 코드를 사용할 수 있어요.';
  if (/접속 코드|올바르지 않거나 폐기/i.test(text)) return '접속 코드를 확인해 주세요. 코드를 잃어버렸다면 선생님께 새 코드를 요청하세요.';
  return text;
}

async function refreshIfNeeded() {
  if (!authSession?.refresh_token) return;
  const expiresAt = Number(authSession.expires_at || 0);
  if (expiresAt && expiresAt > Math.floor(Date.now() / 1000) + 60) return;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: authSession.refresh_token })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    removeAuth(activeRole);
    authSession = null;
    throw new Error(data.msg || data.message || '로그인이 만료되었습니다. 다시 접속해 주세요.');
  }
  authSession = { ...data, expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600) };
  saveAuth(activeRole, authSession);
}

async function api(path, { method = 'GET', body, prefer, headers = {} } = {}) {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error('Supabase 연결 정보가 설정되지 않았습니다.');
  if (authSession) await refreshIfNeeded();
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${authSession?.access_token || SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
      ...headers
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || data?.msg || data?.hint || data?.error_description || `요청 오류 (${response.status})`);
  return data;
}

async function authRequest(endpoint, body) {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error('Supabase 연결 정보가 설정되지 않았습니다.');
  const response = await fetch(`${SUPABASE_URL}/auth/v1/${endpoint}`, {
    method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data.message || data.msg || data.error_description || data.error || data.code || `인증 오류 (${response.status})`;
    throw new Error(detail);
  }
  return { ...data, expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600) };
}

function setRole(role) { activeRole = role; authSession = readAuth(role); }
function authUserId() { return authSession?.user?.id || authSession?.user_id || null; }
async function ensureStudentAuth() {
  setRole('student');
  if (!authSession) {
    authSession = await authRequest('signup', { data: { app_role: 'student' } });
    saveAuth('student', authSession);
  }
}
async function hashCode(code) {
  const bytes = new TextEncoder().encode(code.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function iconBot() {
  return '<div class="bot-avatar" aria-hidden="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="none"><path d="M12 19V9m0 4c-4 0-6-2.3-6-5.4 4 0 6 2.2 6 5.4Zm0-3c0-3 1.8-4.8 5.5-4.8 0 3.2-1.8 4.8-5.5 4.8Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>';
}
function addMessage(role, text, html = false) {
  const row = document.createElement('div');
  row.className = `message ${role === 'user' ? 'user' : 'assistant'}`;
  if (role !== 'user') row.innerHTML = iconBot();
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.innerHTML = html ? text : escapeHTML(text).replace(/\n/g, '<br>');
  row.appendChild(bubble);
  chat.appendChild(row);
  chat.scrollTop = chat.scrollHeight;
  return row;
}
function addArtifactMessage(message) {
  const row = document.createElement('div');
  row.className = 'message user artifact-message';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  const label = document.createElement('span');
  label.className = 'artifact-label';
  label.textContent = message.artifact_type === 'revision' ? '나의 수정본 저장' : '나의 초안 저장';
  const text = document.createElement('span');
  text.textContent = message.text;
  bubble.append(label, text);
  row.appendChild(bubble);
  chat.appendChild(row);
  chat.scrollTop = chat.scrollHeight;
}
function sessionArtifacts(session = sessions.find((item) => item.id === activeId)) {
  const messages = session?.messages || [];
  return {
    draft: messages.filter((message) => message.role === 'artifact' && message.artifact_type === 'draft').at(-1) || null,
    revision: messages.filter((message) => message.role === 'artifact' && message.artifact_type === 'revision').at(-1) || null
  };
}
function renderWritingProgress(session = sessions.find((item) => item.id === activeId)) {
  const { draft, revision } = sessionArtifacts(session);
  const compare = $('writingCompare');
  compare.classList.toggle('hidden', !draft && !revision);
  $('draftText').textContent = draft?.text || '아직 저장한 초안이 없어요.';
  $('revisionText').textContent = revision?.text || '초안을 고친 뒤 수정본을 저장해 보세요.';
  $('draftTime').textContent = draft ? `저장 ${formatDate(draft.saved_at)}` : '';
  $('revisionTime').textContent = revision ? `저장 ${formatDate(revision.saved_at)}` : '';
  $('saveDraft').disabled = !student || !input.value.trim();
  $('saveRevision').disabled = !student || !input.value.trim();
  $('exportWriting').disabled = !draft && !revision;
}
function setActive(session) {
  activeId = session.id;
  chat.innerHTML = '';
  welcome.classList.add('hidden');
  session.messages.forEach((m) => m.role === 'artifact' ? addArtifactMessage(m) : addMessage(m.role, m.text, m.role === 'assistant'));
  renderWritingProgress(session);
  renderHistory();
}
function newSession() {
  activeId = null;
  chat.innerHTML = '';
  welcome.classList.remove('hidden');
  input.focus();
  renderWritingProgress(null);
  renderHistory();
}
function renderHistory() {
  if (!sessions.length) { historyEl.innerHTML = '<div class="history-empty">아직 기록이 없어요</div>'; return; }
  historyEl.innerHTML = '';
  sessions.slice().sort((a, b) => new Date(b.updated_at || b.updated || 0) - new Date(a.updated_at || a.updated || 0)).forEach((session) => {
    const button = document.createElement('button');
    button.className = `history-item${session.id === activeId ? ' active' : ''}`;
    button.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M8 10h8M8 14h5M5 20l1.5-3H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-5l-3 3H5Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span></span>';
    button.querySelector('span').textContent = session.title;
    button.addEventListener('click', () => setActive(session));
    historyEl.appendChild(button);
  });
}

async function requestWritingCoach(messages) {
  if (!authSession?.access_token) throw new Error('학생 접속이 만료되었어요. 접속 코드를 다시 입력해 주세요.');
  const response = await fetch(`${SUPABASE_URL}/functions/v1/writing-coach`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${authSession.access_token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messages: messages.filter(({ role }) => role === 'user' || role === 'assistant').slice(-12).map(({ role, text }) => ({ role, content: text })),
      topic: lessonSetting.topic,
      goal: lessonSetting.goal
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.message || `AI 요청 오류 (${response.status})`);
  if (typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('AI 답변을 받지 못했어요. 다시 질문해 주세요.');
  return data.reply.trim();
}

async function saveConversation(session) {
  const payload = { id: session.id, student_id: student.id, title: session.title, messages: session.messages, created_at: session.created_at || new Date().toISOString() };
  const rows = await api('/rest/v1/conversations?on_conflict=id', { method: 'POST', body: payload, prefer: 'resolution=merge-duplicates,return=representation' });
  const saved = Array.isArray(rows) ? rows[0] : rows;
  if (saved) Object.assign(session, saved);
}
async function saveWritingArtifact(type) {
  if (!student) { showNotice('학생 접속 코드로 먼저 들어와 주세요.'); return; }
  const text = input.value.trim();
  if (!text) { showNotice(type === 'draft' ? '먼저 초안을 입력해 주세요.' : '수정한 글을 입력해 주세요.'); return; }
  let session = sessions.find((item) => item.id === activeId);
  if (!session) {
    session = { id: crypto.randomUUID(), student_id: student.id, title: [...text].slice(0, 24).join('') + ([...text].length > 24 ? '…' : ''), messages: [], created_at: new Date().toISOString() };
    sessions.unshift(session);
    activeId = session.id;
    welcome.classList.add('hidden');
  }
  const artifact = { role: 'artifact', artifact_type: type, text, saved_at: new Date().toISOString() };
  session.messages.push(artifact);
  session.updated_at = artifact.saved_at;
  addArtifactMessage(artifact);
  renderHistory();
  renderWritingProgress(session);
  try {
    await saveConversation(session);
    showNotice(type === 'draft' ? '초안을 저장했어요. 수정한 뒤 수정본도 저장해 보세요.' : '수정본을 저장했어요. 초안과 나란히 비교할 수 있어요.', 'success');
  } catch (error) {
    session.messages = session.messages.filter((message) => message !== artifact);
    renderWritingProgress(session);
    setActive(session);
    showNotice(`글을 저장하지 못했어요. ${messageFrom(error)}`);
  }
}
function exportStudentWriting() {
  const session = sessions.find((item) => item.id === activeId);
  const { draft, revision } = sessionArtifacts(session);
  if (!draft && !revision) { showNotice('먼저 초안이나 수정본을 저장해 주세요.'); return; }
  const parts = ['문장숲 영어 글쓰기 기록', `저장 날짜: ${new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long' }).format(new Date())}`];
  if (draft) parts.push(`초안\n${draft.text}`);
  if (revision) parts.push(`수정본\n${revision.text}`);
  const blob = new Blob([`\uFEFF${parts.join('\n\n')}`], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `munjangsoop-writing-${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showNotice('초안과 수정본을 텍스트 파일로 저장했어요.', 'success');
}
async function submitMessage(text) {
  text = text.trim();
  if (!text || !student) return;
  let session = sessions.find((item) => item.id === activeId);
  if (!session) {
    session = { id: crypto.randomUUID(), student_id: student.id, title: [...text].slice(0, 24).join('') + ([...text].length > 24 ? '…' : ''), messages: [], created_at: new Date().toISOString() };
    sessions.unshift(session);
    activeId = session.id;
    welcome.classList.add('hidden');
  }
  session.messages.push({ role: 'user', text });
  session.updated_at = new Date().toISOString();
  addMessage('user', text);
  input.value = '';
  input.style.height = 'auto';
  renderWritingProgress(session);
  renderHistory();
  const typing = document.createElement('div');
  typing.className = 'message assistant';
  typing.innerHTML = `${iconBot()}<div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div>`;
  chat.appendChild(typing);
  chat.scrollTop = chat.scrollHeight;
  $('sendBtn').disabled = true;
  try {
    await saveConversation(session);
    let answer;
    try {
      answer = await requestWritingCoach(session.messages);
    } catch (error) {
      typing.remove();
      showNotice(messageFrom(error));
      $('sendBtn').disabled = false;
      input.focus();
      return;
    }
    typing.remove();
    session.messages.push({ role: 'assistant', text: answer });
    session.updated_at = new Date().toISOString();
    addMessage('assistant', escapeHTML(answer).replace(/\n/g, '<br>'), true);
    try { await saveConversation(session); } catch (error) { showNotice(`AI 답변은 받았지만 대화 저장에 실패했어요. ${messageFrom(error)}`); }
    $('sendBtn').disabled = false;
    input.focus();
  } catch (error) {
    typing.remove();
    session.messages.pop();
    sessions = sessions.filter((item) => item.id !== session.id || item.messages.length);
    if (!session.messages.length) { sessions = sessions.filter((item) => item.id !== session.id); activeId = null; chat.innerHTML = ''; welcome.classList.remove('hidden'); }
    if (activeId && sessions.some((item) => item.id === activeId)) setActive(sessions.find((item) => item.id === activeId));
    renderHistory();
    showNotice(`대화를 저장하지 못했어요. ${messageFrom(error)}`);
    $('sendBtn').disabled = false;
  }
}

async function loadStudentConversations() {
  const query = `/rest/v1/conversations?select=id,student_id,title,messages,created_at,updated_at,expires_at&student_id=eq.${encodeURIComponent(student.id)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&order=updated_at.desc`;
  sessions = await api(query) || [];
  renderHistory();
}
function renderStudentLessonSetting() {
  const banner = $('studentLessonTopic');
  const topic = lessonSetting.topic.trim();
  if (!topic) { banner.classList.add('hidden'); return; }
  $('studentLessonTopicText').textContent = topic + (lessonSetting.goal ? ` · 목표: ${lessonSetting.goal}` : '');
  banner.classList.remove('hidden');
}
async function loadStudentLessonSetting() {
  lessonSetting = { topic: '', goal: '' };
  try {
    const rows = await api(`/rest/v1/class_settings?select=topic,goal&teacher_id=eq.${encodeURIComponent(student.teacher_id)}&limit=1`);
    if (rows?.[0]) lessonSetting = { topic: rows[0].topic || '', goal: rows[0].goal || '' };
  } catch (error) {
    console.warn('수업 주제를 불러오지 못했습니다.', error);
  }
  renderStudentLessonSetting();
}

async function enterStudentCode(rawCode) {
  const code = rawCode.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, '');
  if (code.length < 10) throw new Error('접속 코드를 다시 확인해 주세요.');
  await ensureStudentAuth();
  const result = await api('/rest/v1/rpc/redeem_student_code', { method: 'POST', body: { p_code_hash: await hashCode(code) } });
  const profile = Array.isArray(result) ? result[0] : result;
  if (!profile?.student_id) throw new Error('접속 코드를 확인할 수 없습니다.');
  student = { id: profile.student_id, nickname: profile.nickname, teacher_id: profile.teacher_id };
  await Promise.all([loadStudentConversations(), loadStudentLessonSetting()]);
  activeId = null;
  chat.innerHTML = '';
  welcome.classList.remove('hidden');
  renderWritingProgress(null);
  $('identitySwitchLabel').textContent = student.nickname;
  $('identitySwitch').setAttribute('aria-label', `현재 학생 ${student.nickname}. 접속 코드 변경`);
  $('profileAvatar').textContent = [...student.nickname][0] || '학';
  $('profileName').textContent = student.nickname;
  $('profileHint').textContent = '접속 코드로 연결됨';
  $('identityOverlay').classList.add('hidden');
}

async function restoreStudent() {
  setRole('student');
  if (!authSession) return false;
  try {
    const result = await api('/rest/v1/rpc/current_student_profile', { method: 'POST', body: {} });
    const profile = Array.isArray(result) ? result[0] : result;
    if (!profile?.student_id) return false;
    student = { id: profile.student_id, nickname: profile.nickname, teacher_id: profile.teacher_id };
    await Promise.all([loadStudentConversations(), loadStudentLessonSetting()]);
    renderWritingProgress(null);
    $('identitySwitchLabel').textContent = student.nickname;
    $('profileAvatar').textContent = [...student.nickname][0] || '학';
    $('profileName').textContent = student.nickname;
    $('profileHint').textContent = '접속 코드로 연결됨';
    $('identityOverlay').classList.add('hidden');
    return true;
  } catch (error) {
    console.warn('학생 접속 복원에 실패했습니다.', error);
    return false;
  }
}

async function teacherProfile() {
  setRole('teacher');
  if (!authSession || !authUserId()) return null;
  const rows = await api(`/rest/v1/teacher_profiles?select=user_id,display_name&user_id=eq.${encodeURIComponent(authUserId())}`);
  return rows?.[0] || null;
}
function showTeacherLogin() { $('teacherLoginError').textContent = ''; $('teacherLoginOverlay').classList.remove('hidden'); }
async function loginTeacher(email, password) {
  const session = await authRequest('token?grant_type=password', { email: email.trim(), password });
  activeRole = 'teacher';
  authSession = session;
  saveAuth('teacher', session);
  const profile = await teacherProfile();
  if (!profile) { removeAuth('teacher'); authSession = null; throw new Error('교사 권한이 등록되지 않았습니다. 관리자에게 계정 등록을 요청해 주세요.'); }
  teacher = { ...profile, user_id: profile.user_id };
  $('teacherLoginOverlay').classList.add('hidden');
  await openTeacherDashboard();
}
async function openTeacherDashboard() {
  activeRole = 'teacher';
  authSession = readAuth('teacher');
  const profile = await teacherProfile();
  if (!profile) throw new Error('교사 로그인 후 사용할 수 있는 화면입니다.');
  teacher = { ...profile, user_id: profile.user_id };
  teacherMode = true;
  $('identityOverlay').classList.add('hidden');
  $('teacherLoginOverlay').classList.add('hidden');
  $('teacherSignOut').textContent = `${teacher.display_name || '교사'} · 로그아웃`;
  $('studentView').classList.add('hidden');
  $('dashboardView').classList.remove('hidden');
  $('clearBtn').classList.add('hidden');
  $('identitySwitch').classList.add('hidden');
  $('saveIndicator').classList.add('hidden');
  $('modeToggle').querySelector('span').textContent = '학생 화면';
  $('modeToggle').setAttribute('aria-label', '학생 화면으로 돌아가기');
  $('topTitle').innerHTML = '<strong>교사 대시보드</strong> <span aria-hidden="true">/</span> 학생의 성장 기록';
  await loadTeacherData();
}
function closeTeacherDashboard() {
  teacherMode = false;
  setRole('student');
  $('studentView').classList.remove('hidden');
  $('dashboardView').classList.add('hidden');
  $('clearBtn').classList.toggle('hidden', !student);
  $('identitySwitch').classList.toggle('hidden', !student);
  $('saveIndicator').classList.toggle('hidden', !student);
  $('modeToggle').querySelector('span').textContent = '교사 로그인';
  $('modeToggle').setAttribute('aria-label', '교사 로그인');
  $('topTitle').innerHTML = '<strong>영어 글쓰기</strong> <span aria-hidden="true">/</span> 생각을 문장으로';
  $('newAccessCode').textContent = '';
  $('codeResult').classList.add('hidden');
  if (!student) $('identityOverlay').classList.remove('hidden');
}

async function loadTeacherData() {
  const [studentRows, conversations, accessCodes] = await Promise.all([
    api(`/rest/v1/student_profiles?select=id,nickname,created_at&teacher_id=eq.${encodeURIComponent(teacher.user_id)}&order=created_at.desc`),
    api(`/rest/v1/conversations?select=id,student_id,title,messages,created_at,updated_at,expires_at&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&order=updated_at.desc`),
    api('/rest/v1/student_access_codes?select=id,student_id,code_value,created_at,revoked_at&revoked_at=is.null&order=created_at.desc')
  ]);
  students = studentRows || [];
  const latestCodes = new Map();
  (accessCodes || []).forEach((record) => { if (!latestCodes.has(record.student_id)) latestCodes.set(record.student_id, record); });
  students = students.map((item) => ({ ...item, activeCode: latestCodes.get(item.id) || null }));
  sessions = conversations || [];
  renderTeacherStudents();
  await loadTeacherLessonSetting();
  renderDashboard();
}
async function loadTeacherLessonSetting() {
  const status = $('lessonSettingStatus');
  status.classList.remove('error');
  try {
    const rows = await api(`/rest/v1/class_settings?select=topic,goal&teacher_id=eq.${encodeURIComponent(teacher.user_id)}&limit=1`);
    lessonSetting = { topic: rows?.[0]?.topic || '', goal: rows?.[0]?.goal || '' };
    $('lessonTopicInput').value = lessonSetting.topic;
    $('lessonGoalInput').value = lessonSetting.goal;
    status.textContent = lessonSetting.topic ? '저장된 수업 주제가 학생 화면에 표시됩니다.' : '아직 주제를 정하지 않았어요.';
  } catch (error) {
    status.textContent = messageFrom(error);
    status.classList.add('error');
  }
}
async function saveTeacherLessonSetting() {
  const topic = $('lessonTopicInput').value.trim();
  const goal = $('lessonGoalInput').value.trim();
  if (!topic) throw new Error('학생에게 보여줄 수업 주제를 입력해 주세요.');
  await api('/rest/v1/class_settings?on_conflict=teacher_id', {
    method: 'POST',
    body: { teacher_id: teacher.user_id, topic, goal, updated_at: new Date().toISOString() },
    prefer: 'resolution=merge-duplicates,return=representation'
  });
  lessonSetting = { topic, goal };
  $('lessonSettingStatus').classList.remove('error');
  $('lessonSettingStatus').textContent = '수업 주제를 저장했어요. 학생 화면에 바로 반영됩니다.';
  showNotice('이번 수업 주제를 저장했습니다.', 'success');
}
function topicFor(session) {
  const text = (session.messages || []).filter((m) => m.role === 'user').map((m) => m.text).join(' ').toLowerCase();
  if (/문단|paragraph|구성|시작|글쓰기/.test(text)) return '문단 구성';
  if (/단어|어휘|뜻|영어로 뭐/.test(text)) return '단어 찾기';
  if (/구동사|숙어|관용|자연스럽|표현/.test(text)) return '표현 다듬기';
  if (/문법|순서|어순|주어|동사|문장/.test(text)) return '문장 구성';
  return '글쓰기 질문';
}
function formatDate(value) {
  const date = new Date(value || Date.now());
  return Number.isNaN(date.getTime()) ? '날짜 정보 없음' : new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
}
function renderTeacherStudents() {
  const list = $('studentList');
  if (!students.length) { list.innerHTML = '<div class="empty-records">아직 등록된 학생이 없습니다.<br>닉네임으로 학생을 등록하고 접속 코드를 발급하세요.</div>'; return; }
  list.innerHTML = '';
  students.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'student-list-row';
    const name = document.createElement('span'); name.className = 'student-list-name'; name.textContent = item.nickname;
    const meta = document.createElement('span'); meta.className = 'student-list-meta'; meta.textContent = `등록 ${formatDate(item.created_at)}`;
    if (item.activeCode?.code_value) {
      const code = document.createElement('code'); code.className = 'student-access-code'; code.textContent = item.activeCode.code_value; code.title = '학생 접속 코드';
      const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'small-secondary'; copy.textContent = '코드 복사';
      copy.addEventListener('click', async () => { try { await copyText(item.activeCode.code_value, code); showNotice('접속 코드를 복사했습니다.', 'success'); } catch { showNotice('코드가 선택됐어요. 복사 단축키를 눌러 복사해 주세요.'); } });
      row.append(name, meta, code, copy);
    } else {
      const missing = document.createElement('span'); missing.className = 'student-code-missing'; missing.textContent = '기존 코드 · 저장 안 됨';
      const create = document.createElement('button'); create.type = 'button'; create.className = 'small-secondary'; create.textContent = '새 코드 발급';
      create.addEventListener('click', async () => { create.disabled = true; try { await issueAccessCode(item, true); await loadTeacherData(); } catch (error) { showNotice(messageFrom(error)); } finally { create.disabled = false; } });
      row.append(name, meta, missing, create);
    }
    if (item.activeCode?.code_value) {
      const reissue = document.createElement('button'); reissue.type = 'button'; reissue.className = 'small-secondary'; reissue.textContent = '코드 재발급';
      reissue.addEventListener('click', async () => {
        if (!window.confirm(`${item.nickname} 학생의 기존 접속 코드를 폐기하고 새 코드를 발급할까요?`)) return;
        reissue.disabled = true;
        try { await issueAccessCode(item, true); await loadTeacherData(); }
        catch (error) { showNotice(messageFrom(error)); }
        finally { reissue.disabled = false; }
      });
      row.append(reissue);
    }
    list.appendChild(row);
  });
}
function renderGrowthSummary() {
  const list = $('growthSummaryList');
  if (!students.length) {
    list.innerHTML = '<div class="empty-records">학생을 등록하면 대화와 글쓰기 저장 기록을 바탕으로 성장 흐름이 보여요.</div>';
    return;
  }
  list.innerHTML = '';
  students.forEach((studentProfile) => {
    const studentSessions = sessions.filter((session) => session.student_id === studentProfile.id);
    const messages = studentSessions.flatMap((session) => session.messages || []);
    const questions = messages.filter((message) => message.role === 'user').length;
    const drafts = messages.filter((message) => message.role === 'artifact' && message.artifact_type === 'draft').length;
    const revisions = messages.filter((message) => message.role === 'artifact' && message.artifact_type === 'revision').length;
    const areas = {};
    studentSessions.forEach((session) => {
      const count = (session.messages || []).filter((message) => message.role === 'user').length;
      if (count) areas[topicFor(session)] = (areas[topicFor(session)] || 0) + count;
    });
    const focus = Object.entries(areas).sort((a, b) => b[1] - a[1])[0]?.[0] || '아직 없음';
    const stage = revisions > 0 ? '수정본 기록' : drafts > 0 ? '수정 연습 중' : questions > 0 ? '질문 연습 중' : '시작 전';
    const lastActivity = studentSessions.map((session) => session.updated_at).filter(Boolean).sort().at(-1);
    const row = document.createElement('div');
    row.className = 'growth-student-row';
    const name = document.createElement('div'); name.className = 'growth-student-name'; name.textContent = studentProfile.nickname;
    const progress = document.createElement('div'); progress.className = 'growth-progress'; progress.dataset.stage = stage;
    const dot = document.createElement('i'); const stageLabel = document.createElement('span'); stageLabel.textContent = stage; progress.append(dot, stageLabel);
    const counts = document.createElement('div'); counts.className = 'growth-counts'; counts.textContent = `${questions}개 질문 · 자주 도움받은 영역: ${focus} · 초안 ${drafts} / 수정본 ${revisions}`;
    const activity = document.createElement('div'); activity.className = 'growth-activity'; activity.textContent = lastActivity ? formatDate(lastActivity) : '아직 활동 없음';
    row.append(name, progress, counts, activity);
    list.appendChild(row);
  });
}
function renderDashboard() {
  const questionCount = sessions.reduce((sum, session) => sum + (session.messages || []).filter((m) => m.role === 'user').length, 0);
  $('statStudents').textContent = students.length;
  $('statSessions').textContent = sessions.length;
  $('statQuestions').textContent = questionCount;
  const counts = {};
  sessions.forEach((session) => { const topic = topicFor(session); counts[topic] = (counts[topic] || 0) + (session.messages || []).filter((m) => m.role === 'user').length; });
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  $('statTopic').textContent = top?.[0] || '—';
  $('statTopicHint').textContent = top ? `${top[1]}개 질문에서 나타났어요` : '대화가 쌓이면 표시됩니다';
  renderGrowthSummary();
  const search = $('recordSearch').value.trim().toLowerCase();
  const studentNames = new Map(students.map((item) => [item.id, item.nickname]));
  const filtered = sessions.filter((session) => `${studentNames.get(session.student_id) || ''} ${session.title} ${(session.messages || []).map((m) => m.text).join(' ')}`.toLowerCase().includes(search));
  const list = $('recordList');
  if (!filtered.length) {
    list.innerHTML = sessions.length ? '<div class="empty-records">검색 결과가 없어요.<br>학생 닉네임이나 질문 내용을 확인해 보세요.</div>' : '<div class="empty-records">아직 대화가 없습니다.<br>학생이 접속 코드를 입력하면 대화를 시작할 수 있어요.</div>';
    $('detailTitle').textContent = '대화 상세'; $('detailMeta').textContent = '왼쪽에서 기록을 선택해 주세요';
    $('detailBody').innerHTML = '<div class="detail-empty">대화 기록을 선택하면<br>질문과 피드백 흐름이 여기에 보여요.</div>';
    $('deleteConversation').classList.add('hidden'); dashboardSelectedId = null; return;
  }
  if (!filtered.some((session) => session.id === dashboardSelectedId)) dashboardSelectedId = filtered[0].id;
  list.innerHTML = '';
  filtered.forEach((session) => {
    const row = document.createElement('button'); row.type = 'button';
    row.className = `record-row${session.id === dashboardSelectedId ? ' selected' : ''}`;
    row.innerHTML = '<span class="record-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none"><path d="M8 10h8M8 14h5M5 20l1.5-3H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-5l-3 3H5Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="record-copy"><span class="record-title"></span><span class="record-meta"><span class="record-student"></span><span>·</span><span class="record-date"></span><span>·</span><span class="record-count"></span></span></span><span class="topic-pill"></span>';
    row.querySelector('.record-title').textContent = session.title;
    row.querySelector('.record-student').textContent = studentNames.get(session.student_id) || '학생';
    row.querySelector('.record-date').textContent = formatDate(session.updated_at);
    row.querySelector('.record-count').textContent = `${(session.messages || []).filter((m) => m.role === 'user').length}개 질문`;
    row.querySelector('.topic-pill').textContent = topicFor(session);
    row.addEventListener('click', () => { dashboardSelectedId = session.id; renderDashboard(); });
    list.appendChild(row);
  });
  const selected = filtered.find((session) => session.id === dashboardSelectedId);
  $('detailTitle').textContent = selected.title;
  $('detailMeta').textContent = `학생 ${studentNames.get(selected.student_id) || '학생'} · ${formatDate(selected.updated_at)} · ${topicFor(selected)}`;
  $('deleteConversation').classList.remove('hidden');
  const body = $('detailBody'); body.innerHTML = '<div class="detail-label">대화 흐름 · 30일 보관</div><div class="transcript"></div>';
  const transcript = body.querySelector('.transcript');
  (selected.messages || []).forEach((message) => {
    const line = document.createElement('div'); line.className = `transcript-line${message.role === 'user' ? ' student-line' : ''}`;
    const who = document.createElement('span'); who.className = 'transcript-who';
    who.textContent = message.role === 'user' ? `${studentNames.get(selected.student_id) || '학생'}의 질문` : message.role === 'artifact' ? (message.artifact_type === 'revision' ? '학생 수정본' : '학생 초안') : '글쓰기 안내';
    const text = document.createElement('span'); text.textContent = message.role === 'artifact' ? String(message.text || '') : String(message.text || '').replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    line.append(who, text); transcript.appendChild(line);
  });
}

function createAccessCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random = new Uint8Array(12); crypto.getRandomValues(random);
  const raw = [...random].map((byte) => alphabet[byte % alphabet.length]).join('');
  return raw.match(/.{1,4}/g).join('-');
}
async function addStudent(nickname) {
  const clean = nickname.trim().replace(/\s+/g, ' ');
  if ([...clean].length < 2) throw new Error('닉네임은 두 글자 이상으로 입력해 주세요.');
  const rows = await api('/rest/v1/student_profiles', { method: 'POST', body: { teacher_id: teacher.user_id, nickname: clean }, prefer: 'return=representation' });
  const profile = rows?.[0];
  if (!profile?.id) throw new Error('학생을 등록하지 못했습니다.');
  try { await issueAccessCode(profile, false); }
  catch (error) {
    await api(`/rest/v1/student_profiles?id=eq.${encodeURIComponent(profile.id)}`, { method: 'DELETE' }).catch(() => {});
    throw error;
  }
  $('newStudentNickname').value = '';
  await loadTeacherData();
}
async function issueAccessCode(profile, revokeExisting = false) {
  const code = createAccessCode();
  if (revokeExisting) {
    await api(`/rest/v1/student_access_codes?student_id=eq.${encodeURIComponent(profile.id)}&revoked_at=is.null`, { method: 'PATCH', body: { revoked_at: new Date().toISOString() }, prefer: 'return=minimal' });
  }
  await api('/rest/v1/student_access_codes', { method: 'POST', body: { student_id: profile.id, code_hash: await hashCode(code.replaceAll('-', '')), code_value: code }, prefer: 'return=minimal' });
  $('newAccessCode').textContent = code;
  $('codeResultTitle').textContent = `${profile.nickname} 학생의 접속 코드`;
  $('codeResultHint').textContent = '코드는 학생 목록에 계속 표시됩니다. 안전한 방법으로 전달해 주세요.';
  $('codeResult').classList.remove('hidden');
  if (revokeExisting) $('codeResultHint').textContent = '이전 코드는 폐기되었습니다. 새 코드는 학생 목록에 계속 표시됩니다.';
}

async function copyText(value, selectionTarget = null) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return;
    }
  } catch { /* 미리보기 iframe은 클립보드 권한이 없어 대체 방식을 사용합니다. */ }
  const helper = document.createElement('textarea');
  helper.value = value;
  helper.setAttribute('readonly', '');
  helper.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
  document.body.appendChild(helper);
  helper.focus(); helper.select(); helper.setSelectionRange(0, helper.value.length);
  const copied = document.execCommand('copy');
  helper.remove();
  if (!copied) {
    const codeElement = selectionTarget || $('newAccessCode');
    if (codeElement?.textContent === value) {
      const range = document.createRange(); range.selectNodeContents(codeElement);
      const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    }
    throw new Error('copy-fallback-failed');
  }
}

function openDeleteDialog() {
  const selected = sessions.find((session) => session.id === dashboardSelectedId);
  if (!selected) {
    setDeleteStatus('먼저 왼쪽 목록에서 삭제할 대화를 선택해 주세요.', 'error');
    return;
  }
  $('deleteDialogTitle').textContent = `“${selected.title}” 대화를 삭제할까요?`;
  $('deleteDialogStatus').classList.add('hidden');
  $('deleteDialogStatus').textContent = '';
  $('deleteDialog').classList.remove('hidden');
  $('cancelDeleteConversation').focus();
}
function closeDeleteDialog() {
  $('deleteDialog').classList.add('hidden');
}
function setDeleteStatus(message, kind = 'info') {
  const status = $('deleteStatus');
  status.textContent = message;
  status.dataset.kind = kind;
  status.classList.remove('hidden');
}
async function deleteSelectedConversation() {
  const selected = sessions.find((session) => session.id === dashboardSelectedId);
  if (!selected) return;
  const button = $('confirmDeleteConversation');
  button.disabled = true;
  button.textContent = '삭제 중…';
  $('deleteDialogStatus').textContent = '삭제 요청을 서버에 보내고 있습니다.';
  $('deleteDialogStatus').dataset.kind = 'info';
  $('deleteDialogStatus').classList.remove('hidden');
  setDeleteStatus('삭제 요청을 서버에 보내고 있습니다.', 'info');
  try {
    const deleted = await api('/rest/v1/rpc/delete_teacher_conversation', {
      method: 'POST',
      body: { target_conversation: selected.id }
    });
    if (deleted !== true) throw new Error('삭제되지 않았습니다. 담당 교사 권한 또는 SQL 설정을 확인해 주세요.');
    closeDeleteDialog();
    dashboardSelectedId = null;
    await loadTeacherData();
    setDeleteStatus('대화가 삭제되었습니다.', 'success');
  } catch (error) {
    const reason = messageFrom(error);
    $('deleteDialogStatus').textContent = reason;
    $('deleteDialogStatus').dataset.kind = 'error';
    $('deleteDialogStatus').classList.remove('hidden');
    setDeleteStatus(reason, 'error');
  } finally {
    button.disabled = false;
    button.textContent = '영구 삭제';
  }
}

function bindEvents() {
  $('identityForm').addEventListener('submit', async (event) => {
    event.preventDefault(); $('identityError').textContent = '';
    const button = $('identitySubmit'); button.disabled = true; button.textContent = '접속 중…';
    try { await enterStudentCode($('identityValue').value); }
    catch (error) { $('identityError').textContent = messageFrom(error); }
    finally { button.disabled = false; button.textContent = '학생 화면으로 들어가기'; }
  });
  $('identityValue').addEventListener('input', (event) => { event.target.value = event.target.value.toUpperCase(); });
  $('identitySwitch').addEventListener('click', () => { $('identityValue').value = ''; $('identityError').textContent = ''; $('identityCancel').classList.toggle('hidden', !student); $('identityOverlay').classList.remove('hidden'); $('identityValue').focus(); });
  $('identityCancel').addEventListener('click', () => $('identityOverlay').classList.add('hidden'));
  $('teacherLoginFromStudent').addEventListener('click', showTeacherLogin);
  $('teacherLoginCancel').addEventListener('click', () => $('teacherLoginOverlay').classList.add('hidden'));
  $('teacherLoginForm').addEventListener('submit', async (event) => {
    event.preventDefault(); $('teacherLoginError').textContent = '';
    const button = $('teacherLoginSubmit'); button.disabled = true; button.textContent = '확인 중…';
    try { await loginTeacher($('teacherEmail').value, $('teacherPassword').value); }
    catch (error) { $('teacherLoginError').textContent = messageFrom(error); }
    finally { button.disabled = false; button.textContent = '로그인'; }
  });
  $('modeToggle').addEventListener('click', async () => {
    if (teacherMode) { closeTeacherDashboard(); return; }
    try { await openTeacherDashboard(); }
    catch { showTeacherLogin(); }
  });
  $('teacherSignOut').addEventListener('click', () => { removeAuth('teacher'); teacher = null; closeTeacherDashboard(); });
  $('chatForm').addEventListener('submit', (event) => { event.preventDefault(); submitMessage(input.value); });
  $('saveDraft').addEventListener('click', () => saveWritingArtifact('draft'));
  $('saveRevision').addEventListener('click', () => saveWritingArtifact('revision'));
  $('exportWriting').addEventListener('click', exportStudentWriting);
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 140)}px`; renderWritingProgress(); });
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); $('chatForm').requestSubmit(); } });
  document.querySelectorAll('.prompt-chip').forEach((button) => button.addEventListener('click', () => submitMessage(button.dataset.prompt)));
  $('newChat').addEventListener('click', newSession);
  $('clearBtn').addEventListener('click', async () => {
    if (!activeId || !window.confirm('현재 대화 기록을 삭제할까요?')) return;
    try {
      await api(`/rest/v1/conversations?id=eq.${encodeURIComponent(activeId)}`, { method: 'DELETE', prefer: 'return=minimal' });
      sessions = sessions.filter((session) => session.id !== activeId); newSession(); showNotice('대화 기록을 삭제했습니다.', 'success');
    } catch (error) { showNotice(messageFrom(error)); }
  });
  $('recordSearch').addEventListener('input', renderDashboard);
  $('addStudentForm').addEventListener('submit', async (event) => {
    event.preventDefault(); $('createStudentButton').disabled = true;
    try { await addStudent($('newStudentNickname').value); }
    catch (error) { showNotice(messageFrom(error)); }
    finally { $('createStudentButton').disabled = false; }
  });
  $('lessonSettingForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('saveLessonSetting'); button.disabled = true; button.textContent = '저장 중…';
    $('lessonSettingStatus').classList.remove('error');
    try { await saveTeacherLessonSetting(); }
    catch (error) { $('lessonSettingStatus').textContent = messageFrom(error); $('lessonSettingStatus').classList.add('error'); }
    finally { button.disabled = false; button.textContent = '수업 주제 저장'; }
  });
  $('copyAccessCode').addEventListener('click', async () => {
    try { await copyText($('newAccessCode').textContent); showNotice('접속 코드를 복사했습니다.', 'success'); }
    catch { showNotice('코드가 선택됐어요. 복사 단축키를 눌러 복사해 주세요.'); }
  });
  $('closeCodeResult').addEventListener('click', () => $('codeResult').classList.add('hidden'));
  $('deleteConversation').addEventListener('click', openDeleteDialog);
  $('cancelDeleteConversation').addEventListener('click', closeDeleteDialog);
  $('deleteDialog').addEventListener('click', (event) => { if (event.target === $('deleteDialog')) closeDeleteDialog(); });
  $('confirmDeleteConversation').addEventListener('click', deleteSelectedConversation);
}

async function init() {
  bindEvents();
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    $('identityError').textContent = 'Supabase 연결 설정을 확인해 주세요.';
    $('identityOverlay').classList.remove('hidden');
    return;
  }
  const restored = await restoreStudent();
  if (!restored) {
    $('identityOverlay').classList.remove('hidden');
    $('identityCancel').classList.add('hidden');
  }
}

init().catch((error) => {
  console.error(error);
  $('identityError').textContent = messageFrom(error);
  $('identityOverlay').classList.remove('hidden');
});
