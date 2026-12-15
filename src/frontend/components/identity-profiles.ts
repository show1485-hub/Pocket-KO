import type { IdentityProfile } from '../../domain/identity-profiles.js'
import { button, el } from '../shared.js'

export function identityProfileControls(profiles: IdentityProfile[], kind: IdentityProfile['kind'], contactId: string | undefined, send: (type: string, payload?: Record<string, unknown>) => unknown, readProfile?: () => Record<string, unknown>): HTMLElement {
  const panel = el('section', 'lp-card lp-settings-section lp-identity-library')
  panel.dataset.profileKind = kind
  panel.append(el('strong', '', '재사용 전화 프로필'), el('p', 'lp-copy', 'Save stable identity and texting style for other chats. Scene state and phone history stay here.'))
  const options = profiles.filter(entry => entry.kind === kind)
  const select = el('select', 'lp-select'); select.setAttribute('aria-label', `Saved ${kind} profile`)
  select.append(new Option(options.length ? '저장된 프로필 선택' : '아직 저장된 프로필이 없어요', ''))
  for (const entry of options) select.append(new Option(entry.name, entry.id))
  const use = button('프로필 사용', 'lp-button lp-button-quiet'); use.disabled = true
  select.addEventListener('change', () => { use.disabled = !select.value })
  use.addEventListener('click', () => send('lumiphone:identity_profile_apply', { profileId: select.value, kind, contactId }))
  const save = button('현재 프로필 저장', 'lp-button')
  save.dataset.identitySave = 'true'
  save.addEventListener('click', () => {
    const requestId = send('lumiphone:identity_profile_save', { kind, contactId, profile: readProfile?.() })
    panel.dataset.identityRequest = String(requestId || '')
    save.textContent = 'Saving…'; save.disabled = true
  })
  const actions = el('div', 'lp-row'); actions.append(save, use); panel.append(select, actions)
  return panel
}

export function refreshIdentityProfileControls(root: HTMLElement, profiles: IdentityProfile[], failed = false): void {
  for (const panel of root.querySelectorAll<HTMLElement>('.lp-identity-library')) {
    const select = panel.querySelector('select')!
    const selected = select.value
    const entries = profiles.filter(entry => entry.kind === panel.dataset.profileKind)
    select.replaceChildren(new Option(entries.length ? '저장된 프로필 선택' : '아직 저장된 프로필이 없어요', ''))
    for (const entry of entries) select.append(new Option(entry.name, entry.id))
    select.value = selected
    const save = panel.querySelector<HTMLButtonElement>('[data-identity-save]')!
    if (save.disabled) { save.disabled = false; save.textContent = failed ? '프로필 저장 재시도' : '저장됨 · 다시 저장' }
    delete panel.dataset.identityRequest
  }
}
