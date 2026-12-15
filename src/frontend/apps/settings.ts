import { contextCategories, roleplayDelivery, promptReview, trackerMacros } from './context-settings.js'
import type { PromptDeliverySettings, PocketPromptReview } from '../../domain/prompt-delivery.js'
import { POCKET_REASONING_OPTIONS } from '../../domain/reasoning.js'
import type { ChatPocketPersona, DevicePreferences, PhoneCapabilities, PhonePalette, PhoneSettings, PhoneState, PocketContextDiagnostics, PocketGenerationInfo, PocketOperationProgress, PocketResolvedWallpapers, SwarmVisualProfile } from '../../types.js'
import { personaWallpaperActive } from '../../domain/wallpaper-scope.js'
import { normalizePreferences, themePalette } from '../../domain/preferences.js'
import { SAMPLER_FIELDS } from '../../domain/samplers.js'
import type { IdentityProfile } from '../../domain/identity-profiles.js'
import { identityProfileControls } from '../components/identity-profiles.js'
import { builtinWallpaperUrl } from '../../domain/wallpapers.js'
import { normalizeJevSettings } from '../../domain/jev.js'
import { controlRow, disclosure, fieldBlock, outgoingSurface } from '../components/ui.js'
import { button, el } from '../shared.js'
import { resolvePocketTouchScrollMode } from '../touch-scroll.js'
import type { PageAction } from '../shared.js'
import { wallpaperImageControl } from '../components/image-picker.js'
import type { PocketImageTarget } from '../components/image-picker.js'
import type { PocketLoreRetrievalLog, PocketImageDiagnosticEntry } from '../../types.js'
import type { FreeformPersona } from '../../domain/freeform.js'
import type { FreeformSession } from '../../domain/freeform.js'
import { ttsSettings } from '../components/tts-settings.js'

type Page = { page: HTMLDivElement; content: HTMLDivElement }
type ActivePersona = { id: string; name: string } | null

export interface SettingsViewHost {
  chooseIconPack?(scope?:'persona'):void
  freeformSession?: FreeformSession | null
  appearanceBases?: FreeformPersona[]
  loreLogs?: PocketLoreRetrievalLog[] | null
  imageDiagnostics?: PocketImageDiagnosticEntry[] | null
  loadImageDiagnostics?(): void
  clearImageDiagnostics?(): void
  loadLoreLogs?(): void
  renameFreeform?(name: string): void
  chooseFreeform?(): void
  copyFreeformToChat?(): void
  identityProfiles?: IdentityProfile[]
  draft: DevicePreferences
  jevKeyConfigured?: boolean
  state: PhoneState
  section: string
  activePersona: ActivePersona
  capabilities: PhoneCapabilities | null
  imageConnections?: Array<{ id: string; name: string }>
  swarmProfile: SwarmVisualProfile | null
  generation: PocketGenerationInfo | null
  resolvedWallpapers: PocketResolvedWallpapers
  promptDraft?: PromptDeliverySettings
  promptPending?: boolean
  promptReview?: PocketPromptReview | null
  promptReviewPending?: boolean
  promptReviewError?: string
  updatePromptDraft?(draft: PromptDeliverySettings): void
  savePromptDraft?(draft: PromptDeliverySettings): void
  loadPromptReview?(): void
  openTrackerSettings?(): void
  contextPreview: PocketContextDiagnostics | null
  personaPreview: ChatPocketPersona | null
  operations: Map<string, PocketOperationProgress>
  page(title: string, subtitle?: string, action?: PageAction): Page
  update(preferences: DevicePreferences, options?: { persist?: boolean; resize?: boolean }): void
  navigate(section: string): void
  send(type: string, payload?: Record<string, unknown>): string
  requestPermissions(): void
  showError(message: string): void
  rerender(): void
  onCleanup?(cleanup: () => void): void
  resumeSetup?(): void
  chooseImage(target: PocketImageTarget, mode: 'gallery' | 'upload' | 'url'): void
  mountModelCombobox(target: HTMLElement, options: { value: string; connection: { kind: 'llm' | 'image'; id?: string }; disabled?: boolean; onChange(value: string): void }): () => void
}

function clone(value: DevicePreferences): DevicePreferences { return structuredClone(value) }

function row(label: string, detail = ''): HTMLDivElement {
  const node = el('div', 'lp-row-between lp-setting-row')
  const copy = el('span'); copy.append(el('strong', '', label)); if (detail) copy.append(el('span', 'lp-copy', detail))
  node.appendChild(copy)
  return node
}

function toggle(label: string, initial: boolean, update: (value: boolean) => void, detail = ''): HTMLDivElement {
  const node = row(label, detail)
  node.dataset.setting = label.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const control = button('', 'lp-toggle'); control.setAttribute('aria-pressed', String(initial)); control.setAttribute('aria-label', label)
  control.addEventListener('click', () => {
    const next = control.getAttribute('aria-pressed') !== 'true'
    control.setAttribute('aria-pressed', String(next)); update(next)
  })
  node.appendChild(control)
  return node
}

function color(label: string, value: string, update: (value: string) => void): HTMLDivElement {
  const node = row(label)
  node.dataset.setting = label.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const control = el('input', 'lp-color-input'); control.type = 'color'; control.value = /^#[0-9a-f]{6}$/i.test(value) ? value : '#8b7dff'
  control.setAttribute('aria-label', label)
  control.addEventListener('input', () => update(control.value)); node.appendChild(control)
  return node
}

/** Both appearance scopes expose the same palette; only the supplied update owns state. */
function themeColorControls(palette: PhonePalette, update: (key: keyof PhonePalette, value: string) => void) {
  const inputs = new Map<keyof PhonePalette, HTMLInputElement>()
  const control = (label: string, key: keyof PhonePalette, accessibleLabel = label) => {
    const node = color(label, palette[key], value => update(key, value))
    const input = node.querySelector('input')!
    input.setAttribute('aria-label', accessibleLabel)
    node.dataset.setting = accessibleLabel.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    inputs.set(key, input)
    return node
  }
  const accent = control('강조색', 'accent')
  accent.classList.add('lp-accent-control')
  const body = el('div', 'lp-palette-sections')
  const bezel = control('베젤', 'bezel')
  bezel.classList.add('lp-palette-bezel')
  body.append(bezel)
  const groups: Array<[string, Array<[string, keyof PhonePalette, string]>]> = [
    ['인터페이스', [['배경', 'background', 'UI background'], ['표면', 'surface', 'UI surface'], ['텍스트', 'text', 'UI text']]],
    ['Home', [['위', 'wallpaperPrimary', '홈 위'], ['아래', 'wallpaperSecondary', '홈 아래']]],
    ['채팅', [['위', 'chatPrimary', '채팅 위'], ['아래', 'chatSecondary', '채팅 아래']]],
  ]
  for (const [label, entries] of groups) {
    const group = el('section', 'lp-palette-group')
    group.setAttribute('aria-label', `${label} colors`)
    const grid = el('div', 'lp-palette-grid')
    for (const [name, key, accessibleLabel] of entries) grid.append(control(name, key, accessibleLabel))
    group.append(el('h3', 'lp-palette-heading', label), grid)
    body.append(group)
  }
  const advanced = disclosure('고급 테마 색상', body)
  advanced.classList.add('lp-palette-disclosure')
  return {
    accent, advanced,
    sync(next: PhonePalette) { for (const [key, input] of inputs) input.value = next[key] },
  }
}

function slider(label: string, value: number, min: number, max: number, step: number, format: (value: number) => string, update: (value: number) => void, detail = ''): HTMLLabelElement {
  const node = el('label', 'lp-slider-setting'); const head = el('span', 'lp-row-between'); const display = el('strong', '', format(value))
  node.dataset.setting = label.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  head.append(el('span', 'lp-title', label), display)
  const control = el('input'); control.type = 'range'; control.min = String(min); control.max = String(max); control.step = String(step); control.value = String(value)
  control.addEventListener('input', () => { const next = Number(control.value); display.textContent = format(next); update(next) })
  node.append(head, control); if (detail) node.append(el('span', 'lp-copy', detail)); return node
}

function categories(host: SettingsViewHost): HTMLDivElement {
  const { page, content } = host.page('설정', '기기 전체 설정')
  content.classList.add('lp-settings-list')
  const entries = [
    ...(host.freeformSession ? [['freeform', 'Freeform', '상태 통합·롤플레이 배경·세션 제어']] : []),
    ['personalization', '개인화', '테마·배경화면·페르소나'],
    ['messages', 'Messages', '답장·앰비언트 문자·롤플레이 맥락'],
    ['context', '맥락', '소스·프롬프트 검토·주입 깊이·매크로'],
    ['generation', 'Pocket 생성', '모델 소스·연결 진단'],
    ['jev', '트래커 저지', 'LLM or TypeSafe Jev decisions'],
    ['camera', '카메라 & Swarm Studio', '비주얼 프로필·매크로 진단'],
    ['notifications', '알림', '종류·미리보기·푸시·소리'],
    ['permissions', '권한', 'Lumiverse 기능 접근'],
    ['data', '데이터 & 백업', '내보내기·가져오기·초기화'],
  ]
  for (const [id, label, detail] of entries) {
    const open = button('', 'lp-card lp-settings-category'); open.dataset.settingsCategory = id
    const copy = el('span'); copy.append(el('strong', '', label), el('span', 'lp-copy', detail))
    open.append(copy, el('span', 'lp-settings-chevron', '›')); open.addEventListener('click', () => host.navigate(id)); content.appendChild(open)
  }
  return page
}

