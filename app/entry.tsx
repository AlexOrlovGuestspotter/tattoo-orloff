import {ArrowLeft, ArrowRight} from 'lucide-react';

export function Entry({onChoose}:{onChoose:(section:string)=>void}) {
  return <main className="entry-page" aria-label="Выбери раздел">
    <button className="entry-choice flash-choice" onClick={()=>onChoose('flash')}>
      <span className="entry-title"><strong>ФЛЕШ</strong></span>
      <img className="entry-flash-design" src="/flash/simple/simple-3/pennsylvania-dutch-17.png" alt="Penn Dutch №23"/>
      <ArrowRight className="entry-arrow" aria-hidden="true"/>
    </button>
    <button className="entry-choice custom-choice" onClick={()=>onChoose('custom')}>
      <span className="entry-title"><strong>КАСТОМ</strong></span>
      <img className="entry-leaves" src="/artwork/bugs-leaves.png" alt=""/>
      <ArrowRight className="entry-arrow" aria-hidden="true"/>
    </button>
    <button className="entry-choice merch-choice" onClick={()=>onChoose('merch')}>
      <span className="entry-title"><strong>МЕРЧ</strong></span><svg className="entry-shirt" viewBox="0 0 120 100" aria-hidden="true"><path d="M42 13 24 20 8 41 26 55 36 44 34 87Q60 91 88 87L85 44l13 10 16-15-18-21-20-6Q61 36 42 13Z" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round"/></svg>
      <ArrowRight className="entry-arrow" aria-hidden="true"/>
    </button>
  </main>;
}

export function ComingSection({section,onBack}:{section:'flash'|'merch';onBack:()=>void}) {
  return <main className="coming-section">
    <button className="text-link" onClick={onBack}><ArrowLeft size={17}/> Все разделы</button>
    <div><h1>{section==='flash'?'ФЛЕШИ':'МЕРЧ'}</h1><p>{section==='flash'?'Флеши скоро появятся. Депозит за запись — $100, он входит в стоимость татуировки. Если пропустить сеанс, депозит сгорает. Для новой записи нужен новый депозит $100, который входит в стоимость татуировки на новом сеансе.':'Скоро.'}</p></div>
  </main>;
}
