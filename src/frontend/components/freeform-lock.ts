import {personaPicker} from './persona-picker.js'
import { button, el } from '../shared.js'
import type { FreeformDirectory, FreeformSession } from '../../domain/freeform.js'

export interface FreeformLockDraft { personaId: string; sessionId: string; name: string; personaSearch?:string }

/** A session chooser, not authentication. It never switches the host Persona. */
export function renderFreeformLock(directory: FreeformDirectory | null, draft: FreeformLockDraft, busy: boolean, error: string, actions: {
  login(session: FreeformSession): void
  create(personaId: string, name: string): void
  refresh(): void
}): HTMLElement {
  const root = el('section', 'pocket-freeform-lock')
  root.setAttribute('aria-label', 'Freeform 잠금 화면')
  const mark = el('span', 'pocket-lock-mark'); mark.setAttribute('aria-hidden', 'true')
  mark.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>'
  const heading = el('h2', '', '편하게 즐기세요.'); heading.tabIndex = -1
  root.append(mark, el('p', 'pocket-portal-eyebrow', 'FREEFORM'), heading, el('p', 'pocket-portal-intro', '당신의 페르소나. 당신만의 작은 세계. 롤플레이 채팅이 필요 없어요.'))
  if (!directory) {
    root.append(el('p', '', error || '페르소나와 세션 불러오는 중…'))
    if (error) { const retry = button('다시 시도', 'pocket-portal-action'); retry.onclick = actions.refresh; root.append(retry) }
    return root
  }
  const picker=personaPicker(directory.personas,draft.personaId,draft.personaSearch || '',id=>{draft.personaId=id;draft.sessionId='';update()},query=>{draft.personaSearch=query})
  const persona=picker.select;persona.dataset.freeformField='persona'
  const sessions = el('select'); sessions.setAttribute('aria-label', '세션에 로그인')
  sessions.dataset.freeformField = 'session'
  const name = el('input'); name.type = 'text'; name.maxLength = 80; name.placeholder = 'A name for this little world'; name.value = draft.name
  name.dataset.freeformField = 'name'
  const label = (text: string, input: HTMLElement) => { const field = el('label', 'pocket-lock-field', text); field.append(input); return field }
  const login = button('세션에 로그인', 'pocket-portal-action pocket-portal-primary')
  login.dataset.freeformField = 'login'
  const create = button('세션 생성', 'pocket-portal-action')
  create.dataset.freeformField = 'create'
  const avatar = el('div', 'pocket-lock-avatar'); avatar.setAttribute('aria-hidden', 'true')
  const update = () => {
    const selected = directory.personas.find(entry => entry.id === draft.personaId)
    avatar.replaceChildren(document.createTextNode(selected?.name.slice(0, 1).toUpperCase() || 'P'))
    if (selected?.avatarUrl) { const image = el('img'); image.src = selected.avatarUrl; image.alt = ''; image.onerror = () => image.remove(); avatar.append(image) }
    sessions.replaceChildren(new Option('세션 선택', ''))
    for (const session of directory.sessions.filter(entry => entry.personaId === draft.personaId)) sessions.append(new Option(session.name, session.id))
    sessions.value = draft.sessionId
    if (!sessions.value) draft.sessionId = ''
    persona.value = draft.personaId
    persona.disabled = sessions.disabled = name.disabled = busy
    login.disabled = busy || !draft.sessionId
    create.disabled = busy || !selected || !draft.name.trim()
  }
  sessions.onchange = () => { draft.sessionId = sessions.value; login.disabled = busy || !sessions.value }
  name.oninput = () => { draft.name = name.value; create.disabled = busy || !draft.personaId || !draft.name.trim() }
  login.onclick = () => { const session = directory.sessions.find(entry => entry.id === draft.sessionId); if (session) actions.login(session) }
  create.onclick = () => actions.create(draft.personaId, draft.name)
  root.append(avatar, picker.root, label('세션에 로그인', sessions), login, el('p', 'pocket-lock-divider', 'OR START SOMETHING NEW'), label('세션 이름', name), create)
  const status = el('p', 'pocket-lock-status', busy ? 'Pocket 여는 중…' : error)
  status.setAttribute('role', error ? 'alert' : 'status'); root.append(status)
  if (!directory.personas.length) root.append(el('p', 'pocket-portal-intro', 'Lumiverse에서 페르소나를 추가하고 페르소나 접근을 켠 뒤 새로고침하세요.'))
  const refresh = button('페르소나 & 세션 새로고침', 'pocket-portal-text-action'); refresh.disabled = busy; refresh.onclick = actions.refresh; root.append(refresh)
  refresh.dataset.freeformField = 'refresh'
  update()
  return root
}
