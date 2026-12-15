import { builtinStickerUrl } from '../builtin-sticker-assets.js'
import {datingFor} from '../../domain/lumistry.js'
import {renderSpotifyShareCard} from '../components/spotify-share.js'
import {renderLumistryCapture} from '../components/lumistry-capture.js'
import type { PhoneMessage, PhoneState, PocketContextReference, PocketConversation, PocketRelay } from '../../types.js'
import { conversationActorIds, listPocketActors, resolvePocketActor } from '../../domain/actors.js'
import { counterpartActorIds, conversationDeviceActorIds, conversationTitleForDevice, conversationUnreadForDevice, conversationVisibleOnDevice, messageDirection } from '../../domain/device.js'
import { avatarColor, showPocketSheet } from '../components/ui.js'
import { eventStripe } from '../components/event-invite.js'
import { button, el, formatTime, inputValue } from '../shared.js'
import { cleanPhoneMessageText } from '../../backend/narrative-content.js'
import { eventSuggestionReady } from '../../domain/scheduler.js'
import { conversationSceneBoundary, messageContinuityBoundary } from '../../domain/message-continuity.js'
import type { PageAction } from '../shared.js'
import { fieldBlock, identityBlock, sectionBlock } from '../components/ui.js'

type Page = { page: HTMLDivElement; content: HTMLDivElement }

/** Center within the message scroller without moving a phone, dock, or host ancestor. */
export function centerMessageInThread(thread: HTMLElement, target: HTMLElement): void {
  const frame = thread.getBoundingClientRect(), targetFrame = target.getBoundingClientRect()
  const scale = thread.offsetHeight && frame.height ? frame.height / thread.offsetHeight : 1
  const top = thread.scrollTop + (targetFrame.top - frame.top) / scale - thread.clientTop - (thread.clientHeight - targetFrame.height / scale) / 2
  thread.scrollTop = Math.max(0, Math.min(Math.max(0, thread.scrollHeight - thread.clientHeight), top))
}

export interface MessagesViewHost {
  selectionMode?: boolean
  selectedConversationIds?: Set<string>
  deletingConversations?: boolean
  setSelectionMode?(value: boolean): void
  onCleanup?(cleanup: () => void): void
  toggleConversationSelection?(id: string): void
  selectAllConversations?(ids: string[]): void
  deleteConversations?(ids: string[], anchor: HTMLElement): void
  dating?:boolean
  datingPhotoAction?(conversationId:string,messageId:string):void
  datingPhotoAvailable?:boolean
  datingPhotoBusy?:boolean
  stickerTray?:HTMLElement
  attach?(conversationId:string):void
  openPhoto?(message:PhoneMessage):void
  chatTheme?(conversationId:string):void
  timeskip?(conversationId:string):void
  state: PhoneState
  selectedConversationId: string
  deviceOwnerActorId: string
  readOnlyDevice: boolean
  selectedMessageId: string
  /** One-shot navigation target. Empty disables the legacy selected-message reveal. */
  scrollToMessageId?: string
  /** The controller restores the existing thread anchor after same-thread updates. */
  preserveThreadScroll?: boolean
  selectedView: 'thread' | 'new-group' | 'group-editor' | 'group-detail'
  groupDraft: { title: string; participants: string[] } | undefined
  updateGroupDraft(draft: { title: string; participants: string[] }): void
  groupSaving: boolean
  saveGroup(type: string, payload: Record<string, unknown>): void
  openContacts(): void
  startContactGroup(title: string, participants: string[]): void
  generationAvailable: boolean
  busyConversations: Map<string, { speakerContactId: string; phase: 'checking' | 'pending' }>
  selectedGroupSpeakerId: string
  draft: string
  updateDraft(conversationId: string, value: string): void
  page(title: string, subtitle?: string, action?: PageAction): Page
  empty(title: string, copy: string): HTMLDivElement
  iconButton(name: string, label: string): HTMLButtonElement
  selectConversation(conversationId: string, view?: 'thread' | 'new-group' | 'group-editor' | 'group-detail'): void
  openActor(actorId: string): void
  openDirect(contactId: string): void
  send(type: string, payload?: Record<string, unknown>): void
  generateReply(conversationId: string, speakerContactId?: string): void
  cancelReply(conversationId: string): void
  selectGroupSpeaker(conversationId: string, speakerContactId: string): void
  composerState(conversationId: string, held: boolean): void
  messageAnyway(conversationId: string): void
  manualOverride: boolean
  continueRelay(): void
  continueArrival(conversationId: string): void
  openRoleplay(): void
  openTimeline(eventId: string): void
  quickstartEvent?(conversationId: string, eventId: string): void
  scheduleEventSuggestion(conversationId: string, messageId: string): void
  declineEventSuggestion(conversationId: string, messageId: string): void
  showReferenceSheet(conversationId: string): void
  cancelReference(referenceId: string): void
  rearmReference(referenceId: string): void
  showConversationGenerationInfo(conversationId: string): void
  showOutgoingPrompt(conversationId: string): void
  shouldFocusHandoff(relayId: string): boolean
  showGenerationInfo(message: PhoneMessage): void
  renderVoiceMessage?(message: PhoneMessage): HTMLElement
  back(): void
}

const PAUSE_COPY = {
  ended: 'stopped responding.',
  busy: 'is busy right now.',
  away: 'went unavailable.',
  sleeping: 'went offline for the night.',
  unknown: 'stopped responding.',
} as const

const LOCAL_COPY = {
  in_scene: 'is currently with you.',
  arrived: 'is here now.',
  took_action: 'continued this in the main conversation.',
  continued_in_person: 'continued this in person.',
} as const

function conversationTitle(state: PhoneState, conversation: PocketConversation, deviceOwnerActorId: string): string {
  return conversationTitleForDevice(state, conversation, deviceOwnerActorId)
}


