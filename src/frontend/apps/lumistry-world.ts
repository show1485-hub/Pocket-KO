import {worldPreferenceVocabulary} from './lumistry-adult-preferences.js';
import {el,button} from '../shared.js';
import {SPECIES_CATALOG,speciesDiscovery,emptyWorldGuide,presetWorld,WORLD_PRESETS,WORLD_PRESENTATION_KEYS,normalizeWorldGuide,speciesCompatible} from '../../domain/lumistry-world-catalog.js';
import {applyWorldReview,type WorldReview} from '../../domain/lumistry-world-reading.js';
import type {DatingHost} from './lumistry.js';
import {WORLD_CAPABILITIES,type PopulationWorld} from '../../domain/lumistry-world-core.js';
const input=(label:string,value:string,change:(v:string)=>void,textarea=false)=>{const row=el('label','lp-label',label),field=el(textarea?'textarea':'input','lp-input') as HTMLInputElement;field.value=value;field.addEventListener('input',()=>change(field.value));row.append(field);return row;};
const action=(label:string,fn:()=>void)=>{const b=button(label,'lp-button');b.addEventListener('click',fn);return b;};
const toggle=(label:string,checked:boolean,change:(v:boolean)=>void)=>{const row=el('label','lp-row'),box=el('input');box.type='checkbox';box.checked=checked;box.addEventListener('change',()=>change(box.checked));row.append(box,el('span','',label));return row;};
export function worldGuideEditor(h:DatingHost,world:PopulationWorld):HTMLElement {
 const d=h.state.lumistry![h.state.pocketPersonaActorId],guide=h.ui.worldGuideDraft||=normalizeWorldGuide(d.worldGuide)||emptyWorldGuide(),box=el('section','lp-stack lumistry-world-guide');
 const summary=el('details');summary.dataset.lumistryDetail='world-summary';summary.append(el('summary','','세계 요약'),input('수락된 세계 요약',h.ui.worldContextDraft??d.worldContext,v=>h.ui.worldContextDraft=v,true));box.append(summary);
 const select=el('select','lp-select');select.setAttribute('aria-label','설정 프리셋');select.append(el('option','','설정 프리셋 선택'));for(const p of WORLD_PRESETS){const option=el('option','',p.label);option.value=p.id;select.append(option);}
 const presets=el('details');presets.dataset.lumistryDetail='world-presets';presets.append(el('summary','','설정 프리셋에서 시작'));presets.append(select,action('초안에 프리셋 적용',()=>{const p=presetWorld(select.value);if(!p)return;h.ui.populationWorldDraft=p.world;h.ui.worldGuideDraft=p.guide;h.ui.worldContextDraft||=p.world.kind+' setting: '+WORLD_PRESETS.find(v=>v.id===select.value)!.label;h.render();}),el('p','lp-copy','Presets are editable choices, not facts inferred from your story. They change this settings draft only. Save world & people to apply.'));box.append(presets);
 const modes=el('select','lp-select'),discovery=speciesDiscovery(guide);modes.setAttribute('aria-label','종족 탐색 모드');
 for(const [value,label] of [['strict_reviewed','엄격 · 검토된 팔레트만'],['lore_adaptive','설정 적응 · 출처 기반 추가 검토'],['creative_discovery_opt_in','창작 탐색 · 만들어낸 후보는 승인 필요']]){const option=el('option','',label);option.value=value;option.selected=discovery.mode===value;modes.append(option);}
 modes.addEventListener('change',()=>{guide.discovery={...discovery,mode:modes.value as typeof discovery.mode};h.render();});
 const species=el('details','lumistry-species-palette');species.dataset.lumistryDetail='species-palette';species.append(el('summary','',`Species palette · ${guide.species.length} selected`),el('p','lp-copy','Choose which adult sentient species live here. Anatomy and skin, fur or scales guide new characters and their photos. Saved people keep their identity.'));
 const generation=el('details');generation.dataset.lumistryDetail='species-generation';generation.append(el('summary','','새 종족 선택 방식'),el('label','lp-label','종족 탐색'),modes,el('p','lp-copy','Lore-adaptive uses reviewed story evidence. Strict uses the selected palette only. Creative discovery can propose an original species for your approval. Nothing starts until Find more.'));
 if(discovery.mode==='creative_discovery_opt_in')generation.append(input('창작 후보 (%)',String(discovery.creativePercent),v=>guide.discovery={...speciesDiscovery(guide),creativePercent:Number(v)}),input('이 세계의 창작 종족 제약',discovery.constraints,v=>guide.discovery={...speciesDiscovery(guide),constraints:v},true));
 const library=el('div','lp-stack'),search=el('input','lp-input'),family=el('select','lp-select'),selectedOnly=el('input');search.type='search';search.placeholder='종족 검색';search.setAttribute('aria-label','종족 템플릿 검색');family.setAttribute('aria-label','종족 템플릿 그룹');const allGroups=el('option','','모든 그룹');allGroups.value='';family.append(allGroups);for(const name of [...new Set([...guide.species,...SPECIES_CATALOG].map(s=>s.group||s.family))]){const o=el('option','',name);o.value=name;family.append(o);}selectedOnly.type='checkbox';selectedOnly.checked=true;const selectedLabel=el('label','lp-row');selectedLabel.append(selectedOnly,el('span','','선택만 표시'));const count=el('p','lp-copy'),results=el('div','lp-stack lumistry-catalog-results'),more=action('종족 더 보기',()=>{limit+=24;refresh();}),browse=action('종족 라이브러리 보기',()=>{selectedOnly.checked=false;search.value='';family.value='';limit=24;refresh();});let limit=24;
 const refresh=()=>{
  results.replaceChildren();
  // Include reviewed custom species alongside catalog entries, without duplicate IDs.
  const entries=[...guide.species,...SPECIES_CATALOG.filter(s=>!guide.species.some(v=>v.id===s.id))];
  const query=search.value.toLowerCase(),filtered=entries.filter(s=>(!family.value||(s.group||s.family)===family.value)&&(!selectedOnly.checked||guide.species.some(v=>v.id===s.id))&&[s.label,s.id,s.appearance].some(v=>v.toLowerCase().includes(query)));
  count.textContent=`${guide.species.length} enabled · ${filtered.length} matching templates. Up to 80 per world.`;
  if(!filtered.length)results.append(el('p','lp-copy',selectedOnly.checked?'선택한 종족과 일치 없음. 검색하거나 라이브러리에서 추가하세요.':'이 검색에 맞는 종족이 없어요.'));
  for(const s of filtered.slice(0,limit)){
   const accepted=guide.species.find(v=>v.id===s.id),row=el('div','lp-stack lumistry-catalog-record');
   row.append(toggle(s.label,!!accepted,on=>{if(on&&guide.species.length>=80)return;guide.species=guide.species.filter(v=>v.id!==s.id);if(on)guide.species.push({...s});refresh();}));
   const checkbox=row.querySelector('input')!;checkbox.disabled=!accepted&&guide.species.length>=80;row.title=s.appearance;
   if(accepted){
    const anatomy=el('details');anatomy.dataset.lumistryDetail='species-anatomy-'+s.id;anatomy.append(el('summary','','해부 편집 · '+s.label));
    anatomy.append(input(s.label+' anatomy',accepted.appearance,v=>accepted.appearance=v,true),input(s.label+' minimum adult age (only from reviewed lore)',String(accepted.minAdultAge||18),v=>accepted.minAdultAge=Number(v)),input(s.label+' required capability keys (comma-separated; optional)',(accepted.requiredCapabilities||[]).join(', '),v=>{accepted.requiredCapabilities=v.split(',').map(s=>s.trim()).filter(Boolean) as typeof WORLD_CAPABILITIES[number][];}));
    row.append(anatomy);
    if(!speciesCompatible(accepted,world))row.append(el('p','lp-copy',s.label+' needs capabilities not enabled in this world.'));
   }
   results.append(row);
  }
  more.hidden=filtered.length<=limit;browse.hidden=!selectedOnly.checked;species.querySelector('summary')!.textContent=`Species palette · ${guide.species.length} selected`;
 };
 search.addEventListener('input',()=>{limit=24;if(search.value.trim())selectedOnly.checked=false;refresh();});family.addEventListener('change',()=>{limit=24;if(family.value)selectedOnly.checked=false;refresh();});selectedOnly.addEventListener('change',()=>{limit=24;refresh();});library.append(search,family,selectedLabel,count,results,more,browse);species.append(library,generation);let speciesReady=false;const materializeSpecies=()=>{if(species.open&&!speciesReady){speciesReady=true;refresh();}};species.addEventListener('toggle',materializeSpecies);species.addEventListener('lumistry:materialize',materializeSpecies);
 const custom=el('details');custom.dataset.lumistryDetail='custom-species';custom.append(el('summary','','커스텀 종족 추가'));
 let customName='',customAnatomy='';custom.append(input('커스텀 종족 이름','',v=>customName=v),input('커스텀 성인 지성체 해부','',v=>customAnatomy=v,true),action('커스텀 종족 추가',()=>{if(!customName.trim()||!customAnatomy.trim()||guide.species.length>=80)return;let hash=2166136261;for(const char of customName)hash=Math.imul(hash^char.charCodeAt(0),16777619);const id='custom_'+(customName.toLowerCase().replace(/[^a-z0-9]+/g,'_').slice(0,25)||'species')+'_'+(hash>>>0).toString(16);if(guide.species.some(s=>s.id===id))return;guide.species.push({id,label:customName.trim(),family:'custom',appearance:customAnatomy.trim()});h.render();}));
 for(const profile of d.profiles){const c=profile.creationPlan?.creativeSpecies;if(c?.status==='accepted'&&c.definition&&!guide.species.some(s=>s.id===c.definition!.id))custom.append(action('추가 '+c.definition.label+' from '+profile.alias+' to this world draft',()=>{if(guide.species.length>=80)return;guide.species.push(structuredClone(c.definition!));refresh();}),el('p','lp-copy','이 별도 선택은 ‘세계 & 사람 저장’ 후에만 이후 인구 선택을 허용해요.'));}
 species.append(custom);box.append(species);
 const presentation=el('details');presentation.append(el('summary','','복장·주변·이미지 매체'));
 for(const key of WORLD_PRESENTATION_KEYS)presentation.append(input(key[0].toUpperCase()+key.slice(1),guide[key],v=>guide[key]=v,true));presentation.append(el('p','lp-copy','These accepted details guide new dossiers, photo descriptions and final rendering. Choose whether images are photos, portraits or magical likenesses; the app does not establish modern technology.'));box.append(presentation);
 const vocabulary=el('details');vocabulary.dataset.lumistryDetail='world-vocabulary';vocabulary.append(el('summary','','호환 성인 테마 어휘'));let vocabularyBuilt=false;const materializeVocabulary=()=>{if(!vocabulary.open||vocabularyBuilt)return;vocabularyBuilt=true;vocabulary.append(worldPreferenceVocabulary(world,guide.intimacyIds,ids=>guide.intimacyIds=ids,{mode:guide.vocabulary||'custom',change:v=>guide.vocabulary=v}));};vocabulary.addEventListener('toggle',materializeVocabulary);vocabulary.addEventListener('lumistry:materialize',materializeVocabulary);box.append(vocabulary);
 const fields=el('details');fields.append(el('summary','','커스텀 설정 카테고리'));
 h.ui.worldFieldsDraft||=structuredClone(d.worldFields);
 for(const field of h.ui.worldFieldsDraft){fields.append(input('카테고리 키',field.key,v=>field.key=v),input('카테고리 라벨',field.label,v=>field.label=v),input('옵션 (쉼표 구분)',field.options.join(', '),v=>field.options=v.split(',').map(v=>v.trim()).filter(Boolean)),action('카테고리 제거 '+field.label,()=>{h.ui.worldFieldsDraft=h.ui.worldFieldsDraft!.filter(v=>v!==field);h.render();}));}
 fields.append(action('설정 카테고리 추가',()=>{h.ui.worldFieldsDraft!.push({key:'',label:'',options:[]});h.render();}));box.append(fields);
 return box;
}
export function worldReviewEditor(h:DatingHost,review:WorldReview):HTMLElement {
 const box=el('section','lp-card lp-stack lumistry-world-review');box.append(el('h2','lp-title','설정 제안 검토'),el('p','lp-copy','Supported suggestions start selected unless they conflict with accepted choices. Unsupported or uncertain suggestions require an explicit choice. Nothing applies until you accept.'));
 for(const warning of review.warnings)box.append(el('p','lp-copy',warning));
 const coverage=el('details');coverage.append(el('summary','','읽은 내용'));
 for(const s of review.coverage)coverage.append(el('p','lp-copy',s.label+' · '+s.includedCharacters+' / '+s.originalCharacters+' characters read'+(s.truncated?' · truncated':'')));box.append(coverage);
 for(const p of review.proposals){const card=el('details');card.append(el('summary','',`${p.supported?'지원됨':'불확실 / 미지원'} · ${p.kind} · ${p.label||p.key||p.value.slice(0,90)}`),toggle('이 제안 사용',p.selected,v=>p.selected=v));if(p.kind==='context'||p.kind==='presentation')card.append(input('제안 텍스트',p.value,v=>p.value=v,true));else card.append(el('p','lp-copy',(p.value||p.options.join(', '))+(p.minAdultAge?' · Minimum adult age: '+p.minAdultAge:'')));for(const e of p.evidence)card.append(el('blockquote','lp-copy',(review.coverage.find(s=>s.id===e.sourceId)?.label||e.sourceId)+': “'+e.quote+'”'));box.append(card);}
 const accept=action('선택한 제안 수락',()=>{try{if(!review.proposals.some(p=>p.selected)){h.ui.status='선택된 제안 없음. 수락된 설정은 유지됐어요.';h.render();return;}const d=h.state.lumistry![h.state.pocketPersonaActorId],next=applyWorldReview(d,review);h.action('world_accept',{...next,baseline:review.baseline});}catch(error){h.ui.error=error instanceof Error?error.message:String(error);h.render();}});accept.disabled=h.ui.busy||!!h.ui.profileBusy;box.append(accept,action('모델로 재분석',()=>h.action('world',{forceRefresh:true,extraEvidence:h.ui.worldEvidenceDraft})),action('제안 버리기',()=>{h.ui.worldReview=undefined;h.ui.world=undefined;h.render();}));return box;
}
