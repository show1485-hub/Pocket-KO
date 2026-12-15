import {el,button} from '../shared.js';
import {frontendPerformance,performanceNow} from '../../domain/performance.js';
import {ADULT_PREFERENCES,ADULT_PREFERENCE_BY_ID,ADULT_PREFERENCE_CATEGORIES,ADULT_PREFERENCE_STATES,preferenceEligible,type AdultPreferenceState} from '../../domain/lumistry-adult-preferences.js';
import {SPECIES_CATALOG,speciesRequirements} from '../../domain/lumistry-species.js';
import {assignPreferences,preferenceChanges,preferenceDraftDirty,type PreferenceDraft} from '../../domain/lumistry-preference-draft.js';
import type {PopulationWorld} from '../../domain/lumistry-world-core.js';
import type {WorldGuide} from '../../domain/lumistry-world-catalog.js';
export const LIBRARY_PAGE_SIZE=24;
interface Row {id:string;label:string;group:string;description:string;status:string;search:string;}
const names=new Map(ADULT_PREFERENCE_STATES.map(([id,label])=>[id,id==='private_not_shared'?'캐릭터 비밀 · 공개 금지':label]));
const stateName=(state:string)=>names.get(state as AdultPreferenceState)||'기록 안 됨';
function click(label:string,fn:()=>void):HTMLButtonElement {const b=button(label,'lp-button');b.addEventListener('click',fn);return b;}
function select(label:string,options:Array<[string,string]>,value:string,change:(v:string)=>void):HTMLLabelElement {
 const box=el('label','lp-label',label),input=el('select','lp-select');input.setAttribute('aria-label',label);
 for(const [v,name] of options){const o=el('option','',name);o.value=v;input.append(o);}input.value=value;input.addEventListener('change',()=>change(input.value));box.append(input);return box;
}
export function renderPreferenceLibrary(d:PreferenceDraft,world:PopulationWorld,guide:WorldGuide|undefined,save:()=>void,cancel:()=>void,busy=false,onViewChange:()=>void=()=>{}):HTMLElement {
 const started=performanceNow(),root=el('section','lp-stack lumistry-library'),terms=d.kind==='terms',heading=terms?'성인 선호':'종족 끌림';
 root.dataset.preferenceLibrary=d.kind;
 root.append(el('h2','lp-title',heading),el('p','lp-copy',terms?'Your private interests and boundaries. Interest is not consent and never assigns an interest to another person.':'Who your character is interested in. These records are separate from discovery requirements, your own species and the world population.'));
 const impact=el('div','lp-card lp-stack');impact.append(el('strong','','무엇이 바뀌나요?'),el('p','lp-copy','Saving changes only this Persona’s preference library in this chat. It does not change filters, world facts, other people or existing history. Relevant records may enter model/provider context. In-character secret means do not disclose in-character; it does not mean never transmitted to the provider.'));root.append(impact);
 const known=new Set<string>(),rows:Row[]=[],enabled=new Set(guide?.species.map(s=>s.id)||[]);
 const add=(id:string,label:string,group:string,description:string,status:string)=>{known.add(id);rows.push({id,label,group,description,status,search:[id,label,group,description].join(' ').toLowerCase()});};
 if(terms)for(const t of ADULT_PREFERENCES)add(t.id,t.label,ADULT_PREFERENCE_CATEGORIES[t.category as keyof typeof ADULT_PREFERENCE_CATEGORIES]?.name||t.category,t.description,preferenceEligible(t,world)?'호환 어휘':'세계 기능 필요');
 else {for(const s of SPECIES_CATALOG){const required=speciesRequirements(s.id);const compatible=!required.length||required.some(set=>set.every(c=>world.capabilities.includes(c)));add(s.id,s.label,s.group||s.family,s.appearance,enabled.has(s.id)?'검토된 인구에 포함':compatible?'검토된 인구에 없음; 설정 검토 필요':'세계 기능 필요');}
 for(const s of guide?.species||[])if(!known.has(s.id))add(s.id,s.label,'커스텀 / 설정 종족',s.appearance,'검토된 인구에 포함');}
 for(const id of Object.keys(d.value[d.kind]))if(!known.has(id))add(id,ADULT_PREFERENCE_BY_ID.get(id)?.label||id,'보존된 저장 참조','기존 커스텀/레거시 선호. 저장된 정확한 ID와 상태가 보존돼요.','저장된 참조');
 const summary=el('p','lp-copy'),status=el('p','lp-copy');status.tabIndex=-1;status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const updateSummary=()=>{const map=d.value[d.kind];summary.textContent=`${rows.length} choices · ${Object.keys(map).length} recorded · ${preferenceChanges(d).length} unsaved changes · ${d.selected.length} selected`;};
 const controls=el('div','lp-stack'),search=el('input','lp-input');search.type='search';search.placeholder='이름·설명·카테고리 검색';search.setAttribute('aria-label','검색 '+heading);search.value=d.search;
 controls.append(search,select('카테고리',[['','모든 카테고리'],...[...new Set(rows.map(r=>r.group))].map(g=>[g,g] as [string,string])],d.category,v=>{d.category=v;d.page=0;onViewChange();paint();}),select('기록된 상태',[['','모든 선택'],['recorded','기록된 것만'],['unrecorded','기록 안 됨'],...ADULT_PREFERENCE_STATES.map(x=>[...x] as [string,string])],d.state,v=>{d.state=v;d.page=0;paint();}),select('세계 상태',[['','모든 세계 상태'],...[...new Set(rows.map(r=>r.status))].map(s=>[s,s] as [string,string])],d.world,v=>{d.world=v;d.page=0;paint();}));
 const matches=()=>rows.filter(r=>(!d.search||r.search.includes(d.search.toLowerCase().trim()))&&(!d.category||r.group===d.category)&&(!d.world||r.status===d.world)&&(!d.state||(d.state==='recorded'?!!d.value[d.kind][r.id]:d.state==='unrecorded'?!d.value[d.kind][r.id]:d.value[d.kind][r.id]===d.state)));
 const bulk=el('div','lp-card lp-stack'),selection=el('div','lumistry-library-actions');
 const selectCategory=click('카테고리 선택',()=>{d.selected=rows.filter(r=>r.group===d.category).map(r=>r.id);paint();});
 const selectMode=click('여러 개 선택',()=>{d.selecting=!d.selecting;paint();});
 selection.append(click('전체 선택 '+rows.length,()=>{d.selected=rows.map(r=>r.id);paint();}),click('필터된 항목 선택',()=>{d.selected=matches().map(r=>r.id);paint();}),selectCategory,click('선택 해제',()=>{d.selected=[];paint();}));
 let assignment:AdultPreferenceState|''='opt_in';const assign=click('선택에 적용',()=>{assignPreferences(d,d.selected,assignment);paint();});
 bulk.append(el('strong','','일괄 편집'),el('p','lp-copy','체크박스는 작업용 행 선택이에요. 관심 표현이 아니에요.'),selection,select('선택을 다음으로 설정',[...ADULT_PREFERENCE_STATES.map(x=>[...x] as [string,string]),['','기록된 상태 제거']],assignment,v=>{assignment=v as AdultPreferenceState|'';}),assign);
 const undo=click('마지막 변경 실행취소',()=>{const prior=d.undo.pop();if(prior)d.value=prior;d.review=false;paint();});const tools=el('div','lumistry-library-actions');tools.append(selectMode,undo);
 const list=el('ul','lumistry-library-list'),info=el('div','lp-card lp-stack');info.hidden=true;
 const pages=el('div','lumistry-library-actions'),previous=click('이전 페이지',()=>{d.page--;paint();status.focus();}),next=click('다음 페이지',()=>{d.page++;paint();status.focus();});pages.append(previous,next);
 const review=el('div','lp-card lp-stack'),footer=el('div','lumistry-library-actions');
 const reviewButton=click('변경 검토',()=>{d.review=true;d.page=0;paint();}),saveButton=click('선호 저장',save),cancelButton=click('편집 취소',cancel);
 footer.append(reviewButton,saveButton,cancelButton);
 root.append(summary,controls,tools,bulk,status,list,info,pages,review,footer);
 const paint=()=>{
  const start=performanceNow(),filtered=matches(),changes=preferenceChanges(d),count=d.review?changes.length:filtered.length;
  d.page=Math.max(0,Math.min(d.page,Math.max(0,Math.ceil(count/LIBRARY_PAGE_SIZE)-1)));updateSummary();
  status.textContent=`${d.review?'검토 중 '+changes.length+' changes':filtered.length+' matching choices'} · page ${d.page+1} of ${Math.max(1,Math.ceil(count/LIBRARY_PAGE_SIZE))}.`;
  assign.disabled=busy||!d.selected.length;undo.disabled=busy||!d.undo.length;reviewButton.disabled=busy||!preferenceDraftDirty(d);saveButton.hidden=!d.review;saveButton.disabled=busy||!preferenceDraftDirty(d);cancelButton.disabled=busy;
  controls.hidden=d.review;bulk.hidden=d.review||!d.selecting;tools.hidden=d.review;selectMode.textContent=d.selecting?'선택 완료':'여러 개 선택';selectMode.setAttribute('aria-pressed',String(!!d.selecting));selectCategory.disabled=!d.category;list.hidden=d.review;review.hidden=!d.review;info.hidden=true;
  previous.disabled=d.page===0;next.disabled=(d.page+1)*LIBRARY_PAGE_SIZE>=count;
  list.replaceChildren();review.replaceChildren();
  if(d.review){review.append(el('h3','lp-title','저장 전 검토'),el('p','lp-copy','Only the changes below will be applied. Existing filters, images and world selections stay saved.'),click('편집 계속',()=>{d.review=false;d.page=0;paint();}));
   for(const c of changes.slice(d.page*LIBRARY_PAGE_SIZE,(d.page+1)*LIBRARY_PAGE_SIZE))review.append(el('p','lp-copy',`${rows.find(r=>r.id===c.id)?.label||c.id}: ${stateName(c.before)} → ${stateName(c.after)}`));
  }else for(const row of filtered.slice(d.page*LIBRARY_PAGE_SIZE,(d.page+1)*LIBRARY_PAGE_SIZE)){
   const item=el('li','lp-card lp-stack lumistry-library-row'),label=el('label','lp-row'),check=el('input');check.type='checkbox';check.hidden=!d.selecting;check.checked=d.selected.includes(row.id);check.setAttribute('aria-label','선택 '+row.label);check.addEventListener('change',()=>{d.selected=d.selected.filter(id=>id!==row.id);if(check.checked)d.selected.push(row.id);updateSummary();assign.disabled=busy||!d.selected.length;});label.append(check,el('strong','',row.label));item.append(label,el('span','lp-muted',row.group+' · '+row.status));
   const stateControl=select(row.label+' preference',[['','기록 안 됨'],...ADULT_PREFERENCE_STATES.map(x=>[...x] as [string,string])],d.value[d.kind][row.id]||'',value=>{assignPreferences(d,[row.id],value as AdultPreferenceState|'');updateSummary();undo.disabled=false;reviewButton.disabled=!preferenceDraftDirty(d);if(d.state){paint();status.focus();}});
   const about=click('정보 '+row.label,()=>{info.replaceChildren(el('h3','lp-title',row.label),el('p','lp-copy',row.description),el('p','lp-copy',row.status),el('p','lp-copy','World availability does not establish anyone’s anatomy, interest or permission. Relevant individual traits require independent confirmation.'),click('상세 닫기',()=>{info.hidden=true;about.focus({preventScroll:true});}));item.after(info);info.hidden=false;info.querySelector('button')?.focus();});item.append(stateControl,about);list.append(item);
  }
  if(!count&&!d.review)list.append(el('li','lp-copy','일치하는 선택 없음. 전체 라이브러리를 보려면 검색/필터를 지우세요.'));
  frontendPerformance.record('ui','library.patch',performanceNow()-start,list.childElementCount);
 };
 search.addEventListener('input',()=>{d.search=search.value;d.page=0;onViewChange();paint();});paint();
 if(busy)for(const control of root.querySelectorAll<HTMLInputElement>('input,select,button'))control.disabled=true;
 frontendPerformance.record('ui','library.open',performanceNow()-started);return root;
}
