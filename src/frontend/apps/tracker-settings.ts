import { normalizePromptPlacement } from '../../domain/prompt-delivery.js'
import { promptPlacementControls, trackerMacroLibrary } from '../components/prompt-delivery.js'
import { uuid } from '../../domain/uuid.js'
import { DEFAULT_TRACKER_PROMPT, normalizeTrackerContextSettings, trackerContext, TRACKER_PROMPT_LIMIT } from '../../domain/tracker-context.js'
import { button, el } from '../shared.js'
import { fieldBlock } from '../components/ui.js'
import { trackerUsesRealClock } from '../components/tracker-display.js'
import type { TrackerViewHost } from './trackers.js'

export function trackerSettings(host: TrackerViewHost): HTMLDivElement {
  const { page, content } = host.page('트래커 설정', '이 롤플레이와 함께 저장됨')
  const saved = normalizeTrackerContextSettings(host.state.trackerSettings)
  const settings = normalizeTrackerContextSettings(host.draft || saved)
  const delivery = el('select', 'lp-select')
  delivery.dataset.trackerContextControl = 'delivery'
  for (const [value, label] of [['injection', '자동 실시간 주입'], ['macros', 'RP 프리셋의 매크로']]) {
    const option = el('option', '', label); option.value = value; delivery.append(option)
  }
  delivery.value = settings.delivery
  let placement = settings.placement
  const placementControls = promptPlacementControls(normalizePromptPlacement(placement), next => { placement = next; update(true) })
  const prompt = el('textarea', 'lp-textarea'); prompt.rows = 7; prompt.maxLength = TRACKER_PROMPT_LIMIT; prompt.value = settings.prompt
  prompt.dataset.trackerContextControl = 'prompt'
  content.append(
    fieldBlock('트래커 맥락 전송 방식', delivery, '전달 경로를 하나 고르세요. 자동 주입은 각 RP 요청에 트래커 프롬프트와 라이브 상태를 추가해요. 매크로 모드는 프리셋이 표시 위치를 정하게 해요.'),
    fieldBlock('실시간 상태 맥락 프롬프트', prompt, '라이브 트래커 데이터와 쓰기 권한은 항상 덧붙여져요. 데이터와 내장 지침만 쓰려면 비워두세요.'),
  )
  const reset = button('기본 프롬프트 복원', 'lp-button lp-button-quiet')
  delivery.disabled = prompt.disabled = reset.disabled = host.pending
  for (const control of placementControls.querySelectorAll('input,select')) (control as HTMLInputElement).disabled = host.pending
  const macros = trackerMacroLibrary(host.state)
  const previewLabel = el('div', 'lp-eyebrow', '실시간 트래커 맥락 미리보기')
  previewLabel.id = `tracker-preview-${uuid()}`
  const preview = el('pre', 'lp-tracker-context-preview'); preview.tabIndex = 0
  preview.setAttribute('role', 'region')
  preview.setAttribute('aria-labelledby', previewLabel.id)
  const save = button(host.pending ? '저장 중…' : '트래커 설정 저장'); save.disabled = host.pending
  const update = (draft = false) => {
    const next = normalizeTrackerContextSettings({ delivery: delivery.value, prompt: prompt.value, ...(placement ? { placement } : {}) })
    macros.hidden = next.delivery !== 'macros'
    placementControls.hidden = next.delivery === 'macros'
    const context = trackerContext(host.state, next)
    if (preview.textContent !== context) preview.textContent = context
    if (draft) { host.updateDraft({ ...next }); save.textContent = '트래커 설정 저장' }
  }
  delivery.addEventListener('change', () => update(true)); prompt.addEventListener('input', () => update(true))
  reset.addEventListener('click', () => { prompt.value = DEFAULT_TRACKER_PROMPT; update(true) })
  save.addEventListener('click', () => host.send('lumiphone:save_tracker_settings', { settings: { delivery: delivery.value, prompt: prompt.value, ...(placement ? { placement } : {}) } }))
  content.append(placementControls, reset, macros, save, previewLabel, preview)
  update()
  if (host.state.trackers.some(tracker => tracker.visibleToModel && trackerUsesRealClock(tracker))) {
    const timer = window.setInterval(() => {
      if (page.isConnected && !page.closest('[hidden]')) update()
    }, 1000)
    host.onCleanup(() => window.clearInterval(timer))
  }
  return page
}