function appearance(host: SettingsViewHost): HTMLDivElement {
  let settings = clone(host.draft)
  const commit = (mutate: (next: DevicePreferences) => void, options?: { persist?: boolean; resize?: boolean }) => { const next = clone(settings); mutate(next); settings = normalizePreferences(next); host.update(settings, options); updatePreview() }
  const { page, content } = host.page('모양', '기기 기본값')
  const themes = el('section', 'lp-card lp-settings-section'); themes.append(el('div', 'lp-eyebrow', '테마'))
  const inline = el('select', 'lp-select'); inline.setAttribute('aria-label', '인라인 폰 모양')
  for (const [value, label] of [['cards', '장면 카드'], ['phone', '전체 폰']] as const) {
    const option = el('option', '', label); option.value = value; option.selected = (settings.inlineAppearance || 'cards') === value; inline.append(option)
  }
  inline.addEventListener('change', () => commit(next => { next.inlineAppearance = inline.value === 'phone' ? 'phone' : 'cards' }))
  content.append(fieldBlock('산문 속 폰 이벤트', inline), el('p', 'lp-copy', 'Choose compact scene cards or a miniature phone. This does not change who can write your character.'))
  const themeRow = el('div', 'lp-theme-grid')
  for (const [name, wallpaper] of [['midnight', 'moonrise'], ['porcelain', 'coastal'], ['rose', 'sunset'], ['forest', 'forest'], ['pink', 'pink-hearts'], ['custom', '']] as const) {
    const dot = button('', 'lp-theme-preview'); dot.title = name === 'rose' ? '선셋' : name; dot.dataset.theme = name; dot.setAttribute('aria-label', ({ midnight: '블랙·바이올렛 팔레트', porcelain: '라이트 뉴트럴 팔레트', rose: '부드러운 오렌지 강조의 선셋 팔레트', forest: '블랙·민트 팔레트', pink: '버블껌 핑크 팔레트', custom: '커스텀 팔레트' })[name])
    dot.style.setProperty('--theme-color', name === 'custom' ? settings.colors.accent : themePalette(name).accent)
    const miniature = el('span', 'lp-theme-miniature'); miniature.style.backgroundImage = wallpaper ? 'url(' + JSON.stringify(builtinWallpaperUrl(wallpaper)) + ')' : ''
    miniature.append(el('span', '', '9:41'), el('span', 'lp-theme-miniature-dock', '● ● ●')); dot.append(miniature); if (name === 'custom') dot.append(el('span', 'lp-theme-custom-label', '커스텀')); const selected = el('span', 'lp-theme-selected', '✓'); selected.setAttribute('aria-hidden', 'true'); dot.append(selected)
    dot.setAttribute('aria-pressed', String(settings.theme === name))
    dot.addEventListener('click', () => commit((next) => { next.theme = name; if (name !== 'custom') { next.colors = themePalette(name); next.homeWallpaper = { ...next.homeWallpaper, source: { kind: 'builtin', wallpaperId: wallpaper }, fit: 'cover', focalX: .5, focalY: .5 } } }))
    themeRow.appendChild(dot)
  }
  themes.appendChild(themeRow)
  const paletteControls = themeColorControls(settings.colors, (key, value) => commit(next => { next.theme = 'custom'; next.colors[key] = value }))
  const wallpapers = el('section', 'lp-card lp-settings-section')
  wallpapers.append(
    el('div', 'lp-eyebrow', '배경화면 이미지'),
    wallpaperImageControl('홈 배경화면', 'device-home', settings.homeWallpaper, host.resolvedWallpapers.deviceHome, {
      choose: host.chooseImage, change: (wallpaper) => commit((next) => { next.homeWallpaper = wallpaper }),
    }),
    wallpaperImageControl('채팅 배경화면', 'device-chat', settings.chatWallpaper, host.resolvedWallpapers.deviceChat, {
      choose: host.chooseImage, change: (wallpaper) => commit((next) => { next.chatWallpaper = wallpaper }),
    }),
  )
  const independent=toggle('모바일·데스크톱 배율 독립',settings.independentUiScale,value=>{commit(next=>{next.independentUiScale=value});host.rerender()},'모바일과 데스크톱에 다른 인터페이스 크기를 사용해요. 끄면 공유 크기로 돌아가요.')
  independent.querySelector('button')!.dataset.appearanceFocus='platform-scale'
  const scaleCard = el('section', 'lp-card lp-settings-section'); scaleCard.append(el('div', 'lp-eyebrow', '크기'))
  const presets = el('div', 'lp-row')
  for (const [label, value] of [['컴팩트', .8], ['기본값', 1], ['크게', 1.2]] as const) { const preset = button(label, 'lp-chip'); preset.setAttribute('aria-pressed', String(settings.uiScale === value)); preset.addEventListener('click', () => commit((next) => { next.uiScale = value })); presets.appendChild(preset) }
  scaleCard.append(
    ...(settings.independentUiScale?[]:[presets]),
    independent,
    ...(settings.independentUiScale ? [slider('모바일 인터페이스 크기',settings.mobileUiScale,.7,1.3,.05,value=>`${Math.round(value*100)}%`,value=>commit(next=>{next.mobileUiScale=value})),slider('데스크톱 인터페이스 크기',settings.desktopUiScale,.7,1.3,.05,value=>`${Math.round(value*100)}%`,value=>commit(next=>{next.desktopUiScale=value}))] : []),
    ...(settings.independentUiScale?[]:[slider('인터페이스 크기', settings.uiScale, .7, 1.3, .05, (value) => `${Math.round(value * 100)}%`, (value) => commit((next) => { next.uiScale = value }), 'Scales Pocket primitives and density on desktop and mobile. It never shrinks the mobile viewport.')]),
    slider('데스크톱 폰 오프셋', settings.desktopPhoneOffset, 0, 160, 4, value => `${value}px`, value => commit(next => { next.desktopPhoneOffset = value }, { resize: true }), '데스크톱 폰과 도킹 가장자리 사이에 여백을 추가해요.'),
    slider('데스크톱 폰 크기', settings.handsetScale, .8, 1.25, .05, (value) => `${Math.round(value * 100)}%`, (value) => commit((next) => { next.handsetScale = value }, { resize: true }), '데스크톱의 물리 9:18.4 핸드셋에만 적용돼요.'),
  )
  const motion = el('section', 'lp-card lp-settings-section'); motion.append(el('div', 'lp-eyebrow', '모션'))
  const animation = el('select', 'lp-select')
  for (const value of ['spring', 'slide', 'fade', 'none']) { const option = el('option', '', value[0].toUpperCase() + value.slice(1)); option.value = value; option.selected = settings.animation === value; animation.appendChild(option) }
  animation.addEventListener('change', () => commit((next) => { next.animation = animation.value as PhoneSettings['animation'] }))
  motion.append(fieldBlock('애니메이션', animation), slider('애니메이션 길이', settings.animationDurationMs, 0, 700, 20, (value) => `${value} ms`, (value) => commit((next) => { next.animationDurationMs = value })), toggle('모션 줄이기', settings.reducedMotion, (value) => commit((next) => { next.reducedMotion = value })))
  const dockSide = el('select', 'lp-input'); dockSide.setAttribute('aria-label', '데스크톱 폰 위치')
  for (const [value, label] of [['left', '왼쪽'], ['right', '오른쪽']] as const) {
    const option = el('option', '', label); option.value = value; dockSide.append(option)
  }
  dockSide.value = settings.desktopDockSide
  dockSide.addEventListener('change', () => commit(next => { next.desktopDockSide = dockSide.value === 'right' ? 'right' : 'left' }))
  content.append(fieldBlock('데스크톱 폰 위치', dockSide), el('p', 'lp-copy', '데스크톱 핸드셋이 채팅의 어느 쪽에 열릴지 선택해요. 모바일은 전체화면 유지.'))
  const scrolling = toggle('네이티브 터치 스크롤', resolvePocketTouchScrollMode(settings.nativeTouchScrollMode) === 'native', (value) => commit((next) => { next.nativeTouchScrollMode = value ? 'native' : 'guarded' }), 'On by default on iPhone. Turn off to restore the scroll guard. Requires the Lumiverse Spindle touch scroll API; this choice can be saved before the mobile widget opens.')
  const custom = el('section', 'lp-card lp-settings-section'); custom.append(el('div', 'lp-eyebrow', '고급 커스텀 CSS'), el('p', 'lp-copy', 'Scoped separately to this Pocket surface and its inline artifacts. Stable hooks include data-pocket-app, data-pocket-thread, data-message-id, data-settings-category, and data-setting.'))
  const css = el('textarea', 'lp-textarea lp-code-input'); css.value = settings.customCss; css.placeholder = '.lp-bubble { border-radius: 12px; }'; css.addEventListener('input', () => commit((next) => { next.customCss = css.value }, { persist: false }))
  const apply = button('커스텀 CSS 적용', 'lp-button'); apply.addEventListener('click', () => commit((next) => { next.customCss = css.value }))
  custom.append(css, apply)
  const preview = el('div', 'lp-theme-live')
  preview.style.background = settings.colors.background; preview.style.color = settings.colors.text
  preview.append(el('strong', 'lp-theme-preview-header', 'Alex'), el('span', 'lp-copy', '메시지 · 온라인'))
  const incoming = el('span', 'lp-theme-preview-incoming', '퇴근하고 커피?'); preview.append(incoming)
  const sample = el('span', 'lp-message-surface', '곧 봐요.'); sample.style.background = outgoingSurface(settings.colors.accent); sample.style.color = '#fff'
  preview.append(sample)
  const updatePreview = () => {
    preview.style.background = settings.colors.background
    preview.style.color = settings.colors.text
    sample.style.background = outgoingSurface(settings.colors.accent)
    incoming.style.background = settings.colors.surface
    paletteControls.sync(settings.colors)
    for (const choice of themeRow.querySelectorAll('button')) choice.setAttribute('aria-pressed', String(choice.dataset.theme === settings.theme))
    themeRow.querySelector<HTMLButtonElement>('button[title="custom"]')?.style.setProperty('--theme-color', settings.colors.accent)
  }
  const iconPacks=button('아이콘 팩','lp-button');iconPacks.dataset.iconPackLauncher='true';iconPacks.onclick=()=>host.chooseIconPack?.()
  content.append(preview, themes, paletteControls.accent, paletteControls.advanced, iconPacks, wallpapers, scaleCard, motion, scrolling, disclosure('커스텀 CSS', custom)); return page
}

