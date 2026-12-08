/* Durable lookups live on the server; only the current wallet may apply results. */
(function(root){'use strict';
function create(d){
 let busy=false,job=null,context=null;
 const same=c=>!!c&&d.current(c);
 async function request(action,c,items=[],after=''){
  const result=await d.rpc(action,c,items,after);
  if(!same(c))throw Error('A conta ou a carteira mudou. Os resultados continuam salvos na carteira original.');
  return result;
 }
 async function receive(first,c){
  job=first;context=c;
  if(first.state==='cancelled'||first.state==='none'){d.show(first);return;}
  await d.writable(c);if(!same(c))return;
  let page=first;
  // Restart pagination on every poll: lower CNPJs can finish after higher ones.
  for(let n=0;n<41;n++){
   if(!same(c))return;
   let changes=false;
   for(const row of page.results||[])changes=d.apply(row,c)||changes;
   if(changes&&same(c))d.save();
   if((page.results||[]).length<50)break;
   page=await request('status',c,[],page.results.at(-1).cnpj);
   if(page.state==='cancelled'){d.show(page);return;}
  }
  d.show(first);
 }
 async function run(action,refresh=false){
  if(busy)return;const c=d.scope();if(!c)return;
  busy=true;
  try{
   if(action==='start'){
    const items=d.items(refresh);
    if(!items.length&&job?.state!=='paused'){d.message('Nenhuma consulta pendente.');return;}
    if(refresh&&!d.confirm(items.length))return;
    d.message('Preparando a busca no servidor e conferindo a sincronização...');
    await d.writable(c);await d.sync(items.map(x=>x.id));
    if(!same(c))return;
    await receive(await request(action,c,items),c);
   }else await receive(await request(action,c),c);
  }catch(e){if(same(c))d.message((e.message||String(e))+' Se a busca já iniciou, ela continua no servidor.');}
  finally{busy=false;}
 }
 return {start:r=>run('start',r),pause:()=>run('pause'),poll:()=>run('status'),active:()=>same(context)&&job?.state==='running'};
}
root.RotaMapaCompanyJobModel={create};
if(typeof document==='undefined')return;
let remoteRunning=false;
function scope(){
 const owner=localStorage.getItem(TRAXIO_SYNC_OWNER),portfolio=RotaMapaPortfolioScope.loadedId;
 if(!owner||!portfolio||!authClient||document.body.classList.contains('auth-locked')||!navigator.onLine)return null;
 return {owner,portfolio};
}
const current=c=>{const s=scope();return !!s&&s.owner===c.owner&&s.portfolio===c.portfolio&&RotaMapaPortfolioScope.active(c.owner)===c.portfolio;};
function message(s){enrichMessage=s;$('enrichStatus').textContent=s;}
function show(j){
 remoteRunning=j.state==='running';enrichRunning=remoteRunning;
 $('enrichStart').disabled=remoteRunning;$('enrichRefresh').disabled=remoteRunning;$('enrichStop').disabled=!remoteRunning;
 if(j.state==='none')return;
 const c=j.counts||{},total=c.total||0,done=c.done||0,failed=c.failed||0;
 $('enrichProgress').value=total?Math.round((done+failed)/total*100):0;
 const label={running:'Busca em andamento no servidor.',paused:'Busca pausada. Clique em consultar para retomar.',completed:'Busca concluída.',cancelled:'Busca interrompida: carteira indisponível.'}[j.state]||'';
 message(label+' '+done+' de '+total+' CNPJs consultados; '+failed+' com falha.');
 $('enrichDiagnostic').textContent=(j.state==='running'?'Pode fechar o app ou apagar a tela. Os resultados serão aplicados ao reabrir esta carteira. ':'')+'Campos preenchidos e localizações são preservados.'+(Date.parse(j.cooldown)>Date.now()?' A fonte pública está limitada; a fila retomará automaticamente.':'')+(failed?' Use Consultar CNPJs pendentes para tentar novamente os não concluídos.':'');
 $('enrichStart').disabled=remoteRunning;$('enrichRefresh').disabled=remoteRunning;$('enrichStop').disabled=!remoteRunning;
}
const controller=create({scope,current,message,show,
 confirm:n=>confirm('Consultar '+n+' clientes para completar somente os dados ausentes? Campos preenchidos e localizações serão preservados.'),
 items:refresh=>enrichStats().eligible.filter(c=>refresh||c.companyData?.cnpj!==clientCNPJ(c)).map(c=>({id:String(c.id),cnpj:clientCNPJ(c)})),
 writable:async c=>{await RotaMapaPortfolios.checkWritable(c.owner);if(!current(c))throw Error('A carteira mudou.');},
 sync:async ids=>{await traxioAutoSync({onlyIds:ids});},
 rpc:async(action,c,items,after)=>{
  const {data,error}=await authClient.rpc('rotamapa_company_job',{p_action:action,p_portfolio:c.portfolio,p_items:items,p_after:after});
  if(error)throw Error(error.code==='PGRST202'?'A busca no servidor ainda está sendo atualizada. Tente novamente em instantes.':error.message||'Não foi possível consultar o progresso.');
  if(!data||!['none','running','paused','completed','cancelled'].includes(data.state))throw Error('Resposta de progresso inválida.');return data;
 },
 apply:(row,c)=>{
  if(!current(c))return false;
  const data=RotaMapaBrasilApi.parse(row.data,row.cnpj);data.companyData.checkedAt=row.checkedAt;
  const targets=new Set((row.targets||[]).map(String));let changed=false;
  clients=clients.map(client=>{
   if(!targets.has(String(client.id))||clientCNPJ(client)!==row.cnpj||Date.parse(client.companyData?.checkedAt)>Date.parse(row.checkedAt))return client;
   const updated=RotaMapaClientEditModel.enrich(client,data);
   if(cloudCanonical(updated)===cloudCanonical(client))return client;changed=true;return updated;
  });return changed;
 },save:()=>save()
});
root.RotaMapaCompanyJobs=controller;
const oldPause=$('enrichStop').onclick;
$('enrichStop').onclick=()=>remoteRunning?controller.pause():oldPause?.();
function poll(){if(document.visibilityState!=='hidden'&&(!enrichRunning||remoteRunning))controller.poll();}
function schedule(){poll();setTimeout(schedule,remoteRunning?5000:60000);}
setTimeout(schedule,2500);
window.addEventListener('online',poll);
document.addEventListener('visibilitychange',poll);
window.addEventListener('rotamapa:portfolios-synced',poll);

})(globalThis);
