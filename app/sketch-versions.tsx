import type {KeyboardEvent,ReactNode} from 'react';
import {ArrowLeft,ArrowRight,Check} from 'lucide-react';
import type {Asset,Version} from './model';

const assetUrl=(asset:Asset)=>asset.id==='example'?'/artwork/pennsylvania-bird.png':'/api/assets?id='+encodeURIComponent(asset.id);
export function SketchVersions({projectId,versions,selectedId,approvedId,onSelect,children}:{projectId:string;versions:Version[];selectedId?:string;approvedId?:string;onSelect:(id:string)=>void;children?:ReactNode}){
  if(!versions.length)return null;
  const selected=versions.find(v=>v.id===selectedId)||versions[versions.length-1],index=versions.indexOf(selected);
  const prefix='sketch-'+projectId.replace(/[^a-zA-Z0-9_-]/g,'-');
  function keyboard(event:KeyboardEvent<HTMLDivElement>){
    let next:number;
    if(event.key==='ArrowLeft')next=Math.max(0,index-1);
    else if(event.key==='ArrowRight')next=Math.min(versions.length-1,index+1);
    else if(event.key==='Home')next=0;
    else if(event.key==='End')next=versions.length-1;
    else return;
    event.preventDefault();onSelect(versions[next].id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }
  return <section className="design-card sketch-viewer" aria-label="Версии эскиза">
    <div className="design-head"><span className="eyebrow">{versions.length===1?'Ваш эскиз':index===versions.length-1?'Новый вариант эскиза':'Предыдущий вариант эскиза'}</span><span aria-live="polite">Версия {index+1} из {versions.length}</span></div>
    <div className="sketch-panels">
      {versions.map((version,i)=><div key={version.id} role="tabpanel" id={`${prefix}-panel-${i}`} aria-labelledby={`${prefix}-tab-${i}`} hidden={version.id!==selected.id} tabIndex={0}>
        <div className="design-image">
          {version.asset.type==='application/pdf'?<object data={assetUrl(version.asset)} type="application/pdf" aria-label={`Эскиз, версия ${i+1}`}><p>Не удалось показать PDF в этом браузере.</p></object>:<img src={assetUrl(version.asset)} alt={`Эскиз татуировки, версия ${i+1}`} loading="eager"/>}
          <span>ДЛЯ ПРОСМОТРА · TATTOO ORLOFF</span>
        </div>
        {version.note&&<p className="artist-comment">{version.note}</p>}
      </div>)}
    </div>
    <div className="sketch-version-controls">
      {versions.length>1&&<button type="button" className="sketch-version-arrow" aria-label="Предыдущая версия эскиза" disabled={index===0} onClick={()=>onSelect(versions[index-1].id)}><ArrowLeft size={20}/></button>}
      <div className="version-list" role="tablist" aria-label="Выбор версии эскиза" onKeyDown={keyboard}>
        {versions.map((version,i)=><button type="button" role="tab" key={version.id} id={`${prefix}-tab-${i}`} aria-controls={`${prefix}-panel-${i}`} aria-selected={version.id===selected.id} tabIndex={version.id===selected.id?0:-1} className="sketch-version-tab" onClick={()=>onSelect(version.id)}>Версия {i+1}{approvedId===version.id&&<span className="sketch-approved"><Check size={14}/>Утверждена</span>}</button>)}
      </div>
      {versions.length>1&&<button type="button" className="sketch-version-arrow" aria-label="Следующая версия эскиза" disabled={index===versions.length-1} onClick={()=>onSelect(versions[index+1].id)}><ArrowRight size={20}/></button>}
    </div>
    {children&&<div className="sketch-actions">{children}</div>}
  </section>;
}
