(function(root){'use strict';
 const resolvePlan=slug=>Object.hasOwn(root.checkoutPlans,slug)?root.checkoutPlans[slug]:null;
 function validPaymentUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['mercadopago.com.br','www.mercadopago.com.br'].includes(u.hostname)?u.href:null;}catch{return null;}}
 root.RotaMapaCheckout=Object.freeze({resolvePlan,validPaymentUrl});if(typeof document==='undefined')return;
 const slug=new URLSearchParams(location.search).get('plano'),plan=resolvePlan(slug),form=document.getElementById('checkout-form'),free=document.getElementById('checkout-free'),status=document.getElementById('checkout-status');
 if(!plan){document.getElementById('checkout-plan').textContent='Escolha seu plano';status.textContent='Volte aos planos e escolha uma opção do RotaMapa.';return;}
 document.getElementById('checkout-plan').textContent=plan.name;document.getElementById('checkout-value').textContent=(plan.cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});document.getElementById('checkout-period').textContent=plan.period;
 for(const v of plan.features){const li=document.createElement('li');li.textContent=v;document.getElementById('checkout-features').append(li);}
 if(plan.cents===0){document.getElementById('payment-heading').textContent='Comece com o Essencial';document.getElementById('payment-provider').hidden=true;document.getElementById('payment-description').textContent='Crie sua conta gratuitamente, sem pagamento.';document.getElementById('payment-note').textContent='Nenhum pagamento é necessário.';free.hidden=false;status.textContent='Continue para o cadastro.';return;}
 document.getElementById('payment-heading').textContent='Pagamento pelo';document.getElementById('payment-description').textContent='Pague no ambiente seguro do Mercado Pago. Após a aprovação, enviaremos o link de acesso ao e-mail informado abaixo.';
 document.getElementById('payment-note').textContent=plan.installments?'Compra anual com 12 meses de acesso, em até 12 parcelas. Confira juros e condições finais no Mercado Pago.':'Assinatura com cobrança automática mensal. Você pode cancelar as próximas cobranças na sua conta.';
 status.textContent='Conferindo disponibilidade do plano...';
 fetch('/api/billing',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(c=>{const p=c.plans?.[slug];if(!p?.available||p.cents!==plan.cents)throw Error();form.hidden=false;status.textContent='Confira o e-mail antes de continuar.';}).catch(()=>{status.textContent='Este plano está em preparação. O pagamento ainda não está disponível.';});
 form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('button'),d=new FormData(form);b.disabled=true;status.textContent='Preparando seu pagamento...';try{
  // Ensure the return capability can be retained before creating a checkout.
  localStorage.setItem('rotamapa.checkout.storage-test','1');localStorage.removeItem('rotamapa.checkout.storage-test');
  const r=await fetch('/api/billing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'start',slug,name:d.get('name'),email:d.get('email'),terms:d.get('terms')==='on'})}),v=await r.json();if(!r.ok)throw Error(v.error||'Não foi possível iniciar.');const url=validPaymentUrl(v.url);if(!url||!v.id||!v.token)throw Error('Checkout indisponível.');localStorage.setItem('rotamapa.checkout.order:'+v.id,v.token);location.assign(url);
 }catch(e){status.textContent=e.message||'Não foi possível iniciar o pagamento.';b.disabled=false;}};
})(globalThis);
