import type { PhoneCapabilities, PhoneState, PocketContact, PocketContactDraft, PocketContactSourceOption, PocketNpcBankEntry, PocketOperationProgress, PocketRoute, PocketContactGroup } from '../../types.js'
import { renderContactGroups } from './contact-groups.js'
import { renderContactDirectory, renderContactImport, type ContactBrowserSession } from './contacts-browser.js'
import type { IdentityProfile } from '../../domain/identity-profiles.js'
import { identityProfileControls } from '../components/identity-profiles.js'
import { contactAccent, contactAvatar } from '../../domain/contacts.js'
import { button, el, formatDate } from '../shared.js'
import type { PageAction } from '../shared.js'
import { actionGroup, controlRow, disclosure, fieldBlock, identityBlock, sectionBlock } from '../components/ui.js'

type Page = { page: HTMLDivElement; content: HTMLDivElement }
export type ContactView = NonNullable<Extract<PocketRoute, { app: 'contacts' }>['view']>

export interface ContactsViewHost {
  browser?: ContactBrowserSession
  identityProfiles?: IdentityProfile[]
  state: PhoneState
  selectedContactId: string
  selectedView: ContactView
  selectedGroupId: string
  bankGroups: PocketContactGroup[]
  collectionDraft: Record<string, unknown> | undefined
  collectionSaving: boolean
  updateCollectionDraft(draft: Record<string, unknown>): void
  saveCollection(type: string, payload: Record<string, unknown>): void
  selectGroup(id: string, view: ContactView): void
  startGroup(name: string, memberIds: string[]): void
  generationBrief: string
  updateGenerationBrief(brief: string): void
  npcDraft: PocketContactDraft | null
  previousNpcDraft: PocketContactDraft | null
  sources: PocketContactSourceOption[]
  npcBank: PocketNpcBankEntry[]
  capabilities: PhoneCapabilities | null
  operations: Map<string, PocketOperationProgress>
  page(title: string, subtitle?: string, action?: PageAction): Page
  empty(title: string, copy: string): HTMLDivElement
  select(contactId: string, view?: ContactView, replace?: boolean): void
  restorePreviousNpcDraft(): void
  openDirect(contactId: string): void
  choosePhoto(contactId?: string): void
  uploadPhoto(contactId?: string): void
  generatePhoto(contactId: string): void
  generateDraftPhoto(): void
  useSourcePhoto(contactId: string): void
  importLorebook?(anchor: HTMLElement): void
  requestSources(): void
  send(type: string, payload?: Record<string, unknown>): void
  showError(message: string): void
}

function avatar(contact: PocketContact): HTMLDivElement {
  const node = el('div', 'lp-avatar', contact.name.slice(0, 1).toUpperCase())
  node.style.setProperty('--contact-accent', contactAccent(contact))
  if (contactAvatar(contact)) {
      const image = el('img'); image.src = contactAvatar(contact); image.alt = ''; image.style.objectPosition = `${contact.avatarFocus?.x ?? 50}% ${contact.avatarFocus?.y ?? 50}%`; node.replaceChildren(image)
  }
  return node
}

function draftPayload(draft: PocketContactDraft): Record<string, unknown> {
  return {
    name: draft.name, role: draft.role, identityBrief: draft.identityBrief, description: draft.identityBrief, phoneProfile: draft.phoneProfile,
    accent: draft.accent, colorMode: 'pocket', messagingStyle: draft.messagingStyle,
    avatarOverrideUrl: draft.avatarUrl || '', avatarSource: draft.avatarSource, avatarFocus: draft.avatarFocus,
    source: { kind: 'npc', origin: 'generated', description: draft.identityBrief },
    presence: { inScene: false, lastSceneAt: '' }, contextPolicy: { pinned: false }, generationPolicy: { relevant: true },
    messagingPolicy: { remoteEligible: true, ambientEnabled: false, allowAmbientInScene: false, lastInitiatedMessageAt: '', lastInitiatedRoleplayAt: '' },
  }
}

