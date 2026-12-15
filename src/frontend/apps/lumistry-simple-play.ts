import {attachSettingsSaveBar} from './lumistry-save-bar.js';
import {acknowledgeSetupSettings} from './lumistry-settings-state.js';
import {lovePreferenceControls} from '../components/lumistry-love.js';
import {lovePreferences} from '../../domain/lumistry-love.js';
import {el,button} from '../shared.js';
import {settingsSectionState} from '../../domain/lumistry-setup.js';
import {defaultExperiencePreferences} from '../../domain/lumistry-experience-preferences.js';
import {normalizeExperience,EXPERIENCE_PRESETS} from '../../domain/lumistry-experience.js';
import type {DatingHost} from './lumistry.js';
import type {DatingState} from '../../domain/lumistry.js';
function select(label:string,value:string,choices:readonly (readonly [string,string])[],change:(v:string)=>void){const l=el('label','lp-label',label),s=el('select','lp-select');s.setAttribute('aria-label',label);for(const [id,name] of choices){const o=el('option','',name);o.value=id;s.append(o);}s.value=value;s.addEventListener('change',()=>change(s.value));l.append(s);return l;}
function act(label:string,fn:()=>void){const b=button(label,'lp-button');b.addEventListener('click',fn);return b;}
/** Ordinary controls project existing canonical settings; no independent setup store. */
export function renderSimplePlay(h:DatingHost,d:DatingState):HTMLElement {
 const box=el('section','lp-card lp-stack lumistry-simple-play');
 h.ui.settingsBaselines||={};h.ui.settingsBaselines.experience||=JSON.stringify(settingsSectionState(d,'experience'));
 h.ui.generationDraft||=structuredClone(d.generationSettings);h.ui.contentDraft||=structuredClone(d.experiencePreferences||defaultExperiencePreferences());
 h.ui.loveDraft||=lovePreferences(d.relationships.preferences);
 const generation=h.ui.generationDraft,p=h.ui.contentDraft;
 generation.experience||=normalizeExperience();
 const changed=()=>{h.ui.contentEdited=true;};
 box.append(el('h2','lp-title','내가 원하는 방식'),el('p','lp-copy','Choose the feel of new writing. Your Persona’s interests and other people’s choices stay separate.'),select('톤',generation.experience.tone,[['grounded','현실적'],['balanced','균형'],['chaotic','혼돈']],value=>{const tone=value as keyof typeof EXPERIENCE_PRESETS;generation.experience={...normalizeExperience(generation.experience),tone,...EXPERIENCE_PRESETS[tone]};}),select('서술 수위',p.text,[['inherit','현재 설정 유지'],['nonsexual','비성적'],['suggestive','플러팅과 암시적'],['explicit','적절할 때 노골적']],v=>{p.text=v as typeof p.text;changed();}),select('성인 테마',String(p.frequency??''),[['','현재 설정 유지'],['0','요청할 때만'],['20','가끔'],['50','적절할 때 자주']],v=>{if(v)p.frequency=Number(v) as 0|20|50;else delete p.frequency;changed();}));
 const boundary=el('label','lp-label','피할 것이 있나요?'),input=el('textarea','lp-textarea');input.value=p.boundaries;input.rows=3;input.placeholder='선택 경계, 직접 작성';input.addEventListener('input',()=>{p.boundaries=input.value;changed();});boundary.append(input);box.append(boundary);
 const photos=el('details');photos.dataset.lumistryDetail='simple-photo-settings';photos.append(el('summary','','사진 선택 · 선택'),el('p','lp-copy','서술 선택이 노골적 사진을 켜지는 않아요.'),select('사진 콘텐츠',p.photos.level,[['inherit','현재 사진 설정 유지'],['ordinary','일반 사진'],['suggestive','적절할 때 암시적'],['explicit','적절할 때 노골적']],v=>{p.photos.level=v as typeof p.photos.level;changed();}));box.append(photos);
 box.append(lovePreferenceControls(h.ui.loveDraft,()=>{}));
 attachSettingsSaveBar(h,box,d,'experience','플레이 선호 저장',()=>{acknowledgeSetupSettings(h.ui,d,['experience'],true);h.render();});
 const more=el('details');more.dataset.lumistryDetail='simple-play-details';more.append(el('summary','','더 세밀한 제어 · 선택'),el('p','lp-copy',`${p.themes==='selected'?p.groups.length+' permitted theme groups':'호환 테마 다양성'} · ${p.avoid.length} avoided groups. Existing detailed choices stay saved.`),act('테마 그룹과 대화 세부',()=>{h.ui.tab='settings';h.ui.settingsPage='experience';h.render();}),act('내 개인 관심사',()=>{h.ui.selfPage='interests';h.render();}),act('저장된 플레이 선호 사용',()=>{h.ui.loveDraft=undefined;h.ui.contentDraft=undefined;h.ui.contentEdited=undefined;h.ui.pipelineDraft=undefined;if(h.ui.generationDraft)h.ui.generationDraft.experience=structuredClone(d.generationSettings.experience);delete h.ui.settingsBaselines!.experience;h.render();}));box.append(more);
 if(h.ui.busy)for(const c of box.querySelectorAll<HTMLInputElement>('input,textarea,select,button'))c.disabled=true;
 return box;
}
