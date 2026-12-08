import '../assets/rotamapa-brasilapi-model.js';
import {validCnpj} from './cnpj-biz.mjs';
export const SOURCE='BrasilAPI · consulta pública',ROOT='https://brasilapi.com.br/api/cnpj/v1/';
export const parseBrasilApi=globalThis.RotaMapaBrasilApi.parse;
export async function lookupBrasilApi(cnpj,fetcher=fetch){
 const r=await fetcher(ROOT+cnpj,{headers:{Accept:'application/json','User-Agent':'RotaMapa/1.0 (+https://traxio-preview.vercel.app/)'},signal:AbortSignal.timeout(12000),redirect:'error'});
 if(!r.ok){const e=Error('Consulta pública indisponível.');e.status=[403,404,429].includes(r.status)?r.status:502;throw e;}
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Formato público não reconhecido.');
 let body='';if(r.body?.getReader){const reader=r.body.getReader(),decoder=new TextDecoder();let size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>131072){await reader.cancel();throw Error('Resposta pública muito extensa.');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}else{body=await r.text();if(new TextEncoder().encode(body).length>131072)throw Error('Resposta pública muito extensa.');}
 return parseBrasilApi(JSON.parse(body),cnpj);
}