function newConversationView(host: MessagesViewHost): HTMLDivElement {
  if (host.readOnlyDevice) return host.empty('점검 모드', '대화를 만들거나 보내려면 롤플레이 페르소나 기기로 돌아가세요.')
  const { page, content } = host.page('새 메시지', '연락처를 고르거나 그룹 시작')
  const search = el('input', 'lp-input')
  search.type = 'search'; search.placeholder = '누구에게 문자 보낼까요?'; search.setAttribute('aria-label', '받는 사람 검색')
  const startGroup = button('＋ New group', 'lp-button lp-button-primary')
  startGroup.disabled = listPocketActors(host.state).length < 2
  startGroup.addEventListener('click', () => host.selectConversation('', 'group-editor'))
  content.append(search, startGroup)
  const collections = host.state.contactGroups || []
  if (collections.length) {
    const { section, body } = sectionBlock('내 연락처 그룹', '저장된 그룹으로 채팅 시작.')
    for (const group of collections) {
      const start = button(`${group.name} · ${group.memberIds.length}`, 'lp-button lp-button-quiet')
      start.disabled = group.memberIds.length < 2
      start.addEventListener('click', () => host.startContactGroup(group.name, group.memberIds))
      body.append(start)
    }
    content.append(section)
  }

  const { section: directSection, body: directBody } = sectionBlock(
    '다이렉트 메시지',
    '비공개 Pocket 대화를 시작하거나 다시 열기.',
  )
  const latest = new Map<string, number>()
  for (const conversation of host.state.conversations) {
    if (conversation.kind !== 'direct' || !conversationVisibleOnDevice(host.state, conversation, host.deviceOwnerActorId)) continue
    const time = Date.parse(conversation.messages.at(-1)?.createdAt || conversation.updatedAt || '') || 0
    for (const id of conversationActorIds(conversation)) latest.set(id, Math.max(latest.get(id) || 0, time))
  }
  const contacts = [...host.state.contacts].sort((a, b) => (latest.get(b.id) || 0) - (latest.get(a.id) || 0) || a.name.localeCompare(b.name))
  let sectionLabel = ''
  for (const contact of contacts) {
    const label = latest.has(contact.id) ? '최근' : '모든 연락처'
    if (label !== sectionLabel) { directBody.append(el('div', 'lp-eyebrow', label)); sectionLabel = label }
    const row = button('', 'lp-message-picker-row')
    row.type = 'button'
    const actor = resolvePocketActor(host.state, contact.id)
    const avatar = el('span', 'lp-avatar', contact.name.slice(0, 1).toUpperCase())
    if (actor?.accent) avatar.style.setProperty('--contact-accent', actor.accent)
    if (actor?.avatarUrl) {
      const image = el('img'); image.src = actor.avatarUrl; image.alt = ''; image.style.objectPosition = `${contact.avatarFocus?.x ?? 50}% ${contact.avatarFocus?.y ?? 50}%`; avatar.replaceChildren(image)
    }
    row.append(
      avatar,
      identityBlock({ name: contact.name, meta: contact.role }),
      el('span', 'lp-message-picker-chevron', '›'),
    )
    row.addEventListener('click', () => host.openDirect(contact.id))
    row.dataset.search = `${contact.name} ${contact.role}`.toLocaleLowerCase()
    directBody.appendChild(row)
  }
  if (!contacts.length) directBody.appendChild(el('p', 'lp-copy', '아직 연락처가 없어요.'))

  const { section: groupSection, body: groupBody } = sectionBlock(
    '빠진 사람이 있나요?',
    '다른 사람을 Pocket에 데려오기.',
  )
  const addContact = button('＋ Add a contact', 'lp-button lp-button-quiet')
  addContact.addEventListener('click', () => host.openContacts())
  groupBody.appendChild(addContact)
  const noMatches = el('p', 'lp-copy', '그 이름은 아직 없어요. 다르게 검색하거나 연락처를 추가하세요.')
  noMatches.hidden = true
  search.addEventListener('input', () => {
    let count = 0
    for (const row of directBody.querySelectorAll<HTMLElement>('[data-search]')) {
      row.hidden = !row.dataset.search!.includes(search.value.trim().toLocaleLowerCase())
      if (!row.hidden) count++
    }
    noMatches.hidden = count > 0 || !search.value.trim()
  })
  directBody.appendChild(noMatches)

  content.append(directSection, groupSection)
  return page
}

function groupEditor(host: MessagesViewHost, conversation: PocketConversation | null): HTMLDivElement {
  if (host.readOnlyDevice) return host.empty('점검 모드', '그룹 멤버를 수정하려면 롤플레이 페르소나 기기로 돌아가세요.')
  let saveGroup = () => {}
  const { page, content } = host.page(conversation ? '그룹 상세' : '새 그룹', '연락처를 최소 두 명 선택', { label: '저장', callback: () => saveGroup() })
  const title = el('input', 'lp-input')
  title.placeholder = '그룹 이름'
  title.value = host.groupDraft?.title ?? conversation?.title ?? ''
  const choices = el('div', 'lp-contact-checklist lp-participant-picker')
  const selected = new Set(host.groupDraft?.participants ?? (conversation ? conversationActorIds(conversation) : []))
  const count = el('p', 'lp-copy')
  const selectedNames = el('div', 'lp-selected-members')
  const save = page.querySelector<HTMLButtonElement>('.lp-nav-action:last-child')!
  const remember = () => {
    const participants = [...choices.querySelectorAll<HTMLInputElement>('input:checked')].map(entry => entry.value)
    host.updateGroupDraft({ title: title.value, participants })
    count.textContent = `${participants.length} selected · choose at least two people`
    selectedNames.replaceChildren(...participants.map(id => el('span', 'lp-chip', resolvePocketActor(host.state, id)?.name || id)))
    save.disabled = participants.length < 2 || host.groupSaving
    if (host.groupSaving) save.textContent = '저장 중…'
  }
  title.addEventListener('input', remember)
  const search = el('input', 'lp-input'); search.type = 'search'; search.placeholder = '그룹 멤버 검색'
  search.addEventListener('input', () => { for (const row of choices.querySelectorAll<HTMLElement>('.lp-picker-row')) row.hidden = !row.textContent!.toLowerCase().includes(search.value.trim().toLowerCase()) })

  for (const actor of listPocketActors(host.state)) {
    const row = el('label', 'lp-picker-row')
    const checkbox = el('input', 'lp-visually-hidden')
    checkbox.type = 'checkbox'
    checkbox.value = actor.actorId
    checkbox.checked = selected.has(actor.actorId)

    const avatar = el('span', 'lp-picker-avatar', actor.name.slice(0, 1).toUpperCase())
    avatar.style.setProperty('--message-accent', actor.accent)
    if (actor.avatarUrl) {
      const image = el('img'); image.src = actor.avatarUrl; image.alt = ''; avatar.replaceChildren(image)
    }

    const identity = identityBlock({
      name: actor.name,
      meta: `${actor.role}${actor.kind === 'discovered' ? ' · discovered' : ''}`,
    })
    const check = el('span', 'lp-picker-check', '✓')
    const sync = () => { row.dataset.selected = String(checkbox.checked) }
    checkbox.addEventListener('change', sync)
    checkbox.addEventListener('change', remember)
    sync()
    row.append(avatar, identity, checkbox, check)
    choices.appendChild(row)
  }

  saveGroup = () => {
    const participantActorIds = [...choices.querySelectorAll<HTMLInputElement>('input:checked')].map((entry) => entry.value)
    if (participantActorIds.length < 2) return
    save.disabled = true; save.textContent = '생성 중…'
    if (host.groupSaving) return
    host.saveGroup(conversation ? 'lumiphone:update_conversation' : 'lumiphone:create_conversation', {
      conversationId: conversation?.id, title: title.value.trim(), participantActorIds,
    })
  }

  content.append(fieldBlock('그룹 이름', title), count, selectedNames, search, choices)
  remember()
  if (conversation) {
    const remove = button('그룹 삭제', 'lp-button lp-button-danger')
    remove.addEventListener('click', () => host.send('lumiphone:delete', { kind: 'conversation', id: conversation.id }))
    content.appendChild(remove)
  }
  return page
}
function participantAvatar(actor: NonNullable<ReturnType<typeof resolvePocketActor>>, continuation = false): HTMLDivElement {
  const node = el('div', continuation ? 'lp-group-avatar lp-group-avatar-spacer' : 'lp-group-avatar', actor.name.slice(0, 1).toUpperCase())
  node.style.setProperty('--message-accent', actor.accent)
  if (!continuation && actor.avatarUrl) {
    const image = el('img'); image.src = actor.avatarUrl; image.alt = ''; node.replaceChildren(image)
  }
  return node
}