function contactEditor(host: ContactsViewHost, contact: PocketContact | null, draft: PocketContactDraft | null = null): HTMLDivElement {
  let saveContact = () => {}
  const { page, content } = host.page(contact ? '연락처 설정' : draft ? '초안 편집' : '새 연락처', contact?.source.kind || (draft ? '생성 미리보기 · 저장 안 됨' : 'Pocket NPC'), { label: '저장', callback: () => saveContact() })
  page.classList.add('lp-contact-create')
  const name = el('input', 'lp-input'); name.placeholder = '이름'; name.value = contact?.name || draft?.name || ''
  const role = el('input', 'lp-input'); role.placeholder = '역할'; role.value = contact?.role || draft?.role || ''
  const description = el('textarea', 'lp-textarea'); description.placeholder = '압축 프로필 — 안정적 정체성·역할·관계'; description.maxLength = 500; description.value = contact?.identityBrief || contact?.description || draft?.identityBrief || ''
  const phoneProfile = contact?.phoneProfile || draft?.phoneProfile || { personality: '', appearance: '', textingStyle: '' }
  const personality = el('textarea', 'lp-textarea'); personality.placeholder = '성격 — 대화를 형성하는 안정적 특성'; personality.maxLength = 600; personality.value = phoneProfile.personality
  const appearance = el('textarea', 'lp-textarea'); appearance.placeholder = '최소 외형 — 알아볼 디테일 몇 개만'; appearance.maxLength = 360; appearance.value = phoneProfile.appearance
  const textingStyle = el('textarea', 'lp-textarea'); textingStyle.placeholder = 'Texting quirks — casing, punctuation, slang/register, emoji/kaomoji habits, fragmentation…'; textingStyle.maxLength = 600; textingStyle.value = phoneProfile.textingStyle
  const sceneNote = el('textarea', 'lp-textarea'); sceneNote.placeholder = '현재 장면 메모 — 일시 상태·목적·여기 있는 이유'; sceneNote.maxLength = 600; sceneNote.value = contact?.sceneNote || ''
  const accent = el('input', 'lp-color-input'); accent.type = 'color'; accent.value = /^#[0-9a-f]{6}$/i.test(contact?.accent || draft?.accent || '') ? (contact?.accent || draft!.accent) : '#8b7dff'
  const colorRow = controlRow('연락처 색', accent)
  const colorMode = el('select', 'lp-select')
  for (const [value, label] of [['pocket', 'Pocket 색'], ['source', contact?.sourceAccent ? '소스 색 상속' : '소스 색 상속 (사용 불가)']] as const) {
    const option = el('option', '', label); option.value = value; option.selected = (contact?.colorMode || 'pocket') === value; option.disabled = value === 'source' && !contact?.sourceAccent; colorMode.appendChild(option)
  }
  const colorModeLabel = fieldBlock('색 소스', colorMode)
  const relationship = el('select', 'lp-select')
  for (const [value, label] of [['background', '배경/플롯 액터'], ['close', '이 캐릭터와 가까움']] as const) {
    const option = el('option', '', label); option.value = value; option.selected = (contact?.relationship || 'background') === value; relationship.appendChild(option)
  }
  const relationshipLabel = fieldBlock('관계 중요도', relationship)
  const inScene = el('input'); inScene.type = 'checkbox'; inScene.checked = contact?.presence.inScene || false
  const sceneRow = controlRow('현재 장면에 있음', inScene)
  const pinned = el('input'); pinned.type = 'checkbox'; pinned.checked = contact?.contextPolicy.pinned || false
  const pinRow = controlRow('압축 브리프를 모델 맥락에 고정', pinned)
  const relevant = el('input'); relevant.type = 'checkbox'; relevant.checked = contact?.generationPolicy.relevant ?? true
  const relevantRow = controlRow('Pocket 생성과 관련', relevant)
  const remote = el('input'); remote.type = 'checkbox'; remote.checked = contact?.messagingPolicy.remoteEligible ?? true
  const remoteRow = controlRow('원격 메시지 대상', remote)
  const ambientHere = el('input'); ambientHere.type = 'checkbox'; ambientHere.checked = contact?.messagingPolicy.allowAmbientInScene || false
  const ambientHereRow = controlRow('장면 중 앰비언트 문자 허용', ambientHere)
  const style = contact?.messagingStyle || draft?.messagingStyle || { talkativeness: 50, fragmentation: 35 }
  const talkativeness = el('input'); talkativeness.type = 'range'; talkativeness.min = '0'; talkativeness.max = '100'; talkativeness.value = String(style.talkativeness)
  const talkValue = el('span', 'lp-copy', `${talkativeness.value}%`); talkativeness.addEventListener('input', () => { talkValue.textContent = `${talkativeness.value}%` })
  const talkHead = el('span', 'lp-row-between'); talkHead.append(el('strong', '', '수다 정도'), talkValue)
  const talkEnds = el('span', 'lp-range-ends'); talkEnds.append(el('span', '', '조용함'), el('span', '', '수다스러움'))
  const talkRow = el('label', 'lp-style-control'); talkRow.append(talkHead, talkativeness, talkEnds)
  const fragmentation = el('input'); fragmentation.type = 'range'; fragmentation.min = '0'; fragmentation.max = '100'; fragmentation.value = String(style.fragmentation)
  const fragmentValue = el('span', 'lp-copy', `${fragmentation.value}%`); fragmentation.addEventListener('input', () => { fragmentValue.textContent = `${fragmentation.value}%` })
  const fragmentHead = el('span', 'lp-row-between'); fragmentHead.append(el('strong', '', '문자 스타일'), fragmentValue)
  const fragmentEnds = el('span', 'lp-range-ends'); fragmentEnds.append(el('span', '', '컴팩트'), el('span', '', '폭발적'))
  const fragmentRow = el('label', 'lp-style-control'); fragmentRow.append(fragmentHead, fragmentation, fragmentEnds)
  let photoCard: HTMLElement | null = null
  if (contact) {
    const { section, body } = sectionBlock(
      '연락처 사진',
      contact.sourceAvatarUrl ? 'Pocket 재정의를 고르지 않으면 연결된 소스 이미지를 사용해요.' : 'Pocket/Lumiverse 갤러리 이미지를 로컬 재정의로 고르세요.',
      'lp-card lp-contact-photo-editor',
    )
    const actions = actionGroup()
    const choosePhoto = button('갤러리에서 선택', 'lp-button lp-button-quiet')
    choosePhoto.addEventListener('click', () => host.choosePhoto(contact.id))
    actions.appendChild(choosePhoto)
    const uploadPhoto = button('아바타 업로드', 'lp-button lp-button-quiet'); uploadPhoto.disabled = !host.capabilities?.images
    uploadPhoto.addEventListener('click', () => host.uploadPhoto(contact.id)); actions.append(uploadPhoto)
    const generatePhoto = button('빠른 생성', 'lp-button')
    generatePhoto.addEventListener('click', () => host.generatePhoto(contact.id))
    actions.appendChild(generatePhoto)
    if (contact.sourceAvatarUrl && contact.avatarOverrideUrl) {
      const sourcePhoto = button('연결된 이미지 사용', 'lp-button lp-button-quiet')
      sourcePhoto.addEventListener('click', () => host.useSourcePhoto(contact.id))
      actions.appendChild(sourcePhoto)
    }
    body.append(avatar(contact), actions)
    photoCard = section
  }
  saveContact = () => {
    if (!name.value.trim()) { host.showError('A contact needs a name.'); return }
    host.send('lumiphone:save_contact', { contact: {
      id: contact?.id, name: name.value.trim(), role: role.value.trim(), identityBrief: description.value.trim(), description: description.value.trim(),
      phoneProfile: {
        personality: personality.value.trim(),
        appearance: appearance.value.trim(),
        textingStyle: textingStyle.value.trim(),
      }, sceneNote: sceneNote.value.trim(), accent: accent.value, colorMode: colorMode.value,
      relationship: relationship.value,
      presence: { inScene: inScene.checked, lastSceneAt: inScene.checked ? new Date().toISOString() : contact?.presence.lastSceneAt || '' },
      contextPolicy: { pinned: pinned.checked, profileMode: contact?.contextPolicy.profileMode || 'default' },
      generationPolicy: { relevant: relevant.checked },
      messagingPolicy: {
        remoteEligible: remote.checked, ambientEnabled: contact?.messagingPolicy.ambientEnabled ?? false, allowAmbientInScene: ambientHere.checked,
        lastInitiatedMessageAt: contact?.messagingPolicy.lastInitiatedMessageAt || '',
        lastInitiatedRoleplayAt: contact?.messagingPolicy.lastInitiatedRoleplayAt || '',
      },
      messagingStyle: { talkativeness: Number(talkativeness.value), fragmentation: Number(fragmentation.value) },
      ...(draft ? { avatarOverrideUrl: draft.avatarUrl || '', avatarSource: draft.avatarSource, avatarFocus: draft.avatarFocus } : {}),
      source: contact?.source || (draft ? { kind: 'npc', origin: 'generated', description: description.value.trim() } : { kind: 'npc', origin: 'manual', description: description.value.trim() }),
    } })
  }
  if (photoCard) content.appendChild(photoCard)
  content.append(
    fieldBlock('이름', name),
    fieldBlock('역할', role),
    fieldBlock('압축 프로필', description, '안정적 정체성·역할·관계 요약.'),
    fieldBlock('성격', personality, '대화를 형성하는 안정적 사회·기질 특성.'),
    fieldBlock('최소 외형', appearance, '문자에서 가끔 언급할 만한 알아볼 디테일만.'),
    fieldBlock('문자 습관', textingStyle, 'Casing, punctuation, slang/register, dialect when established, emoji or kaomoji habits, abbreviations, and message rhythm.'),
    fieldBlock('현재 장면 메모', sceneNote, '일시 상태·목적·여기 있는 이유.'),
    colorRow, colorModeLabel, relationshipLabel, talkRow, fragmentRow,
    sceneRow, pinRow, relevantRow, remoteRow, ambientHereRow,
  )
  if (contact) {
    if (contact.source.kind === 'character') content.append(identityProfileControls(host.identityProfiles || [], 'character', contact.id, host.send, () => ({ name: name.value, role: role.value, identityBrief: description.value, phoneProfile: { personality: personality.value, appearance: appearance.value, textingStyle: textingStyle.value } })))
    if (contact.avatarOverrideUrl && contact.sourceAvatarUrl) {
      const sourcePhoto = button('소스 사진 사용', 'lp-button lp-button-quiet')
      sourcePhoto.addEventListener('click', () => host.send('lumiphone:set_contact_photo', { contactId: contact.id, useSource: true }))
      content.appendChild(sourcePhoto)
    }
    const remove = button('연락처 삭제', 'lp-button lp-button-danger')
    remove.addEventListener('click', () => { host.send('lumiphone:delete', { kind: 'contact', id: contact.id }); host.select('', 'list') })
    content.appendChild(remove)
  }
  return page
}

