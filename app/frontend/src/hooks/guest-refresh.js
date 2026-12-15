// A bounded refresh window: continuous events never postpone the pending refresh.
export function createRefreshScheduler(refresh,delay=150){let pending;return {
 schedule(){if(pending!==undefined)return;pending=setTimeout(()=>{pending=undefined;refresh();},delay);},
 cancel(){clearTimeout(pending);pending=undefined;}
};}