function persona(host: SettingsViewHost): HTMLDivElement {
  const profile = host.state.pocketPersona
  const { page, content } = host.page('페르소나 & 기기', profile.displayName || host.activePersona?.name || 'Pocket 프로필')
  const authorship = el('select', 'lp-select'); authorship.setAttribute('aria-label', '캐릭터 작성 주체')
  for (const [value, label] of [['roleplay', '롤플레이 — 내 쪽은 내가 씀'], ['impersonation', '대리 작성 — AI가 내 쪽도 쓸 수 있음']] as const) {
    const option = el('option', '', label); option.value = value; option.selected = (host.state.setup.authorship || 'roleplay') === value; authorship.append(option)
  }
  authorship.addEventListener('change', () => host.send('lumiphone:set_authorship', { authorship: authorship.value }))
  content.append(fieldBlock('네 캐릭터는 누가 쓰나요?', authorship), el('p', 'lp-copy', '이 채팅에 적용돼요. Pocket 내 수동 전송은 항상 가능해요.'))
  const identity = el('section', 'lp-card lp-settings-section')
  identity.append(el('div', 'lp-eyebrow', '이 폰은 누가 쓰나요?'))
  const source = el('select', 'lp-select')
  for (const [value, label] of [['lumiverse', 'Lumiverse 페르소나 따름'], ['manual', 'Pocket 프로필 사용']] as const) {
    const option = el('option', '', label); option.value = value; option.selected = profile.source === value || (profile.source === 'generated' && value === 'manual'); source.appendChild(option)
  }
  if (host.freeformSession) { source.value = 'manual'; source.disabled = true }
  const name = el('input', 'lp-input'); name.placeholder = '표시 이름'; name.value = profile.displayName
  const pronouns = el('input', 'lp-input'); pronouns.placeholder = '대명사'; pronouns.value = profile.pronouns
  const role = el('input', 'lp-input'); role.placeholder = '역할'; role.value = profile.role
  const phoneProfile = profile.phoneProfile || { personality: '', appearance: '', textingStyle: '' }
  const personality = el('textarea', 'lp-textarea'); personality.placeholder = '성격 — 대화를 형성하는 안정적 특성'; personality.value = phoneProfile.personality
  const appearance = el('textarea', 'lp-textarea'); appearance.placeholder = '최소 외형 — 문자할 가치가 있는 알아볼 만한 디테일만'; appearance.value = phoneProfile.appearance
  const textingStyle = el('textarea', 'lp-textarea'); textingStyle.placeholder = '문자 습관 — 대소문자, 문장부호, 슬랭/말투, 이모지/카오모지 버릇, 메시지 길이…'; textingStyle.value = phoneProfile.textingStyle
  const canAppear = toggle('폰 참가자로 표시 가능', profile.canAppear, () => {}, '기본은 꺼짐. 활성 페르소나는 연락처로 가져오지 않아요.')
  const fields = el('div', 'lp-fields')
  fields.append(
    fieldBlock('이름', name), fieldBlock('대명사', pronouns), fieldBlock('역할', role),
    fieldBlock('성격', personality), fieldBlock('최소 외형', appearance), fieldBlock('문자 습관', textingStyle),
    canAppear,
  )
  const syncDisabled = () => {
    const disabled = source.value === 'lumiverse'
    for (const control of [name, pronouns, role]) control.disabled = disabled
    // Pocket phone-profile fields are an overlay and remain editable while following Lumiverse Persona.
    canAppear.querySelector('button')!.toggleAttribute('disabled', disabled)
  }
  source.addEventListener('change', syncDisabled); syncDisabled()
  const actions = el('div', 'lp-row')
  const personaOperation = [...host.operations.values()].find((entry) => entry.task === 'persona-profile' && entry.phase !== 'complete' && entry.phase !== 'error')
  const describe = button(personaOperation ? '보강 중…' : 'LLM으로 보강', 'lp-button lp-button-quiet')
  describe.disabled = !host.capabilities?.generation || Boolean(personaOperation)
  const stop = button('보강 중지', 'lp-button lp-button-danger')
  stop.hidden = !personaOperation
  if (personaOperation) { stop.dataset.operationStop = personaOperation.requestId; describe.dataset.operationAction = personaOperation.requestId }
  stop.addEventListener('click', () => host.send('lumiphone:cancel_persona_generation', { operationRequestId: stop.dataset.operationStop }))
  let personaProgress: HTMLDivElement | null = null
  const mountPersonaProgress = (requestId: string, message = '폰 프로필 보강 중…') => {
    personaProgress?.remove()
    personaProgress = el('div', 'lp-operation-progress')
    personaProgress.dataset.operationRequest = requestId
    personaProgress.dataset.phase = 'generating'
    personaProgress.setAttribute('role', 'status')
    const label = el('strong', '', message); label.dataset.operationMessage = 'true'
    personaProgress.append(el('span', 'lp-indeterminate'), label)
    identity.appendChild(personaProgress)
  }
  describe.addEventListener('click', () => {
    describe.disabled = true
    describe.textContent = '보강 중…'
    const requestId = host.send('lumiphone:generate_pocket_persona')
    describe.dataset.operationAction = requestId
    stop.dataset.operationStop = requestId; stop.hidden = false; actions.append(stop)
    mountPersonaProgress(requestId)
  })
  const save = button('프로필 저장', 'lp-button'); save.addEventListener('click', () => host.send('lumiphone:save_pocket_persona', {
    followLumiverse: source.value === 'lumiverse',
    persona: {
      ...profile,
      source: source.value,
      displayName: name.value.trim(),
      pronouns: pronouns.value.trim(),
      role: role.value.trim(),
      phoneProfile: {
        personality: personality.value.trim(),
        appearance: appearance.value.trim(),
        textingStyle: textingStyle.value.trim(),
      },
      canAppear: canAppear.querySelector('button')?.getAttribute('aria-pressed') === 'true',
    },
  }))
  actions.append(describe, save, stop); identity.append(source, fields, actions)
  if (personaOperation) mountPersonaProgress(personaOperation.requestId, personaOperation.message)
  if (host.personaPreview) {
    const preview = el('section', 'lp-card lp-settings-section'); preview.dataset.pocketPersonaPreview = 'true'
    const generatedPhone = host.personaPreview.phoneProfile || { personality: '', appearance: '', textingStyle: '' }
    preview.append(
      el('div', 'lp-eyebrow', '생성된 폰 프로필'),
      el('strong', '', host.personaPreview.displayName),
      el('p', 'lp-copy', [host.personaPreview.pronouns, host.personaPreview.role].filter(Boolean).join(' · ')),
      generatedPhone.personality ? el('p', 'lp-copy', `Personality: ${generatedPhone.personality}`) : el('span'),
      generatedPhone.appearance ? el('p', 'lp-copy', `Appearance: ${generatedPhone.appearance}`) : el('span'),
      generatedPhone.textingStyle ? el('p', 'lp-copy', `Texting: ${generatedPhone.textingStyle}`) : el('span'),
    )
    const use = button('프로필 사용', 'lp-button'); use.addEventListener('click', () => host.send('lumiphone:save_pocket_persona', { persona: host.personaPreview })); preview.appendChild(use); identity.appendChild(preview)
  }
  content.appendChild(identity)
  content.append(identityProfileControls(host.identityProfiles || [], 'persona', undefined, host.send, () => ({ name: name.value, pronouns: pronouns.value, role: role.value, identityBrief: profile.identityBrief, phoneProfile: { personality: personality.value, appearance: appearance.value, textingStyle: textingStyle.value } })))
  if (!host.activePersona) return page
  const active = host.activePersona
  if (host.freeformSession) {
    const session=host.freeformSession, base=el('select','lp-select')
    for (const persona of host.appearanceBases || []) base.append(new Option(persona.name,persona.id))
    const baseId=session.appearanceBasePersonaId || session.personaId
    if (!Array.from(base.options).some(o=>o.value===baseId)) base.append(new Option(session.personaName,baseId))
    base.value=baseId; base.dataset.appearanceScope='base'
    base.onchange=()=>host.send('lumiphone:freeform_appearance',{basePersonaId:base.value,independent:session.independentStyling===true})
    content.append(fieldBlock('기본 페르소나 스타일',base,'Shared styling follows this Persona ID. Editing it updates every phone following the same base.'))
    const independent=toggle('세션 스타일 독립',session.independentStyling===true,value=>host.send('lumiphone:freeform_appearance',{basePersonaId:base.value,independent:value}),'Decouple this session’s theme, wallpapers, and CSS from the base Persona. Turn off to follow the base again.')
    independent.querySelector('button')!.dataset.appearanceScope='independent';content.append(independent)
  }
  const current = host.draft.personaAppearance[active.id] || {
    enabled: false, theme: host.draft.theme, colors: clone(host.draft).colors, customCss: '',
    homeWallpaper: { ...structuredClone(host.draft.homeWallpaper), source: null },
    chatWallpaper: { ...structuredClone(host.draft.chatWallpaper), source: null },
  }
  const commit = (mutate: (value: typeof current) => void, persist = true) => { const next = clone(host.draft); const value = structuredClone(next.personaAppearance[active.id] || current); mutate(value); next.personaAppearance[active.id] = value; host.update(next, { persist }); paletteControls.sync(value.colors); theme.value=value.theme }
  const card = el('section', 'lp-card lp-settings-section')
  card.append(el('div', 'lp-eyebrow', host.freeformSession ? '세션 모양' : '페르소나 외형'), toggle(`Enable for ${active.name}`, current.enabled, (value) => commit((item) => { item.enabled = value }), '모양만 적용; 연결과 알림은 기기 전체에 유지돼요.'))
  const theme = el('select', 'lp-select')
  for (const themeName of ['midnight', 'porcelain', 'rose', 'forest', 'pink', 'custom'] as const) { const option = el('option', '', themeName === 'rose' ? '선셋' : themeName); option.value = themeName; option.selected = current.theme === themeName; theme.appendChild(option) }
  theme.addEventListener('change', () => commit((item) => { item.theme = theme.value as PhoneSettings['theme']; if (item.theme !== 'custom') item.colors = themePalette(item.theme) }))
  const paletteControls = themeColorControls(current.colors, (key, value) => commit(item => { item.theme = 'custom'; item.colors[key] = value }))
  const personaWallpapers = el('section', 'lp-settings-section')
  personaWallpapers.append(
    wallpaperImageControl(`${active.name} home`, 'persona-home', current.homeWallpaper, host.resolvedWallpapers.personaHome, {
      choose: host.chooseImage, change: (wallpaper) => commit((item) => { item.homeWallpaper = wallpaper; item.homeWallpaperEnabled = true }),
      inherited:!personaWallpaperActive(current,'home'),defaultResolved:host.resolvedWallpapers.deviceHome,
      inherit:()=>commit(item=>{item.homeWallpaper={...item.homeWallpaper,source:null};item.homeWallpaperEnabled=false}),
    }),
    wallpaperImageControl(`${active.name} chat`, 'persona-chat', current.chatWallpaper, host.resolvedWallpapers.personaChat, {
      choose: host.chooseImage, change: (wallpaper) => commit((item) => { item.chatWallpaper = wallpaper; item.chatWallpaperEnabled = true }),
      inherited:!personaWallpaperActive(current,'chat'),defaultResolved:host.resolvedWallpapers.deviceChat,
      inherit:()=>commit(item=>{item.chatWallpaper={...item.chatWallpaper,source:null};item.chatWallpaperEnabled=false}),
    }),
  )
  const css = el('textarea', 'lp-textarea lp-code-input'); css.placeholder = host.freeformSession ? '세션 범위 Pocket CSS' : '페르소나 범위 Pocket CSS'; css.value = current.customCss; css.addEventListener('input', () => commit((item) => { item.customCss = css.value }, false))
  const apply = button(host.freeformSession ? '세션 CSS 적용' : '페르소나 CSS 적용', 'lp-button'); apply.addEventListener('click', () => commit((item) => { item.customCss = css.value }))
  const iconPacks=button('아이콘 팩','lp-button');iconPacks.dataset.iconPackLauncher='true';iconPacks.onclick=()=>host.chooseIconPack?.('persona')
  card.append(fieldBlock('테마', theme), paletteControls.accent, paletteControls.advanced, iconPacks, personaWallpapers, disclosure(host.freeformSession ? '세션 커스텀 CSS' : '페르소나 커스텀 CSS', css, apply)); content.appendChild(card); return page
}

