import {ArrowLeft, ArrowUpRight} from 'lucide-react';

export function Entry({onChoose}:{onChoose:(section:string)=>void}) {
  return <main className="entry-page" aria-label="Выбери раздел">
    <button className="entry-choice flash-choice" onClick={()=>onChoose('flash')}>
      <span className="entry-title"><small>Хочу получить</small><strong>ФЛЕШ</strong></span>
      <img className="entry-bird" src="/artwork/pennsylvania-bird.png" alt="" width={1536} height={1024}/>
      <ArrowUpRight className="entry-arrow" aria-hidden="true"/>
    </button>
    <button className="entry-choice custom-choice" onClick={()=>onChoose('custom')}>
      <span className="entry-title"><small>Хочу получить</small><strong>КАСТОМ</strong></span>
      <img className="entry-leaves" src="/artwork/bugs-leaves.png" alt=""/>
      <ArrowUpRight className="entry-arrow" aria-hidden="true"/>
    </button>
    <button className="entry-choice merch-choice" onClick={()=>onChoose('merch')}>
      <span className="entry-title"><strong>МЕРЧ</strong></span>
      <ArrowUpRight className="entry-arrow" aria-hidden="true"/>
    </button>
  </main>;
}

export function ComingSection({section,onBack}:{section:'flash'|'merch';onBack:()=>void}) {
  return <main className="coming-section">
    <button className="text-link" onClick={onBack}><ArrowLeft size={17}/> Все разделы</button>
    <div><h1>{section==='flash'?'ФЛЕШИ':'МЕРЧ'}</h1><p>{section==='flash'?'Здесь появятся доступные флеш-дизайны.':'Скоро.'}</p></div>
  </main>;
}
