(async function(){'use strict';const status=document.getElementById('access-status'),form=document.getElementById('access-form');try{
 const hash=new URLSearchParams(location.hash.slice(1)),params=new URLSearchParams(location.search);history.replaceState(null,'',location.pathname);
 const client=supabase.createClient('https://ggsptbcgpdakxsdjrldd.supabase.co','sb_publishable_n0MBYWwtja-mxyrzGJ-yVA_otDB8Kwn',{auth:{storageKey:'traxio-auth-v3',flowType:'pkce',detectSessionInUrl:false}});
 if(hash.get('error'))throw Error('O link expirou ou já foi utilizado. Entre na sua conta ou solicite novo acesso pela página do pagamento.');
 if(hash.get('access_token')&&hash.get('refresh_token')){const r=await client.auth.setSession({access_token:hash.get('access_token'),refresh_token:hash.get('refresh_token')});if(r.error)throw r.error;}
 else if(params.get('token_hash')){const r=await client.auth.verifyOtp({token_hash:params.get('token_hash'),type:'email'});if(r.error)throw r.error;}
 const {data,error}=await client.auth.getUser();if(error||!data.user?.email_confirmed_at)throw Error('Abra o link enviado ao e-mail da compra para confirmar seu acesso.');
 const {data:billing,error:be}=await client.rpc('rotamapa_billing_access');if(be)throw Error('Não foi possível conferir sua compra. Tente novamente em instantes.');
 const paid=Array.isArray(billing)&&billing.some(o=>o.active);status.textContent='Conta: '+data.user.email+'. '+(paid?'Pagamento confirmado. Conclua seus dados para começar.':'E-mail confirmado. Complete seus dados; seu plano pago aparecerá após a aprovação do pagamento.');form.hidden=false;form.elements.full_name.value=data.user.user_metadata?.full_name||'';
 form.onsubmit=async e=>{e.preventDefault();const v=new FormData(form),b=form.querySelector('button');if(v.get('password')!==v.get('confirm')){status.textContent='As senhas não coincidem.';return;}b.disabled=true;try{
 const current=await client.auth.getUser();if(current.error||current.data.user?.id!==data.user.id)throw Error('A conta mudou. Abra novamente seu link de acesso.');
 const r=await client.auth.updateUser({password:String(v.get('password')),data:{full_name:String(v.get('full_name'))}});if(r.error)throw r.error;
 const p=await client.from('traxio_profiles').upsert({user_id:data.user.id,full_name:String(v.get('full_name')),address:String(v.get('address')),phone:String(v.get('phone'))});if(p.error)throw p.error;location.assign('/');
 }catch(e){status.textContent=e.message||'Não foi possível concluir o cadastro.';b.disabled=false;}};
}catch(e){status.textContent=e.message||'Não foi possível validar o acesso.';}})();
