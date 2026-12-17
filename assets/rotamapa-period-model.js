/* Pure period planning. No map requests, mutations or account storage. */
(function(root){
'use strict';
const V=root.TraxeloVisitsModel,S=root.RotaMapaSchedulingModel;
const minute=t=>{if(!S.validTime(t))throw Error('Informe horários válidos.');return Number(t.slice(0,2))*60+Number(t.slice(3));};
const time=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
function range(mode,anchor){
 if(!V.validDay(anchor)||!['week','month'].includes(mode))throw Error('Escolha uma semana ou um mês válido.');
 let start,end;if(mode==='month'){start=anchor.slice(0,7)+'-01';end=V.dates(anchor.slice(0,7)).at(-1);}else{const weekday=new Date(anchor+'T12:00Z').getUTCDay();start=V.add(anchor,-((weekday+6)%7));end=V.add(start,6);}
 const dates=[];for(let d=start;d<=end;d=V.add(d,1))dates.push(d);return {start,end,dates};
}
function calendar(mode,anchor){const r=range(mode,anchor);if(mode==='week')return r.dates;const start=range('week',r.start).start,end=range('week',r.end).end,out=[];for(let d=start;d<=end;d=V.add(d,1))out.push(d);return out;}
function occurrences(items,dates){return dates.flatMap(date=>items.filter(i=>!i.deleted&&S.occurs(i.data,date)).map(item=>({item,date})));}
function busy(items,dates){return occurrences(items,dates).map(({item,date})=>{const d=item.data;try{const at=S.instant(date,d.time||'09:00',d.timeZone||S.DEFAULT_ZONE);return {id:item.id,clientId:d.targetType==='client'?String(d.targetId):null,date,at,end:at+(Number(d.durationMinutes)||20)*60000};}catch{throw Error('Há um compromisso com data ou horário inválido. Edite-o na agenda antes de distribuir as visitas.');}});}
function settings(options){const r=range(options.mode,options.anchor),start=minute(options.start),end=minute(options.end),duration=Number(options.duration),gap=Number(options.gap),limit=Number(options.limit),weekdays=[...new Set(options.weekdays)];S.zone(options.zone);
 if(![duration,gap,limit].every(Number.isInteger)||duration<1||duration>720||gap<0||gap>240||limit<1||limit>100||start>=end||start+duration>end)throw Error('Confira o expediente, a duração, o intervalo e a quantidade de visitas por dia.');
 if(!weekdays.length||weekdays.some(n=>!Number.isInteger(n)||n<0||n>6))throw Error('Escolha ao menos um dia de trabalho.');
 return {...options,firstDate:r.start,lastDate:r.end,dates:r.dates,workStart:start,workEnd:end,duration,gap,limit,weekdays};}
function distribute(records,items,options){
 const o=settings(options),now=options.now??Date.now(),today=V.day(now,o.zone),dates=o.dates.filter(d=>d>=today&&o.weekdays.includes(new Date(d+'T12:00Z').getUTCDay()));
 if(!dates.length)throw Error('Não há dias futuros de trabalho neste período. Escolha outro período ou outros dias.');
 const clocks=new Map(dates.map(d=>{const base=S.instant(d,time(o.workStart),o.zone),end=S.instant(d,time(o.workEnd),o.zone);return [d,{base,linear:end-base===(o.workEnd-o.workStart)*60000}];}));
 const occupied=busy(items,o.dates),already=new Set(occupied.map(x=>x.clientId).filter(Boolean)),skipped=[];
 const seen=new Set(),picked=records.filter(c=>{const id=String(c.id);if(seen.has(id))return false;seen.add(id);if(already.has(id)){skipped.push(id);return false;}return true;});
 const key=c=>[c.city||c.municipio||'',c.neighborhood||c.bairro||c.district||'',c.name||''].join('|');
 picked.sort((a,b)=>key(a).localeCompare(key(b),'pt-BR')||String(a.id).localeCompare(String(b.id)));
 const counts=new Map(dates.map(d=>[d,occupied.filter(b=>b.date===d).length])),softCaps=new Map(),rows=[];let remaining=picked.length;dates.forEach((d,i)=>{const count=counts.get(d),planned=Math.max(0,Math.min(o.limit-count,Math.ceil(remaining/(dates.length-i))));softCaps.set(d,count+planned);remaining-=planned;});
 for(const c of picked){let slot=null;
  for(const relaxed of [false,true]){for(const date of dates){const cap=relaxed?o.limit:softCaps.get(date);if(counts.get(date)>=cap)continue;for(let n=o.workStart;n+o.duration<=o.workEnd;n+=5){const clock=clocks.get(date),at=clock.linear?clock.base+(n-o.workStart)*60000:S.instant(date,time(n),o.zone),end=at+o.duration*60000;if(at<now||occupied.some(b=>at<b.end+o.gap*60000&&end+o.gap*60000>b.at))continue;slot={date,time:time(n),at,end};break;}if(slot)break;}if(slot)break;}
  const row={clientId:String(c.id),date:slot?.date||'',time:slot?.time||'',durationMinutes:o.duration};rows.push(row);if(slot){occupied.push({...slot,clientId:row.clientId});counts.set(slot.date,counts.get(slot.date)+1);}
 }
 return {rows,skipped,options:o};
}
function validate(rows,items,options){const o=settings(options),errors=new Map(),occupied=busy(items,o.dates),seen=new Set(),counts=new Map();
 for(const row of rows){const id=row.id||row.clientId,problems=[];const bad=t=>problems.push(t);let at,end,n;
  if(seen.has(String(row.clientId)))bad('Cliente repetido neste planejamento.');seen.add(String(row.clientId));
  try{n=minute(row.time);at=S.instant(row.date,row.time,o.zone);end=at+o.duration*60000;}catch{bad('Escolha data e horário.');}
  if(at!==undefined){if(row.date<o.firstDate||row.date>o.lastDate||!o.weekdays.includes(new Date(row.date+'T12:00Z').getUTCDay()))bad('Use um dia de trabalho dentro deste período.');if(at<(options.now??Date.now()))bad('Escolha um horário futuro.');if(n<o.workStart||n+o.duration>o.workEnd)bad('Horário fora do expediente.');if(occupied.some(b=>b.clientId===String(row.clientId)&&b.date===row.date))bad('Este cliente já tem uma visita neste dia.');if(occupied.some(b=>at<b.end+o.gap*60000&&end+o.gap*60000>b.at))bad('Conflito de horário ou intervalo com outra visita.');const count=(counts.get(row.date)??occupied.filter(b=>b.date===row.date).length)+1;counts.set(row.date,count);if(count>o.limit)bad('Limite diário de visitas excedido.');occupied.push({date:row.date,at,end,clientId:String(row.clientId)});}
  if(problems.length)errors.set(id,problems.join(' '));
 }
 return errors;
}
root.RotaMapaPeriodModel={range,calendar,occurrences,distribute,validate,settings};
})(globalThis);