function messages(host: SettingsViewHost): HTMLDivElement {
  let settings = clone(host.draft); const commit = (mutate: (next: DevicePreferences) => void) => { const next = clone(settings); mutate(next); settings = normalizePreferences(next); host.update(settings) }
  const { page, content } = host.page('Messages', '생성·맥락 브릿지')
  const voice = el('section', 'lp-card lp-settings-section')
  voice.append(el('div', 'lp-eyebrow', '미디어'), toggle('캐릭터 음성 메시지 허용', settings.voiceMessages !== false, value => commit(next => { next.voiceMessages = value }), 'Characters may send a voice message with a readable transcript. Tap Play to hear it with your chosen TTS.'))
  voice.append(ttsSettings(() => settings, commit, host.onCleanup))
  voice.append(toggle('캐릭터 사진 생성 허용', settings.characterPictures === true, value => commit(next => { next.characterPictures = value }), 'Characters may generate and send photos in direct and group chats. Uses your Camera image generation connection.'))
  content.append(voice)
  const replies = el('section', 'lp-card lp-settings-section'); replies.append(el('div', 'lp-eyebrow', '답장 동작'), toggle('사용자 DM 후 답장 결정', settings.autoReplyAfterSend, (value) => commit((next) => { next.autoReplyAfterSend = value })), el('p', 'lp-copy', 'When someone is on the way, 20 seconds without typing or a new phone message continues the main roleplay. Continue to arrival starts it immediately; idle time does not mark them Here.'))
  const cadence = el('select', 'lp-select'); for (const [value, label] of [['instant', '즉시'], ['quick', '빠르게'], ['natural', '자연스럽게'], ['relaxed', '느긋하게']] as const) { const option = el('option', '', label); option.value = value; option.selected = settings.replyCadence === value; cadence.appendChild(option) }; cadence.addEventListener('change', () => commit((next) => { next.replyCadence = cadence.value as DevicePreferences['replyCadence'] })); replies.append(fieldBlock('보내는 메시지 유예', cadence), el('p', 'lp-copy', 'Messages sent during this window form one burst and receive one reply decision. Typing or focusing the composer holds the decision.'))
  const ambient = el('select', 'lp-select'); for (const [value, label] of [['off', '끔'], ['sparse', '희소'], ['normal', '보통']] as const) { const option = el('option', '', label); option.value = value; option.selected = settings.ambientMessaging === value; ambient.appendChild(option) }; ambient.addEventListener('change', () => commit((next) => { next.ambientMessaging = ambient.value as DevicePreferences['ambientMessaging'] })); replies.append(fieldBlock('앰비언트 메시지', ambient), el('p', 'lp-copy', 'Controls how eager enrolled ambient chats are. In normal roleplay, opt a specific profile in from Contacts under Here/Away; in Freeform, opt the whole session in under Settings → Freeform. Sparse is conservative with longer cooldowns; Normal allows ordinary check-ins, follow-ups, questions, memes, and chatter.'))
  const ambientInterval = el('input', 'lp-input'); ambientInterval.type = 'number'; ambientInterval.min = '1'; ambientInterval.max = '240'; ambientInterval.step = '1'; ambientInterval.value = String(settings.ambientScheduleMinutes); ambientInterval.setAttribute('aria-label', '앰비언트 확인 간격 (분)'); ambientInterval.disabled = settings.ambientMessaging === 'off' || !settings.ambientScheduleEnabled; ambientInterval.addEventListener('change', () => { const value = Math.min(240, Math.max(1, Math.round(Number(ambientInterval.value) || 30))); ambientInterval.value = String(value); commit((next) => { next.ambientScheduleMinutes = value }) })
  const ambientScheduler = toggle('예약된 앰비언트 확인', settings.ambientScheduleEnabled, (value) => { commit((next) => { next.ambientScheduleEnabled = value }); ambientInterval.disabled = ambient.value === 'off' || !value }, 'Master clock for enrolled ambient profiles and Freeform sessions. Enrolled scopes keep their own timers even when their Pocket thread is not open. Each due check reaches the model once; it may still decide nobody should text.'); ambient.addEventListener('change', () => { ambientInterval.disabled = ambient.value === 'off' || !settings.ambientScheduleEnabled }); replies.append(ambientScheduler, fieldBlock('앰비언트 확인 간격 (실제 분)', ambientInterval))
  replies.append(toggle('턴 후 동기화 상태 표시', settings.showReconciliationStatus, (value) => commit((next) => { next.showReconciliationStatus = value }), 'Cosmetic only. Pocket still reconciles world state after eligible roleplay turns when this is hidden.'))
  const context = el('section', 'lp-card lp-settings-section'); context.append(el('div', 'lp-eyebrow', '롤플레이 맥락'))
  const mode = el('select', 'lp-select'); for (const [value, label] of [['off', '끔'], ['recent', 'Recent RP'], ['story', '스토리 맥락'], ['smart', 'Smart']] as const) { const option = el('option', '', label); option.value = value; option.selected = settings.roleplayContextMode === value; mode.appendChild(option) }; mode.addEventListener('change', () => commit((next) => { next.roleplayContextMode = mode.value as DevicePreferences['roleplayContextMode'] }))
  const explanations: Record<string, string> = {
    off: '꺼짐 — 폰 답장은 압축 액터 정체성과 Pocket 스레드만 사용해요.',
    recent: 'Recent RP — 확정된 Lumiverse 기록의 제한된 끝부분을 포함해요.',
    story: 'Story — includes Pocket timeline, trackers, weather, and pinned notes without transcript lines.',
    smart: 'Smart — combines Story with Recent RP when the conversation or current scene makes it relevant.',
  }
  const explanation = el('p', 'lp-copy', explanations[settings.roleplayContextMode]); mode.addEventListener('change', () => { explanation.textContent = explanations[mode.value] })
  const previewSelect = el('select', 'lp-select')
  for (const conversation of host.state.conversations) { const option = el('option', '', conversation.title); option.value = conversation.id; previewSelect.appendChild(option) }
  const preview = button('유효 맥락 미리보기', 'lp-button lp-button-quiet'); preview.disabled = !host.state.conversations.length; preview.addEventListener('click', () => host.send('lumiphone:preview_context', { conversationId: previewSelect.value }))
  context.append(mode, explanation, slider('최근 롤플레이 메시지', settings.recentRoleplayMessages, 0, 20, 1, String, (value) => commit((next) => { next.recentRoleplayMessages = value }), 'Recent RP와 결정적 Smart 모드가 쓰는, 제한된 확정 호스트-채팅 맥락.'), previewSelect, preview)
  if (host.contextPreview) {
    const diagnostic = host.contextPreview
    const details = el('details', 'lp-context-preview'); details.open = true; details.appendChild(el('summary', '', `Effective context · ~${diagnostic.estimatedTokens} tokens`))
    const stats = el('div', 'lp-context-stats')
    for (const [label, value] of [
      ['액터 정체성', `${diagnostic.actorIdentityChars} chars`],
      ['장면 스냅샷', `${diagnostic.sceneSnapshot.chars} chars · ${diagnostic.sceneSnapshot.stale ? 'stale' : 'current'} · turn ${diagnostic.sceneSnapshot.sourceMessageIndex}`],
      ['폰 스레드', `${diagnostic.phoneThread.count} messages · ${diagnostic.phoneThread.chars}/${diagnostic.phoneThread.budget} chars`],
      ['Recent RP', `${diagnostic.recentRoleplay.count} messages · ${diagnostic.recentRoleplay.chars}/${diagnostic.recentRoleplay.budget} chars`],
      ['스토리', `${diagnostic.story.count} facts · ${diagnostic.story.chars}/${diagnostic.story.budget} chars`],
      ['총', `${diagnostic.totalChars} chars`],
    ]) stats.appendChild(row(label, value))
    const anchors = el('p', 'lp-copy', `Authoritative latest: ${diagnostic.authoritativeLatest.id || 'none'} (#${diagnostic.authoritativeLatest.index}) · Included latest: ${diagnostic.includedLatest.id || 'none'} (#${diagnostic.includedLatest.index})`)
    details.append(stats, anchors)
    if (diagnostic.freshnessWarning) details.appendChild(el('p', 'lp-warning', diagnostic.freshnessWarning))
    const advanced = el('details'); advanced.append(el('summary', '', '정제된 조립 블록 원본'))
    const exact = el('pre', 'lp-context-exact', diagnostic.assembled)
    const copy = button('복사', 'lp-button lp-button-quiet'); copy.addEventListener('click', () => void navigator.clipboard.writeText(diagnostic.assembled))
    advanced.append(exact, copy); details.appendChild(advanced); context.appendChild(details)
  }
  content.append(replies, context); return page
}

