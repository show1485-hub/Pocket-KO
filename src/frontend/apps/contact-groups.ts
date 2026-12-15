import type { ContactsViewHost } from './contacts.js'
import { renderNpcBank } from './contacts-browser.js'
import { applyRankedSearch } from '../components/ranked-search.js'
import { button, el } from '../shared.js'
import { actionGroup, fieldBlock, identityBlock, sectionBlock } from '../components/ui.js'

function members(host: ContactsViewHost, bank: boolean) {
  return bank ? host.npcBank : host.state.contacts
}

function groupEditor(host: ContactsViewHost, bank: boolean, importing = false) {
  const group = (bank ? host.bankGroups : host.state.contactGroups || []).find(group => group.id === host.selectedGroupId)
  if (host.selectedGroupId && !group) return host.empty('그룹 사용 불가', '이 그룹은 제거됐어요.')
  const { page, content } = host.page(importing ? '캐스트 가져오기' : group ? `Edit ${group.name}` : bank ? '새 포터블 캐스트' : '새 연락처 그룹', bank ? '채팅 전반에 저장된 NPC 정체성' : '이 롤플레이의 연락처')
  const name = el('input', 'lp-input'); name.value = host.collectionDraft?.name as string ?? group?.name ?? ''; name.placeholder = '그룹 이름'
  const selected = new Set(host.collectionDraft?.memberIds as string[] ?? group?.memberIds ?? [])
  const choices = el('div', 'lp-contact-checklist lp-participant-picker')
  const available = members(host, bank).filter(entry => !importing || group?.memberIds.includes(entry.id))
  const count = el('p', 'lp-copy')
  const actions = actionGroup()
  const save = button(host.collectionSaving ? 'Saving…' : importing ? '선택 가져오기' : '그룹 저장', 'lp-button')
  const remember = () => {
    const memberIds = [...choices.querySelectorAll<HTMLInputElement>('input:checked')].map(input => input.value)
    host.updateCollectionDraft({ name: name.value, memberIds })
    count.textContent = `${memberIds.length} selected${importing ? ' · linked members will be reused' : ''}`
    save.disabled = host.collectionSaving || !memberIds.length || (!importing && !name.value.trim())
  }
  for (const entry of available) {
    const row = el('label', 'lp-picker-row')
    const check = el('input'); check.type = 'checkbox'; check.value = entry.id; check.checked = selected.has(entry.id)
    const linked = bank && host.state.contacts.some(contact => contact.source.kind === 'npc' && contact.source.bankId === entry.id)
    row.append(check, identityBlock({ name: entry.name, meta: `${entry.role}${linked ? ' · already in this chat' : ''}` }))
    check.addEventListener('change', remember); choices.append(row)
  }
  const all = button('전체 선택', 'lp-button lp-button-quiet')
  all.addEventListener('click', () => { for (const input of choices.querySelectorAll<HTMLInputElement>('input')) input.checked = true; remember() })
  const none = button('지우기', 'lp-button lp-button-quiet')
  none.addEventListener('click', () => { for (const input of choices.querySelectorAll<HTMLInputElement>('input')) input.checked = false; remember() })
  actions.append(all, none)
  name.addEventListener('input', remember)
  save.addEventListener('click', () => {
    const memberIds = [...choices.querySelectorAll<HTMLInputElement>('input:checked')].map(input => input.value)
    host.saveCollection(importing ? 'lumiphone:npc_cast_import' : bank ? 'lumiphone:npc_cast_save' : 'lumiphone:contact_group_save', { groupId: group?.id, name: name.value.trim(), memberIds })
  })
  if (!importing) content.append(fieldBlock('이름', name))
  else content.append(el('p', 'lp-copy', 'Import stable profiles and photos. Presence, relationships, messages, and tracker values stay in their original chats.'))
  content.append(count, actions, choices, save)
  if (!available.length) content.append(el('p', 'lp-copy', bank ? '먼저 NPC 프로필 몇 개를 Bank에 저장하세요.' : '먼저 연락처를 추가하세요.'))
  remember()
  return page
}

