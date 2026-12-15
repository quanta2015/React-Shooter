import {useState,useEffect,useCallback,useRef} from 'react';
import {get} from '@/api/client';
import token from '@/util/token';
import {createRefreshScheduler} from './guest-refresh';
export function useGuestChannel(path){
 const [data,setData]=useState(null),[error,setError]=useState(''),[connected,setConnected]=useState(false),refreshRef=useRef(async()=>{});
 useEffect(()=>{let alive=true,sequence=0,loading,retry,online=false;const stream=new AbortController();
  const refresh=async()=>{const seq=++sequence;loading?.abort();loading=new AbortController();try{const next=await get(path,{}, {signal:loading.signal});if(alive&&seq===sequence){setData(next);setError('');}return next;}catch(e){if(alive&&e.name!=='AbortError')setError(e.message);}};
  refreshRef.current=refresh;
  const scheduler=createRefreshScheduler(refresh);
  const schedule=scheduler.schedule;
  async function connect(){try{
   const response=await fetch('/api/guest/events',{headers:{Authorization:'Bearer '+token.get()},signal:stream.signal});
   if(response.status===401){window.dispatchEvent(new Event('auth-invalid'));return;}
   if(!response.ok)throw Error('实时连接不可用');online=true;setConnected(true);await refresh();
   const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
   while(alive){const {value,done}=await reader.read();if(done)throw Error('实时连接断开');buffer+=decoder.decode(value,{stream:true});buffer=buffer.replace(/\r\n/g,'\n');let end;while((end=buffer.indexOf('\n\n'))>=0){const message=buffer.slice(0,end);buffer=buffer.slice(end+2);if(message.includes('event: snapshot-required'))schedule();}}
  }catch(e){if(alive&&e.name!=='AbortError'){online=false;setConnected(false);retry=setTimeout(connect,1500);}}}
  refresh();connect();const poll=setInterval(()=>{if(!online)refresh();},2000);
  return()=>{alive=false;stream.abort();loading?.abort();clearTimeout(retry);scheduler.cancel();clearInterval(poll);};
 },[path]);
 const refresh=useCallback(()=>refreshRef.current(),[]);
 return {data,error,connected,refresh};
}
