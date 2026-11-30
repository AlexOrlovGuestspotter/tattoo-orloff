'use client';
import {useEffect,useRef,useState} from 'react';
import {PenLine,Hand,ZoomIn,ZoomOut,Undo2,RotateCcw,Check} from 'lucide-react';

export type SelectionPoint={x:number;y:number};
export type SelectionPaths=SelectionPoint[][];
const W=4000,H=1800;
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

export function FlashSelection({src,paths,onChange,onSave,saved,busy,progress}:{
  src:string;paths:SelectionPaths;onChange:(paths:SelectionPaths)=>void;
  onSave:(file:File)=>Promise<void>;saved:boolean;busy:boolean;progress?:number;
}){
  const viewport=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null);
  const image=useRef<HTMLImageElement|undefined>(undefined),strokes=useRef(paths),active=useRef<SelectionPoint[]>([]);
  const pointers=useRef(new Map<number,SelectionPoint>());
  const gesture=useRef<{distance:number;zoom:number;anchor:SelectionPoint}|undefined>(undefined);
  const last=useRef<SelectionPoint|undefined>(undefined);
  const [mode,setMode]=useState<'draw'|'pan'>('draw'),[ready,setReady]=useState(false),[error,setError]=useState('');
  const [view,setView]=useState({zoom:1,x:0,y:0,fit:1}),viewRef=useRef(view);
  const [saving,setSaving]=useState(false);
  function paint(){
    const ctx=canvas.current?.getContext('2d');if(!ctx||!image.current)return;
    ctx.fillStyle='#fffdf8';ctx.fillRect(0,0,W,H);
    const img=image.current,scale=Math.min((W-200)/img.width,(H-320)/img.height);
    ctx.save();ctx.translate(W/2,H/2);ctx.rotate(-2*Math.PI/180);
    ctx.drawImage(img,-img.width*scale/2,-img.height*scale/2,img.width*scale,img.height*scale);ctx.restore();
    ctx.strokeStyle='#e22424';ctx.lineWidth=10;ctx.lineCap='round';ctx.lineJoin='round';
    for(const stroke of [...strokes.current,active.current]){
      if(stroke.length<2)continue;ctx.beginPath();stroke.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke();
    }
  }
  function updateView(next:typeof view){
    const r=viewport.current?.getBoundingClientRect();
    const maxX=Math.max(0,(W*next.fit*next.zoom-(r?.width??0))/2);
    const maxY=Math.max(0,(H*next.fit*next.zoom-(r?.height??0))/2);
    next={...next,x:clamp(next.x,-maxX,maxX),y:clamp(next.y,-maxY,maxY)};
    viewRef.current=next;setView(next);
  }
  useEffect(()=>{
    const img=new Image();let cancelled=false;setReady(false);setError('');
    img.onload=()=>{if(cancelled)return;image.current=img;setReady(true);paint();};
    img.onerror=()=>{if(!cancelled)setError("The sheet could not be loaded. Check your connection and refresh the page.");};img.src=src;
    return()=>{cancelled=true;};
  },[src]);
  useEffect(()=>{strokes.current=paths;paint();},[paths]);
  useEffect(()=>{
    const observer=new ResizeObserver(()=>{const r=viewport.current!.getBoundingClientRect();updateView({...viewRef.current,fit:Math.min(r.width/W,r.height/H)});});
    observer.observe(viewport.current!);return()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const target=viewport.current!;
    const wheel=(e:WheelEvent)=>{e.preventDefault();zoomAt(viewRef.current.zoom*Math.exp(-e.deltaY*.002),{x:e.clientX,y:e.clientY});};
    target.addEventListener('wheel',wheel,{passive:false});return()=>target.removeEventListener('wheel',wheel);
  },[]);
  function local(p:SelectionPoint){const r=viewport.current!.getBoundingClientRect();return{x:p.x-r.left-r.width/2,y:p.y-r.top-r.height/2};}
  function point(p:SelectionPoint){const a=local(p),v=viewRef.current;return{x:clamp((a.x-v.x)/(v.fit*v.zoom)+W/2,0,W),y:clamp((a.y-v.y)/(v.fit*v.zoom)+H/2,0,H)};}
  function zoomAt(zoom:number,p?:SelectionPoint){
    const v=viewRef.current,a=p?local(p):{x:0,y:0},next=clamp(zoom,1,8),ratio=next/v.zoom;
    updateView({...v,zoom:next,x:a.x-(a.x-v.x)*ratio,y:a.y-(a.y-v.y)*ratio});
  }
  function down(e:React.PointerEvent){
    if(!ready||busy||saving)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
    const p={x:e.clientX,y:e.clientY};pointers.current.set(e.pointerId,p);
    if(pointers.current.size===2){
      active.current=[];const [a,b]=[...pointers.current.values()];
      gesture.current={distance:Math.hypot(a.x-b.x,a.y-b.y),zoom:viewRef.current.zoom,anchor:point({x:(a.x+b.x)/2,y:(a.y+b.y)/2})};paint();
    }else if(pointers.current.size===1){last.current=p;if(mode==='draw')active.current=[point(p)];}
  }
  function move(e:React.PointerEvent){
    if(!pointers.current.has(e.pointerId))return;e.preventDefault();
    const p={x:e.clientX,y:e.clientY};pointers.current.set(e.pointerId,p);
    if(pointers.current.size>=2&&gesture.current){
      const [a,b]=[...pointers.current.values()],g=gesture.current,v=viewRef.current;
      const zoom=clamp(g.zoom*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,g.distance),1,8);
      const mid=local({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
      updateView({...v,zoom,x:mid.x-(g.anchor.x-W/2)*v.fit*zoom,y:mid.y-(g.anchor.y-H/2)*v.fit*zoom});
    }else if(!gesture.current&&mode==='draw'&&active.current.length){active.current.push(point(p));paint();}
    else if(!gesture.current&&mode==='pan'&&last.current){const v=viewRef.current;updateView({...v,x:v.x+p.x-last.current.x,y:v.y+p.y-last.current.y});}
    last.current=p;
  }
  function up(e:React.PointerEvent,cancelled=false){
    if(!pointers.current.has(e.pointerId))return;pointers.current.delete(e.pointerId);
    if(!gesture.current&&!cancelled&&active.current.length>1){
      const stroke=active.current;
      const length=stroke.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-stroke[i].x,p.y-stroke[i].y),0);
      if(length>8){strokes.current=[...strokes.current,stroke];onChange(strokes.current);}
    }
    active.current=[];if(!pointers.current.size){gesture.current=undefined;last.current=undefined;}paint();
  }
  function change(next:SelectionPaths){strokes.current=next;active.current=[];onChange(next);paint();}
  async function save(){
    if(!paths.length||saving||busy||!canvas.current)return;
    setSaving(true);setError('');paint();
    try{
      const blob=await new Promise<Blob>((resolve,reject)=>canvas.current!.toBlob(b=>b?resolve(b):reject(Error("Could not save your selection. Please try again.")),'image/png'));
      await onSave(new File([blob],'adventure-time-selection.png',{type:'image/png'}));
    }catch(e){setError((e as Error).message);}finally{setSaving(false);}
  }
  return <section className="flash-selection" aria-label={"Adventure Time character selection"}>
    <h2>Circle the characters for your tattoo <b>*</b></h2>
    <p>You can choose one or more. If you choose two or more designs, they will be tattooed together in one placement as a composition. The price covers the full composition at your selected size.</p>
    <div className="flash-selection-toolbar" role="toolbar" aria-label={"Selection tools"}>
      <button type="button" aria-pressed={mode==='draw'} onClick={()=>setMode('draw')} disabled={busy}><PenLine size={19}/> Draw selection</button>
      <button type="button" aria-pressed={mode==='pan'} onClick={()=>setMode('pan')} disabled={busy}><Hand size={19}/> Move sheet</button>
      <button type="button" aria-label={"Zoom out"} onClick={()=>zoomAt(viewRef.current.zoom/1.4)} disabled={view.zoom<=1||busy}><ZoomOut size={19}/></button>
      <output aria-label={"Sheet zoom"}>{Math.round(view.zoom*100)}%</output>
      <button type="button" aria-label={"Zoom in"} onClick={()=>zoomAt(viewRef.current.zoom*1.4)} disabled={view.zoom>=8||busy}><ZoomIn size={19}/></button>
      <button type="button" onClick={()=>updateView({...viewRef.current,zoom:1,x:0,y:0})}>Fit sheet</button>
    </div>
    <p className="fine">Draw a red line with one finger. Use two fingers to zoom and move the sheet. On a computer, use the zoom buttons or mouse wheel.</p>
    <div className="flash-selection-viewport" ref={viewport} data-mode={mode} aria-label={"Character selection sheet"}
      onPointerDown={down} onPointerMove={move} onPointerUp={e=>up(e)} onPointerCancel={e=>up(e,true)}>
      <canvas width={W} height={H} ref={canvas} aria-label={"Adventure Time with red selection markings"} style={{width:W*view.fit,height:H*view.fit,transform:`translate(-50%,-50%) translate(${view.x}px,${view.y}px) scale(${view.zoom})`}}/>
      {!ready&&!error&&<span className="flash-selection-loading">Loading sheet…</span>}
    </div>
    <div className="flash-selection-toolbar">
      <button type="button" disabled={!paths.length||busy||saving} onClick={()=>change(paths.slice(0,-1))}><Undo2 size={17}/> Undo line</button>
      <button type="button" disabled={!paths.length||busy||saving} onClick={()=>change([])}><RotateCcw size={17}/> Clear selection</button>
      <button type="button" className="btn" disabled={!ready||!paths.length||busy||saving||saved} onClick={()=>void save()}><Check size={17}/>{saved?"Selection saved":saving||busy?"Saving…":"Save selection"}</button>
    </div>
    {progress!==undefined&&<label className="flash-selection-progress">Uploading selection: {progress}%<progress max={100} value={progress}/></label>}
    <p role="status">{saved?"Your selection is saved and will be sent to Alex with your request.":paths.length?"Save your selection before submitting the request.":"A selection is required. Mark the characters you want on the sheet."}</p>
    {error&&<p className="field-error" role="alert">{error}</p>}
  </section>;
}
