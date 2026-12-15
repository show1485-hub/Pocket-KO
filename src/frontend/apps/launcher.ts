import { LAUNCHER_APPS, MAX_LAUNCHER_ITEMS, MAX_LAUNCHER_PAGES, launcherItemCount, normalizeLauncherLayout, placeLauncherApp, pocketAppInstalled, removeLauncherItem, removeLauncherPage } from '../../domain/launcher.js'
import type { LauncherApp, LauncherItem, LauncherLayout } from '../../domain/launcher.js'
import type { PhoneState } from '../../types.js'
import { trackerDisplay, refreshTrackerDisplay } from '../components/tracker-display.js'
import { launcherWeatherWidget } from '../components/launcher-weather.js'
import { launcherClockWidget } from '../components/launcher-clock.js'
import { button, el, requestId } from '../shared.js'

export interface LauncherSession {
  drawer?: boolean
  query?: string
  draft?: LauncherLayout
  selected?: LauncherApp
  selectedItem?: string
  pageId?: string
  folderId?: string
  widgetPicker?: boolean
  scrollTop?: number
  placingSlot?: number
  pending?: boolean
  error?: string
}
interface LauncherHost {
  state: PhoneState
  layout: LauncherLayout
  ui: LauncherSession
  appIcon(meta: typeof LAUNCHER_APPS[number], activate: () => void): HTMLButtonElement
  open(app: LauncherApp): void
  openTracker(id: string): void
  onCleanup(cleanup: () => void): void
  save(layout: LauncherLayout): void
}