function handoffActivity(host: MessagesViewHost, conversation: PocketConversation, relay: PocketRelay): HTMLDivElement {
  const continuation = relay.continuation
  const failed = relay.status === 'pending' && (continuation.state === 'blocked' || continuation.state === 'failed' || continuation.state === 'stopped' || Boolean(relay.injectionError))
  const completed = relay.status === 'consumed' || continuation.state === 'completed'
  const generating = !failed && !completed && Boolean(relay.injectedAt || continuation.state === 'started')
  const accepted = !failed && !completed && !generating && continuation.state === 'accepted'
  const state = completed ? 'completed' : failed ? 'failed' : generating ? 'generating' : accepted ? 'accepted' : 'preparing'
  const actor = host.state.contacts.find((entry) => entry.id === relay.contactId)?.name || conversation.title || '대화'
  const activity = el('div', 'lp-handoff-activity')
  activity.dataset.relayId = relay.id
  activity.dataset.state = state
  activity.setAttribute('role', 'status')
  const primary = el('div', 'lp-handoff-primary')
  const mark = el('span', 'lp-handoff-mark', completed ? '✓' : failed ? '!' : '')
  const copy = el('div', 'lp-grow')
  const arrival = relay.kind === 'arrival'
  const title = arrival
    ? completed ? '도착을 향해 이어감' : failed ? '도착을 향해 이어가지 못함' : generating ? '도착을 향해 이어가는 중…' : accepted ? '호스트가 도착 브릿지를 수락함' : '도착 브릿지 준비 중…'
    : completed ? '롤플레이에서 이어감' : failed ? '롤플레이에서 이어가지 못함' : generating ? '롤플레이에서 이어가는 중…' : accepted ? '호스트가 인계를 수락함' : '롤플레이 인계 준비 중…'
  const subtitle = arrival
    ? completed ? `${actor} is still marked on the way until the RP establishes arrival.` : failed ? continuation.error || relay.injectionError || '도착 브릿지가 아직 대기 중이에요.' : generating ? `${actor} is moving toward you; you can continue chatting.` : accepted ? '도착 릴레이 주입 대기 중.' : `${actor} is moving toward you; you can continue chatting. After a quiet moment, Pocket continues the roleplay.`
    : completed ? `${actor} continued in the main RP.` : failed ? continuation.error || relay.injectionError || '인계가 아직 대기 중이에요.' : generating ? 'Pocket이 대화 맥락을 장면에 전달했어요.' : accepted ? '릴레이 주입 대기 중.' : '최근 폰 대화를 모으는 중.'
  copy.append(el('strong', '', title), el('span', 'lp-copy', subtitle))
  primary.append(mark, copy)
  if (completed) {
    const open = button('RP 열기', 'lp-handoff-action'); open.addEventListener('click', () => host.openRoleplay()); primary.appendChild(open)
  } else if (failed) {
    const retry = button('다시 시도', 'lp-handoff-action'); retry.addEventListener('click', () => host.continueRelay()); primary.appendChild(retry)
  }
  activity.appendChild(primary)

  const more = el('details', 'lp-handoff-more')
  const summary = el('summary', '', '더보기')
  const secondary = el('div', 'lp-handoff-secondary')
  if (relay.status === 'pending') {
    const anyway = button('그래도 보내기', 'lp-button lp-button-quiet'); anyway.addEventListener('click', () => host.messageAnyway(conversation.id)); secondary.appendChild(anyway)
  }
  if (relay.timelineEventId) {
    const timeline = button('타임라인 인계', 'lp-button lp-button-quiet'); timeline.addEventListener('click', () => host.openTimeline(relay.timelineEventId)); secondary.appendChild(timeline)
  }
  const permissions = continuation.permissions
    ? `chat mutation ${continuation.permissions.chatMutation ? 'granted' : 'missing'} · generation ${continuation.permissions.generation ? 'granted' : 'missing'}`
    : 'not checked'
  const diagnostics = el('div', 'lp-handoff-diagnostics')
  for (const row of [
    `Relay: ${relay.id}`,
    `State: ${continuation.state}`,
    `Invoked: ${continuation.invokedAt || 'not yet'}`,
    `Permissions: ${permissions}`,
    `Method: ${continuation.method || 'not called'}`,
    `Host accepted: ${continuation.hostAcceptedAt || 'no'}`,
    `Generation event: ${continuation.generationStartedAt || 'not observed'}`,
    `Generation completed: ${continuation.generationCompletedAt || 'not observed'}`,
    `Generation ID: ${continuation.generationId || 'none'}`,
    `Relay snapshot: ${relay.conversationTail.text.length} chars`,
    `Recent exchange: ${relay.relayExchangeMessageCount ?? relay.conversationTail.recentMessageIds.length} messages`,
    `Serialized relay: ${relay.serializedRelayChars || 0} chars`,
    `Injected: ${relay.injectedAt ? `yes · ${relay.injectedGenerationId || 'generation association pending'}` : 'no'}`,
    `Consumption: ${relay.status}`,
    relay.injectionError ? `Injection error: ${relay.injectionError}` : '',
    continuation.error ? `Error: ${continuation.error}` : '',
  ].filter(Boolean)) diagnostics.appendChild(el('span', 'lp-copy', row))
  const decision = conversation.lastDecision
  if (decision?.relayId === relay.id) diagnostics.appendChild(el('span', 'lp-copy', `Channel decision: ${decision.rawAction} → ${decision.normalizedAction}${decision.reason ? ` · ${decision.reason}` : ''}${decision.normalizationReason ? ` · ${decision.normalizationReason}` : ''}`))
  secondary.appendChild(diagnostics)
  if (relay.serializedRelay) {
    const serialized = el('details', 'lp-channel-diagnostic')
    serialized.append(el('summary', '', '직렬화된 릴레이 보기'), el('pre', 'lp-code-block', relay.serializedRelay))
    secondary.appendChild(serialized)
  }
  more.append(summary, secondary)
  activity.appendChild(more)
  if (host.shouldFocusHandoff(relay.id)) requestAnimationFrame(() => {
    if (!activity.isConnected) return
    const thread = activity.closest<HTMLElement>('[data-pocket-thread]')
    if (thread?.isConnected) centerMessageInThread(thread, activity)
  })
  return activity
}

