import type { PhoneTracker, TrackerTarget, TrackerKind } from '../../types.js'
import { normalizeTracker, TRACKER_TEMPLATES, trackerKey, validateTrackerConfig } from '../../domain/trackers.js'
import { listPocketActors } from '../../domain/actors.js'
import { button, el } from '../shared.js'
import { controlRow, disclosure, fieldBlock, sectionBlock } from '../components/ui.js'
import type { TrackerViewHost } from './trackers.js'
import { trackerDisplay, trackerUpdateDescription } from '../components/tracker-display.js'
import { trackerPresentations, CLINICAL_FIELDS } from '../../domain/tracker-presentations.js'
import { trackerIcon } from '../components/tracker-art.js'

function choice(label: string, values: Array<[string, string]>, value: string) {
  const control = el('select', 'lp-select')
  for (const [id, name] of values) { const option = el('option', '', name); option.value = id; option.selected = id === value; control.append(option) }
  return { control, field: fieldBlock(label, control) }
}

export function trackerTemplates(host: TrackerViewHost, custom = false): HTMLDivElement {
  const { page, content } = host.page(custom ? '커스텀 트래커' : '새 트래커', custom ? '무엇을 추적할지 선택' : '네 스토리를 추적')
  content.append(el('p', 'lp-copy', '시작점을 고르세요. 다음에 나만의 것으로 바꿔요.'))
  const grid = el('div', 'lp-template-grid')
  if (!custom) {
    const card = button('', 'lp-template-card'), mark = el('span', 'lp-template-mark')
    mark.append(trackerIcon({ kind: 'meter' })); card.append(mark, el('strong', '', 'Custom'), el('small', '', '값·수량·상태·필드·타이머'))
    card.addEventListener('click', () => host.select('__custom', 'config')); grid.append(card)
  }
  TRACKER_TEMPLATES.forEach((template, index) => {
    if ((template.group === 'Blank') !== custom) return
    const card = button('', 'lp-template-card')
    const mark = el('span', 'lp-template-mark'); mark.append(trackerIcon(template.values))
    card.append(mark, el('strong', '', custom ? ({ meter: 'A value', counter: 'A quantity', state: 'freeText' in template.values && template.values.freeText ? 'A field' : 'A state', timer: 'A timer' }[template.values.kind]) : template.name), el('small', '', custom ? 'Custom' : template.group))
    card.addEventListener('click', () => host.select(`__template:${index}`, 'config'))
    grid.append(card)
  })
  content.append(grid)
  return page
}

