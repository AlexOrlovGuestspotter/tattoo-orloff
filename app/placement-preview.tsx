import {englishSystemText} from './legacy-english';
import {bodyZones,findBodyZone,type BodySide} from './body-zones';
import type {Asset} from './model';

export function PlacementPreview({region,side='front',detail,body}:{region?:string;side?:BodySide;detail?:string;body?:Asset}){
  const zone=findBodyZone(region||'',side),label=detail?englishSystemText(detail):zone?.label;
  if(!zone&&!label&&!body)return null;
  return <section className="project-placement" aria-label={"Tattoo placement chosen by the client"}>
    <h3>Placement preferences</h3>{label&&<p>{label}</p>}
    <div className="project-placement-images">
      {zone&&<figure><svg className="placement-silhouette" viewBox="40 0 280 590" role="img" aria-label={`${zone.label}, view: ${side==='front'?"front":"back"}`}>
        <ellipse cx="180" cy="44" rx="25" ry="35" fill="#e5e0d5" stroke="#9b9b8c"/>
        {side==='front'&&<g fill="#77796c"><circle cx="172" cy="38" r="2"/><circle cx="188" cy="38" r="2"/><path d="M171 48Q180 57 189 48" fill="none" stroke="#77796c" strokeWidth="2"/></g>}
        {bodyZones(side).map(part=><path key={part.id} d={part.path} transform={part.mirror?'translate(360 0) scale(-1 1)':undefined} fill={part.id===zone.id?'#f36736':'#e5e0d5'} stroke={part.id===zone.id?'#25251f':'#9b9b8c'} strokeWidth={part.id===zone.id?2.5:1} data-selected={part.id===zone.id?'true':undefined}><title>{part.label}</title></path>)}
      </svg><figcaption>Selected area · {side==='front'?"front":"back"}</figcaption></figure>}
      {body&&<figure><a className="client-placement-image" href={'/api/assets?id='+encodeURIComponent(body.id)} target="_blank" rel="noreferrer">
        {body.type.startsWith('image/')&&<img src={'/api/assets?id='+encodeURIComponent(body.id)} alt={"Body photo or placement markings sent by the client"}/>}
        <span>Open client image ↗</span>
      </a><figcaption>{body.name}</figcaption></figure>}
    </div>
  </section>;
}
