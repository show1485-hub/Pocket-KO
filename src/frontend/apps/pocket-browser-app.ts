import { el } from '../shared.js'
import { webData, webAction, quiz, form, input, conversations, type NativeHost } from './native-ui.js'
import { empty, go, header, icon, scroll, subBack, textButton, tool } from './native-chrome.js'

export function renderPocketBrowser(h:NativeHost,root:HTMLElement,back:HTMLElement):void {
  const web=webData(h),panel=h.ui.panels.browser||'browse',tab=web.tabs.find(t=>t.id===web.activeTab),page=web.pages.find(p=>p.id===tab?.pages[tab.index]),navigate=(id:string)=>{h.ui.drafts['web-query']='';h.ui.panels.browser='browse';webAction(h,'open',{id})}
  root.dataset.private=String(h.ui.private)
  const search=(value:string)=>{value=value.trim();if(!value)return;h.ui.drafts['web-query']=value;const existing=web.pages.find(p=>p.address===value||p.title===value);if(existing){navigate(existing.id);return}h.action('browser','search',{query:value,private:h.ui.private},()=>go(h,'results'))}
  const switchPrivacy=()=>{h.ui.private=!h.ui.private;h.ui.privateBrowser=undefined;h.ui.drafts['web-query']='';h.ui.selected.quiz='';h.action('browser','private_clear',{},()=>go(h,'browse'))}
  const addressBar=el('form','br-address-bar'),address=el('input');address.type='search';address.setAttribute('aria-label','검색 또는 주소 입력');address.placeholder='검색 또는 주소 입력';address.value=h.ui.drafts['web-query']||page?.address||'';address.oninput=()=>{h.ui.drafts['web-query']=address.value};addressBar.append(icon(h.ui.private?'user':'lock'),address,tool('주소로 이동','forward',()=>search(address.value)));addressBar.onsubmit=e=>{e.preventDefault();search(address.value)}
  const chrome=el('header','br-chrome');chrome.append(addressBar);root.append(chrome)
  const toolbar=el('nav','br-toolbar');toolbar.setAttribute('aria-label','브라우저 조작')
  const previous=tool('브라우저 뒤로','back',()=>{if(panel!=='browse'){go(h,'browse');return}webAction(h,'back')}),next=tool('브라우저 앞으로','forward',()=>webAction(h,'forward'));previous.disabled=panel==='browse'&&(!tab||tab.index<0);next.disabled=!tab||tab.index>=tab.pages.length-1
  const menu=el('details','br-menu'),summary=el('summary');summary.setAttribute('aria-label','브라우저 메뉴');summary.append(icon('more'));const items=el('div','br-menu-items');back.append(document.createTextNode('Pocket으로'));items.append(textButton('새 탭',()=>{h.ui.panels.browser='browse';webAction(h,'tab_new')}),textButton('북마크',()=>go(h,'saved')),textButton('기록',()=>go(h,'history')),textButton('퀴즈',()=>go(h,'quizzes')),textButton(h.ui.private?'프라이빗 세션 닫기':'프라이빗 세션 열기',switchPrivacy),back);menu.append(summary,items)
  const tabs=tool(`Browser tabs, ${web.tabs.length}`,'tabs',()=>go(h,'tabs'));tabs.append(el('span','br-tab-count',String(web.tabs.length)))
  toolbar.append(previous,next,tool('페이지 공유','share',()=>go(h,'share')),tool('북마크','bookmark',()=>go(h,'saved')),tabs,menu)
  if(!page)toolbar.querySelector<HTMLButtonElement>('[aria-label="Share page"]')!.disabled=true
  const body=scroll();body.classList.add('br-document');root.append(body,toolbar)
  root.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='l'){event.preventDefault();address.focus();address.select()}})
  if(panel==='tabs'){
    const top=el('div','br-view-title');top.append(el('h2','',h.ui.private?'프라이빗 탭':'내 탭'),tool('새 탭','add',()=>{h.ui.panels.browser='browse';webAction(h,'tab_new')}));body.append(top);const grid=el('div','br-tab-overview')
    for(const t of web.tabs){const p=web.pages.find(p=>p.id===t.pages[t.index]),tile=el('section'),head=el('div');head.append(el('strong','',p?.title||'새 탭'),tool(`Close tab ${p?.title||'새 탭'}`,'close',()=>webAction(h,'tab_close',{id:t.id})));const preview=textButton('',()=>{h.ui.panels.browser='browse';webAction(h,'tab_select',{id:t.id})},'br-tab-preview');preview.append(el('span','',p?.address||'pocket'),el('h3','',p?.title||'A fresh page'),el('p','',p?.summary||'다음엔 뭘 찾을까요?'));if(t.id===web.activeTab)tile.dataset.selected='true';tile.append(head,preview);grid.append(tile)}if(!grid.childElementCount)grid.append(empty('A fresh window','탭을 열어 시작하세요.','tabs'));body.append(grid,textButton('+ New tab',()=>{h.ui.panels.browser='browse';webAction(h,'tab_new')},'na-button na-primary'));return
  }
  if(panel==='share'){
    body.classList.add('na-editor');body.append(header('이 페이지 공유',subBack(h,'browse')));if(page)body.append(el('h2','',page.title),el('p','',page.summary),conversations(h,'web-recipient'),textButton('대화에서 공유',()=>webAction(h,'share',{id:page.id,conversationId:h.ui.drafts['web-recipient']}),'na-button na-primary'));return
  }
  if(panel==='quizzes'){
    body.classList.add('na-editor');body.append(header('퀴즈',subBack(h,'browse')));const current=web.quizzes.find(q=>q.id===h.ui.selected.quiz)
    if(current){body.append(textButton('모든 퀴즈',()=>{h.ui.selected.quiz='';h.render()},'na-text-button'));quiz(h,body,current);return}
    const picks=el('div','br-quiz-catalog');picks.append(textButton('작은 여행 퀴즈',()=>webAction(h,'quiz_starter'),'br-quiz-cover'));for(const q of web.quizzes)picks.append(textButton(q.title,()=>{h.ui.selected.quiz=q.id;h.render()},'br-quiz-cover'));body.append(picks,form(h,'퀴즈 만들기',[input(h,'quiz-topic','무엇에 관한 걸로 할까요?')],'퀴즈 만들기',d=>webAction(h,'quiz_create',{topic:d['quiz-topic']})));return
  }
  if(panel==='saved'||panel==='history'){
    body.append(header(panel==='saved'?'북마크':'기록',subBack(h,'browse')));const ids=panel==='saved'?web.bookmarks:[...web.history].reverse()
    if(panel==='history')body.append(textButton('기록 지우기',()=>webAction(h,'history_clear'),'na-text-button'))
    const list=el('div','br-saved-sites');for(const id of ids){const p=web.pages.find(p=>p.id===id);if(!p)continue;const link=textButton('',()=>navigate(p.id),'br-saved-site');link.append(icon('bookmark'),el('strong','',p.title),el('small','',p.address));list.append(link)}if(!ids.length)list.append(empty(panel==='saved'?'내 즐겨찾는 공간':'아직 기록이 없어요','보관한 페이지가 여기 있어요.'));body.append(list);return
  }
  if(panel==='results'){
    body.append(el('div','br-search-wordmark','pocket'),el('p','br-result-count',`Results for “${h.ui.drafts['web-query']||''}”`));for(const p of [...web.pages].slice(-4)){const result=el('article','br-search-result');result.append(el('span','',p.address),textButton(p.title,()=>navigate(p.id),'br-result-link'),el('p','',p.summary));body.append(result)}return
  }
  if(!page){
    const start=el('div','br-start');start.append(el('h1','br-wordmark','pocket'),el('span','',h.ui.private?'프라이빗 브라우징':'빠져들 만한 걸 찾아보세요.'))
    const quick=el('div','br-shortcuts');for(const [title,name,run]of [['북마크','bookmark',()=>go(h,'saved')],['퀴즈','edit',()=>go(h,'quizzes')],['지도','map',()=>h.openApp?.('maps')],['기록','refresh',()=>go(h,'history')]] as Array<[string,string,()=>void]>){const b=tool(title,name,run,'br-shortcut');b.append(el('span','',title));quick.append(b)}start.append(quick)
    if(web.bookmarks.length){const favourites=el('div','br-favourites');favourites.append(el('h2','','즐겨찾기'));for(const id of web.bookmarks.slice(0,6)){const p=web.pages.find(p=>p.id===id);if(p)favourites.append(textButton(p.title,()=>navigate(id),'br-favourite'))}start.append(favourites)}body.append(start);return
  }
  const article=el('article','br-webpage'),site=el('header','br-site-header');site.append(el('strong','',page.address.split('.')[0].replaceAll('-',' ')),el('span','',page.kind==='forum'?'커뮤니티':'저널'));article.append(site,el('span','br-site-category',page.kind.toUpperCase()),el('h1','',page.title),el('p','br-deck',page.summary));for(const paragraph of page.paragraphs)article.append(el('p','',paragraph));const bookmark=tool(web.bookmarks.includes(page.id)?'북마크 제거':'북마크 저장','bookmark',()=>webAction(h,'bookmark',{id:page.id}));bookmark.setAttribute('aria-pressed',String(web.bookmarks.includes(page.id)));article.append(bookmark);body.append(article)
}
