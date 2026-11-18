'use client';
import {useEffect,useRef} from 'react';

// One request at a time; focus/visibility refresh immediately, without reloading the page.
export function useLiveRefresh(refresh:()=>Promise<unknown>,enabled=true,interval=5000){
  const callback=useRef(refresh);callback.current=refresh;
  useEffect(()=>{
    if(!enabled)return;
    let stopped=false,running=false;
    async function tick(){
      if(stopped||running||document.hidden)return;
      running=true;
      try{await callback.current();}catch{}finally{running=false;}
    }
    const timer=window.setInterval(()=>void tick(),interval);
    window.addEventListener('focus',tick);document.addEventListener('visibilitychange',tick);
    void tick();
    return()=>{stopped=true;window.clearInterval(timer);window.removeEventListener('focus',tick);document.removeEventListener('visibilitychange',tick);};
  },[enabled,interval]);
}
