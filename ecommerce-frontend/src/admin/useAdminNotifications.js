import { useCallback,useEffect,useState } from "react";

export function useAdminNotifications(api,onAccessError,enabled=true) {
  const [counter,setCounter]=useState(null);
  const [revision,setRevision]=useState(0);
  const refresh=useCallback(()=>setRevision((current)=>current+1),[]);
  useEffect(()=>{
    if (!enabled) return undefined;
    const controller=new AbortController();
    let inFlight=false;
    let last=0;
    async function update(force=false) {
      if(inFlight || document.visibilityState!=="visible" || (!force && Date.now()-last<55000)) return;
      inFlight=true;
      last=Date.now();
      try {
        const result=await api.notificationCount(controller.signal);
        if (!controller.signal.aborted) setCounter({api,value:result.pendientes});
      } catch (error) {
        if (!controller.signal.aborted) onAccessError(error);
      } finally { inFlight=false; }
    }
    void update(true);
    const interval=window.setInterval(update,60000);
    const onVisible=()=>void update();
    document.addEventListener("visibilitychange",onVisible);
    return ()=>{controller.abort();window.clearInterval(interval);document.removeEventListener("visibilitychange",onVisible);};
  },[api,onAccessError,revision,enabled]);
  return { noticeCount:counter?.api===api ? counter.value : null,refreshNotifications:refresh };
}
