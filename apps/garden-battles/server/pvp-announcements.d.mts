type Route={chatId:string,messageThreadId?:number|null,label:string};
export function eventSource(endpoint?:string):{
  page:(before:string|null)=>Promise<unknown>,getTx:(digest:string)=>Promise<unknown>
};
export function makePoller(options:ReturnType<typeof eventSource>&{
  db:unknown,queues:{queueId:string,targetGrowth:number}[],routes:Route[],
  getObject:(input:{id:string})=>Promise<unknown>,
  resolve:(wallet:string)=>Promise<string|null>,
  send:(payload:Route&{text:string,photo:string,replyMarkup:Record<string,unknown>})=>Promise<{messageId:string|null}>
}):()=>Promise<void>;