function importView(host: ContactsViewHost): HTMLDivElement {
  return renderContactImport(host)
}

function quickGenerateView(host: ContactsViewHost): HTMLDivElement {
  const active=[...host.operations.values()].find(entry=>entry.task==='npc-contact'&&!['complete','error'].includes(entry.phase))
  const draft=host.npcDraft
  const {page,content}=host.page(draft?'연락처 검토':'빠른 생성',active?'프로필 작성 중…':draft?'저장 안 된 프로필':'이 스토리를 위한 인물 만들기')
  page.classList.add('lp-npc-review')
  if(draft){
    if(draft.avatarUrl){const image=el('img','lp-npc-review-photo');image.src=draft.avatarUrl;image.alt=`${draft.name} portrait`;image.style.objectPosition=`${draft.avatarFocus?.x??50}% ${draft.avatarFocus?.y??50}%`;content.append(image)}
    else {const placeholder=el('div','lp-npc-review-placeholder',draft.name.slice(0,1));placeholder.setAttribute('aria-hidden','true');content.append(placeholder)}
    const heading=el('div','lp-npc-review-heading');heading.append(el('h2','',draft.name),el('p','lp-copy',draft.role))
    const details=disclosure('프로필 상세',el('p','lp-copy',draft.identityBrief))
    if(draft.phoneProfile?.personality)details.append(el('p','lp-copy',draft.phoneProfile.personality))
    const save=button(draft.avatarUrl?`Save ${draft.name}`:'사진 없이 저장','lp-button lp-button-primary')
    save.disabled=Boolean(active)||Boolean(host.collectionSaving)
    if(host.collectionSaving)save.textContent='연락처 저장 중…'
    save.onclick=()=>{save.disabled=true;save.textContent='연락처 저장 중…';host.saveCollection('lumiphone:save_contact',{contact:draftPayload(draft)})}
    const portraits=el('div','lp-npc-review-tools');portraits.setAttribute('role','group');portraits.setAttribute('aria-label','연락처 초상')
    const gallery=button('갤러리','lp-button lp-button-quiet');gallery.disabled=!host.capabilities?.images;gallery.onclick=()=>host.choosePhoto()
    const upload=button('업로드','lp-button lp-button-quiet');upload.disabled=!host.capabilities?.images;upload.onclick=()=>host.uploadPhoto()
    const generate=button(draft.avatarUrl?'초상 다시 찍기':'초상 생성','lp-button lp-button-quiet');generate.disabled=!host.capabilities?.imageGen||Boolean(active);generate.onclick=()=>host.generateDraftPhoto()
    portraits.append(gallery,upload,generate)
    const secondary=el('div','lp-npc-review-tools'),edit=button('프로필 편집','lp-directory-link'),retry=button('프로필 재생성','lp-directory-link')
    edit.onclick=()=>host.select('','draft');retry.disabled=Boolean(active)||!host.capabilities?.generation
    retry.onclick=()=>host.send('lumiphone:generate_contact',{description:draft.sourceDescription})
    secondary.append(edit,retry)
    if(host.previousNpcDraft){const previous=button('이전 버전','lp-directory-link');previous.onclick=()=>host.restorePreviousNpcDraft();secondary.append(previous)}
    content.append(heading,save,portraits,details,secondary)
  }else{
    const brief=el('textarea','lp-textarea');brief.value=host.generationBrief;brief.rows=4;brief.maxLength=2000;brief.placeholder='A sleepy florist with a sharp wit…';brief.oninput=()=>host.updateGenerationBrief(brief.value)
    const generate=button(active?'생성 중…':'NPC 생성','lp-button lp-button-primary');generate.disabled=Boolean(active)||!host.capabilities?.generation
    generate.onclick=()=>{if(!brief.value.trim()){brief.focus();return}generate.disabled=true;host.send('lumiphone:generate_contact',{description:brief.value.trim()})}
    content.append(fieldBlock('캐릭터 브리프',brief),generate)
    const manual=button('직접 만들기','lp-directory-link');manual.onclick=()=>host.select('','new');content.append(manual)
  }
  if(active){const progress=el('div','lp-operation-progress');progress.dataset.operationRequest=active.requestId;progress.dataset.phase=active.phase;progress.setAttribute('role','status');const message=el('strong','',active.message||'프로필 작성 중…');message.dataset.operationMessage='true';progress.append(el('span','lp-indeterminate'),message);content.append(progress)}
  return page
}

