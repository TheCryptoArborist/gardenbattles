type Destination = {chatId:string, messageThreadId?:number|null};
type Receipt = {route:string, message_id:string|null, attempts:number, retry_at:number|null};
export function deliveryKey(d:Destination):string;
export function pendingRoutes<T extends Destination>(destinations:T[],rows:Receipt[],alreadyNotified:boolean,now:number):T[];
export function receiptLabel(chat:{username?:string}|null, thread?:number|null):string;
export function pvpUrl(entry:{queueId:string,targetGrowth:number,entryFeeMist:number,previousTransaction:string|null},fallback:string):string;
