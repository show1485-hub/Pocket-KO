import { normalizePromptDelivery, placementLabel } from '../../domain/prompt-delivery.js'
import { normalizeTrackerContextSettings } from '../../domain/tracker-context.js'
import { promptPlacementControls, trackerMacroLibrary } from '../components/prompt-delivery.js'
import { fieldBlock } from '../components/ui.js'
import { button, el } from '../shared.js'
import type { SettingsViewHost } from './settings.js'

export function contextCategories(host: SettingsViewHost) {
  const { page, content } = host.page('컨텍스트', '출처, 전달, 프롬프트 검토')
  content.classList.add('lp-settings-list')
  for (const [id, title, help] of [
    ['context-sources', '출처 & 시나리오', '캐릭터 프로필, 로어북, 이 세션의 시나리오'],
    ['context-delivery', '롤플레이 전달', '자동 주입, 메시지 역할, 깊이, 매크로 모드'],
    ['prompt-review', '프롬프트 검토', '메인 롤플레이용으로 준비된 Pocket 블록 읽기'],
    ['tracker-macros', '트래커 매크로', '롤플레이 프리셋용 라이브 트래커 매크로 복사'],
  ]) {
    const row = button('', 'lp-card lp-settings-category')
    const copy = el('span'); copy.append(el('strong', '', title), el('span', 'lp-copy', help))
    row.append(copy, el('span', 'lp-settings-chevron', '›')); row.onclick = () => host.navigate(id); content.append(row)
  }
  return page
}

export function roleplayDelivery(host: SettingsViewHost) {
  const { page, content } = host.page('롤플레이 전달', '이 Pocket 채팅에 저장됨')
  let draft = normalizePromptDelivery(host.promptDraft || host.state.promptSettings)
  const delivery = el('select', 'lp-select')
  for (const [value, label] of [['injection', '자동 주입'], ['macros', 'RP 프리셋의 매크로']]) {
    const option = el('option', '', label); option.value = value; delivery.append(option)
  }
  delivery.value = draft.delivery
  const section = el('section', 'lp-card lp-settings-section')
  section.append(el('h3', 'lp-eyebrow', 'Pocket 메모리'), fieldBlock('Pocket 메모리 전송 방식', delivery, 'Includes phone guidance, authorship rules, the current snapshot, and phone recall. Tracker delivery is configured separately.'))
  const save = button(host.promptPending ? '저장 중…' : '전달 설정 저장')
  save.disabled = delivery.disabled = Boolean(host.promptPending)
  const changed = () => { host.updatePromptDraft?.(draft); save.textContent = '전달 설정 저장' }
  const placement = promptPlacementControls(draft.placement, next => { draft = { ...draft, placement: next }; changed() })
  for (const control of placement.querySelectorAll('input,select')) (control as HTMLInputElement).disabled = Boolean(host.promptPending)
  const macro = el('div', 'lp-settings-section')
  macro.append(el('code', '', '{{pocket_memory}}'), el('p', 'lp-copy', 'Paste this into your RP preset to place Pocket memory yourself. It resolves only in memory macro mode. Include it once to avoid duplication; the preset chooses its role and position.'))
  const sync = () => { placement.hidden = draft.delivery === 'macros'; macro.hidden = draft.delivery !== 'macros' }
  delivery.onchange = () => { draft = { ...draft, delivery: delivery.value === 'macros' ? 'macros' : 'injection' }; changed(); sync() }
  save.onclick = () => host.savePromptDraft?.(draft)
  section.append(placement, macro, save); sync(); content.append(section)
  const trackers = normalizeTrackerContextSettings(host.state.trackerSettings)
  const trackerSection = el('section', 'lp-card lp-settings-section')
  const open = button('트래커 전달 설정', 'lp-button lp-button-quiet'); open.onclick = () => host.openTrackerSettings?.()
  trackerSection.append(el('h3', 'lp-eyebrow', '라이브 트래커'), el('p', 'lp-copy', trackers.delivery === 'macros' ? '트래커 매크로 모드가 활성화됐어요.' : `Automatic injection · ${placementLabel(normalizePromptDelivery({ placement: trackers.placement }).placement)}`), open)
  content.append(trackerSection, el('p', 'lp-copy', 'Continuity relays and one-shot references keep their automatic delivery and receipt tracking. Changing memory delivery does not disable phone tools.'))
  return page
}

export function promptReview(host: SettingsViewHost) {
  const { page, content } = host.page('프롬프트 검토', 'Pocket → 메인 롤플레이')
  const refresh = button(host.promptReviewPending ? '불러오는 중…' : '프롬프트 검토 새로고침', 'lp-button')
  refresh.disabled = Boolean(host.promptReviewPending); refresh.onclick = () => host.loadPromptReview?.()
  content.append(el('p', 'lp-copy', 'Read-only preview of saved Pocket settings and current live data. Save delivery or tracker changes before refreshing. This is Pocket’s contribution; Lumiverse’s full prompt and final provider formatting are available in its Prompt Breakdown.'), refresh)
  if (host.promptReviewPending) content.append(el('p', 'lp-copy', '저장된 Pocket 프롬프트 불러오는 중…'))
  else if (host.promptReviewError) { const error = el('p', 'lp-warning', host.promptReviewError); error.setAttribute('role', 'alert'); content.append(error) }
  else if (!host.promptReview) content.append(el('p', 'lp-copy', '현재 Pocket 블록을 불러오려면 새로고침하세요.'))
  else {
    const review = host.promptReview
    content.append(el('p', 'lp-copy', `Reviewed ${new Date(review.createdAt).toLocaleTimeString()}`))
    if (!review.enabled) content.append(el('p', 'lp-warning', 'Pocket이 비활성화됐거나 롤플레이 도구가 억제됐어요. 이 블록들은 전송되지 않아요.'))
    for (const block of review.blocks) {
      const details = el('details', 'lp-card lp-settings-section'); details.open = true
      details.append(el('summary', 'lp-title', block.name), el('p', 'lp-copy', block.delivery === 'macros' ? `Macro mode · ${block.macro} · role and position chosen by your preset` : `${block.delivery === 'conditional' ? '조건부 주입 · ' : ''}${placementLabel(block.placement)}`))
      const exact = el('pre', 'lp-prompt-review-text', block.content); exact.tabIndex = 0; exact.setAttribute('role', 'region'); exact.setAttribute('aria-label', `${block.name} prompt`)
      details.append(exact); content.append(details)
    }
  }
  content.append(el('p', 'lp-copy', 'Continuity relays are selected for a matching generation; armed references are attached only to an eligible user-led turn. Reviewing this page does not consume either attachment. Hidden trackers are excluded.'))
  return page
}

export function trackerMacros(host: SettingsViewHost) {
  const { page, content } = host.page('트래커 매크로', 'RP 프리셋의 라이브 값')
  const active = normalizeTrackerContextSettings(host.state.trackerSettings).delivery === 'macros'
  content.append(el('p', active ? 'lp-copy' : 'lp-warning', active ? '이 Pocket에서 트래커 매크로 모드가 활성화됐어요.' : 'Automatic tracker injection is active. Switch tracker delivery to macro mode before using these in a preset.'))
  const open = button('트래커 전달 설정', 'lp-button'); open.onclick = () => host.openTrackerSettings?.()
  content.append(open, trackerMacroLibrary(host.state))
  return page
}
