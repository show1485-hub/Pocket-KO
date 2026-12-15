import type { PhoneNotification, PocketRoute } from '../../types.js'
import { activeNotifications } from '../../domain/notifications.js'
import { button, el, formatTime } from '../shared.js'
import type { PageAction } from '../shared.js'

type Page = { page: HTMLDivElement; content: HTMLDivElement }

export interface NotificationsViewHost {
  notifications: PhoneNotification[]
  page(title: string, subtitle?: string, action?: PageAction): Page
  navigate(route: PocketRoute): void
  send(type: string, payload?: Record<string, unknown>): void
}

function sameDay(left: Date, right: Date): boolean {
  return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth() && left.getDate() === right.getDate()
}

function notificationRow(host: NotificationsViewHost, notification: PhoneNotification): HTMLDivElement {
  const row = el('div', 'lp-card lp-notification-row')
  row.dataset.read = String(notification.read)
  row.dataset.severity = notification.severity || 'info'
  const open = button('', 'lp-notification-open')
  const copy = el('span', 'lp-grow')
  copy.append(el('strong', '', notification.title), el('span', 'lp-copy', notification.body), el('time', 'lp-copy', formatTime(notification.createdAt)))
  const avatar = el('span', 'lp-notification-avatar', notification.title.slice(0, 1).toUpperCase()); avatar.setAttribute('aria-hidden', 'true')
  open.append(avatar, copy)
  open.setAttribute('aria-label', `Open ${notification.title}`)
  open.addEventListener('click', () => {
    host.send('lumiphone:notification_mark_read', { notificationId: notification.id })
    host.navigate(notification.route || { app: notification.app })
  })
  const dismiss = button('×', 'lp-notification-dismiss')
  dismiss.setAttribute('aria-label', `Dismiss ${notification.title}`)
  dismiss.addEventListener('click', () => host.send('lumiphone:notification_dismiss', { notificationId: notification.id }))
  row.append(open, dismiss)
  return row
}

export function renderNotificationsView(host: NotificationsViewHost): HTMLDivElement {
  const notifications = activeNotifications(host.notifications).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  const unread = notifications.filter((entry) => !entry.read).length
  const { page, content } = host.page('알림 센터', unread ? `${unread} unread` : '모두 확인함', { label: notifications.length ? '지우기' : '', enabled: Boolean(notifications.length), callback: () => { if (window.confirm('모든 알림을 지울까요? 메시지는 각 앱에 남아요.')) host.send('lumiphone:notifications_clear', { mode: 'all' }) } })
  if (notifications.some((entry) => entry.read)) {
    const clearRead = button('읽음 지우기', 'lp-button lp-button-quiet')
    clearRead.addEventListener('click', () => host.send('lumiphone:notifications_clear', { mode: 'read' }))
    content.appendChild(clearRead)
  }
  const today: PhoneNotification[] = []
  const earlier: PhoneNotification[] = []
  const now = new Date()
  for (const entry of notifications) (sameDay(new Date(entry.createdAt), now) ? today : earlier).push(entry)
  for (const [label, entries] of [['오늘', today], ['이전', earlier]] as const) {
    if (!entries.length) continue
    const group = el('section', 'lp-notification-group')
    group.appendChild(el('div', 'lp-eyebrow', label))
    for (const entry of entries) group.appendChild(notificationRow(host, entry))
    content.appendChild(group)
  }
  if (!notifications.length) content.appendChild(el('p', 'lp-notification-empty', '알림이 없어요. 메시지·트래커·노트·타임라인 데이터는 각 앱에 남아요.'))
  return page
}
