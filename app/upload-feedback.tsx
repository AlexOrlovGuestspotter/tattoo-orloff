import {useEffect,useRef,type ReactNode} from 'react';
import {CheckCircle2,X} from 'lucide-react';

export type UploadState={stage:'checking'|'uploading'|'saving';percent?:number};
export function UploadFeedback({state,label='Загрузка скриншота'}:{state?:UploadState;label?:string}){
  if(!state)return null;
  const value=state.stage==='uploading'?state.percent:undefined;
  const text=state.stage==='checking'?'Проверяем выбранное время…':state.stage==='saving'?'Файл загружен. Отправляем подтверждение Алексу…':value===100?'Файл передан. Сохраняем на сайте…':`${label}: ${value??0}%`;
  return <div className="upload-feedback" role="status" aria-live="polite" aria-atomic="true">
    <strong>{text}</strong><progress aria-label={text} max={100} value={value}/>
    <p>Дождитесь завершения. Повторно нажимать кнопку не нужно.</p>
  </div>;
}
export function ScreenshotSuccess({onClose,children}:{onClose:()=>void;children:ReactNode}){
  const close=useRef(onClose);close.current=onClose;
  useEffect(()=>{const timer=window.setTimeout(()=>close.current(),10000);return()=>window.clearTimeout(timer);},[]);
  return <aside className="screenshot-success" role="status" aria-live="polite" aria-atomic="true">
    <CheckCircle2 size={28} aria-hidden="true"/><div><h2>Ваш скриншот успешно загружен</h2><p>{children}</p></div>
    <button type="button" className="icon" onClick={onClose} aria-label="Закрыть уведомление об отправке скриншота"><X size={20}/></button>
  </aside>;
}
