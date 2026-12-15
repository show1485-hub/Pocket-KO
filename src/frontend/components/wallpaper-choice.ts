import {button,el} from '../shared.js'
export interface WallpaperDestination { target:'device-home'|'device-chat'|'persona-home'|'persona-chat'|'conversation-chat';conversationId?:string;personaId?:string;personaName?:string }
let serial=0
export function wallpaperDestinationLabel(value:WallpaperDestination):string {
  if(value.target==='conversation-chat')return 'this conversation’s wallpaper'
  return value.target.startsWith('persona-')?`${value.personaName||'페르소나'}’s ${value.target.endsWith('chat')?'chat':'home'} wallpaper`:`default ${value.target.endsWith('chat')?'chat':'home'} wallpaper`
}
/** Selection is captured when the chooser opens, independent of later persona changes. */
export function wallpaperChoice(persona:{id:string;name:string}|null,apply:(button:HTMLButtonElement,value:WallpaperDestination)=>void) {
  const root=el('div','lp-wallpaper-choice'),id='pocket-wallpaper-'+(++serial)
  const place=el('fieldset'),scope=el('fieldset');place.append(el('legend','','사용처'));scope.append(el('legend','','적용 대상'))
  const radios=(parent:HTMLElement,name:string,items:Array<[string,string]>,initial:string)=>{
    const controls:HTMLInputElement[]=[]
    for(const [value,title] of items){const label=el('label'),input=el('input');input.type='radio';input.name=id+name;input.value=value;input.checked=value===initial;label.append(input,el('span','',title));parent.append(label);controls.push(input)}
    return ()=>controls.find(control=>control.checked)!.value
  }
  const destination=radios(place,'place',[['home','홈 화면'],['chat','메시지 채팅']],'home')
  const selectedScope=radios(scope,'scope',[...(persona?[['persona',persona.name+' only'] as [string,string]]:[]),['device','모든 전화 · 기본값']],persona?'persona':'device')
  const save=button('배경화면 설정','lp-button lp-button-primary')
  save.onclick=()=>apply(save,{target:`${selectedScope()==='persona'?'persona':'device'}-${destination()}` as WallpaperDestination['target'],...(selectedScope()==='persona'?{personaId:persona!.id,personaName:persona!.name}:{})})
  root.append(place,scope,save);return root
}