function generation(host: SettingsViewHost): HTMLDivElement {
  let settings = host.draft; const commit = (mutate: (next: DevicePreferences) => void) => { const next = clone(settings); mutate(next); settings = next; host.update(next) }
  const { page, content } = host.page('Pocket 생성', '텍스트 모델 소스')
  const card = el('section', 'lp-card lp-settings-section')
  const mode = el('select', 'lp-select'); for (const [value, label] of [['roleplay', '롤플레이 모델 따름'], ['sidecar', 'Pocket 사이드카']] as const) { const option = el('option', '', label); option.value = value; option.selected = settings.generationMode === value; mode.appendChild(option) }
  const connections = el('select', 'lp-select'); const none = el('option', '', '연결 선택'); none.value = ''; connections.appendChild(none); for (const entry of host.generation?.connections || []) { const option = el('option', '', `${entry.name} · ${entry.model || entry.provider}`); option.value = entry.id; option.selected = settings.sidecarConnectionId === entry.id; connections.appendChild(option) }; connections.disabled = settings.generationMode !== 'sidecar'
  mode.addEventListener('change', () => { commit((next) => { next.generationMode = mode.value === 'sidecar' ? 'sidecar' : 'roleplay' }); host.rerender() }); connections.addEventListener('change', () => { commit((next) => { next.sidecarConnectionId = connections.value; next.sidecarModelOverride = '' }); host.rerender() })
  const modelMount = el('div', 'lp-model-combobox')
  host.mountModelCombobox(modelMount, {
    value: settings.sidecarModelOverride,
    connection: { kind: 'llm', id: settings.sidecarConnectionId || undefined },
    disabled: settings.generationMode !== 'sidecar' || !settings.sidecarConnectionId,
    onChange: (value) => commit((next) => { next.sidecarModelOverride = value }),
  })
  const effective = host.generation?.effective; const effectiveModel = settings.generationMode === 'sidecar' && settings.sidecarModelOverride ? `${settings.sidecarModelOverride} (override)` : effective?.model || 'model not set'; const effectiveCard = el('div', 'lp-generation-effective'); effectiveCard.dataset.pocketGenerationEffective = 'true'; effectiveCard.append(el('strong', '', effective?.name || '유효한 연결 없음'), el('span', 'lp-copy', effective ? `${effective.provider} · ${effectiveModel}` : 'Lumiverse LLM 연결을 설정하세요.'))
  const test = button('Pocket 생성 테스트', 'lp-button'); test.dataset.pocketGenerationTest = 'true'; test.disabled = !host.capabilities?.generation; test.addEventListener('click', () => host.send('lumiphone:test_generation', { generationMode: mode.value, sidecarConnectionId: connections.value, sidecarModelOverride: settings.sidecarModelOverride }))
  card.append(toggle('자동 재시도', settings.automaticGenerationRetry, value => commit(next => { next.automaticGenerationRetry = value }), '출력이 잘리면 한 번 재시도해요. 끄면 수동 재시도.'))
  const diagnostic = el('p', 'lp-copy', '아직 테스트 안 함.'); diagnostic.dataset.pocketGenerationDiagnostic = 'true'
  const run = [...(host.generation?.history || [])].reverse().find((entry) => entry.task === 'connection-test'); if (run) diagnostic.textContent = run.status === 'started' ? '● Testing…' : run.status === 'completed' ? `✓ Success · ${run.latencyMs ?? 0} ms · ${run.connectionName} / ${run.model}` : `Failed · ${run.error || '알 수 없는 프로바이더 오류'}`
  card.append(fieldBlock('생성 모드', mode), fieldBlock('연결 프로필', connections), controlRow('모델 재정의', modelMount), el('p', 'lp-copy', '비워두면 선택한 연결 프로필에 설정된 모델을 사용해요.'), effectiveCard, test, diagnostic)
  const activeConnectionId = settings.generationMode === 'sidecar' ? settings.sidecarConnectionId : (host.generation?.connections.find(entry => entry.isDefault)?.id || effective?.id || '')
  const tokenLimit = el('input', 'lp-input'); tokenLimit.type = 'number'; tokenLimit.min = '128'; tokenLimit.max = '262144'; tokenLimit.step = '1'; tokenLimit.placeholder = 'Pocket 기본값'; tokenLimit.disabled = !activeConnectionId
  tokenLimit.value = settings.generationConnectionMaxTokens?.[activeConnectionId] ? String(settings.generationConnectionMaxTokens[activeConnectionId]) : ''
  tokenLimit.onchange = () => {
    if (!tokenLimit.checkValidity()) { tokenLimit.reportValidity(); return }
    commit(next => { next.generationConnectionMaxTokens = { ...next.generationConnectionMaxTokens }; if (tokenLimit.value.trim()) next.generationConnectionMaxTokens[activeConnectionId] = Number(tokenLimit.value); else delete next.generationConnectionMaxTokens[activeConnectionId] })
  }
  const tokenHelp = el('p', 'lp-copy', 'Saved for this connection. Includes hidden thinking tokens, even when reasoning is Off. Blank keeps Pocket’s task defaults.'); tokenHelp.id = 'lp-generation-token-help'; tokenLimit.setAttribute('aria-describedby', tokenHelp.id)
  card.append(fieldBlock('출력 토큰 한도', tokenLimit), tokenHelp)
  const reasoning = el('select', 'lp-select')
  for (const [value, label] of POCKET_REASONING_OPTIONS) { const option = el('option', '', label); option.value = value; reasoning.append(option) }
  reasoning.value = settings.reasoningEffort || 'off'
  reasoning.addEventListener('change', () => commit(next => { next.reasoningEffort = reasoning.value as DevicePreferences['reasoningEffort'] }))
  card.append(fieldBlock('추론 강도', reasoning, 'Applies to Pocket text generation, including Messages and Lumistry chats. Off or Low helps keep short replies within their output budget. Provider support varies. Lumistry profile authoring has separate controls.'))
  const samplers = el('div', 'lp-settings-section')
  samplers.append(el('p', 'lp-copy', 'Overrides apply to Pocket text generation in either mode. Default keeps existing generation settings. Provider support varies.'))
  const refreshers: Array<() => void> = []
  const hints: Record<string, number> = { temperature: 1, top_p: 0.95, top_k: 0, min_p: 0, frequency_penalty: 0, presence_penalty: 0, repetition_penalty: 0 }
  for (const [key, label, min, max, step] of SAMPLER_FIELDS) {
    const row = el('div', 'lp-style-control')
    const input = el('input'); input.type = 'range'; input.min = String(min); input.max = String(max); input.step = String(step); input.dataset.pocketSampler = key
    const value = el('span', 'lp-copy')
    const reset = button('기본값', 'lp-button lp-button-quiet'); reset.setAttribute('aria-label', `Use default for ${label}`)
    const refresh = () => {
      const saved = settings.samplerOverrides?.[key]
      input.value = String(saved ?? hints[key]); value.textContent = saved === undefined ? '기본값' : String(saved)
      reset.disabled = saved === undefined
    }
    const head = el('div', 'lp-row-between'); head.append(value, reset)
    input.addEventListener('input', () => { commit(next => { next.samplerOverrides = { ...next.samplerOverrides, [key]: Number(input.value) } }); refresh() })
    reset.addEventListener('click', () => { commit(next => { next.samplerOverrides = { ...next.samplerOverrides }; delete next.samplerOverrides[key] }); refresh() })
    row.append(fieldBlock(label, input), head); samplers.append(row); refreshers.push(refresh); refresh()
  }
  const reset = button('샘플러 기본값 사용', 'lp-button lp-button-quiet')
  reset.addEventListener('click', () => { commit(next => { next.samplerOverrides = {} }); for (const refresh of refreshers) refresh() })
  samplers.append(reset)
  card.appendChild(disclosure('샘플러 재정의', samplers))
  if (!host.state.setup.initialized && host.resumeSetup) {
    const resume = button('Pocket 설정 계속', 'lp-button'); resume.addEventListener('click', host.resumeSetup); card.append(resume)
  }
  content.appendChild(card); return page
}

