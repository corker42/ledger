import {MAX_CENTS,parseCents} from './money';

export const currencies=['CNY','USD','EUR','GBP'] as const;
export type Currency=typeof currencies[number];
export type Conversion={from:Currency;to:Currency;amount:string};
export type Observation={feed:'live'|'hourly';at:number};
export type FxRecord={currency:Currency;amount:number;rate:string;inverse?:boolean;observed?:Observation};

// Rates are fixed-point numbers with at most eight decimals. Round exactly once to the nearest fen.
export function convertCents(amount:number,rate:string,reverse=false) {
  if (!Number.isSafeInteger(amount)||amount<=0||amount>MAX_CENTS||typeof rate!=='string'||
      !/^(?:\d{1,6}(?:\.\d{0,8})?|\.\d{1,8})$/.test(rate))return null;
  const [whole,part='']=rate.split('.');
  const units=BigInt((whole||'0')+part.padEnd(8,'0'));
  if(!units)return null;
  const scale=BigInt(100000000);
  const num=reverse?scale:units,den=reverse?units:scale;
  const result=Number((BigInt(amount)*num+den/BigInt(2))/den);
  return result>0&&result<=MAX_CENTS?result:null;
}

export function readFx(json:string|null|undefined,expected:number,base:Currency='CNY'):FxRecord|null {
  if(!json||json.length>512)return null;
  try {
    const fx=JSON.parse(json);
    if(!fx||!currencies.includes(fx.currency)||fx.currency===base||typeof fx.rate!=='string'||
       (fx.inverse!=null&&typeof fx.inverse!=='boolean')||convertCents(fx.amount,fx.rate,fx.inverse)!==expected)return null;
    const observed=fx.observed;
    if(observed!==undefined&&(!observed||!['live','hourly'].includes(observed.feed)||
       !Number.isSafeInteger(observed.at)||observed.at<1||observed.at>8640000000000000))return null;
    return {currency:fx.currency,amount:fx.amount,rate:fx.rate,...(fx.inverse?{inverse:true}:{}),
      ...(observed?{observed:{feed:observed.feed,at:observed.at}}:{})};
  } catch {return null;}
}

export const providers={
  live:'https://currency-converter.live/api/v1/cross?base=USD&symbols=CNY,EUR,GBP',
  hourly:'https://api.exchangerate.fun/latest?base=USD',
};
export const sourceLabel=(obs:Observation)=>obs.feed==='live'?'currency-converter.live':'exchangerate.fun';
export const isRecent=({feed,at}:Observation,now=Date.now())=>
  Number.isSafeInteger(at)&&at>0&&at-now<=120000&&now-at<=(feed==='live'?10:240)*60000;

type Table={base?:string;rates?:Record<string,number>;timestamp?:number;
  quotes?:Record<string,{status?:string;legacy?:boolean;as_of?:string}>};
type ResponseBody=Table&{data?:Table;success?:boolean};

export function quoteFromTable(body:unknown,feed:Observation['feed'],from:Currency,to:Currency,now=Date.now()) {
  if(!body||typeof body!=='object')return null;
  const raw=body as ResponseBody,live=feed==='live';
  const table=live?raw.data:raw;
  if((live&&raw.success!==true)||!table?.rates||table.base!=='USD'||from===to)return null;
  const rates=table.rates, times:number[]=[];
  for(const code of [from,to]) {
    if(code==='USD')continue;
    if(!currencies.includes(code)||!Number.isFinite(rates[code])||rates[code]<=0||rates[code]>1000)return null;
    const info=table.quotes?.[code];
    if(live&&(info?.status!=='live'||info.legacy===true||typeof info.as_of!=='string'))return null;
    if(!live&&!Number.isSafeInteger(table.timestamp))return null;
    const at=live?Date.parse(info!.as_of!):table.timestamp!*1000;
    if(!isRecent({feed,at},now))return null;
    times.push(at);
  }
  const perDollar=(code:Currency)=>code==='USD'?1:rates[code];
  const value=perDollar(to)/perDollar(from);
  if(!Number.isFinite(value)||value<1e-8||value>=1e6)return null;
  const rate=value.toFixed(8).replace(/\.?0+$/,'');
  return {rate,observed:{feed,at:Math.min(...times)}};
}