/** State belongs to the controller's logical device, never a module-global phone. */
export function renderLauncher(host: LauncherHost, extras: HTMLElement[]): HTMLDivElement {
  const root = el('div', 'lp-home lp-launcher'), { ui } = host
  const liveWidgets = new Map<HTMLElement, { trackerId: string; compact: boolean }>()
  const meta = (app: LauncherApp) => LAUNCHER_APPS.find(entry => entry.app === app)!
  const trackerLabel = (id: string) => {
    const tracker = host.state.trackers.find(entry => entry.id === id)
    if (!tracker) return '사용 불가 트래커'
    const duplicates = host.state.trackers.filter(entry => entry.label === tracker.label)
    return duplicates.length > 1 ? `${tracker.label} · ${tracker.target.label || tracker.target.type} (${duplicates.findIndex(entry => entry.id === id) + 1})` : tracker.label
  }
  const clearSelection = () => { ui.selected = undefined; ui.selectedItem = undefined; ui.placingSlot = undefined }
  const folderLabel = (layout: LauncherLayout, folder: Extract<LauncherItem, { kind: 'folder' }>) => {
    if (layout.pages.flatMap(page => page.items).filter(item => item.kind === 'folder' && item.name === folder.name).length < 2) return folder.name
    const page = layout.pages.find(page => page.items.some(item => item.id === folder.id))!
    return `${folder.name} (${page.name}, position ${page.items.findIndex(item => item.id === folder.id) + 1})`
  }
  const action = (text: string, name: string, run: () => void) => {
    const control = button(text, 'lp-launcher-action')
    control.setAttribute('aria-label', name); control.dataset.launcherFocus = name
    control.disabled = Boolean(ui.pending); control.onclick = run; return control
  }
  const paint = (focus?: string) => {
    const scroll = ui.scrollTop || 0
    liveWidgets.clear()
    root.replaceChildren()
    root.dataset.editing = String(Boolean(ui.draft))
    root.dataset.drawer = String(Boolean(ui.drawer))
    const layout = ui.draft || normalizeLauncherLayout(host.layout)
    const installed = (app: LauncherApp) => pocketAppInstalled(layout, app)
    const page = layout.pages.find(page => page.id === ui.pageId) || layout.pages[0]
    ui.pageId = page.id
    const allItems = () => layout.pages.flatMap(page => page.items)
    const widgetLabel = (item: Extract<LauncherItem, { kind: 'tracker' }>) => {
      const missing = allItems().filter(item => item.kind === 'tracker' && !host.state.trackers.some(tracker => tracker.id === item.trackerId))
      return !host.state.trackers.some(tracker => tracker.id === item.trackerId) && missing.length > 1 ? `Unavailable tracker ${missing.findIndex(entry => entry.id === item.id) + 1}` : trackerLabel(item.trackerId)
    }
    const canAdd = launcherItemCount(layout) < MAX_LAUNCHER_ITEMS
    const selectedItem = allItems().find(item => item.id === ui.selectedItem)
    let selectedLabel = ui.selected ? meta(ui.selected).label : selectedItem?.kind === 'folder' ? selectedItem.name : selectedItem?.kind === 'clock' ? '시계·날짜 위젯' : selectedItem?.kind === 'weather' ? '날씨 위젯' : selectedItem?.kind === 'tracker' ? `${widgetLabel(selectedItem)} widget` : ''
    const toolbar = el('div', 'lp-launcher-toolbar')
    toolbar.append(action(ui.drawer ? '‹ 홈' : '모든 앱', ui.drawer ? '홈으로 돌아가기' : '앱 서랍 열기', () => {
      ui.drawer = !ui.drawer; ui.placingSlot = undefined; ui.widgetPicker = false; ui.folderId = undefined; ui.query = ''; paint(ui.drawer ? '앱 검색' : '앱 서랍 열기')
    }))
    if (ui.draft) {
      toolbar.append(action('취소', '레이아웃 변경 취소', () => { ui.draft = undefined; clearSelection(); ui.folderId = undefined; ui.widgetPicker = false; ui.error = undefined; ui.drawer = false; paint('홈 화면 편집') }),
        action(ui.pending ? '저장 중…' : '완료', '홈 레이아웃 저장', () => { ui.pending = true; ui.error = undefined; host.save(structuredClone(ui.draft!)); paint('홈 레이아웃 저장') }))
    } else toolbar.append(action('편집', '홈 화면 편집', () => { ui.draft = structuredClone(layout); paint('레이아웃 변경 취소') }))
    root.append(toolbar)
    if (ui.error) { const error = el('p', 'lp-launcher-error', ui.error); error.setAttribute('role', 'alert'); root.append(error) }
    const appButton = (app: LauncherApp) => {
      const control = host.appIcon(meta(app), () => {
        if (ui.pending) return
        if (ui.draft) {
          if (ui.placingSlot !== undefined) ui.draft = placeLauncherApp(ui.draft, app, ui.placingSlot, page.id)
          clearSelection(); ui.selected = app; ui.drawer = false; ui.folderId = undefined; paint(`Move ${meta(app).label} to`)
        }
        else host.open(app)
      })
      control.dataset.launcherFocus = `Arrange ${meta(app).label}`
      control.disabled = Boolean(ui.pending)
      if (ui.draft) {
        control.setAttribute('aria-label', `Arrange ${meta(app).label}`)
        control.setAttribute('aria-pressed', String(ui.selected === app))
      }
      return control
    }
    if (ui.widgetPicker && ui.draft) {
      const picker = el('section', 'lp-launcher-widget-picker'); picker.setAttribute('aria-label', '위젯')
      picker.append(el('h2', 'lp-launcher-title', '위젯'), action('‹ 홈', '위젯 선택 닫기', () => { ui.widgetPicker = false; paint('위젯 추가') }))
      if (installed('weather') && !allItems().some(item => item.kind === 'weather')) {
        const add = action('날씨 · 현재 스토리 날씨', '날씨 위젯 추가', () => {
          const item: LauncherItem = { id: requestId('weather'), kind: 'weather', size: 'compact', variant: 'stripe' }
          page.items.push(item); clearSelection(); ui.selectedItem = item.id; ui.widgetPicker = false; paint('날씨 위젯 이동')
        })
        add.disabled ||= !canAdd; picker.append(add)
      }
      if (!installed('weather')) picker.append(action('앱 스토어에서 날씨 받기', '앱 스토어에서 날씨 받기', () => host.open('weather')))
      if (!allItems().some(item => item.kind === 'clock')) {
        const add = action('시계·날짜 · 스토리 시간', '시계·날짜 위젯 추가', () => {
          const item: LauncherItem = { id: requestId('clock'), kind: 'clock', size: 'compact' }
          page.items.push(item); clearSelection(); ui.selectedItem = item.id; ui.widgetPicker = false; paint('시계·날짜 위젯 이동')
        })
        add.disabled ||= !canAdd; picker.append(add)
      }
      picker.append(el('h3', 'lp-title', '트래커'))
      const pinned = new Set(allItems().flatMap(item => item.kind === 'tracker' ? [item.trackerId] : []))
      const available = host.state.trackers.filter(tracker => !pinned.has(tracker.id))
      for (const tracker of installed('trackers') ? available : []) {
        const add = action(`${trackerLabel(tracker.id)} · ${tracker.target.label || tracker.target.type}`, `Add ${trackerLabel(tracker.id)} widget`, () => {
          const item: LauncherItem = { id: requestId('widget'), kind: 'tracker', trackerId: tracker.id, size: 'compact' }
          page.items.push(item); clearSelection(); ui.selectedItem = item.id; ui.widgetPicker = false; paint(`Move ${trackerLabel(tracker.id)} widget to`)
        })
        add.disabled ||= !canAdd; picker.append(add)
      }
      if (!installed('trackers')) picker.append(action('앱 스토어에서 트래커 받기', '앱 스토어에서 트래커 받기', () => host.open('trackers')))
      else if (!available.length) picker.append(el('p', 'lp-launcher-subtitle', host.state.trackers.length ? '모든 트래커에 이미 위젯이 있어요.' : '아직 트래커가 없어요. 트래커에서 만드세요.'), action('트래커 열기', '트래커 열기', () => host.open('trackers')))
      root.append(picker)
    } else if (ui.drawer) {
      const drawer = el('section', 'lp-launcher-drawer'); drawer.setAttribute('aria-label', '앱 서랍')
      drawer.append(el('h2', 'lp-launcher-title', '모든 앱'), el('p', 'lp-launcher-subtitle', ui.draft ? '폰에 놓을 앱을 고르세요.' : '폰에 있는 모든 것.'))
      const label = el('label', 'lp-launcher-search'), search = el('input')
      label.append(el('span', 'lp-sr-only', '앱 검색'), search)
      search.type = 'search'; search.placeholder = '앱 검색'; search.value = ui.query || ''; search.dataset.launcherFocus = '앱 검색'
      const grid = el('div', 'lp-app-grid'), empty = el('p', 'lp-launcher-subtitle', '일치하는 앱이 없어요.')
      const apps = [...LAUNCHER_APPS].filter(entry => installed(entry.app)).sort((a, b) => a.label.localeCompare(b.label)).map(entry => {
        const control = appButton(entry.app); grid.append(control); return { control, label: entry.label.toLowerCase() }
      })
      const filter = () => {
        const query = (ui.query || '').trim().toLowerCase()
        for (const entry of apps) entry.control.hidden = !entry.label.includes(query)
        empty.hidden = apps.some(entry => !entry.control.hidden)
      }
      search.oninput = () => { ui.query = search.value; filter() }; filter()
      drawer.append(label, grid, empty, action('앱 스토어에서 앱 찾기', '앱 스토어 열기', () => host.open('appstore'))); root.append(drawer)
    } else {
      const body = el('div', 'lp-launcher-body')
      body.onscroll = () => { ui.scrollTop = body.scrollTop }
      root.append(body)
      const openFolder = allItems().find(item => item.kind === 'folder' && item.id === ui.folderId)
      if (openFolder?.kind === 'folder') {
        const folderHead = el('div', 'lp-launcher-folder-heading')
        folderHead.append(el('h2', 'lp-launcher-title', openFolder.name), action('닫기', '폴더 닫기', () => { ui.folderId = undefined; paint(`Open folder: ${folderLabel(layout, openFolder)}`) }))
        body.append(folderHead)
      } else ui.folderId = undefined
      if (ui.draft) {
        const tools = el('div', 'lp-launcher-edit-tools')
        const widget = action('위젯', '위젯 추가', () => { ui.widgetPicker = true; ui.folderId = undefined; paint('위젯 선택 닫기') })
        const folder = action('폴더', '폴더 만들기', () => {
          const names = new Set(allItems().flatMap(item => item.kind === 'folder' ? [item.name] : []))
          let name = '폴더'
          for (let number = 2; names.has(name); number++) name = `Folder ${number}`
          const item: LauncherItem = { id: requestId('folder'), kind: 'folder', name, apps: [] }
          page.items.push(item); clearSelection(); ui.folderId = undefined; ui.selectedItem = item.id; paint('폴더 이름')
        })
        widget.disabled ||= !canAdd; folder.disabled ||= !canAdd; tools.append(widget, folder)
        if (layout.pages.length > 1) {
          const receiver = layout.pages[layout.pages.indexOf(page) === 0 ? 1 : layout.pages.indexOf(page) - 1]
          tools.append(action('화면 제거', `Remove ${page.name} screen and move its items to ${receiver.name}`, () => {
            ui.draft = removeLauncherPage(layout, page.id); ui.pageId = receiver.id; ui.folderId = undefined; clearSelection(); paint('레이아웃 변경 취소')
          }))
        }
        body.append(tools)
      }
      const grid = el('section', 'lp-app-grid'); grid.setAttribute('aria-label', '홈 앱')
      if (openFolder?.kind === 'folder') {
        grid.setAttribute('aria-label', `${openFolder.name} folder apps`)
        for (const app of openFolder.apps.filter(installed)) grid.append(appButton(app))
        if (!openFolder.apps.some(installed)) grid.append(el('p', 'lp-launcher-empty', '이 폴더에 설치된 앱이 없어요. 앱 스토어에서 찾으세요.'))
      } else for (const item of page.items) {
        if (item.kind === 'app' && !installed(item.app) || item.kind === 'weather' && !installed('weather') || item.kind === 'tracker' && !installed('trackers')) continue
        if (item.kind === 'app') { grid.append(appButton(item.app)); continue }
        if (item.kind === 'folder') {
          const name = ui.draft ? `Arrange folder: ${folderLabel(layout, item)}` : `Open folder: ${folderLabel(layout, item)}`
          const tile = action('', name, () => {
            if (ui.draft) { clearSelection(); ui.selectedItem = item.id; paint('폴더 이름') }
            else { ui.folderId = item.id; paint('폴더 닫기') }
          })
          tile.className = 'lp-app-icon'
          tile.dataset.launcherItem = item.id
          if (ui.draft) tile.setAttribute('aria-pressed', String(ui.selectedItem === item.id))
          const box = el('span', 'lp-app-icon-box lp-launcher-folder'), preview = el('span', 'lp-launcher-folder-preview')
          preview.setAttribute('aria-hidden', 'true')
          for (const app of item.apps.filter(installed).slice(0, 4)) {
            const miniature = host.appIcon(meta(app), () => {}).querySelector('.lp-app-icon-box')?.cloneNode(true) as HTMLElement | undefined
            miniature?.querySelectorAll('.lp-app-dot').forEach(dot => dot.remove())
            if (miniature) preview.append(miniature)
          }
          box.append(preview); tile.append(box, el('span', 'lp-app-label', item.name)); grid.append(tile)
        } else if (item.kind === 'weather' || item.kind === 'clock') {
          const name = item.kind === 'weather' ? 'Weather' : '시계·날짜'
          const widget = el('div', 'lp-launcher-widget'); widget.dataset.size = item.size; widget.dataset.systemWidget = item.kind
          if (item.kind === 'weather') widget.dataset.weatherVariant = item.variant || 'card'
          const open = action('', ui.draft ? `Arrange ${name} widget` : `Open ${name} widget`, () => {
            if (ui.draft) { clearSelection(); ui.selectedItem = item.id; paint(`Move ${name} widget to`) }
            else host.open(item.kind === 'weather' ? 'weather' : 'calendar')
          })
          open.className = 'lp-launcher-widget-open'
          if (ui.draft) open.setAttribute('aria-pressed', String(ui.selectedItem === item.id))
          widget.append(item.kind === 'weather' ? launcherWeatherWidget(host.state.weather, item.variant) : launcherClockWidget(host.state), open); grid.append(widget)
        } else {
          const tracker = host.state.trackers.find(tracker => tracker.id === item.trackerId)
          const widget = el('div', 'lp-launcher-widget'); widget.dataset.size = item.size
          widget.dataset.trackerWidget = item.trackerId
          const label = widgetLabel(item)
          const card = tracker ? trackerDisplay(item.size === 'compact' ? { ...tracker, presentation: 'compact' } : tracker, host.state) : el('div', 'lp-card lp-launcher-missing-widget', '트래커 사용 불가 · 편집에서 이 위젯을 제거하세요.')
          const open = action('', ui.draft ? `Arrange ${label} widget` : `Open tracker: ${label}`, () => {
            if (ui.draft) { clearSelection(); ui.selectedItem = item.id; paint(`Move ${label} widget to`) }
            else if (tracker) host.openTracker(tracker.id)
          })
          open.className = 'lp-launcher-widget-open'; open.disabled ||= !tracker && !ui.draft
          if (ui.draft) open.setAttribute('aria-pressed', String(ui.selectedItem === item.id))
          widget.append(card, open); grid.append(widget)
          if (tracker?.updateMode === 'automatic') liveWidgets.set(card, { trackerId: tracker.id, compact: item.size === 'compact' })
        }
      }
      if (!openFolder && !page.items.length) grid.append(el('p', 'lp-launcher-empty', ui.draft ? '이 화면에 앱·폴더·트래커 위젯을 추가하세요.' : 'A little room to breathe. Find your apps in All apps.'))
      body.append(grid)
      if (ui.draft) {
        const editor = el('section', 'lp-launcher-editor'); editor.setAttribute('aria-label', '바로가기 정렬')
        const selected = ui.selected
        const heading = el('div', 'lp-launcher-editor-heading')
        heading.append(el('strong', '', selectedLabel || '앱 정렬'))
        editor.append(heading)
        if (selected || selectedItem) {
          heading.append(action('제거', `Remove ${selectedLabel}${selected ? ' shortcut' : ''}`, () => {
            if (selected) {
              ui.draft = removeLauncherItem(layout, allItems().find(item => item.kind === 'app' && item.app === selected)?.id || '')
              ui.draft.dock = ui.draft.dock.map(app => app === selected ? null : app)
              for (const page of ui.draft.pages) for (const item of page.items) if (item.kind === 'folder') item.apps = item.apps.filter(app => app !== selected)
            } else ui.draft = removeLauncherItem(layout, selectedItem!.id)
            clearSelection(); paint('레이아웃 변경 취소')
          }))
          if (selectedItem?.kind === 'folder') {
            const name = el('label', 'lp-launcher-location'), input = el('input')
            name.append(el('span', 'lp-sr-only', '폴더 이름'), input); input.type = 'text'; input.maxLength = 40; input.value = selectedItem.name; input.dataset.launcherFocus = '폴더 이름'; input.disabled = Boolean(ui.pending)
            input.oninput = () => {
              const previous = selectedLabel
              selectedItem.name = input.value.trim().slice(0, 40) || '폴더'; selectedLabel = selectedItem.name
              heading.querySelector('strong')!.textContent = selectedLabel
              const names = new Map([['제거 ' + previous, '제거 ' + selectedLabel], ['앱 편집: ' + previous, '앱 편집: ' + selectedLabel], ['이동 ' + previous + ' to', '이동 ' + selectedLabel + ' to'], ['앞으로: ' + previous, '앞으로: ' + selectedLabel], ['뒤로: ' + previous, '뒤로: ' + selectedLabel]])
              for (const control of editor.querySelectorAll<HTMLElement>('[aria-label],[data-launcher-focus]')) {
                const name = control.getAttribute('aria-label'), focus = control.dataset.launcherFocus
                if (name && names.has(name)) control.setAttribute('aria-label', names.get(name)!)
                if (focus && names.has(focus)) control.dataset.launcherFocus = names.get(focus)!
              }
              for (const label of editor.querySelectorAll('label > .lp-sr-only')) if (names.has(label.textContent || '')) label.textContent = names.get(label.textContent!)!
              for (const tile of root.querySelectorAll<HTMLElement>('[data-launcher-item]')) if (tile.dataset.launcherItem === selectedItem.id) {
                tile.querySelector('.lp-app-label')!.textContent = selectedLabel
                tile.setAttribute('aria-label', `Arrange folder: ${folderLabel(layout, selectedItem)}`); tile.dataset.launcherFocus = `Arrange folder: ${folderLabel(layout, selectedItem)}`
              }
            }
            editor.append(name, action('폴더 열기', `Edit apps in ${selectedItem.name}`, () => { ui.folderId = selectedItem.id; clearSelection(); paint('폴더 닫기') }))
          }
          const controls = el('div', 'lp-launcher-editor-actions'), location = el('label', 'lp-launcher-location')
          location.append(el('span', 'lp-sr-only', `Move ${selectedLabel} to`))
          const destination = el('select')
          for (const screen of layout.pages) { const option = el('option', '', screen.name); option.value = `page:${screen.id}`; destination.append(option) }
          if (selected) layout.dock.forEach((app, index) => {
            const option = el('option', '', `Dock ${index + 1} · ${app ? meta(app).label : '비어 있음'}`)
            option.value = String(index); destination.append(option)
          })
          if (selected) for (const folder of allItems().filter(item => item.kind === 'folder')) {
            const option = el('option', '', `Folder · ${folderLabel(layout, folder)}`); option.value = `folder:${folder.id}`; destination.append(option)
          }
          const sourcePage = layout.pages.find(page => page.items.some(item => item.id === selectedItem?.id || (item.kind === 'app' && item.app === selected)))
          const sourceFolder = selected ? allItems().find(item => item.kind === 'folder' && item.apps.includes(selected)) : null
          const dockIndex = selected ? layout.dock.indexOf(selected) : -1
          // An app chosen from the drawer can have no shortcut yet.
          const hidden = !sourcePage && !sourceFolder && dockIndex < 0
          if (hidden) {
            const option = el('option', '', '위치 선택…'); option.value = ''; option.disabled = true; destination.prepend(option)
          }
          destination.value = hidden ? '' : dockIndex >= 0 ? String(dockIndex) : sourceFolder ? `folder:${sourceFolder.id}` : `page:${sourcePage!.id}`
          destination.disabled = Boolean(ui.pending); destination.dataset.launcherFocus = `Move ${selectedLabel} to`
          destination.onchange = () => {
            const value = destination.value
            if (selected) ui.draft = placeLauncherApp(layout, selected, value.startsWith('page:') ? { pageId: value.slice(5) } : value.startsWith('folder:') ? { folderId: value.slice(7) } : Number(value), page.id)
            else if (selectedItem && value.startsWith('page:')) {
              for (const screen of layout.pages) screen.items = screen.items.filter(item => item.id !== selectedItem.id)
              layout.pages.find(page => page.id === value.slice(5))!.items.push(selectedItem)
            }
            if (value.startsWith('page:')) { ui.pageId = value.slice(5); ui.folderId = undefined }
            paint(`Move ${selectedLabel} to`)
          }
          location.append(destination); controls.append(location)
          const siblings = sourceFolder?.kind === 'folder' ? sourceFolder.apps : sourcePage?.items
          const index = selected && sourceFolder?.kind === 'folder' ? sourceFolder.apps.indexOf(selected) : sourcePage?.items.findIndex(item => item.id === selectedItem?.id || (item.kind === 'app' && item.app === selected)) ?? -1
          for (const [offset, text] of [[-1, '앞으로 이동'], [1, '뒤로 이동']] as const) {
            const move = action(offset < 0 ? '←' : '→', `${text}: ${selectedLabel}`, () => {
              if (siblings) [siblings[index], siblings[index + offset]] = [siblings[index + offset], siblings[index]]; paint(`${text}: ${selectedLabel}`)
            })
            move.title = text
            move.disabled ||= index < 0 || index + offset < 0 || index + offset >= (siblings?.length || 0)
            controls.append(move)
          }
          editor.append(controls)
          if (selectedItem?.kind === 'tracker' || selectedItem?.kind === 'weather' || selectedItem?.kind === 'clock') {
            const name = selectedItem.kind === 'weather' ? 'Weather' : selectedItem.kind === 'clock' ? '시계·날짜' : trackerLabel(selectedItem.trackerId)
            const label = el('label', 'lp-launcher-location'), size = el('select')
            label.append(el('span', 'lp-sr-only', `Widget size: ${name}`), size)
            for (const value of ['compact', 'wide'] as const) { const option = el('option', '', value === 'compact' ? '컴팩트 · 절반 너비' : '와이드 · 전체 너비'); option.value = value; size.append(option) }
            size.value = selectedItem.size; size.disabled = Boolean(ui.pending); size.dataset.launcherFocus = `Widget size: ${name}`
            size.onchange = () => { selectedItem.size = size.value === 'wide' ? 'wide' : 'compact'; paint(size.dataset.launcherFocus) }; editor.append(label)
          }
          if (selectedItem?.kind === 'weather') {
            const label = el('label', 'lp-launcher-location'), variant = el('select')
            label.append(el('span', 'lp-sr-only', '날씨 레이아웃'), variant)
            for (const [value, text] of [['card', '카드 · 앱 2줄'], ['stripe', '스트라이프 · 앱 1줄']]) { const option = el('option', '', text); option.value = value; variant.append(option) }
            variant.value = selectedItem.variant || 'card'; variant.disabled = Boolean(ui.pending); variant.dataset.launcherFocus = '날씨 레이아웃'
            variant.onchange = () => { if (variant.value === 'stripe') selectedItem.variant = 'stripe'; else delete selectedItem.variant; paint('날씨 레이아웃') }
            editor.append(label)
          }
        } else editor.append(el('p', '', '앱을 고르거나, 모든 앱에서 추가하세요.'))
        body.append(editor)
      } else body.append(...extras)
      const footer = el('div', 'lp-launcher-footer'), dock = el('nav', 'lp-home-dock'); dock.setAttribute('aria-label', '독')
      const dots = el('nav', 'lp-launcher-pages'); dots.setAttribute('aria-label', '홈 화면')
      layout.pages.forEach((screen, index) => {
        const dot = action('', `Go to Home screen ${index + 1}: ${screen.name}`, () => { ui.pageId = screen.id; ui.folderId = undefined; clearSelection(); ui.scrollTop = 0; paint(`Go to Home screen ${index + 1}: ${screen.name}`) })
        dot.classList.add('lp-launcher-page-dot'); dot.title = screen.name
        if (screen.id === page.id) dot.setAttribute('aria-current', 'page')
        const mark = el('span'); mark.setAttribute('aria-hidden', 'true'); dot.append(mark); dots.append(dot)
      })
      if (ui.draft) {
        const add = action('+', '홈 화면 추가', () => {
          let number = layout.pages.length + 1
          while (layout.pages.some(page => page.name === `Screen ${number}`)) number++
          const screen = { id: requestId('screen'), name: `Screen ${number}`, items: [] }
          layout.pages.push(screen); ui.pageId = screen.id; ui.folderId = undefined; ui.scrollTop = 0; clearSelection(); paint('홈 화면 추가')
        })
        add.classList.add('lp-launcher-page-add'); add.disabled ||= layout.pages.length >= MAX_LAUNCHER_PAGES; dots.append(add)
        add.title = `Up to ${MAX_LAUNCHER_PAGES} Home screens`
      }
      layout.dock.forEach((app, index) => {
        if (app && installed(app)) dock.append(appButton(app))
        else {
          const empty = action('+', `Choose app for dock slot ${index + 1}`, () => { ui.draft ||= structuredClone(layout); ui.placingSlot = index; ui.drawer = true; ui.query = ''; paint('앱 검색') })
          empty.classList.add('lp-launcher-empty-slot'); dock.append(empty)
        }
      })
      footer.append(dots, dock); root.append(footer)
      body.scrollTop = scroll
      if (!root.isConnected) root.ownerDocument.defaultView?.requestAnimationFrame?.(() => { if (body.isConnected) body.scrollTop = scroll })
    }
    if (focus) root.querySelectorAll<HTMLElement>('[data-launcher-focus]').forEach(node => {
      if (node.dataset.launcherFocus !== focus) return
      node.focus({ preventScroll: true })
      const body = node.closest('.lp-launcher-body')
      if (body && root.isConnected) { const bounds = body.getBoundingClientRect(), target = node.getBoundingClientRect(); if (target.top < bounds.top || target.bottom > bounds.bottom) node.scrollIntoView?.({ block: 'nearest' }) }
    })
  }
  // The controller handles the phone-level Escape path after this local surface.
  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || ui.pending) return
    if (ui.folderId) { const layout = ui.draft || host.layout; const folder = layout.pages.flatMap(page => page.items).find(item => item.id === ui.folderId); ui.folderId = undefined; paint(folder?.kind === 'folder' ? `Open folder: ${folderLabel(layout, folder)}` : '앱 서랍 열기') }
    else if (ui.widgetPicker) { ui.widgetPicker = false; paint('위젯 추가') }
    else if (ui.drawer) { ui.placingSlot = undefined; ui.drawer = false; ui.query = ''; paint('앱 서랍 열기') }
    else if (ui.draft) { ui.draft = undefined; clearSelection(); ui.error = undefined; paint('홈 화면 편집') }
    else return
    event.preventDefault(); event.stopPropagation()
  })
  paint()
  if (host.state.trackers.some(tracker => tracker.updateMode === 'automatic')) {
    const timer = setInterval(() => {
      if (!root.isConnected || root.closest('[hidden]')) return
      for (const [card, entry] of liveWidgets) {
        const tracker = host.state.trackers.find(tracker => tracker.id === entry.trackerId)
        if (tracker) refreshTrackerDisplay(card, entry.compact ? { ...tracker, presentation: 'compact' } : tracker, host.state, true)
      }
    }, 1000)
    host.onCleanup(() => clearInterval(timer))
  }
  return root
}
