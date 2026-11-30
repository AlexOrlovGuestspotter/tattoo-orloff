import {ArrowLeft, ArrowRight} from 'lucide-react';
import {SectionLettering} from './section-lettering';

export function Entry({onChoose}:{onChoose:(section:string)=>void}) {
  return <main className="entry-page" aria-label={"Choose a section"}>
    <button className="entry-choice flash-choice" onClick={()=>onChoose('flash')}>
      <span className="entry-title"><strong className="sr-only">FLASH</strong><SectionLettering section="flash"/></span>
      <img className="entry-flash-design" src="/flash/simple/simple-3/pennsylvania-dutch-17.png" alt="Penn Dutch №23"/>
      <ArrowRight className="entry-arrow" aria-hidden="true"/>
    </button>
    <button className="entry-choice custom-choice" onClick={()=>onChoose('custom')}>
      <span className="entry-title"><strong className="sr-only">CUSTOM</strong><SectionLettering section="custom"/></span>
      <img className="entry-leaves" src="/artwork/bugs-leaves.png" alt=""/>
      <ArrowRight className="entry-arrow" aria-hidden="true"/>
    </button>
    <button className="entry-choice merch-choice" onClick={()=>onChoose('merch')}>
      <span className="entry-title"><strong className="sr-only">MERCH</strong><SectionLettering section="merch"/></span><svg className="entry-shirt" viewBox="0 0 120 100" aria-hidden="true"><path d="M42 13 24 20 8 41 26 55 36 44 34 87Q60 91 88 87L85 44l13 10 16-15-18-21-20-6Q61 36 42 13Z" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round"/></svg>
      <ArrowRight className="entry-arrow" aria-hidden="true"/>
    </button>
  </main>;
}

export function ComingSection({section,onBack}:{section:'flash'|'merch';onBack:()=>void}) {
  return <main className="coming-section">
    <button className="text-link" onClick={onBack}><ArrowLeft size={17}/> All sections</button>
    <div><h1>{section==='flash'?"FLASH":"MERCH"}</h1><p>{section==='flash'?"Flash designs are coming soon. The $100 booking deposit counts toward your tattoo price. If you miss your appointment, the deposit is forfeited. A new booking requires a new $100 deposit, which counts toward the new appointment's tattoo price.":"Coming soon."}</p></div>
  </main>;
}
