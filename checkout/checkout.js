(() => {
  'use strict';
  const resolvePlan=slug=>Object.hasOwn(window.checkoutPlans,slug)?window.checkoutPlans[slug]:null;
  function validPaymentUrl(value){try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&(url.hostname==='infinitepay.io'||url.hostname.endsWith('.infinitepay.io'))?url.href:null;}catch{return null;}}
  window.RotaMapaCheckout=Object.freeze({resolvePlan,validPaymentUrl});
  if(typeof document==='undefined')return;
  const slug=new URLSearchParams(location.search).get('plano'),plan=resolvePlan(slug);
  const payment=document.querySelector('.checkout-button'),free=document.getElementById('checkout-free'),status=document.getElementById('checkout-status');
  payment.hidden=true;payment.removeAttribute('href');free.hidden=true;
  if(!plan){document.getElementById('checkout-plan').textContent='Plano não encontrado';status.textContent='Volte aos planos e escolha uma opção válida do RotaMapa para continuar.';return;}
  document.getElementById('checkout-plan').textContent=plan.name;
  document.getElementById('checkout-value').textContent=(plan.cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  document.getElementById('checkout-period').textContent=plan.period;
  const features=document.getElementById('checkout-features');
  for(const value of plan.features){const li=document.createElement('li');li.textContent=value;features.append(li);}
  if(plan.cents===0){document.getElementById('payment-heading').textContent='Comece com o Essencial';document.getElementById('payment-provider').hidden=true;document.getElementById('payment-description').textContent='O plano Essencial é gratuito. Crie sua conta no RotaMapa para começar, sem pagamento pela InfinitePay.';document.getElementById('payment-note').textContent='Nenhum pagamento é necessário para esta opção.';free.hidden=false;status.textContent='Plano gratuito: continue para o cadastro.';return;}
  const paymentUrl=validPaymentUrl(plan.paymentUrl);
  if(!paymentUrl){document.getElementById('payment-heading').textContent='Pagamento em preparação';status.textContent='O pagamento deste plano ainda não está disponível. Falta configurar o link oficial da InfinitePay. Nenhuma cobrança será realizada nesta prévia.';return;}
  document.getElementById('payment-heading').textContent='Pagamento pela';
  if(plan.installments)document.getElementById('payment-note').textContent='Até '+plan.installments+'x de '+(plan.installmentCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})+'. Total de '+(plan.cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})+' por 12 meses de acesso. Confira as condições finais na InfinitePay. O pagamento não ativa o plano automaticamente.';
  document.getElementById('payment-description').textContent='Ao continuar, você será direcionado ao ambiente oficial da InfinitePay para conferir o valor e as formas de pagamento. Verifique se o plano e o período correspondem à sua escolha.';
  payment.href=paymentUrl;payment.hidden=false;status.textContent='O pagamento será concluído no site da InfinitePay. Um clique não confirma pagamento nem ativa o plano.';
})();