function referenceAttachment(host: MessagesViewHost, reference: PocketContextReference): HTMLDivElement {
  const node = el('div', 'lp-reference-attachment')
  node.dataset.referenceId = reference.id
  node.dataset.state = reference.status
  node.setAttribute('role', 'status')
  const copy = el('div', 'lp-grow')
  const title = reference.status === 'failed'
    ? '참조가 전달되지 않음'
    : reference.status === 'injected'
      ? '롤플레이 생성에 참조 첨부됨'
      : '다음 롤플레이 턴에 첨부됨'
  const scope = reference.scope === 'selected_messages'
    ? `${reference.messages.length} selected message${reference.messages.length === 1 ? '' : 's'}`
    : reference.scope === 'recent_messages' ? '최근 메시지' : '현재 대화'
  copy.append(el('strong', '', title), el('span', 'lp-copy', `${reference.conversationTitle} · ${scope}`))
  const mark = el('span', 'lp-reference-mark', reference.status === 'failed' ? '!' : reference.status === 'injected' ? '↗' : '✓')
  const actions = el('div', 'lp-reference-actions')
  if (reference.status === 'armed') {
    const roleplay = button('롤플레이로 돌아가기', 'lp-reference-action')
    roleplay.addEventListener('click', () => host.openRoleplay())
    const cancel = button('취소', 'lp-reference-action lp-reference-action-quiet')
    cancel.addEventListener('click', () => host.cancelReference(reference.id))
    actions.append(roleplay, cancel)
  } else if (reference.status === 'failed') {
    const retry = button('다시 첨부', 'lp-reference-action')
    retry.addEventListener('click', () => host.rearmReference(reference.id))
    const cancel = button('닫기', 'lp-reference-action lp-reference-action-quiet')
    cancel.addEventListener('click', () => host.cancelReference(reference.id))
    actions.append(retry, cancel)
  }
  const head = el('div', 'lp-reference-head')
  head.append(mark, copy, actions)
  node.appendChild(head)
  node.appendChild(el('p', 'lp-reference-safety', reference.status === 'injected'
    ? 'Pocket이 이걸 맥락으로만 제공했어요; 참가자의 장면 존재는 바뀌지 않았어요.'
    : reference.status === 'failed' ? reference.error || '참조는 다시 첨부할 수 있게 남아 있어요.'
      : 'Pocket will wait for your RP message. This does not move any participant into the scene.'))
  const diagnostics = el('details', 'lp-reference-diagnostics')
  const body = el('div', 'lp-handoff-diagnostics')
  for (const row of [
    `Reference: ${reference.id}`,
    `Status: ${reference.status}`,
    `Scope: ${reference.scope}`,
    `Messages: ${reference.messages.length}`,
    `Bound user message: ${reference.boundUserMessageId || 'waiting for next RP turn'}`,
    `Generation: ${reference.injectedGenerationId || 'not bound'}`,
    `Injected: ${reference.injectedAt || 'no'}`,
    `Serialized reference: ${reference.serializedReferenceChars || 0} chars`,
    reference.error ? `Error: ${reference.error}` : '',
  ].filter(Boolean)) body.appendChild(el('span', 'lp-copy', row))
  if (reference.serializedReference) {
    const serialized = el('details', 'lp-channel-diagnostic')
    serialized.append(el('summary', '', '직렬화된 참조 보기'), el('pre', 'lp-code-block', reference.serializedReference))
    body.appendChild(serialized)
  }
  diagnostics.append(el('summary', '', '진단'), body)
  node.appendChild(diagnostics)
  return node
}

