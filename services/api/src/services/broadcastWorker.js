import {processDueBroadcasts} from "./broadcastService.js";
const INTERVAL=5000;let timer=null,running=false;
export async function processBroadcastQueue(){if(running)return{processed:0,skipped:true};running=true;try{return await processDueBroadcasts({limit:5});}finally{running=false;}}
export function startBroadcastWorker(){if(timer)return;void processBroadcastQueue().catch(e=>console.error("Broadcast worker failed",e.message));timer=setInterval(()=>{void processBroadcastQueue().catch(e=>console.error("Broadcast worker failed",e.message));},INTERVAL);timer.unref?.();}
export async function stopBroadcastWorker(){if(timer)clearInterval(timer);timer=null;while(running)await new Promise(resolve=>setTimeout(resolve,25));}
