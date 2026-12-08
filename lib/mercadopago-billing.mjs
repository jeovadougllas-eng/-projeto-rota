import{createHash,createHmac,timingSafeEqual,randomBytes,randomUUID}from'node:crypto';
export const SITE='https://rotamapa.dougapps.com.br',SUPA='https://ggsptbcgpdakxsdjrldd.supabase.co',PUBLIC='sb_publishable_n0MBYWwtja-mxyrzGJ-yVA_otDB8Kwn';
const MP='https://api.mercadopago.com',ORDER=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PLANS=Object.freeze({
 'executivo-mensal':{name:'Executivo mensal',tier:'plus',cents:2990,months:1},
 'executivo-anual':{name:'Executivo anual parcelado',tier:'plus',cents:29988,months:12},
 'elite-mensal':{name:'Elite mensal',tier:'pro',cents:5990,months:1},
 'elite-anual':{name:'Elite anual parcelado',tier:'pro',cents:59988,months:12}
});
const hash=s=>createHash('sha256').update(s).digest('hex');
const error=(message,status=400)=>Object.assign(Error(message),{status});
export function paymentLink(value){try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||!['www.mercadopago.com.br','mercadopago.com.br'].includes(u.hostname))return null;const planId=u.searchParams.get('preapproval_plan_id'),preferenceId=u.searchParams.get('pref_id');if(planId&&/^[a-z0-9]{20,64}$/i.test(planId))return{type:'monthly',id:planId};if(preferenceId&&/^[a-z0-9-]{6,150}$/i.test(preferenceId))return{type:'annual',id:preferenceId};return null;}catch{return null;}}
export function verifySignature(req,secret){
 if(!secret)return false;
 const url=new URL(req.url,'https://local.invalid'),ids=url.searchParams.getAll('data.id'),id=ids[0],rid=req.headers['x-request-id'],s=req.headers['x-signature'];
 if(ids.length!==1||!id||!/^[-a-z0-9]{1,150}$/i.test(id)||typeof rid!=='string'||!/^[\w-]{1,200}$/.test(rid)||typeof s!=='string')return false;
 const parts=s.split(',').map(x=>x.trim().split('='));if(parts.filter(x=>x[0]==='ts').length!==1||parts.filter(x=>x[0]==='v1').length!==1)return false;
 const ts=parts.find(x=>x[0]==='ts')?.[1],v1=parts.find(x=>x[0]==='v1')?.[1];if(!/^\d{10,16}$/.test(ts||'')||!/^[a-f0-9]{64}$/i.test(v1||''))return false;
 const expected=createHmac('sha256',secret).update(`id:${id.toLowerCase()};request-id:${rid};ts:${ts};`).digest();
 return timingSafeEqual(expected,Buffer.from(v1,'hex'));
}
export function checkedPayment(p,o,{monthlyProof=false,live=true}={}){
 if(String(p.collector_id)!==o.merchant||p.currency_id!=='BRL'||Math.round(Number(p.transaction_amount)*100)!==o.cents||p.live_mode!==live||!/^\d{1,30}$/.test(String(p.id||'')))throw error('Pagamento incompatível.',422);
 if(o.months===1&&!monthlyProof)throw error('Aguardando identificação da cobrança recorrente.',409);
 if((o.months===12||p.external_reference)&&p.external_reference!==o.id)throw error('Referência de pagamento incompatível.',422);
 if(!['approved','pending','rejected','refunded','charged_back','cancelled','in_process','in_mediation'].includes(p.status))throw error('Estado de pagamento desconhecido.',422);
 const paidAt=p.date_approved||p.date_created,updatedAt=p.date_last_updated;
 if(!Number.isFinite(Date.parse(paidAt))||!Number.isFinite(Date.parse(updatedAt))||p.status==='approved'&&!p.date_approved)throw error('Data de pagamento inválida.',422);
 return {id:o.id,merchant:o.merchant,currency:'BRL',cents:o.cents,paymentId:String(p.id),status:Number(p.transaction_amount_refunded)>0?'refunded':p.status,paidAt,updatedAt};
}
export function createBilling({env=process.env,fetcher=fetch,now=Date.now}={}){
 const service=()=>env.SUPABASE_SERVICE_ROLE_KEY;
 function configured(){if(env.VERCEL_ENV==='production'&&(env.MERCADOPAGO_TEST_MODE==='true'||env.MERCADOPAGO_ACCESS_TOKEN?.startsWith('TEST-')))return false;return !!(service()&&env.MERCADOPAGO_ACCESS_TOKEN&&env.MERCADOPAGO_WEBHOOK_SECRET);}
 function links(){try{const v=JSON.parse(env.MERCADOPAGO_PLANS_JSON||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return{};}}
 function ready(slug){const p=PLANS[slug],l=paymentLink(links()[slug]);return !!(configured()&&p&&l&&l.type===(p.months===1?'monthly':'annual'));}
 async function json(url,options={}){const r=await fetcher(url,{...options,signal:AbortSignal.timeout(15000),redirect:'error'});let v;try{const text=await r.text();if(text.length>1048576)throw Error();v=JSON.parse(text);}catch{throw error('Resposta do serviço inválida.',502);}if(!r.ok)throw error('Serviço indisponível. Tente novamente em instantes.',r.status===429?429:502);return v;}
 async function db(action,data){if(!service())throw error('Pagamento em preparação.',503);return json(SUPA+'/rest/v1/rpc/rotamapa_billing_service',{method:'POST',headers:{apikey:service(),Authorization:'Bearer '+service(),'Content-Type':'application/json'},body:JSON.stringify({p_action:action,p_data:data})});}
 async function mp(path,options={}){if(!env.MERCADOPAGO_ACCESS_TOKEN)throw error('Pagamento em preparação.',503);return json(MP+path,{...options,headers:{Authorization:'Bearer '+env.MERCADOPAGO_ACCESS_TOKEN,'Content-Type':'application/json',...options.headers}});}
 async function rate(req,kind,limit,seconds){const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim(),bucket=kind+':'+hash(ip+service())+':'+Math.floor(now()/(seconds*1000));const r=await db('rate',{bucket,limit,expires:new Date(now()+seconds*2000).toISOString()});if(!r.allowed)throw error('Muitas tentativas. Aguarde alguns minutos.',429);}
 async function sendMail(id){const m=await db('mail_claim',{id});if(!m.send){if(m.pending)throw error('Envio do acesso em andamento.',503);return;}
  try{
   // Supabase handles email ownership verification. No password or grant travels by email.
   await json(SUPA+'/auth/v1/otp?redirect_to='+encodeURIComponent(SITE+'/checkout/acesso.html'),{method:'POST',headers:{apikey:service(),'Content-Type':'application/json'},body:JSON.stringify({email:m.email,create_user:true,data:{full_name:m.name}})});
   await db('mail_finish',{id,ok:true});
  }catch(e){await db('mail_finish',{id,ok:false});throw error('Pagamento salvo; envio do acesso será tentado novamente.',503);}
 }
 async function savePayment(p,o,monthlyProof=false){await db('payment',checkedPayment(p,o,{monthlyProof,live:env.MERCADOPAGO_TEST_MODE!=='true'}));if(p.status==='approved')await sendMail(o.id);}
 async function start(body,req){
  const slug=body?.slug,p=PLANS[slug];if(!p||!ready(slug))throw error('Este plano está em preparação. Nenhuma cobrança foi iniciada.',503);
  const email=String(body.email||'').trim().toLowerCase(),name=String(body.name||'').trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>320||name.length>150||body.terms!==true)throw error('Informe seu e-mail e aceite os termos.');
  await rate(req,'start',8,3600);const merchant=await mp('/users/me');if(!merchant.id)throw error('Conta recebedora inválida.',503);
  const template=paymentLink(links()[slug]);let details;
  if(p.months===1){details=await mp('/preapproval_plan/'+encodeURIComponent(template.id));const a=details.auto_recurring;if(String(details.collector_id)!==String(merchant.id)||details.status!=='active'||a?.frequency!==1||a?.frequency_type!=='months'||a?.currency_id!=='BRL'||Math.round(Number(a?.transaction_amount)*100)!==p.cents||a?.free_trial)throw error('O plano do Mercado Pago diverge das condições anunciadas.',503);}
  else{details=await mp('/checkout/preferences/'+encodeURIComponent(template.id));if(String(details.collector_id)!==String(merchant.id)||details.items?.length!==1||details.items[0].currency_id!=='BRL'||Number(details.items[0].quantity)!==1||Math.round(Number(details.items[0].unit_price)*100)!==p.cents)throw error('O plano anual do Mercado Pago diverge das condições anunciadas.',503);}
  const id=randomUUID(),token=randomBytes(32).toString('hex');await db('create',{id,capHash:hash(token),email,name,slug,...p,merchant:String(merchant.id),planId:p.months===1?template.id:''});
  const back=SITE+'/checkout/retorno.html?pedido='+id;
  let result;
  if(p.months===1)result=await mp('/preapproval',{method:'POST',headers:{'X-Idempotency-Key':id},body:JSON.stringify({preapproval_plan_id:template.id,reason:'RotaMapa · '+p.name,payer_email:email,external_reference:id,back_url:back,status:'pending'})});
  else result=await mp('/checkout/preferences',{method:'POST',headers:{'X-Idempotency-Key':id},body:JSON.stringify({items:[{id:slug,title:'RotaMapa · '+p.name,quantity:1,currency_id:'BRL',unit_price:p.cents/100}],payer:{email,name},external_reference:id,notification_url:SITE+'/api/mercadopago-webhook',back_urls:{success:back,pending:back,failure:back},auto_return:'approved',payment_methods:{installments:12,default_installments:12},metadata:{rotamapa_order:id}})});
  const url=result.init_point;if(!/^https:\/\/(?:www\.)?mercadopago\.com\.br\//.test(url||''))throw error('Checkout oficial indisponível.',502);
  await db('attach',{id,providerId:String(result.id),url});return{id,token,url};
 }
 async function status(body,req){if(!/^[a-f0-9]{64}$/.test(body.token||'')||!ORDER.test(body.id||''))throw error('Pedido não encontrado.',404);await rate(req,'status',90,60);let s=await db('status',{id:body.id,capHash:hash(body.token)});
  if(s.state==='pending'||s.state==='in_process'){
   const o=await db('reconcile_claim',{id:body.id});
   if(o?.provider_id)try{
    if(o.months===12){const result=await mp('/v1/payments/search?external_reference='+encodeURIComponent(o.id)+'&sort=date_created&criteria=desc&limit=20');for(const p of result.results||[])await savePayment(p,o);}
    else{
     const sub=await mp('/preapproval/'+encodeURIComponent(o.provider_id));
     if(sub.external_reference!==o.id||sub.preapproval_plan_id!==o.plan_id||String(sub.collector_id)!==o.merchant)throw error('Assinatura incompatível.',422);
     await db('subscription',{id:o.id,state:sub.status});
     const result=await mp('/authorized_payments/search?preapproval_id='+encodeURIComponent(o.provider_id)+'&limit=20');
     for(const a of result.results||[])if(a.preapproval_id===o.provider_id&&a.payment?.id)await savePayment(await mp('/v1/payments/'+encodeURIComponent(a.payment.id)),o,true);
    }
    s=await db('status',{id:body.id,capHash:hash(body.token)});
   }catch{/* Webhook and email queue remain authoritative; temporary provider errors do not invent a state. */}
  }
  if(s.state==='approved')try{await sendMail(body.id);s=await db('status',{id:body.id,capHash:hash(body.token)});}catch{s.emailSent=false;}
  return s;}
 async function user(req){const a=req.headers.authorization;if(!/^Bearer \S+$/.test(a||''))throw error('Entre na sua conta.',401);const u=await json(SUPA+'/auth/v1/user',{headers:{apikey:PUBLIC,Authorization:a}});if(!u.id||u.is_anonymous||!u.email_confirmed_at)throw error('Confirme o e-mail da sua conta.',401);return u;}
 async function cancel(body,req){const u=await user(req);await rate(req,'cancel',10,3600);const o=await db('get',{id:body.id});if(!o||o.user_id!==u.id||o.months!==1||!o.provider_id)throw error('Assinatura não disponível nesta conta.',403);const p=await mp('/preapproval/'+encodeURIComponent(o.provider_id));if(p.external_reference!==o.id||String(p.collector_id)!==o.merchant||p.preapproval_plan_id!==o.plan_id)throw error('Assinatura incompatível.',422);if(p.status!=='cancelled')await mp('/preapproval/'+encodeURIComponent(o.provider_id),{method:'PUT',body:JSON.stringify({status:'cancelled'})});await db('subscription',{id:o.id,state:'cancelled'});return{ok:true};}
 async function webhook(req){
  if(!configured())throw error('Integração em preparação.',503);
  if(!verifySignature(req,env.MERCADOPAGO_WEBHOOK_SECRET))throw error('Notificação inválida.',401);
  const url=new URL(req.url,SITE),id=url.searchParams.get('data.id'),body=typeof req.body==='string'?JSON.parse(req.body):req.body;
  if(body?.data?.id!==undefined&&String(body.data.id).toLowerCase()!==id.toLowerCase())throw error('Notificação divergente.',400);
  const type=body?.type||url.searchParams.get('type');
  if(type==='subscription_preapproval'){
   const s=await mp('/preapproval/'+encodeURIComponent(id));if(!ORDER.test(s.external_reference||''))return{ignored:true};const o=await db('get',{id:s.external_reference});if(!o)return{ignored:true};if(String(s.collector_id)!==o.merchant||s.preapproval_plan_id!==o.plan_id||s.id!==o.provider_id)throw error('Assinatura incompatível.',422);if(!['pending','authorized','paused','cancelled'].includes(s.status))throw error('Estado inválido.',422);await db('subscription',{id:o.id,state:s.status});
  }else if(type==='subscription_authorized_payment'){
   const a=await mp('/authorized_payments/'+encodeURIComponent(id));if(!a.preapproval_id||!a.payment?.id)throw error('Cobrança ainda em processamento.',503);
   const s=await mp('/preapproval/'+encodeURIComponent(a.preapproval_id));if(!ORDER.test(s.external_reference||''))return{ignored:true};const o=await db('get',{id:s.external_reference});if(!o)return{ignored:true};if(o.months!==1||s.id!==o.provider_id||s.preapproval_plan_id!==o.plan_id||String(s.collector_id)!==o.merchant)throw error('Cobrança incompatível.',422);
   await db('subscription',{id:o.id,state:s.status});await savePayment(await mp('/v1/payments/'+encodeURIComponent(a.payment.id)),o,true);
  }else if(type==='payment'){
   const p=await mp('/v1/payments/'+encodeURIComponent(id));let o=await db('payment_order',{paymentId:String(p.id)});
   if(!o?.id){if(!ORDER.test(p.external_reference||''))return{ignored:true};o=await db('get',{id:p.external_reference});if(!o)return{ignored:true};if(o.months===1)return{waitingForRecurringCharge:true};}
   await savePayment(p,o,o.months===1);
  }else return{ignored:true};
  return{ok:true};
 }
 async function worker(req){if(req.method!=='POST')throw error('Método não permitido.',405);if(!service())throw error('Indisponível.',503);const b=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!/^[a-f0-9]{64}$/.test(b?.ticket||''))throw error('Pedido inválido.',401);const ids=await db('worker_claim',{ticketHash:hash(b.ticket)});let failed=0;for(const id of ids)try{await sendMail(id);}catch{failed++;}return{processed:ids.length,failed};}
 function handler(webhookOnly=false){return async(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');const fail=e=>res.status(e.status||503).json({error:e.status?e.message:'Não foi possível concluir. Tente novamente em instantes.'});
  try{
   if(webhookOnly==='worker')return res.status(200).json(await worker(req));
   if(webhookOnly){if(req.method!=='POST')throw error('Método não permitido.',405);return res.status(200).json(await webhook(req));}
   if(req.headers.origin&&!['https://rotamapa.dougapps.com.br','https://traxio-preview.vercel.app'].includes(req.headers.origin))throw error('Origem não permitida.',403);
   if(req.method==='GET')return res.status(200).json({plans:Object.fromEntries(Object.entries(PLANS).map(([k,v])=>[k,{...v,available:ready(k)}]))});
   if(req.method!=='POST')throw error('Método não permitido.',405);
   const body=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!body||JSON.stringify(body).length>4096)throw error('Pedido inválido.');
   if(body.action==='start')return res.status(200).json(await start(body,req));
   if(body.action==='status')return res.status(200).json(await status(body,req));
   if(body.action==='resend'){await rate(req,'resend',3,3600);const s=await status(body,req);if(s.state!=='approved')throw error('O pagamento ainda não foi aprovado.',409);await db('mail_resend',{id:body.id});await sendMail(body.id);return res.status(200).json({ok:true});}
   if(body.action==='cancel')return res.status(200).json(await cancel(body,req));
   throw error('Ação inválida.');
  }catch(e){return fail(e);}
 };}
 return{handler,start,status,webhook,sendMail,configured};
}