export function trackerEditor(host: TrackerViewHost, current: PhoneTracker | null, templateIndex = 9): HTMLDivElement {
  const template = TRACKER_TEMPLATES[templateIndex] || TRACKER_TEMPLATES[9]
  const target: TrackerTarget = template.values.target || { type: 'character', id: host.state.characterId, label: host.state.characterName }
  const seed = normalizeTracker({ ...template.values, target, color: host.accent }, { roleplayNow: host.state.roleplayNow })!
  const source = { ...(current || seed), ...host.draft } as PhoneTracker
  let commit = () => {}
  const { page, content } = host.page(current ? '트래커 편집' : template.name, '대상과 업데이트 동작 선택', { label: host.saving ? '저장 중…' : '저장', enabled: !host.saving, callback: () => commit() })
  const preview = el('div', 'lp-tracker-preview')
  const error = el('p', 'lp-warning'); error.setAttribute('role', 'alert'); error.hidden = true
  const name = el('input', 'lp-input'); name.value = source.label
  const kind = choice('추적', [['meter', 'A value'], ['counter', 'A quantity'], ['state', 'A state'], ['field', 'A field'], ['timer', 'A timer']], source.kind === 'state' && source.freeText ? 'field' : source.kind)
  const targets: TrackerTarget[] = ([
    { type: 'character', id: host.state.characterId, label: host.state.characterName },
    { type: 'persona', id: host.state.pocketPersonaActorId, label: host.state.pocketPersona.displayName || 'You' },
    ...listPocketActors(host.state).map(actor => ({ type: 'character' as const, id: actor.actorId, label: actor.name })),
    ...listPocketActors(host.state).map(actor => ({ type: 'relationship' as const, id: actor.actorId, label: `You & ${actor.name}` })),
    { type: 'scene', id: '', label: '현재 장면' }, { type: 'world', id: '', label: 'World' }, { type: 'custom', id: '', label: '다른 것' },
  ] as TrackerTarget[]).filter((entry, index, all) => all.findIndex(other => other.type === entry.type && other.id === entry.id) === index)
  if (!targets.some(entry => entry.type === source.target.type && entry.id === source.target.id)) targets.unshift(source.target)
  const targetIndex = targets.findIndex(entry => entry.type === source.target.type && entry.id === source.target.id)
  const belongs = choice('대상', targets.map((entry, index) => [String(index), entry.label]), String(targetIndex))
  const custom = el('input', 'lp-input'); custom.value = source.target.label; custom.placeholder = '무엇을 추적하나요?'
  const customField = fieldBlock('대상 이름', custom)
  const value = el('input', 'lp-input'); value.type = 'number'; value.step = 'any'; value.value = String(source.value)
  const states = el('textarea', 'lp-textarea'); states.value = source.kind === 'state' ? source.states.join('\n') : 'Stable\nWounded\nRecovering'
  const fieldValue = el('textarea', 'lp-textarea'); fieldValue.maxLength = 2000; fieldValue.value = source.kind === 'state' && source.freeText ? source.state : '';
  const fieldValueBlock = fieldBlock('필드 텍스트',fieldValue,'자유 텍스트, 너나 스토리 이벤트가 갱신.');
  const state = choice('현재 상태', [], source.kind === 'state' ? source.state : '')
  const mode = choice('업데이트', [['manual', '수동으로'], ['model', '스토리 이벤트'], ['automatic', '경과 시간'], ['jev', '트래커 저지']], source.updateMode)
  const modeHelp = el('p', 'lp-copy lp-tracker-mode-help')
  modeHelp.setAttribute('aria-live', 'polite')
  mode.field.append(modeHelp)
  const modelPrompt = el('textarea', 'lp-textarea'); modelPrompt.maxLength = 2000; modelPrompt.value = source.modelPrompt || ''; modelPrompt.placeholder = '단서를 발견하면 1 증가. 미스터리가 풀리면 초기화.'
  const promptField = fieldBlock('지시', modelPrompt, 'Tell the model when and how to update this tracker. Leave blank to use the default story rules.')
  const jev = sectionBlock('트래커 저지', 'Estimates this value from recent story messages. Uncertain answers keep the current value.')
  const question = el('textarea', 'lp-textarea'); question.maxLength = 240; question.value = source.jev?.question || `What is the current ${source.label.toLowerCase()}?`; question.placeholder = '이 대상에 대해 구체적 질문 하나를 하세요.'
  const confidence = el('input', 'lp-input'); confidence.type = 'number'; confidence.min = '0'; confidence.max = '1'; confidence.step = '.05'; confidence.value = String(source.jev?.minConfidence ?? .65)
  const levels = el('textarea', 'lp-textarea'); levels.value = (source.jev?.levels.length ? source.jev.levels : [{ value: source.min, label: source.bands[0]?.label || '낮음' }, { value: (source.min + source.max) / 2, label: source.bands[Math.floor(source.bands.length / 2)]?.label || '보통' }, { value: source.max, label: source.bands.at(-1)?.label || '높음' }]).map(level => `${level.value} | ${level.label}`).join('\n')
  const levelField = fieldBlock('채점 기준', levels, '2–10 levels, low to high: value | description. Describe what each level looks like in the story.')
  jev.body.append(fieldBlock('질문', question), levelField, fieldBlock('최소 신뢰도', confidence, '0–1. TypeSafe uses provider confidence; LLM confidence is an estimate.'))
  const visible = el('input'); visible.type = 'checkbox'; visible.checked = source.visibleToModel
  const visibleField = controlRow('모델 맥락에 포함', visible, 'Story updates allow the model to change this tracker. Other modes keep it read-only.')
  const valueField = fieldBlock('시작 값', value)
  const stateFields = el('div', 'lp-tracker-config-fields'); stateFields.append(fieldBlock('허용 상태', states, '한 줄에 상태 하나.'), state.field)
  const basic = sectionBlock('기본 요소')
  basic.body.append(fieldBlock('이름', name), belongs.field, customField, kind.field, valueField, stateFields, fieldValueBlock, mode.field, promptField, visibleField)
  const clock = choice('시계', [['roleplay', '스토리 시간'], ['real', '실제 시간']], source.clock)
  const rate = el('input', 'lp-input'); rate.type = 'number'; rate.step = 'any'; rate.value = String(source.ratePerHour)
  const direction = choice('방향', [['down', '카운트다운'], ['up', '카운트업']], source.kind === 'timer' ? source.direction : 'down')
  const automatic = sectionBlock('흐르는 시간', '장면 시계가 불확실하면 스토리 시간은 멈춰요.')
  automatic.body.append(clock.field, direction.field, fieldBlock('시간당 변화', rate, '양수는 더하고 음수는 빼요. 타이머는 선택한 방향을 써요.'))
  const min = el('input', 'lp-input'); min.type = 'number'; min.step = 'any'; min.value = String(source.min)
  const max = el('input', 'lp-input'); max.type = 'number'; max.step = 'any'; max.value = String(source.max)
  const initial = el('input', 'lp-input'); initial.type = 'number'; initial.step = 'any'; initial.value = String(source.initialValue)
  const unit = el('input', 'lp-input'); unit.value = source.unit
  const step = el('input', 'lp-input'); step.type = 'number'; step.step = 'any'; step.value = String(source.kind === 'counter' ? source.step : 1)
  const stepField = fieldBlock('단계 크기', step)
  const key = el('input', 'lp-input'); key.value = source.key
  const color = el('input', 'lp-color-input'); color.type = 'color'; color.value = /^#[0-9a-f]{6}$/i.test(source.color) ? source.color : host.accent
  const presentation = choice('표시', [], source.presentation)
  const clinical = sectionBlock('신체 상태 세부', '선택 스토리 사실. 필요하면 단위 포함; 모르는 값은 비워둬요.')
  const clinicalInputs = CLINICAL_FIELDS.map(([key, label]) => {
    const input = el('input', 'lp-input'); input.value = source.clinical?.[key] || ''; input.maxLength = 160
    clinical.body.append(fieldBlock(label, input)); return [key, input] as const
  })
  const alignment = sectionBlock('파벌 양극', '이 트래커 척도의 양 끝을 이름 지으세요.')
  const lowLabel = el('input', 'lp-input'); lowLabel.value = source.alignment?.lowLabel || 'Outlaw'; lowLabel.maxLength = 80
  const highLabel = el('input', 'lp-input'); highLabel.value = source.alignment?.highLabel || 'Paragon'; highLabel.maxLength = 80
  alignment.body.append(fieldBlock('하위 파벌', lowLabel), fieldBlock('상위 파벌', highLabel))
  const range = el('div', 'lp-tracker-config-fields'); range.append(fieldBlock('최소', min), fieldBlock('최대', max), fieldBlock('값 초기화', initial), fieldBlock('단위', unit), stepField)
  const bandList = el('div', 'lp-band-list')
  const bandRows: Array<{ row: HTMLElement; min: HTMLInputElement; max: HTMLInputElement; label: HTMLInputElement; color: HTMLInputElement; meaning: HTMLSelectElement }> = []
  const addBand = (band: { min: number; max: number; label: string; color: string; meaning?: string }) => {
    const row = el('div', 'lp-band-editor')
    const low = el('input', 'lp-input'); low.type = 'number'; low.step = 'any'; low.value = String(band.min); low.setAttribute('aria-label', '밴드 최소')
    const high = el('input', 'lp-input'); high.type = 'number'; high.step = 'any'; high.value = String(band.max); high.setAttribute('aria-label', '밴드 최대')
    const label = el('input', 'lp-input'); label.value = band.label; label.placeholder = '밴드 이름'; label.setAttribute('aria-label', '밴드 이름')
    const hue = el('input', 'lp-color-input'); hue.type = 'color'; hue.value = /^#[0-9a-f]{6}$/i.test(band.color) ? band.color : host.accent; hue.setAttribute('aria-label', '밴드 색')
    const remove = button('×', 'lp-button lp-button-quiet'); remove.setAttribute('aria-label', '밴드 제거')
    const meaning = choice('의미', [['neutral', '중립'], ['good', '우호적'], ['bad', '경고']], band.meaning || 'neutral')
    meaning.field.classList.add('lp-band-meaning')
    const entry = { row, min: low, max: high, label, color: hue, meaning: meaning.control }; bandRows.push(entry)
    remove.addEventListener('click', () => { bandRows.splice(bandRows.indexOf(entry), 1); row.remove(); remember() })
    row.append(label, low, high, hue, remove, meaning.field); bandList.append(row)
  }
  for (const band of source.bands) addBand(band)
  const bands = sectionBlock('의미 있는 범위', '각 범위의 의미를 적으세요. 높음이 항상 좋음은 아니에요.')
  const add = button('＋ Add a range', 'lp-button lp-button-quiet')
  add.addEventListener('click', () => { addBand({ min: Number(min.value), max: Number(max.value), label: '새 범위', color: color.value }); remember() })
  bands.body.append(bandList, add)
  basic.body.insertBefore(presentation.field, mode.field)
  const advanced = disclosure('세부 조정', range, fieldBlock('색', color), bands.section, fieldBlock('고정 키', key, '모델 도구가 사용. 새 트래커는 고유 키를 받아요.'))
  const collect = () => {
    const isField = kind.control.value === 'field'
    const kindValue = (isField ? 'state' : kind.control.value) as TrackerKind
    const selected = targets[Number(belongs.control.value)]
    return {
      label: name.value.trim(), key: trackerKey(key.value || name.value), kind: kindValue, presentation: presentation.control.value,
      target: { ...selected, label: selected.type === 'custom' ? custom.value.trim() : selected.label },
      value: Number(value.value), initialValue: Number(initial.value), min: Number(min.value), max: Number(max.value), unit: unit.value,
      freeText:isField, state: isField ? fieldValue.value : state.control.value, initialState: isField ? (current?.kind === 'state' && current.freeText ? current.initialState : fieldValue.value) : current?.kind === 'state' ? current.initialState : state.control.value,
      states: [...new Set(states.value.split('\n').map(entry => entry.trim()).filter(Boolean))],
      step: Number(step.value), direction: direction.control.value, color: color.value,
      modelPrompt: modelPrompt.value.trim(),
      clinical: Object.fromEntries(clinicalInputs.map(([key, input]) => [key, input.value.trim()])),
      ...(presentation.control.value === 'alignment' || source.alignment ? { alignment: { lowLabel: lowLabel.value.trim(), highLabel: highLabel.value.trim() } } : {}),
      updateMode: mode.control.value, allowModelWrite: mode.control.value === 'model', visibleToModel: visible.checked, clock: clock.control.value,
      jev: { question: question.value.trim(), minConfidence: Number(confidence.value), levels: levels.value.split('\n').filter(line => line.trim()).map(line => { const delimiter = line.indexOf('|'); return { value: delimiter < 0 ? NaN : Number(line.slice(0, delimiter).trim()), label: delimiter < 0 ? '' : line.slice(delimiter + 1).trim() } }) },
      ratePerHour: kindValue === 'timer' ? Math.abs(Number(rate.value)) * (direction.control.value === 'down' ? -1 : 1) : Number(rate.value),
      bands: kindValue === 'state' ? [] : bandRows.map(entry => ({ min: Number(entry.min.value), max: Number(entry.max.value), label: entry.label.value.trim(), color: entry.color.value, meaning: entry.meaning.value })),
    }
  }
  const refreshFields = () => {
    const isField = kind.control.value === 'field'
    const kindValue = (isField ? 'state' : kind.control.value) as TrackerKind
    promptField.hidden = mode.control.value !== 'model' && !isField
    fieldValueBlock.hidden = !isField
    customField.hidden = targets[Number(belongs.control.value)].type !== 'custom'
    valueField.hidden = kindValue === 'state'; stateFields.hidden = kindValue !== 'state' || isField; range.hidden = kindValue === 'state'; bands.section.hidden = kindValue === 'state'; stepField.hidden = kindValue !== 'counter'
    automatic.section.hidden = mode.control.value !== 'automatic'; direction.field.hidden = kindValue !== 'timer'
    jev.section.hidden = mode.control.value !== 'jev'; levelField.hidden = kindValue === 'state'
    const jevOption = mode.control.querySelector<HTMLOptionElement>('option[value="jev"]')!; jevOption.disabled = isField || kindValue === 'counter' || kindValue === 'timer'
    if (jevOption.disabled && mode.control.value === 'jev') mode.control.value = 'manual'
    const autoOption = mode.control.querySelector<HTMLOptionElement>('option[value="automatic"]')!; autoOption.disabled = kindValue === 'state'
    if (kindValue === 'state' && mode.control.value === 'automatic') mode.control.value = 'manual'
    modeHelp.textContent = trackerUpdateDescription(mode.control.value as PhoneTracker['updateMode'])
    const display = presentation.control.value || source.presentation
    presentation.control.replaceChildren()
    const choices = trackerPresentations(kindValue, isField)
    for (const [id, label] of choices) { const option = el('option', '', label); option.value = id; presentation.control.append(option) }
    presentation.control.value = choices.some(([id]) => id === display) ? display : choices[0][0]
    clinical.section.hidden = kindValue !== 'state' || isField || !(['condition'].includes(presentation.control.value) || presentation.control.value === 'state' && /condition/i.test(name.value))
    alignment.section.hidden = presentation.control.value !== 'alignment'
    const previous = state.control.value || (source.kind === 'state' ? source.state : '')
    state.control.replaceChildren()
    for (const label of [...new Set(states.value.split('\n').map(entry => entry.trim()).filter(Boolean))]) { const option = el('option', '', label); option.value = label; state.control.append(option) }
    if ([...state.control.options].some(option => option.value === previous)) state.control.value = previous
  }
  const remember = () => {
    refreshFields()
    const draft = collect(); host.updateDraft(draft)
    const sample = normalizeTracker({ ...source, ...draft }, { roleplayNow: host.state.roleplayNow })!
    preview.replaceChildren(trackerDisplay(sample, host.state))
    preview.style.setProperty('--tracker-color', draft.color)
  }
  content.append(preview, error, basic.section, clinical.section, alignment.section, automatic.section, jev.section, advanced)
  content.addEventListener('input', remember); content.addEventListener('change', remember)
  refreshFields(); remember()
  commit = () => {
    const draft = collect()
    try { validateTrackerConfig(draft) } catch (failure) { error.textContent = failure instanceof Error ? failure.message : String(failure); error.hidden = false; error.scrollIntoView({ block: 'nearest' }); return }
    if (host.saving) return
    const save = page.querySelector<HTMLButtonElement>('.lp-nav-action:last-child')!; save.disabled = true; save.textContent = '저장 중…'
    host.save({ ...draft, id: current?.id, command: current ? 'configure' : 'create' })
  }
  if (current) { const remove = button('트래커 삭제', 'lp-button lp-button-danger'); remove.disabled = host.pending; remove.addEventListener('click', () => host.send('lumiphone:delete', { kind: 'tracker', id: current.id })); content.append(remove) }
  return page
}