function camera(host: SettingsViewHost): HTMLDivElement {
  let settings = host.draft; const commit = (mutate: (next: DevicePreferences) => void, persist = true) => { const next = clone(settings); mutate(next); settings = next; host.update(next, { persist }) }
  const { page, content } = host.page('카메라 & Swarm Studio', '비주얼 프로필')
  const swarm = el('section', 'lp-card lp-settings-section'); swarm.append(el('div', 'lp-eyebrow', 'Swarm Studio'), toggle('활성 프로필 동기화', settings.useSwarmProfile, (value) => {
    const next = clone(settings); next.useSwarmProfile = value; settings = next; host.update(next, { persist: false }); host.send('lumiphone:save_preferences', { preferences: next })
  }))
  const characterPositive = toggle('캐릭터 positive 베이스 포함', settings.includeStudioCharacterPositive, (value) => commit(next => { next.includeStudioCharacterPositive = value }))
  const characterPositiveHelp = el('p', 'lp-copy', 'Pocket only. Adds the bound Studio character positive prompt to character-bearing Pocket photos without changing Studio’s own auto-print setting.')
  const status = el('p', 'lp-copy', host.swarmProfile?.status === 'connected' ? `Connected · ${host.swarmProfile.checkpoint || 'profile macros resolved'}` : host.swarmProfile?.status === 'error' ? `Error · ${host.swarmProfile.error}` : host.swarmProfile?.status === 'disabled' ? 'Swarm 프로필 동기화가 꺼져 있어요.' : '이 캐릭터/페르소나에서 Swarm Studio 매크로를 찾지 못했어요.'); status.dataset.pocketSwarmStatus = 'true'; status.dataset.status = host.swarmProfile?.status || 'not-detected'
  const refresh = button('프로필 새로고침', 'lp-button'); refresh.addEventListener('click', () => host.send('lumiphone:get_swarm_profile'))
  const diagnostics = el('details', 'lp-swarm-diagnostics'); diagnostics.appendChild(el('summary', '', '매크로 진단'))
  for (const name of ['char_base', 'persona_base', 'swarm_negative', 'swarm_preset', 'swarm_checkpoint', 'swarm_aspect', 'swarm_loras'] as const) { const field = host.swarmProfile?.fields?.[name]; const row = el('div', 'lp-swarm-macro'); row.append(el('strong', '', `${name} · ${field?.detected ? `${field.length} chars` : 'empty'}`)); if (field?.detected) row.append(el('p', '', field.preview)); row.dataset.pocketSwarmMacro = name; diagnostics.appendChild(row) }
  const diagnosticLog = button('생성 진단', 'lp-button lp-button-quiet'); diagnosticLog.addEventListener('click', () => host.navigate('image-diagnostics'))
  swarm.append(characterPositive, characterPositiveHelp, status, refresh, diagnostics, diagnosticLog)
  const defaults = el('section', 'lp-card lp-settings-section')
  defaults.append(el('div', 'lp-eyebrow', '카메라 기본값'), el('p', 'lp-copy', 'Leave connection and checkpoint blank to use Lumiverse’s native presets, workflow and LoRA stack. Saved overrides apply to every Pocket photo unless changed in Camera.'))
  const native = button('Lumiverse 이미지 설정', 'lp-button lp-button-quiet')
  native.addEventListener('click', () => host.send('lumiphone:open_native_image_settings'))
  defaults.append(native, toggle('사진 설명 향상', settings.sceneEnhancer, value => commit(next => { next.sceneEnhancer = value })))
  const manual = el('section', 'lp-card lp-settings-section'); manual.append(el('div', 'lp-eyebrow', '프롬프트 & 프로바이더 재정의'))
  const positive = el('textarea', 'lp-textarea'); positive.placeholder = 'Positive / 캐릭터 스타일'; positive.value = settings.manualVisualProfile.positive
  const negative = el('textarea', 'lp-textarea'); negative.placeholder = '네거티브 프롬프트'; negative.value = settings.manualVisualProfile.negative
  let modelValue = settings.manualVisualProfile.model
  const model = el('div', 'lp-model-combobox')
  const connection = el('select', 'lp-select'); connection.dataset.pocketImageConnection = 'true'
  connection.append(new Option('Lumiverse 따름', ''))
  for (const entry of host.imageConnections || []) connection.append(new Option(entry.name, entry.id))
  if (settings.manualVisualProfile.connectionId && !(host.imageConnections || []).some(entry => entry.id === settings.manualVisualProfile.connectionId)) connection.append(new Option('저장된 연결', settings.manualVisualProfile.connectionId))
  connection.value = settings.manualVisualProfile.connectionId
  const modelField = el('div', 'lp-field'); modelField.append(controlRow('체크포인트 재정의', model))
  let stopModel: (() => void) | undefined
  const mountModel = () => { stopModel?.(); stopModel = host.mountModelCombobox(model, { value: modelValue, connection: { kind: 'image', id: connection.value || undefined }, onChange: value => { modelValue = value; commit(next => { next.manualVisualProfile.model = value }, false) } }) }
  mountModel()
  connection.addEventListener('change', () => { modelValue = ''; commit(next => { next.manualVisualProfile.connectionId = connection.value; next.manualVisualProfile.model = '' }, false); mountModel() })
  const follow = button('Lumiverse 기본값 따름', 'lp-button lp-button-quiet')
  follow.addEventListener('click', () => { connection.value = ''; modelValue = ''; commit(next => { next.manualVisualProfile.connectionId = ''; next.manualVisualProfile.model = '' }); mountModel() })
  const saveDefaults = button('카메라 기본값 저장', 'lp-button')
  saveDefaults.addEventListener('click', () => commit(next => { next.manualVisualProfile.connectionId = connection.value; next.manualVisualProfile.model = modelValue.trim() }))
  defaults.append(fieldBlock('이미지 연결', connection), modelField, saveDefaults, follow)
  const loras = el('textarea', 'lp-textarea'); loras.placeholder = 'LoRA 스택: 이름 | 가중치'; loras.value = settings.manualVisualProfile.loras.map((item) => `${item.name} | ${item.weight}`).join('\n')
  const parameters = el('textarea', 'lp-textarea lp-code-input'); parameters.placeholder = '프로바이더 파라미터 JSON'; parameters.value = Object.keys(settings.manualVisualProfile.parameters).length ? JSON.stringify(settings.manualVisualProfile.parameters, null, 2) : ''
  for (const control of [positive, negative, loras, parameters]) control.addEventListener('input', () => commit((next) => { next.manualVisualProfile.positive = positive.value; next.manualVisualProfile.negative = negative.value; next.manualVisualProfile.model = modelValue; next.manualVisualProfile.connectionId = connection.value }, false))
  const apply = button('수동 프로필 적용', 'lp-button'); apply.addEventListener('click', () => { let parsed: Record<string, unknown> = {}; try { parsed = parameters.value.trim() ? JSON.parse(parameters.value) : {} } catch { host.showError('프로바이더 파라미터는 유효한 JSON이어야 해요.'); return }; commit((next) => { next.manualVisualProfile.positive = positive.value.trim(); next.manualVisualProfile.negative = negative.value.trim(); next.manualVisualProfile.model = modelValue.trim(); next.manualVisualProfile.connectionId = connection.value.trim(); next.manualVisualProfile.loras = loras.value.split('\n').flatMap((line) => { const [name, raw] = line.split('|').map((part) => part.trim()); if (!name) return []; const weight = Number(raw); return [{ name, weight: Number.isFinite(weight) ? weight : 1 }] }); next.manualVisualProfile.parameters = parsed }) })
  manual.append(positive, negative, loras, parameters, apply); content.append(defaults, swarm, disclosure('고급 수동 재정의', manual)); return page
}