export function renderMessagesView(host: MessagesViewHost): HTMLDivElement {
  const dating=typeof host.dating==='boolean'?host.dating:host.state.conversations.some(c=>c.id===host.selectedConversationId&&c.channel==='dating')
  const selectedConversation = host.state.conversations.find((item) => item.id === host.selectedConversationId && Boolean(item.channel==='dating')===Boolean(dating) && conversationVisibleOnDevice(host.state, item, host.deviceOwnerActorId)) || null
  if (host.selectedView === 'new-group') return newConversationView(host)
  if (host.selectedView === 'group-editor') return groupEditor(host, null)
  if (selectedConversation?.kind === 'group' && host.selectedView === 'group-detail') return groupEditor(host, selectedConversation)

  if (!selectedConversation) {
    const conversations = host.state.conversations.filter((conversation) => !conversation.archived && Boolean(conversation.channel==='dating')===Boolean(dating) && conversationVisibleOnDevice(host.state, conversation, host.deviceOwnerActorId)).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    const selecting = Boolean(host.selectionMode && !host.readOnlyDevice && !dating)
    const inboxMenu = !dating && !host.readOnlyDevice && Boolean(host.setSelectionMode)
    const { page, content } = host.page('메시지', `${conversations.length} conversation${conversations.length === 1 ? '' : 's'}`, !host.readOnlyDevice && (selecting || !inboxMenu) ? {
      label: selecting ? '취소' : '새로', callback: () => selecting ? host.setSelectionMode?.(false) : host.selectConversation('', 'new-group'),
    } : undefined)
    content.classList.add('lp-conversation-list')
    if (inboxMenu && !selecting) {
      const menu = el('details', 'lp-conversation-menu lp-inbox-actions'), toggle = el('summary', 'lp-nav-action', '⋯'), choices = el('div', 'lp-conversation-menu-sheet')
      toggle.setAttribute('aria-label', '메시지 동작')
      const add = button('새 채팅', 'lp-conversation-menu-action'), select = button('채팅 선택', 'lp-conversation-menu-action')
      select.disabled = !conversations.length || Boolean(host.deletingConversations)
      add.onclick = () => { menu.open = false; host.selectConversation('', 'new-group') }
      select.onclick = () => { menu.open = false; host.setSelectionMode?.(true) }
      choices.append(add, select); menu.append(toggle, choices)
      const nav = page.querySelector('.lp-nav'), slot = nav?.lastElementChild
      if (slot) slot.replaceWith(menu); else (nav || page).append(menu)
      menu.addEventListener('keydown', event => {
        if (event.key === 'Escape' && menu.open) { event.preventDefault(); event.stopPropagation(); menu.open = false; toggle.focus() }
        if (event.key === 'ArrowDown' && event.target === toggle) { event.preventDefault(); menu.open = true; add.focus() }
      })
      const outside = (event: Event) => { if (menu.open && !menu.contains(event.target as Node)) menu.open = false }
      if (host.onCleanup) {
        document.addEventListener('pointerdown', outside); document.addEventListener('focusin', outside)
        host.onCleanup(() => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside) })
      } else { page.addEventListener('pointerdown', outside); page.addEventListener('focusin', outside) }
    }
    if (selecting) {
      const toolbar = el('div', 'lp-conversation-selection-tools')
      const select = button('전체 선택', 'lp-button lp-button-quiet')
      select.disabled = !conversations.length || Boolean(host.deletingConversations)
      select.onclick = () => host.selectAllConversations?.(conversations.map(thread => thread.id))
      toolbar.append(select)
      const selected = conversations.filter(thread => host.selectedConversationIds?.has(thread.id)).map(thread => thread.id)
      const remove = button(`Delete selected (${selected.length})`, 'lp-button lp-button-destructive'); remove.disabled = !selected.length || Boolean(host.deletingConversations)
      remove.onclick = () => host.deleteConversations?.(selected, remove); toolbar.append(remove)
      content.append(toolbar)
    }
    for (const conversation of conversations) {
      const row = selecting ? el('label', 'lp-conversation-row lp-conversation-select') : button('', 'lp-conversation-row')
      if (!selecting) { row.dataset.clickable = 'true'; row.tabIndex = 0; row.setAttribute('role', 'button') }
      const titleText = conversationTitle(host.state, conversation, host.deviceOwnerActorId)
      if (selecting) {
        const checkbox = el('input'); checkbox.type = 'checkbox'; checkbox.checked = Boolean(host.selectedConversationIds?.has(conversation.id)); checkbox.disabled = Boolean(host.deletingConversations); checkbox.setAttribute('aria-label', `Select ${titleText}`)
        checkbox.onchange = () => host.toggleConversationSelection?.(conversation.id); row.append(checkbox)
      }
      const members = counterpartActorIds(host.state, conversation, host.deviceOwnerActorId)
      const avatar = el('div', 'lp-avatar', conversation.kind === 'group' ? String(members.length) : titleText.slice(0, 1).toUpperCase())
      const directActor = conversation.kind === 'direct' ? resolvePocketActor(host.state, members[0]) : null
      if (directActor?.avatarUrl) {
        const image = el('img'); image.src = directActor.avatarUrl; image.alt = ''; avatar.replaceChildren(image)
      }
      avatar.style.background = avatarColor(members[0] || titleText)
      const latest = conversation.messages.at(-1)
      const description = conversation.replyFailure ? '답장 중단됨 · 채팅에서 다시 시도' : latest
        ? `${conversation.kind === 'group' && latest.sender === 'contact' ? `${latest.senderName}: ` : ''}${latest.text}`
        : ''
      const identity = identityBlock({ name: titleText, meta: latest ? formatTime(latest.createdAt) : '', description })
      row.append(avatar, identity)
      const unread = conversationUnreadForDevice(host.state, conversation, host.deviceOwnerActorId)
      if (unread) row.appendChild(el('span', 'lp-unread', String(unread)))
      const open = () => host.selectConversation(conversation.id)
      if (!selecting) {
        row.addEventListener('click', open)
        row.addEventListener('keydown', (event) => { if ((event as KeyboardEvent).key === 'Enter' || (event as KeyboardEvent).key === ' ') { event.preventDefault(); open() } })
      }
      content.appendChild(row)
    }
    if (!conversations.length) content.appendChild(host.empty('아직 대화가 없어요', '연락처를 열어 캐릭터, Council 멤버, Pocket NPC에게 메시지를 보내세요.'))
    return page
  }

  const conversation = selectedConversation
  const titleText = conversationTitle(host.state, conversation, host.deviceOwnerActorId)
  const page = el('div', 'lp-thread')
  if(conversation.channel==='dating'){page.classList.add('lumistry','lumistry-thread');page.dataset.lumistryTheme=datingFor(host.state,conversation.datingOwnerId).theme}
  const nav = el('header', 'lp-nav')
  const back = button('‹ Back', 'lp-nav-action')
  back.addEventListener('click', () => host.back())
  const title = el('div', 'lp-nav-title', titleText)
  const memberActorIds = conversationDeviceActorIds(host.state, conversation)
  const counterpartIds = counterpartActorIds(host.state, conversation, host.deviceOwnerActorId)
  title.appendChild(el('span', 'lp-nav-subtitle', host.readOnlyDevice ? `${conversation.kind === 'group' ? memberActorIds.length : 2} participants · inspection mode` : conversation.kind === 'group' ? `${memberActorIds.length} participants` : '다이렉트 메시지'))
  const menu = el('details', 'lp-conversation-menu')
  const menuToggle = el('summary', 'lp-nav-action', '⋯')
  menuToggle.setAttribute('aria-label', '대화 메뉴');menuToggle.dataset.appearanceFocus='chat-menu'
  const menuSheet = el('div', 'lp-conversation-menu-sheet')
  const menuAction = (label: string, callback: () => void): HTMLButtonElement => {
    const action = button(label, 'lp-conversation-menu-action')
    action.addEventListener('click', () => { menu.open = false; callback() })
    return action
  }
  menuSheet.appendChild(menuAction(conversation.kind === 'group' ? '참가자' : '연락처 정보', () => {
    if (conversation.kind === 'group') host.selectConversation(conversation.id, 'group-detail')
    else if (counterpartIds[0]) host.openActor(counterpartIds[0])
  }))
  const referenceAction = menuAction('롤플레이의 참조', () => host.showReferenceSheet(conversation.id))
  referenceAction.disabled = host.readOnlyDevice || !conversation.messages.some((message) => message.sender !== 'system')
  menuSheet.appendChild(referenceAction)
  if(host.timeskip){const skip=menuAction('타임스킵',()=>host.timeskip!(conversation.id));skip.disabled=host.readOnlyDevice;menuSheet.append(skip)}
  if(host.chatTheme)menuSheet.append(menuAction('채팅 테마',()=>host.chatTheme!(conversation.id)))
  menuSheet.appendChild(menuAction('타임라인 보기', () => host.openTimeline('')))
  menuSheet.appendChild(menuAction('생성 정보', () => host.showConversationGenerationInfo(conversation.id)))
  menuSheet.appendChild(menuAction('보내는 프롬프트', () => host.showOutgoingPrompt(conversation.id)))
  if (!dating && !host.readOnlyDevice && host.deleteConversations) {
    const remove = menuAction('대화 삭제', () => host.deleteConversations?.([conversation.id], menuToggle)); menuSheet.append(remove)
  }
  menu.append(menuToggle, menuSheet)
  nav.append(back, title, menu)
  page.appendChild(nav)

  const referenceSlot = el('div', 'lp-reference-slot')
  const activeReference = [...host.state.references].reverse().find((entry) => entry.conversationId === conversation.id && (
    entry.status === 'armed' || entry.status === 'injected' || entry.status === 'failed'
  ))
  if (activeReference) referenceSlot.appendChild(referenceAttachment(host, activeReference))
  page.appendChild(referenceSlot)

  const busy = host.busyConversations.get(conversation.id)
  const replyBusy = Boolean(busy)
  const directActor = conversation.kind === 'direct' ? resolvePocketActor(host.state, counterpartIds[0] || '') : null
  const directContact = directActor?.contact || null
  const scenePresent = Boolean(directContact?.presence.inScene)
  const bubbles = el('div', 'lp-bubbles')
  bubbles.dataset.pocketThread = conversation.id
  bubbles.dataset.conversationKind = conversation.kind
  const conversationRelays = host.readOnlyDevice ? [] : host.state.relays.filter((entry) => entry.conversationId === conversation.id && entry.status !== 'dismissed')
  const renderedRelayIds = new Set<string>()
  const eventStrip = el('section', 'lp-event-strip'); eventStrip.setAttribute('aria-label','대화 계획')
  const eventList = el('div', 'lp-event-strip-list')
  const seenInvites = new Set<string>(), seenEvents = new Set<string>(), pendingRows:HTMLElement[] = [], scheduledRows:HTMLElement[] = []
  const inviteKey = (invite: NonNullable<PhoneMessage['eventSuggestion']>) => invite.updateEventId ? `event:${invite.updateEventId}` : invite.id
  const latestInvites = new Map(conversation.messages.flatMap(message => message.eventSuggestion ? [[inviteKey(message.eventSuggestion), message.id] as const] : []))
  const updatingEvents = new Set(conversation.messages.flatMap(message => { const invite=message.eventSuggestion; return invite?.status==='pending' && invite.updateEventId && eventSuggestionReady(invite) && latestInvites.get(inviteKey(invite))===message.id ? [invite.updateEventId] : [] }))
  let priorGroupSpeakerId = ''
  let priorBurstKey = ''
  let previousMessage: PhoneMessage | undefined
  const sceneBoundary = conversationSceneBoundary(host.state, conversation)
  const daySeparator = (boundary: { label: string; detail: string }) => {
    const separator = el('div', 'lp-conversation-status lp-story-day', boundary.label)
    separator.dataset.storyDay = boundary.label
    separator.setAttribute('role', 'separator'); separator.setAttribute('aria-label', `${boundary.label}. ${boundary.detail}`)
    return separator
  }
  for (const message of conversation.messages) {
    if(message.timeskip){
      const separator=el('div','lp-conversation-status lp-story-day',message.text)
      separator.dataset.messageId=message.id;separator.dataset.timeskip=String(message.timeskip.minutes)
      separator.setAttribute('role','separator');separator.setAttribute('aria-label',message.text)
      bubbles.append(separator);previousMessage=message;priorBurstKey='';priorGroupSpeakerId='';continue
    }
    const boundary = previousMessage ? messageContinuityBoundary(host.state, previousMessage, message) : undefined
    if (boundary) { bubbles.append(daySeparator(boundary)); priorBurstKey = ''; priorGroupSpeakerId = '' }
    previousMessage = message
    const bubble = el('div', message.call ? 'lp-conversation-status lp-call-history' : 'lp-bubble lp-message-surface')
    bubble.dataset.messageId = message.id
    bubble.dataset.selected = String(message.id === host.selectedMessageId)
    if (message.call) { bubble.dataset.callStatus = message.call.status; bubble.setAttribute('role', 'separator'); bubble.setAttribute('aria-label', `${message.text} · ${formatTime(message.createdAt)}`) }
    const direction = messageDirection(host.state, conversation, message, host.deviceOwnerActorId)
    bubble.dataset.sender = direction === 'outbound' ? 'persona' : message.sender === 'system' ? 'system' : 'contact'
    const senderActor = message.senderActorId ? resolvePocketActor(host.state, message.senderActorId) : message.sender === 'contact' ? resolvePocketActor(host.state, message.senderContactId || counterpartIds[0] || '') : null
    const resolvedAccent = senderActor?.accent || message.senderAccent || directActor?.accent || ''
    if (direction !== 'outbound') bubble.style.setProperty('--message-accent', resolvedAccent)
    const messageActorId = message.senderActorId || message.senderContactId || ''
    const burstKey = `${bubble.dataset.sender}:${messageActorId}`
    bubble.dataset.burstContinuation = String(priorBurstKey === burstKey && message.sender !== 'system')
    priorBurstKey = message.call ? '' : burstKey
    const continuesRun = conversation.kind === 'group' && direction !== 'outbound' && priorGroupSpeakerId === messageActorId
    if (!message.call && conversation.kind === 'group' && direction !== 'outbound' && !continuesRun && senderActor) {
      const sender = button(senderActor?.name || message.senderName, 'lp-bubble-sender lp-actor-link')
      sender.addEventListener('click', () => { if (messageActorId) host.openActor(messageActorId) })
      bubble.appendChild(sender)
    }
    if (message.call) {
      const time = el('time', 'lp-call-history-time', formatTime(message.createdAt)); time.dateTime = message.createdAt
      bubble.append(el('span', '', message.text), time)
    } else if(message.spotifyShare || message.sharedCapture || message.sticker)bubble.append(el('span','lp-bubble-time',`${formatTime(message.createdAt)} · ${message.status}`))
    else bubble.append(message.format === 'voice' && host.renderVoiceMessage ? host.renderVoiceMessage(message) : document.createTextNode(message.sender === 'contact' ? cleanPhoneMessageText(message.text) : message.text), el('span', 'lp-bubble-time', `${formatTime(message.createdAt)} · ${message.status}`))
    if(message.spotifyShare)bubble.prepend(renderSpotifyShareCard(message.spotifyShare))
    if(message.sharedCapture)bubble.prepend(renderLumistryCapture(message.sharedCapture))
    if(message.datingPhoto && !message.imageUrl){const described=el('div','lumistry-chat-photo');described.append(el('p','lp-copy',`Photo: ${message.datingPhoto.description}`));if(!host.readOnlyDevice&&host.datingPhotoAction){const make=button('이미지 생성','lp-button');make.disabled=!host.datingPhotoAvailable||host.datingPhotoBusy===true;make.onclick=()=>host.datingPhotoAction!(conversation.id,message.id);described.append(make)}bubble.prepend(described)}
    if(message.sticker){bubble.classList.add('lp-sticker-message');if(message.sticker.caption)bubble.prepend(el('span','lp-sticker-caption',message.sticker.caption))}
    const stickerImage=message.imageUrl||builtinStickerUrl(message.sticker?.builtinId)
    if (stickerImage) {
      const photo=button('','lp-message-photo');photo.type='button';photo.setAttribute('aria-label',`Open photo from ${message.senderName}`)
      const image=el('img');image.src=stickerImage;image.alt=message.sticker?.description||(message.text==='사진'?'사진 첨부':message.text);image.loading='lazy'
      photo.append(image);photo.onclick=()=>host.openPhoto?.({...message,imageUrl:stickerImage});bubble.prepend(photo)
    }
    if (message.photo && message.photo.status !== 'ready') {
      const pending=message.photo.status==='pending',status=el('div',`lp-message-photo-status ${pending?'is-pending':'is-failed'}`)
      const indicator=el('span','lp-message-photo-indicator');indicator.setAttribute('aria-hidden','true')
      const copy=el('span','lp-message-photo-copy')
      copy.append(el('strong','',pending?'사진 현상 중…':'사진 중단됨'),el('span','',pending?'샷 렌더링 중':message.photo.error||'사진 생성이 중지됨.'))
      status.append(indicator,copy)
      if (!host.readOnlyDevice) {
        const action=pending?'stop':'retry',control=button(action==='stop'?'중지':'다시 시도','lp-message-photo-control')
        control.type='button';control.setAttribute('aria-label',`${action==='stop'?'중지':'다시 시도'} photo from ${message.senderName}`)
        control.onclick=()=>host.send('lumiphone:message_photo_control',{conversationId:conversation.id,messageId:message.id,action});status.append(control)
      }
      bubble.append(status)
    }
    if (!message.call && (message.generation || message.origin || !host.readOnlyDevice)) {
      const tools = el('div', 'lp-bubble-tools')
      let dismissActions: (() => void) | undefined
      tools.addEventListener('click', event => { if ((event.target as HTMLElement).closest('button')) dismissActions?.() }, { capture: true })
      if (message.generation && !host.readOnlyDevice) {
        const retry = button('↻', 'lp-bubble-action')
        retry.textContent = '메시지 다시 시도'; retry.type = 'button'; retry.title = '다시 시도'
        retry.setAttribute('aria-label', `Retry message from ${message.senderName}`)
        retry.addEventListener('click', () => host.send('lumiphone:retry_message', { conversationId: conversation.id, messageId: message.id }))
        tools.appendChild(retry)
      }
      if (message.generation || message.origin) {
        const generationInfo = button('ⓘ', 'lp-bubble-action')
        generationInfo.textContent = '생성 정보'; generationInfo.type = 'button'; generationInfo.title = '생성 정보'
        generationInfo.setAttribute('aria-label', '생성 정보')
        generationInfo.addEventListener('click', () => host.showGenerationInfo(message))
        tools.appendChild(generationInfo)
      }
      if (!host.readOnlyDevice) {
        const remove = button('×', 'lp-bubble-action')
        remove.textContent = '메시지 삭제'; remove.type = 'button'; remove.title = '메시지 삭제'
        remove.setAttribute('aria-label', '메시지 삭제')
        remove.dataset.destructive = 'true'
        remove.addEventListener('click', () => host.send('lumiphone:delete', { kind: 'message', conversationId: conversation.id, id: message.id }))
        tools.appendChild(remove)
      }
      const more = button('⋯', 'lp-message-more'); more.setAttribute('aria-label', '메시지 동작')
      more.addEventListener('click', () => { dismissActions = showPocketSheet(more, '메시지 동작', tools)?.dismiss })
      bubble.appendChild(more)
    }
    if (!message.call && conversation.kind === 'group' && direction !== 'outbound' && senderActor) {
      const row = el('div', 'lp-group-message')
      row.style.setProperty('--message-accent', resolvedAccent)
      row.dataset.continuation = String(continuesRun)
      const avatar = participantAvatar(senderActor, continuesRun)
      if (!continuesRun) {
        avatar.dataset.clickable = 'true'; avatar.tabIndex = 0; avatar.setAttribute('role', 'button')
        avatar.addEventListener('click', () => host.openActor(messageActorId))
        avatar.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); host.openActor(messageActorId) } })
      }
      row.append(avatar, bubble)
      bubbles.appendChild(row)
      priorGroupSpeakerId = messageActorId
    } else {
      bubbles.appendChild(bubble)
      priorGroupSpeakerId = ''
    }
    const invite = message.eventSuggestion
    if (!host.readOnlyDevice && invite) {
      const event = host.state.events.find(event => event.id === (invite.scheduledEventId || invite.updateEventId))
      const activeEvent = event && !event.completed && !event.startedAt
      if (invite.status === 'pending' && latestInvites.get(inviteKey(invite)) === message.id && !seenInvites.has(invite.id) && eventSuggestionReady(invite) && (!invite.updateEventId || activeEvent)) {
        seenInvites.add(invite.id); pendingRows.push(eventStripe(message, conversation.id, host))
      } else if (invite.status === 'scheduled' && activeEvent && !seenEvents.has(event.id) && !updatingEvents.has(event.id)) {
        seenEvents.add(event.id)
        scheduledRows.push(eventStripe({ ...message, eventSuggestion: { ...invite, title: event.title, description: event.description, whenKind: event.whenKind, whenText: event.whenText, start: event.start, end: event.end, participantNames: event.participantNames || invite.participantNames } }, conversation.id, host))
      }
    }
    for (const relay of conversationRelays.filter((entry) => entry.sourceMessageId === message.id)) {
      bubbles.appendChild(handoffActivity(host, conversation, relay))
      renderedRelayIds.add(relay.id)
      priorBurstKey = ''
    }
    if (sceneBoundary && conversation.messages[sceneBoundary.index].id === message.id) {
      const separator = daySeparator(sceneBoundary); delete separator.dataset.storyDay
      separator.dataset.eventBoundary = sceneBoundary.event.id; bubbles.append(separator)
      priorBurstKey = ''; priorGroupSpeakerId = ''
    }
  }
  for (const relay of conversationRelays.filter((entry) => !renderedRelayIds.has(entry.id))) bubbles.appendChild(handoffActivity(host, conversation, relay))
  const currentDayBoundary = previousMessage ? messageContinuityBoundary(host.state, previousMessage) : undefined
  if (currentDayBoundary) bubbles.append(daySeparator(currentDayBoundary))
  eventList.append(...pendingRows,...scheduledRows)
  if (eventList.childElementCount) { eventStrip.append(eventList); referenceSlot.append(eventStrip) }
  if (conversation.replyFailure && !busy && !host.readOnlyDevice) {
    const failure = conversation.replyFailure, card = el('aside', 'lp-reply-failure'); card.setAttribute('role', 'status')
    const retry = button('답장 다시 시도', 'lp-button lp-button-quiet'); retry.disabled = !host.generationAvailable
    retry.onclick = () => { retry.disabled = true; if (failure.retryMessageId) host.send('lumiphone:retry_message', { conversationId: conversation.id, messageId: failure.retryMessageId }); else host.generateReply(conversation.id, failure.speakerActorId) }
    card.append(el('strong', '', failure.kind === 'length' ? '답장이 출력 한계에 도달' : '답장 중단됨'), el('p', '', failure.message), retry); bubbles.append(card)
  }
  if (busy?.phase === 'checking') {
    const checking = el('div', conversation.kind === 'group' ? 'lp-group-typing' : 'lp-conversation-status')
    checking.appendChild(el('span', '', conversation.kind === 'group' ? titleText : '답장 확인 중…'))
    if (conversation.kind === 'group') {
      const dots = el('span', 'lp-typing-dots'); dots.append(el('i'), el('i'), el('i')); checking.appendChild(dots)
    }
    checking.setAttribute('role', 'status')
    bubbles.appendChild(checking)
  } else if (busy) {
    const pending = el('div', conversation.kind === 'group' ? 'lp-group-typing' : 'lp-bubble lp-bubble-pending')
    const busyActor = resolvePocketActor(host.state, busy.speakerContactId)
    if (conversation.kind === 'group') pending.appendChild(el('span', '', `${busyActor?.name || '누군가'} is typing…`))
    else pending.dataset.sender = 'contact'
    pending.setAttribute('role', 'status'); pending.setAttribute('aria-label', conversation.kind === 'group' ? `${busyActor?.name || '누군가'} is typing` : '상대가 입력 중')
    const dots = el('span', 'lp-typing-dots')
    dots.append(el('i'), el('i'), el('i'))
    pending.appendChild(dots)
    bubbles.appendChild(pending)
  }
  const availability = scenePresent && conversation.availability.state !== 'local'
    ? { state: 'local' as const, reason: 'in_scene' as const }
    : conversation.availability
  if (!replyBusy && (availability.state === 'arriving' || availability.state === 'paused' || conversation.pause)) {
    const reason = availability.state === 'local' ? LOCAL_COPY[availability.reason] : availability.state === 'arriving' ? 'is on the way.' : PAUSE_COPY[availability.state === 'paused' ? availability.reason : conversation.pause!.reason]
    const banner = el('div', availability.state === 'arriving' ? 'lp-conversation-status lp-arrival-status' : 'lp-conversation-status')
    banner.dataset.pauseReason = availability.state === 'local' ? availability.reason : availability.state === 'arriving' ? 'arriving' : availability.state === 'paused' ? availability.reason : conversation.pause!.reason
    banner.appendChild(el('span', '', `${directContact?.name || titleText} ${reason}`))
    if (availability.state === 'arriving' && directContact && !host.readOnlyDevice) {
      const activeArrivalRelay = conversationRelays.some((entry) => entry.kind === 'arrival' && entry.status === 'pending' && (entry.continuation.state === 'launching' || entry.continuation.state === 'accepted' || entry.continuation.state === 'started'))
      if (!activeArrivalRelay) {
        const continueButton = button('도착까지 계속', 'lp-handoff-action')
        continueButton.type = 'button'
        continueButton.addEventListener('click', () => host.continueArrival(conversation.id))
        banner.appendChild(continueButton)
      }
    }
    bubbles.appendChild(banner)
  }
  if (!conversation.messages.length && !conversation.replyFailure) bubbles.appendChild(host.empty('인사하기', '이 스레드는 이 Pocket 롤플레이 상태에만 비공개예요.'))

  if (host.readOnlyDevice) {
    const inspect = el('div', 'lp-conversation-status', `Viewing ${resolvePocketActor(host.state, host.deviceOwnerActorId)?.name || 'this actor'}'s Pocket · inspection mode`)
    page.append(bubbles, inspect)
    return page
  }

  if (availability.state === 'local' && !host.manualOverride) {
    const presence = el('div', 'lp-conversation-status', `${directContact?.name || titleText} ${LOCAL_COPY[availability.reason]}`)
    presence.dataset.currentPresence = 'true'; bubbles.append(presence)
    page.appendChild(bubbles)
    return page
  }

  const compose = el('form', 'lp-compose')
  const sparkle = replyBusy ? button('■', 'lp-button lp-button-icon lp-reply-stop') : scenePresent || conversation.pause
    ? button('⋯', 'lp-button lp-button-icon lp-manual-reply')
    : host.iconButton('sparkle', '상대 답장 하나 생성')
  const selectedGroupSpeaker = conversation.kind === 'group' && memberActorIds.includes(host.selectedGroupSpeakerId) ? host.selectedGroupSpeakerId : 'auto'
  const selectedGroupActor = selectedGroupSpeaker === 'auto' ? null : resolvePocketActor(host.state, selectedGroupSpeaker)
  const generationLabel = conversation.kind === 'group' ? selectedGroupActor ? `Generate one reply from ${selectedGroupActor.name}` : '다음 자연스러운 그룹 메시지 생성' : '상대 답장 하나 생성'
  sparkle.setAttribute('aria-label', scenePresent ? '상대가 있는 동안 수동으로 답장 생성' : conversation.pause ? '일시정지된 대화에서 수동으로 답장 생성' : generationLabel)
  sparkle.title = scenePresent ? '수동 답장 — 이 상대는 지금 너와 함께 있음' : conversation.pause ? '수동 답장 — 대화 일시정지됨' : generationLabel
  if (replyBusy) {
    sparkle.setAttribute('aria-label', '답장 생성 중지')
    sparkle.title = '답장 생성 중지'
  }
  sparkle.disabled = !host.generationAvailable && !replyBusy
  const speakerMenu = el('details', 'lp-speaker-menu')
  if (conversation.kind === 'group') {
    const summary = el('summary', '', selectedGroupActor ? `Next reply: ${selectedGroupActor.name} ×` : `${memberActorIds.length} participants · Auto speaker`)
    const sheet = el('div', 'lp-speaker-sheet')
    sheet.appendChild(el('strong', '', '누가 답하나요?'))
    const auto = button(`${selectedGroupSpeaker === 'auto' ? '✓ ' : ''}Auto`, 'lp-speaker-option')
    auto.addEventListener('click', () => { speakerMenu.open = false; host.selectGroupSpeaker(conversation.id, 'auto') })
    sheet.appendChild(auto)
    for (const actorId of memberActorIds) {
      const actor = resolvePocketActor(host.state, actorId)
      if (!actor) continue
      const option = button(`${selectedGroupSpeaker === actor.actorId ? '✓ ' : ''}${actor.name}`, 'lp-speaker-option')
      option.addEventListener('click', () => { speakerMenu.open = false; host.selectGroupSpeaker(conversation.id, actor.actorId) })
      sheet.appendChild(option)
    }
    speakerMenu.append(summary, sheet)
  } else speakerMenu.hidden = true
  sparkle.addEventListener('click', () => replyBusy ? host.cancelReply(conversation.id) : host.generateReply(conversation.id, conversation.kind === 'group' ? selectedGroupSpeaker : counterpartIds[0]))
  const textarea = el('textarea', 'lp-textarea'); textarea.rows = 1; textarea.placeholder = '메시지…'; textarea.value = host.draft
  textarea.dataset.pocketComposer = conversation.id
  const resizeComposer = () => {
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 112)}px`
    textarea.style.overflowY = textarea.scrollHeight > 112 ? 'auto' : 'hidden'
  }
  textarea.addEventListener('focus', () => host.composerState(conversation.id, true))
  textarea.addEventListener('input', () => { host.updateDraft(conversation.id, textarea.value); host.composerState(conversation.id, true); resizeComposer() })
  textarea.addEventListener('blur', () => host.composerState(conversation.id, false))
  const submit = host.iconButton('send', '메시지 보내기')
  submit.type = 'submit'
  textarea.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
    event.preventDefault()
    compose.requestSubmit()
  })
  textarea.setAttribute('aria-label', '메시지')
  const inputShell = el('div', 'lp-compose-input')
  if (host.attach) {
    const attach=button('','lp-compose-attach');attach.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';attach.type='button';attach.setAttribute('aria-label','메시지에 첨부');attach.title='대화에 첨부';attach.setAttribute('aria-haspopup','menu');attach.setAttribute('aria-expanded','false')
    attach.onclick=()=>host.attach!(conversation.id);inputShell.append(attach)
  }
  inputShell.append(textarea, submit)
  compose.append(sparkle, inputShell)
  compose.addEventListener('submit', (event) => {
    event.preventDefault()
    const message = inputValue(textarea)
    if (!message) return
    host.send('lumiphone:action', { action: 'message', payload: { conversationId: conversation.id, text: message, sender: 'persona', explicitRemoteOverride: host.manualOverride } })
    textarea.value = ''
    host.updateDraft(conversation.id, '')
    resizeComposer()
  })
  const composerStack = el('div', 'lp-compose-stack')
  if(host.stickerTray?.nodeType===1)composerStack.append(host.stickerTray)
  if (conversation.kind === 'group') composerStack.appendChild(speakerMenu)
  composerStack.appendChild(compose)
  page.append(bubbles, composerStack)
  requestAnimationFrame(() => {
    if (!page.isConnected || !bubbles.isConnected) return
    resizeComposer()
    const targetId = host.scrollToMessageId === undefined ? host.selectedMessageId : host.scrollToMessageId
    const selected = targetId ? [...bubbles.querySelectorAll<HTMLElement>('[data-message-id]')].find(node => node.dataset.messageId === targetId) : undefined
    if (selected) centerMessageInThread(bubbles, selected)
    else if (!host.preserveThreadScroll) bubbles.scrollTop = bubbles.scrollHeight
  })
  return page
}