function bankEditor(host: ContactsViewHost) {
  const entry = host.npcBank.find(entry => entry.id === host.selectedContactId)
  if (!entry) return host.empty('프로필 사용 불가', '이 NPC Bank 프로필은 제거됐어요.')
  const { page, content } = host.page('Bank 프로필 편집', '변경은 이후 가져오기에 적용돼요')
  const source = { ...entry, ...host.collectionDraft }
  const fields: Record<string, HTMLInputElement | HTMLTextAreaElement> = {}
  for (const [key, label, multiline, value] of [
    ['name', '이름', false, source.name], ['role', '역할', false, source.role], ['identityBrief', '압축 프로필', true, source.identityBrief],
    ['personality', '성격', true, source.phoneProfile?.personality], ['appearance', '외형', true, source.phoneProfile?.appearance], ['textingStyle', '문자 스타일', true, source.phoneProfile?.textingStyle],
    ['aliases', '별칭 · 한 줄에 하나', true, (source.aliases as string[]).join('\n')], ['tags', '태그 · 한 줄에 하나', true, (source.tags as string[]).join('\n')],
  ] as const) {
    const input = multiline ? el('textarea', 'lp-textarea') : el('input', 'lp-input'); input.value = String(value || ''); fields[key] = input; content.append(fieldBlock(label, input))
  }
  const collect = () => ({ name: fields.name.value, role: fields.role.value, identityBrief: fields.identityBrief.value, phoneProfile: { personality: fields.personality.value, appearance: fields.appearance.value, textingStyle: fields.textingStyle.value }, aliases: fields.aliases.value.split('\n').filter(Boolean), tags: fields.tags.value.split('\n').filter(Boolean) })
  content.addEventListener('input', () => host.updateCollectionDraft(collect()))
  const save = button(host.collectionSaving ? 'Saving…' : 'Bank 프로필 저장'); save.disabled = host.collectionSaving
  save.addEventListener('click', () => host.saveCollection('lumiphone:npc_bank_edit', { bankId: entry.id, entry: collect() }))
  content.append(save)
  return page
}

export function renderContactGroups(host: ContactsViewHost) {
  if (host.selectedView === 'group-config') return groupEditor(host, false)
  if (host.selectedView === 'cast-config') return groupEditor(host, true)
  if (host.selectedView === 'cast-import') return groupEditor(host, true, true)
  if (host.selectedView === 'bank-entry') return bankEditor(host)
  if (host.selectedView === 'bank') return renderNpcBank(host)
  const {page,content}=host.page('연락처 그룹','이 롤플레이의 컬렉션',{label:'새로',callback:()=>host.selectGroup('','group-config')})
  page.classList.add('lp-bank-organized')
  const groups=host.state.contactGroups||[],search=el('input','lp-input');search.type='search';search.placeholder='연락처 그룹 검색';search.setAttribute('aria-label','연락처 그룹 검색')
  const cards:Array<{node:HTMLElement;name:string;terms:string}>=[]
  const bank=button('NPC Bank & portable casts','lp-button lp-button-quiet');bank.onclick=()=>host.selectGroup('','bank');content.append(search,bank)
  for(const group of groups){
    const people=group.memberIds.map(id=>host.state.contacts.find(entry=>entry.id===id)).filter(entry=>Boolean(entry))
    const {section,body}=sectionBlock(group.name,`${people.length} members`,'lp-card lp-contact-group')
    body.append(el('p','lp-copy',people.map(entry=>entry!.name).join(' · ')||'남은 멤버가 없어요. 그룹을 편집해 사람을 추가하세요.'))
    const actions=actionGroup(),edit=button('편집','lp-button lp-button-quiet'),chat=button('그룹 채팅 시작'),save=button(group.bankGroupId?'저장된 캐스트 갱신':'포터블 캐스트로 저장','lp-button lp-button-quiet'),remove=button('그룹 제거','lp-button lp-button-danger')
    edit.onclick=()=>host.selectGroup(group.id,'group-config');chat.disabled=group.memberIds.length<2;chat.onclick=()=>host.startGroup(group.name,group.memberIds)
    save.disabled=!people.length||people.some(entry=>entry!.source.kind!=='npc')||host.collectionSaving;save.onclick=()=>host.saveCollection('lumiphone:contact_group_bank',{groupId:group.id})
    if(save.disabled&&people.length)body.append(el('p','lp-copy','포터블 캐스트는 Pocket NPC를 담아요. 연결된 캐릭터는 로컬에 남아요.'))
    remove.disabled=host.collectionSaving;remove.onclick=()=>host.saveCollection('lumiphone:contact_group_delete',{groupId:group.id})
    actions.append(edit,chat,save,remove);body.append(actions);content.append(section);cards.push({node:section,name:group.name,terms:group.name+' '+people.map(entry=>entry!.name).join(' ')})
  }
  if(!groups.length)content.append(el('p','lp-copy','여기서 캐스트·가족·팀·파벌을 정리하세요.'))
  const empty=el('p','lp-copy','일치하는 그룹이 없어요.');empty.hidden=true;content.append(empty)
  search.oninput=()=>{empty.hidden=applyRankedSearch(cards,search.value)>0||!search.value.trim()}
  return page
}