export function renderContactsView(host: ContactsViewHost): HTMLDivElement {
  if (['groups', 'group-config', 'bank', 'cast-config', 'cast-import', 'bank-entry'].includes(host.selectedView)) return renderContactGroups(host)
  if (host.selectedView === 'quick-gen') return quickGenerateView(host)
  const contact = host.state.contacts.find((entry) => entry.id === host.selectedContactId) || null
  if (host.selectedView === 'import') { host.requestSources(); return importView(host) }
  if (host.selectedView === 'draft' && host.npcDraft) return contactEditor(host, null, host.npcDraft)
  if (host.selectedView === 'new') return contactEditor(host, null)
  if (contact && host.selectedView === 'config') return contactEditor(host, contact)
  if (contact && host.selectedView === 'detail') {
    const { page, content } = host.page(contact.name, contact.role, { label: '편집', callback: () => host.select(contact.id, 'config') })
    const hero = el('div', 'lp-card lp-contact-detail')
    hero.append(avatar(contact), identityBlock({ name: contact.name, description: contact.identityBrief || contact.description || '압축 정체성 브리프가 없어요.', prominent: true, centered: true }))
    if (contact.sceneNote) hero.append(el('p', 'lp-scene-note', contact.sceneNote))
    const phoneProfile = contact.phoneProfile
    if (phoneProfile && (phoneProfile.personality || phoneProfile.appearance || phoneProfile.textingStyle)) {
      const profileCard = el('div', 'lp-card lp-contact-phone-profile')
      profileCard.appendChild(el('div', 'lp-eyebrow', '폰 프로필'))
      if (phoneProfile.personality) profileCard.appendChild(el('p', 'lp-copy', `Personality: ${phoneProfile.personality}`))
      if (phoneProfile.appearance) profileCard.appendChild(el('p', 'lp-copy', `Appearance: ${phoneProfile.appearance}`))
      if (phoneProfile.textingStyle) profileCard.appendChild(el('p', 'lp-copy', `Texting: ${phoneProfile.textingStyle}`))
      content.appendChild(disclosure('폰 목소리 & 외형', profileCard))
    }
    const source = contact.source.kind === 'character' ? '연결된 캐릭터' : contact.source.kind === 'council' ? '연결된 Council 멤버' : `Pocket NPC · ${contact.source.origin}`
    hero.append(el('span', 'lp-eyebrow', `${source} · ${contact.relationship === 'close' ? '가까운 사이' : '배경 액터'}`))
    const profileMode = el('select', 'lp-select')
    for (const [value, label] of [['default', '맥락 설정 사용'], ['compact', '압축 프로필'], ['full', '전체 프로필']]) { const option = el('option', '', label); option.value = value; profileMode.append(option) }
    profileMode.value = contact.contextPolicy.profileMode || 'default'
    profileMode.onchange = () => host.send('lumiphone:set_contact_profile_mode', {contactId:contact.id, mode:profileMode.value})
    content.append(fieldBlock('답장에 쓰는 프로필', profileMode))
    const presence = el('div', 'lp-card')
    presence.append(
      el('div', 'lp-title', contact.presence.inScene ? '지금 여기' : '현재 장면에 없음'),
      el('p', 'lp-copy', `${contact.contextPolicy.pinned ? '모델 맥락에 고정됨' : '장면 중에만 포함'}${contact.presence.lastSceneAt ? ` · last scene ${formatDate(contact.presence.lastSceneAt)}` : ''}`),
      el('p', 'lp-copy', `${contact.generationPolicy.relevant ? '생성 관련' : 'Pocket 생성에서 제외'} · ${contact.messagingPolicy.remoteEligible ? '원격 메시지 가능' : '원격 메시지 없음'}${contact.messagingPolicy.allowAmbientInScene ? ' · ambient override while here' : ''}`),
    )
    const presenceControls = el('div', 'lp-row')
    presenceControls.setAttribute('role', 'group')
    presenceControls.setAttribute('aria-label', '현재 장면 존재')
    for (const [label, inScene] of [['여기', true], ['자리 비움', false]] as const) {
      const choice = button(label, 'lp-button lp-button-quiet')
      choice.setAttribute('aria-pressed', String(contact.presence.inScene === inScene))
      choice.disabled = contact.presence.inScene === inScene
      choice.addEventListener('click', () => host.send('lumiphone:set_presence', { contactId: contact.id, inScene }))
      presenceControls.appendChild(choice)
    }
    presence.append(presenceControls)
    if (host.state.chatId.startsWith('_freeform_')) {
      presence.append(el('p', 'lp-copy', 'Ambient chats are session-bound in Freeform. Use Settings → Freeform to enroll or silence this whole session.'))
    } else {
      const ambient = el('input'); ambient.type = 'checkbox'; ambient.checked = contact.messagingPolicy.ambientEnabled === true
      ambient.addEventListener('change', () => host.send('lumiphone:set_ambient_contact', { contactId: contact.id, enabled: ambient.checked }))
      presence.append(controlRow('앰비언트 채팅', ambient), el('p', 'lp-copy', 'Let this profile independently start DMs and scheduled notifications for this Pocket conversation. Other contacts stay out unless you enable them too.'))
    }
    presence.append(el('p', 'lp-copy', '지금 위치를 바로잡으세요. 이후 스토리 업데이트로 바뀔 수 있어요.'))
    const message = button('메시지')
    message.addEventListener('click', () => host.openDirect(contact.id))
    content.prepend(hero); content.append(presence)
    if (contact.source.kind === 'npc') {
      const bankId = contact.source.bankId
      const bankEntry = bankId ? host.npcBank.find((entry) => entry.id === bankId) || null : null
      const { section: bankCard, body: bankBody } = sectionBlock(
        bankEntry ? 'NPC Bank에 저장됨' : contact.source.bankId ? 'NPC Bank copy missing' : '재사용 NPC',
        '안정적 정체성과 문자 스타일은 이 스토리와 별도로 저장돼요.',
        'lp-card',
      )
      const saveBank = button(bankEntry ? 'NPC Bank 갱신' : contact.source.bankId ? 'NPC Bank 복원' : 'NPC Bank에 저장', 'lp-button lp-button-quiet')
      saveBank.addEventListener('click', () => host.send('lumiphone:npc_bank_save', { contactId: contact.id }))
      bankBody.appendChild(saveBank)
      content.appendChild(bankCard)
    }
    if (contact.source.kind !== 'npc' || contact.source.origin === 'discovered') {
      const profileOperation = [...host.operations.values()].find((entry) => entry.task === 'profile-refresh' && entry.phase !== 'complete' && entry.phase !== 'error')
      const refresh = button(profileOperation ? (contact.source.kind === 'npc' ? '설명 중…' : '새로고침 중…') : (contact.source.kind === 'npc' ? '폰 맥락으로 설명 ✦' : '압축 프로필 새로고침 ✦'), 'lp-button lp-button-quiet')
      refresh.disabled = !host.capabilities?.generation || Boolean(profileOperation)
      refresh.addEventListener('click', () => host.send('lumiphone:refresh_contact_profile', { contactId: contact.id }))
      content.appendChild(refresh)
      if (profileOperation) {
        const progress = el('div', 'lp-operation-progress'); progress.dataset.operationRequest = profileOperation.requestId; progress.dataset.phase = profileOperation.phase; progress.setAttribute('role', 'status')
        const progressMessage = el('strong', '', profileOperation.message); progressMessage.dataset.operationMessage = 'true'; progress.append(el('span', 'lp-indeterminate'), progressMessage); content.appendChild(progress)
      }
    }
    content.append(message)
    return page
  }

  return renderContactDirectory(host)
}