function jevSettings(host: SettingsViewHost): HTMLDivElement {
  const settings = normalizeJevSettings(host.draft.jev)
  const { page, content } = host.page('트래커 저지', 'LLM connections or TypeSafe Jev')
  const card = el('section', 'lp-card lp-settings-section')
  const provider = el('select', 'lp-select')
  for (const [value, label] of [['llm', 'Lumiverse LLM 연결'], ['typesafe', 'TypeSafe Jev API']]) {
    const option = el('option', '', label); option.value = value; provider.append(option)
  }
  provider.value = settings.provider
  const model = el('input', 'lp-input'); model.value = settings.model
  const enabled = el('input'); enabled.type = 'checkbox'; enabled.checked = settings.enabled
  const automatic = el('input'); automatic.type = 'checkbox'; automatic.checked = settings.autoAfterTurn
  const native = el('div', 'lp-settings-section')
  const key = el('input', 'lp-input'); key.type = 'password'; key.autocomplete = 'new-password'
  key.placeholder = host.jevKeyConfigured ? 'A key is saved; enter a replacement' : 'TypeSafe API 키를 입력하세요'
  const keyStatus = el('p', 'lp-copy', host.jevKeyConfigured ? 'API key saved on the host.' : '저장된 TypeSafe API 키가 없어요.')
  keyStatus.dataset.pocketJevKeyStatus = 'true'; keyStatus.setAttribute('role', 'status')
  const saveKey = button('API 키 저장'); saveKey.addEventListener('click', () => {
    if (!key.value.trim()) { host.showError('TypeSafe API 키를 입력하세요.'); return }
    host.send('lumiphone:jev_save_key', { apiKey: key.value.trim() }); key.value = ''
  })
  const clearKey = button('API 키 제거', 'lp-button lp-button-quiet'); clearKey.addEventListener('click', () => host.send('lumiphone:jev_save_key', { apiKey: '' }))
  native.append(fieldBlock('TypeSafe 모델', model, '기본값: jev-latest.'), fieldBlock('TypeSafe API 키', key, '호스트에 사용자별로 저장되고, Pocket 내보내기에선 제외돼요.'), keyStatus, saveKey, clearKey)
  const llm = el('p', 'lp-copy', 'Uses the connection and model selected in Pocket’s Connection tab, including sidecar models such as nano or OpenRouter. LLM confidence is an estimate; TypeSafe supplies its own confidence.')
  const sync = () => { native.hidden = provider.value !== 'typesafe'; llm.hidden = provider.value !== 'llm'; native.style.display = native.hidden ? 'none' : ''; llm.style.display = llm.hidden ? 'none' : '' }
  provider.addEventListener('change', sync); sync()
  card.append(el('p', 'lp-copy', 'Judging sends the last six story messages and selected tracker targets to your chosen provider. Low-confidence or failed results keep current values.'), fieldBlock('프로바이더', provider), controlRow('트래커 저지 사용', enabled), controlRow('스토리 턴 후 평가', automatic), llm, native)
  const apply = button('저지 설정 저장'); apply.addEventListener('click', () => {
    if (provider.value === 'typesafe' && !/^jev-[a-zA-Z0-9._-]+$/.test(model.value.trim())) { host.showError('TypeSafe Jev 모델 ID를 입력하세요, 예: jev-latest.'); return }
    const next = clone(host.draft); next.jev = normalizeJevSettings({ provider: provider.value, enabled: enabled.checked, autoAfterTurn: automatic.checked, model: model.value }); host.update(next)
  })
  const evaluate = button('트래커 평가', 'lp-button lp-button-quiet'); evaluate.addEventListener('click', () => host.send('lumiphone:jev_evaluate'))
  card.append(apply, evaluate); content.append(card)
  return page
}

function notifications(host: SettingsViewHost): HTMLDivElement {
  const settings = host.draft; const commit = (mutate: (next: DevicePreferences) => void) => { const next = clone(settings); mutate(next); host.update(next) }
  const { page, content } = host.page('알림', '기기 전체 동작'); const card = el('section', 'lp-card lp-settings-section')
  card.append(toggle('메시지 알림', settings.notifyMessages, (value) => commit((next) => { next.notifyMessages = value })), toggle('연락처 알림', settings.notifyContacts, (value) => commit((next) => { next.notifyContacts = value })), toggle('트래커 알림', settings.notifyTrackers, (value) => commit((next) => { next.notifyTrackers = value })), toggle('알림 미리보기 표시', settings.notificationPreviews, (value) => commit((next) => { next.notificationPreviews = value })), toggle('알림 소리', settings.notificationSounds, (value) => commit((next) => { next.notificationSounds = value }), '지원되는 호스트 오디오 표면 전용.'), toggle('시스템 푸시 알림', settings.pushNotifications, (value) => commit((next) => { next.pushNotifications = value })))
  content.appendChild(card); return page
}

function permissions(host: SettingsViewHost): HTMLDivElement {
  const { page, content } = host.page('권한', 'Lumiverse 접근'); const grid = el('div', 'lp-permission-grid'); const caps = host.capabilities
  for (const [label, granted] of [['생성', caps?.generation], ['모델 도구', caps?.tools], ['프롬프트 메모리', caps?.interceptor], ['갤러리', caps?.images], ['원격 이미지', caps?.corsProxy], ['카메라', caps?.imageGen], ['플로팅 폰', caps?.panels], ['캐릭터', caps?.characters], ['페르소나', caps?.personas], ['장면 동기화', caps?.sceneSync], ['푸시', caps?.push]] as Array<[string, unknown]>) { const cell = el('div', 'lp-permission', label); cell.dataset.granted = String(Boolean(granted)); grid.appendChild(cell) }
  const manage = button('권한 요청 또는 갱신', 'lp-button'); manage.addEventListener('click', () => host.requestPermissions()); content.append(grid, manage); return page
}

function data(host: SettingsViewHost): HTMLDivElement {
  const { page, content } = host.page('데이터 & 백업', '이 롤플레이와 이 기기'); const card = el('section', 'lp-card lp-settings-section'); card.append(el('p', 'lp-copy', 'Exports include this roleplay phone and device preferences. Imports are validated into the current chat/character scope.'))
  const exportButton = button('현재 폰 내보내기'); exportButton.addEventListener('click', () => host.send('lumiphone:export_data'))
  const importButton = button('현재 폰으로 가져오기'); const file = el('input'); file.type = 'file'; file.accept = 'application/json,.json'; file.hidden = true; importButton.addEventListener('click', () => file.click()); file.addEventListener('change', async () => { const selected = file.files?.[0]; if (!selected) return; try { host.send('lumiphone:import_data', { data: JSON.parse(await selected.text()) }) } catch { host.showError('유효한 Pocket JSON 파일이 아니에요.') } finally { file.value = '' } })
  const resetCurrent = button('이 롤플레이 폰 초기화', 'lp-button lp-button-danger'); resetCurrent.addEventListener('click', () => { if (window.confirm('이 채팅과 캐릭터에 대해서만 폰을 초기화할까요?')) host.send('lumiphone:reset_current') })
  const resetAll = button('모든 롤플레이 폰 초기화', 'lp-button lp-button-danger'); resetAll.addEventListener('click', () => { if (window.confirm('모든 Pocket 채팅/캐릭터 상태를 삭제할까요? 기기 설정은 유지돼요.')) host.send('lumiphone:reset_all_roleplay') })
  const resetPrefs = button('기기 설정 초기화', 'lp-button lp-button-danger'); resetPrefs.addEventListener('click', () => { if (window.confirm('Pocket 기기 설정을 초기화할까요? 롤플레이 데이터는 유지돼요.')) host.send('lumiphone:reset_preferences') })
  card.append(exportButton, importButton, file, resetCurrent, resetAll, resetPrefs); content.appendChild(card); return page
}

function freeformSettings(host: SettingsViewHost): HTMLDivElement {
  const session = host.freeformSession!
  let settings = clone(host.draft)
  const commit = (mutate: (next: DevicePreferences) => void) => { const next = clone(settings); mutate(next); settings = normalizePreferences(next); host.update(settings) }
  const { page, content } = host.page('Freeform', session.personaName)

  const stateCard = el('section', 'lp-card lp-settings-section')
  stateCard.append(el('div', 'lp-eyebrow', '상태 통합'), el('p', 'lp-copy', 'Freeform has no host story-turn sync, so Pocket periodically folds committed phone conversations into durable Journal, Timeline, and model-writable tracker state. Ordinary chatter is ignored.'))
  stateCard.append(toggle('Freeform 상태 자동 통합', settings.freeformAutoConsolidate, value => commit(next => { next.freeformAutoConsolidate = value }), 'Freeform에서만 작동해요. 일반 롤플레이는 기존 턴 후 정합성 유지.'))
  stateCard.append(slider('통합 주기', settings.freeformConsolidateTurns, 1, 20, 1, value => `${value} completed turn${value === 1 ? '' : 's'}`, value => commit(next => { next.freeformConsolidateTurns = value }), 'Counts completed generated reply requests, not raw bubbles, so a group burst still counts as one turn.'))
  stateCard.append(toggle('Freeform 나갈 때 통합', settings.freeformConsolidateOnClose, value => commit(next => { next.freeformConsolidateOnClose = value }), 'Flushes pending committed messages when the Pocket surface closes or leaves this Freeform session.'))
  const checkpoint = host.state.freeformConsolidation
  const pending = checkpoint?.pendingTurns || 0
  const status = checkpoint?.status === 'working' ? '지금 통합 중…'
    : checkpoint?.status === 'error' ? `Last consolidation failed: ${checkpoint.lastError || 'unknown error'}`
      : `${pending} completed turn${pending === 1 ? '' : 's'} pending${checkpoint?.lastConsolidatedAt ? ` · Last consolidated ${new Date(checkpoint.lastConsolidatedAt).toLocaleString()}` : ' · Never consolidated'}`
  stateCard.append(el('p', checkpoint?.status === 'error' ? 'lp-warning' : 'lp-copy', status))
  if (checkpoint?.lastSummary) stateCard.append(el('p', 'lp-copy', `Last result: ${checkpoint.lastSummary}`))
  const consolidate = button(checkpoint?.status === 'working' ? '통합 중…' : '지금 통합', 'lp-button')
  consolidate.disabled = checkpoint?.status === 'working' || pending === 0
  consolidate.onclick = () => host.send('lumiphone:freeform_consolidate')
  stateCard.append(consolidate)

  const contextCard = el('section', 'lp-card lp-settings-section')
  contextCard.append(el('div', 'lp-eyebrow', '롤플레이 배경'))
  contextCard.append(slider('Freeform 롤플레이 맥락', settings.freeformRoleplayMessages, 0, 40, 1, value => value ? `${value} messages` : '끔', value => commit(next => { next.freeformRoleplayMessages = value }), 'Let this Freeform session read recent messages from your currently active Lumiverse roleplay chat. Off keeps Freeform independent. Requires Chats and Chat Mutation access; background context only, without changing that chat.'))

  const sessionCard = el('section', 'lp-card lp-settings-section')
  sessionCard.append(el('div', 'lp-eyebrow', '세션'))
  const name = el('input', 'lp-input'); name.value = session.name; name.maxLength = 80
  const rename = button('세션 이름 저장', 'lp-button')
  rename.onclick = () => { if (!name.value.trim()) { host.showError('세션 이름을 입력하세요.'); return }; host.renameFreeform?.(name.value.trim()) }
  const change = button('세션 잠금·전환', 'lp-button lp-button-quiet'); change.onclick = () => host.chooseFreeform?.()
  const ambientSession = toggle('이 세션의 앰비언트 채팅', session.ambientEnabled === true, value => { session.ambientEnabled = value; host.send('lumiphone:freeform_ambient', { enabled: value }) }, 'Enroll this Freeform session in ambient DMs and real-time scheduled notifications. The session keeps its bound Persona even while another Pocket thread is open.')
  sessionCard.append(fieldBlock('세션 이름', name), rename, change, ambientSession)

  const start = el('section', 'lp-card lp-settings-section')
  start.append(el('h3', 'lp-title', '스토리로 가져가기'), el('p', 'lp-copy', 'Create or open a chat in Lumiverse, then copy this Pocket into that chat. Your Freeform session and the chat keep separate histories from here on. You will choose whether to keep or replace that chat’s base Pocket.'))
  const copy = button('이 세션에서 채팅 시작', 'lp-button'); copy.onclick = () => host.copyFreeformToChat?.(); start.append(copy)
  content.append(stateCard, contextCard, sessionCard, start); return page
}