// The provider receives the same public table request for every amount and currency pair.
type Query=(url:string,options:{method:'GET';signal:AbortSignal;credentials:'omit';redirect:'error'})=>
  Promise<{ok:boolean;json:()=>Promise<unknown>}>;
export async function latestQuote(from:Currency,to:Currency,signal:AbortSignal,query:Query) {
  for(const feed of ['live','hourly'] as const) {
    if(signal.aborted)throw Error('Cancelled');
    const child=new AbortController();
    const stop=()=>child.abort();
    signal.addEventListener('abort',stop);
    const timer=setTimeout(stop,5000);
    try {
      const response=await query(providers[feed],{method:'GET',credentials:'omit',redirect:'error',signal:child.signal});
      if(!response.ok)continue;
      const body=await response.json();
      if(child.signal.aborted||signal.aborted)throw Error('Cancelled');
      const result=quoteFromTable(body,feed,from,to);
      if(result)return result;
    } catch(error) {
      if(signal.aborted)throw error;
      // An offline, stale or incomplete feed can be retried on the second public table.
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort',stop);
    }
  }
  throw Error('No recent quote');
}

const normalize = (s:string) => s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
const unitNames=new Map<string,Currency>([
  ['USD','usd','dollar','dollars','美元','美金','美刀','$'],
  ['CNY','cny','rmb','yuan','人民币','元','人民币元','¥'],
  ['EUR','eur','euro','euros','欧元','€'],
  ['GBP','gbp','pound','pounds','英镑','£'],
].flatMap(([code,...names])=>names.map(name=>[name,code as Currency] as const)));
// A conversion only opens the calculator. It never writes a transaction or a rate.
export function parseConversion(raw:string,currency:Currency='CNY'):Conversion|null{
  if(typeof raw!=='string'||raw.length>120)return null;
  const input=normalize(raw).replace(/[?。.!]$/,'').trim();
  const query=input
    .replace(/^(?:convert |how much is |what(?: is|['’]s) (?:the )?|check (?:the )?|请问|(?:帮我)?查(?:一下|查|询)?|把)/,'').trim()
    .replace(/^(?:current |latest |live |today['’]s |今天|今日|现在|最新|实时|当前)/,'').trim();
  if(/^(?:currency converter|exchange rates?|汇率(?:换算|是多少)?|换汇)$/.test(query))
    return {amount:'1',from:currency==='USD'?'CNY':'USD',to:currency};
  const text=query
    .replace(/^exchange rate for /,'')
    .replace(/按(?:最新|实时|当前|今日)?汇率/,'')
    .replace(/(?:的?(?:最新|实时|当前|今日)?汇率(?:是多少|多少)?| (?:exchange )?rate(?: today)?)$/,'').trim();
  const separator=/\bto\b|\bin\b|\/|换算成?|兑换成?|换成|折合|等于|是多少|能换|多少|兑|换|=/.exec(text);
  if(!separator){
    const from=unitNames.get(text);
    if(!from||!/汇率|\brate\b/.test(input))return null;
    const to=from!==currency?currency:from==='USD'?'CNY':'USD';
    return {amount:'1',from,to};
  }
  const target=text.slice(separator.index+separator[0].length).trim().replace(/^多少\s*/,'');
  const to=unitNames.get(target);
  const left=text.slice(0,separator.index).trim();
  const unit=unitNames.get(left);
  if(unit&&to&&unit!==to)return {amount:'1',from:unit,to};
  const source=left.match(/^([^\d.]*)(\d{1,6}(?:\.\d{1,2})?)([^\d.]*)$/);
  if(!source||!parseCents(source[2])||(source[1].trim()&&source[3].trim()))return null;
  const from=unitNames.get(source[1].trim()||source[3].trim());
  return from&&to&&from!==to?{amount:source[2],from,to}:null;
}