function imageDiagnostics(host: SettingsViewHost): HTMLDivElement {
  const { page, content } = host.page('이미지 진단', '최근 Pocket 이미지 요청')
  const controls = el('div', 'lp-row lp-image-diagnostic-actions')
  const refresh = button('새로고침', 'lp-button'); refresh.onclick = () => host.loadImageDiagnostics?.()
  const copyAll = button('전체 복사', 'lp-button lp-button-quiet'); copyAll.onclick = () => {
    const text = JSON.stringify(host.imageDiagnostics || [], null, 2)
    void navigator.clipboard?.writeText(text).catch(() => {})
  }
  const clear = button('지우기', 'lp-button lp-button-quiet'); clear.onclick = () => host.clearImageDiagnostics?.()
  controls.append(refresh, copyAll, clear); content.append(controls)
  content.append(el('p', 'lp-copy', 'Runtime-only diagnostics. Pocket records bridge resolution, the exact sanitized provider payload it sent, completion results, and provider errors. Tokens, cookies, API keys, and huge image blobs are redacted.'))
  if (host.imageDiagnostics == null) {
    content.append(el('p', 'lp-copy', '이미지 진단 불러오는 중…'))
    return page
  }
  if (!host.imageDiagnostics.length) {
    content.append(el('p', 'lp-copy', '아직 기록된 이미지 요청이 없어요. 사진을 생성하거나 재시도한 뒤 새로고침하세요.'))
    return page
  }
  for (const entry of host.imageDiagnostics) {
    const detail = el('details', 'lp-card lp-image-diagnostic-entry')
    detail.dataset.status = entry.status
    const time = entry.createdAt ? new Date(entry.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''
    const summary = el('summary', '')
    summary.append(el('strong', '', `${entry.stage.replace(/_/g, ' ')}${entry.status === 'error' ? ' · ERROR' : ''}`), el('span', 'lp-copy', `${time}${entry.source ? ` · ${entry.source}` : ''}`))
    detail.append(summary, el('p', entry.status === 'error' ? 'lp-warning' : 'lp-copy', entry.message || ''))
    if (entry.requestId) detail.append(el('p', 'lp-copy', `Request: ${entry.requestId}`))
    if (entry.payload !== undefined) {
      const json = JSON.stringify(entry.payload, null, 2)
      const pre = el('pre', 'lp-image-diagnostic-json', json)
      const copy = button('페이로드 복사', 'lp-button lp-button-quiet'); copy.onclick = () => { void navigator.clipboard?.writeText(json).catch(() => {}) }
      detail.append(copy, pre)
    }
    content.append(detail)
  }
  return page
}

function contextSettings(host: SettingsViewHost): HTMLDivElement {
  const {page, content} = host.page('소스 & 시나리오', '롤플레이와 Freeform에서 사용')
  let settings = clone(host.draft)
  const commit = (key: 'preferFullProfiles' | 'enableLorebooks', value: boolean) => { settings = {...settings, [key]: value}; host.update(settings) }
  content.append(toggle('전체 캐릭터 프로필 우선', settings.preferFullProfiles, value => commit('preferFullProfiles', value), 'Use the linked character definition rather than only the compact phone brief. Larger profiles use more context. Each contact can override this default.'))
  content.append(toggle('로어북 사용', settings.enableLorebooks, value => commit('enableLorebooks', value), 'Requires World Books access. Roleplay uses host-activated lore. Freeform scans constant and literal-keyword entries from global books and books attached to its Persona and participants; host regex/vector and timed activation are unavailable there.'))

  const access = button('로어북 접근 관리', 'lp-button lp-button-quiet'); access.onclick = () => host.requestPermissions(); content.append(access)
  const logs=button('로어북 검색 로그','lp-button'); logs.onclick=()=>host.navigate('lore-log'); content.append(logs)
  const scenario = el('textarea', 'lp-textarea'); scenario.value = host.state.contextScenario || ''; scenario.maxLength = 12000
  const save = button('시나리오 저장', 'lp-button'); save.onclick = () => host.send('lumiphone:save_context_scenario', {scenario:scenario.value})
  content.append(fieldBlock('커스텀 시나리오', scenario, '이 Pocket 세션/채팅에만 저장돼요. 비우면 지워져요.'), save)
  return page
}

export function renderSettingsView(host: SettingsViewHost): HTMLDivElement {
  if (host.section === 'lore-log') {
    const {page,content}=host.page('로어북 검색 로그','이 Pocket의 최근 검색')
    const refresh=button('검색 로그 새로고침','lp-button'); refresh.onclick=()=>host.loadLoreLogs?.(); content.append(refresh)
    if (host.loreLogs == null) content.append(el('p','lp-copy','검색 로그 불러오는 중…'))
    else if (!host.loreLogs.length) content.append(el('p','lp-copy','아직 검색 기록이 없어요. 폰 답장을 생성하거나 맥락을 미리보면 기록돼요.'))
    for (const log of host.loreLogs || []) {
      const detail=el('details','lp-card'); detail.append(el('summary','',`${log.createdAt} · ${log.mode} · ${log.status} · ${log.includedChars} chars`))
      detail.append(el('p','lp-copy',`Conversation: ${host.state.conversations.find(c=>c.id===log.conversationId)?.title || log.conversationId}`),el('p','lp-copy',`${log.bookIds.length} books · ${log.entries.filter(e=>e.chars>0).length} included entries`))
      if (log.error) detail.append(el('p','lp-warning',log.error))
      if (log.status==='disabled') detail.append(el('p','lp-copy','이 요청에선 로어북이 비활성화됐어요.'))
      const list=el('ul','lp-copy')
      for(const entry of log.entries) list.append(el('li','',`${entry.title} · ${entry.reason} · ${entry.chars} chars${entry.bookId ? ' · '+entry.bookId : ''}`))
      detail.append(list);content.append(detail)
    }
    return page
  }
  if (host.section === 'image-diagnostics') return imageDiagnostics(host)
  if (host.section === 'context') return contextCategories(host)
  if (host.section === 'context-sources') return contextSettings(host)
  if (host.section === 'context-delivery') return roleplayDelivery(host)
  if (host.section === 'prompt-review') return promptReview(host)
  if (host.section === 'tracker-macros') return trackerMacros(host)
  if (host.section === 'freeform' && host.freeformSession) return freeformSettings(host)
  if (!host.section) return categories(host)
  if (host.section === 'personalization') {
    const { page, content } = host.page('개인화', 'Pocket을 나만의 것으로')
    for (const [id, title, help] of [['appearance', '기기 모양', '기본으로 쓰는 테마와 배경화면'], ['persona', '페르소나 & 폰 정체성', '내 폰의 프로필과 선택 외형']]) {
      const row = button('', 'lp-card lp-settings-category')
      const copy = el('span'); copy.append(el('strong', '', title), el('span', 'lp-copy', help))
      row.append(copy, el('span', 'lp-settings-chevron', '›'))
      row.addEventListener('click', () => host.navigate(id)); content.append(row)
    }
    return page
  }
  if (host.section === 'appearance') return appearance(host)
  if (host.section === 'persona') return persona(host)
  if (host.section === 'messages') return messages(host)
  if (host.section === 'generation') return generation(host)
  if (host.section === 'jev') return jevSettings(host)
  if (host.section === 'camera') return camera(host)
  if (host.section === 'notifications') return notifications(host)
  if (host.section === 'permissions') return permissions(host)
  if (host.section === 'data') return data(host)
  return categories(host)
}
