/* Google provider activation is account-scoped; keys never enter storage or logs. */
document.addEventListener('DOMContentLoaded',()=>{
 'use strict';const G=RotaMapaGoogleModel,originalLocate=TraxioGeo.locate;let config=null,pending=null,scopeKey='',allowed=false,sdkPromise=null,started=null,fatal=null,mapFailure=null,rejectSdk=null;const freeSDK=window.maplibregl;
 // Google's authorization callback has no reason argument. Retain only a known SDK code,
 // never its raw console message, URL, key, client data or browser storage.
 const googleReasons=Object.freeze({
  BillingNotEnabledMapError:'O faturamento do projeto Google não está habilitado.',
  ClientBillingNotEnabledMapError:'O faturamento do projeto Google não está habilitado.',
  RefererNotAllowedMapError:'O Google recusou o endereço deste site na chave usada pelo mapa.',
  ApiNotActivatedMapError:'A Maps JavaScript API não está ativada no projeto da chave usada.',
  ApiTargetBlockedMapError:'As restrições de API desta chave bloqueiam a Maps JavaScript API.',
  InvalidKeyMapError:'O Google considera inválida a chave de navegador usada neste mapa.',
  ExpiredKeyMapError:'O Google considera expirada a chave de navegador usada neste mapa.',
  MissingKeyMapError:'A requisição do mapa chegou ao Google sem a chave de navegador.',
  OverQuotaMapError:'O Google informou que a cota do projeto foi excedida.',
  ProjectDeniedMapError:'O Google negou acesso ao projeto desta chave.',
  DeletedApiProjectMapError:'O projeto Google associado à chave foi excluído.',
  ApiProjectMapError:'O Google não conseguiu validar o projeto associado à chave.',
  RefererDeniedMapError:'O Google bloqueou o acesso deste site.',
  TOSViolationMapError:'O Google bloqueou o projeto por uma restrição dos termos do serviço.'
 });
 let googleDiagnostic=null;
 const diagnostic=document.createElement('p');diagnostic.id='googleMapDiagnostic';diagnostic.hidden=true;diagnostic.setAttribute('role','status');$('mapStatus')?.after(diagnostic);
 const originalConsoleError=console.error;
 console.error=function(...args){
  for(const value of args){if(typeof value!=='string')continue;const code=/Google Maps JavaScript API error:\s*([A-Za-z]+MapError)\b/.exec(value)?.[1];if(!Object.hasOwn(googleReasons,code||''))continue;googleDiagnostic=Object.freeze({code,message:googleReasons[code]});diagnostic.textContent='Diagnóstico Google: '+code+' — '+googleReasons[code];diagnostic.hidden=false;}
  return originalConsoleError.apply(this,args);
 };
 window.RotaMapaGoogleDiagnostic=Object.freeze({current:()=>googleDiagnostic});
 const scope=()=>{const owner=localStorage.getItem('traxio_sync_owner_v29'),portfolio=RotaMapaPortfolioScope.loadedId;if(!owner||document.body.classList.contains('auth-locked'))throw Error('Entre na sua conta.');return{owner,portfolio,key:owner+':'+portfolio};};
 async function request(body,signal){const c=scope(),session=await authClient.auth.getSession();if(scope().key!==c.key||session.data?.session?.user?.id!==c.owner)throw Error('A conta mudou.');const r=await fetch('/api/google-location',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.data.session.access_token,'x-rotamapa-portfolio':c.portfolio},body:JSON.stringify(body),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(40000)]):AbortSignal.timeout(40000)});if(scope().key!==c.key)throw Error('A carteira mudou.');const result=await r.json();if(!r.ok){const error=Error(result.error||'Consulta Google indisponível.');error.status=r.status;error.code=result.code;error.resetAt=result.resetAt;throw error;}return result;}
 // Map rendering failure must not discard business points, the selected itinerary or GPS state.
 function fallback(error,expectedScope=null){
  if(document.body.classList.contains('auth-locked'))return null;
  const current=scope();if(expectedScope&&current.key!==expectedScope)return map;
  allowed=false;mapFailure={key:current.key,error};
  if(map&&!map.__google)return map;
  if(!freeSDK?.Map){$('mapStatus').textContent='Google indisponível e mapa alternativo não carregado. Confira a conexão e atualize o aplicativo.';return null;}
  const previous=map,center=previous?.native?.getCenter?.();
  const camera=center?{center:[center.lng(),center.lat()],zoom:previous.getZoom()}:null;
  markers.forEach(m=>m.remove());markers=[];draftMarker?.remove();draftMarker=null;
  previous?.remove?.();map=null;window.maplibregl=freeSDK;mapErro=false;
  $('map').replaceChildren();
  const caption=$('map').nextElementSibling;if(caption?.tagName==='P')caption.textContent='© OpenStreetMap contributors · OpenFreeMap. O marcador laranja é arrastável; confirme o ajuste para salvar.';
  $('mapStatus').textContent='Google indisponível. Carregando o mapa alternativo…';
  baseInit();if(!map)return null;
  const replacement=map;
  const status=()=>{if(map===replacement&&!mapErro)$('mapStatus').textContent='Google indisponível · Mapa alternativo OpenStreetMap ativo. Pontos confirmados preservados.';};
  replacement.on('idle',status);
  replacement.once('load',()=>{
   if(map!==replacement)return;
   if(camera)replacement.jumpTo(camera);else if(!routeGeo)window.RotaMapaMapOverview?.fit();
   if(routeGeo)displayRoadGeometry(routeGeo,{fit:false});
   renderMarkers();updateMapSelection();if(adjustingPin)showDraftMarker();
   window.dispatchEvent(new Event('rotamapa:map-replaced'));status();
  });
  renderMarkers();updateMapSelection();return replacement;
 }
 window.gm_authFailure=()=>{
  fatal=Error('O Google recusou a autorização do mapa. Confira os sites permitidos na chave de navegador, Maps JavaScript API e faturamento.');
  allowed=false;pending=null;rejectSdk?.(fatal);
  queueMicrotask(()=>fallback(fatal));
 };
 async function ready(){
  const c=scope();if(scopeKey!==c.key){scopeKey=c.key;pending=null;allowed=false;mapFailure=null;}
  if(fatal)throw fatal;if(mapFailure?.key===c.key)throw mapFailure.error;if(pending)return pending;
  pending=(async()=>{
   if(config===null)try{const r=await fetch('/api/google-location',{signal:AbortSignal.timeout(8000)});config=r.ok&&(await r.json()).configured===true;}catch{config=false;}
   if(!config)return false;
   let data;try{data=await request({action:'map'});}catch(e){if(e.status===403)return false;throw e;}
   if(scope().key!==c.key)return false;
   if(!sdkPromise)sdkPromise=new Promise((resolve,reject)=>{
    rejectSdk=reject;if(window.google?.maps)return resolve();
    const cb='__rotamapaGoogleReady';window[cb]=()=>{delete window[cb];resolve();};
    const script=document.createElement('script'),url=new URL('https://maps.googleapis.com/maps/api/js');
    for(const[k,v]of Object.entries({key:data.browserKey,callback:cb,loading:'async',v:'quarterly',language:'pt-BR',region:'BR'}))url.searchParams.set(k,v);
    script.src=url;script.onerror=()=>reject(Error('Não foi possível carregar o mapa Google.'));document.head.append(script);
    setTimeout(()=>{if(!window.google?.maps)reject(Error('O mapa Google não respondeu.'));},20000);
   });
   await sdkPromise;if(fatal)throw fatal;if(scope().key!==c.key)return false;
   if(map&&!map.__google){window.traxioResetNavigation?.();markers.forEach(m=>m.remove());markers=[];draftMarker?.remove();draftMarker=null;map.remove?.();map=null;lastRoute=null;routeGeo=null;}
   window.maplibregl=RotaMapaGoogleAdapter();allowed=true;return true;
  })();try{return await pending;}catch(e){pending=null;throw e;}
 }
 const baseInit=initMap;
 initMap=function(){
  if(started)return started;let expectedScope;try{expectedScope=scope().key;}catch{ return Promise.resolve(null);}
  if(mapFailure?.key===expectedScope&&map&&!map.__google)return Promise.resolve(map);
  started=ready().then(()=>{
   baseInit();if(map?.__google&&!map.__rmGoogleCaption){map.__rmGoogleCaption=true;map.on('idle',()=>{$('mapStatus').textContent='Mapa Google · Consulte a atribuição no mapa.';});const caption=$('map').nextElementSibling;if(caption?.tagName==='P')caption.textContent='Google Maps · O marcador laranja é arrastável. Toque no mapa para reposicionar o ponto e confirme o ajuste.';}return map;
  }).catch(error=>fallback(error,expectedScope)).finally(()=>started=null);started.catch(()=>{});return started;
 };
 TraxioGeo.locate=async function(client,options={}){if(!await ready())return originalLocate(client,options);await initMap();if(!map?.__google)throw Error('Abra o mapa Google antes da busca.');const query={...TraxioGeo.parse(client),name:client.name||'',fantasy:RotaMapaClientIdentity.fantasy(client)};if(query.city.length<2||Math.max(query.street.length,query.name.length,query.fantasy.length)<3){const error=Error('Cadastro sem município ou sem nome/endereço suficiente. Corrija os dados deste cliente para pesquisar.');error.code='invalid_query';throw error;}const result=await request({action:'locate',query},options.signal);return result;};
 const select=$('locationSearchProvider');select.add(new Option('Google Maps · nome fantasia e endereço','google'),0);
 const feedback=document.createElement('p');feedback.id='googleLocationFeedback';feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');feedback.hidden=true;
 const progress=$('clientLocationSearchProgress');new MutationObserver(()=>{if(!feedback.hidden&&progress.textContent)feedback.textContent=progress.textContent;}).observe(progress,{childList:true,characterData:true,subtree:true});
 const button=document.createElement('button');button.type='button';button.className='secondary';button.id='googleLocateClients';button.textContent='Localizar clientes no Google';
 button.onclick=async()=>{let current;feedback.hidden=false;feedback.textContent='Conferindo clientes pendentes…';try{
  current=scope().key;
  if(TraxeloLocations.searching){feedback.textContent=progress.textContent||'Uma busca já está em andamento.';return;}
  if(!clients.some(c=>!TraxioPlanner.location(c).ready)){feedback.textContent='Nenhum cliente com localização pendente. As localizações já confirmadas ou prontas para rota foram preservadas.';return;}
  button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='Localizando…';feedback.textContent='Preparando a busca no Google…';
  if(!await ready())throw Error('Google Maps indisponível nesta conta ou ambiente.');await initMap();if(scope().key!==current)return;
  select.value='google';$('locationSearchScope').value='pending';$('fieldMapOptions').open=true;$('clientLocationSearch').open=true;
  await TraxeloLocations.startSearch();if(scope().key===current)feedback.textContent=progress.textContent;
 }catch(error){feedback.textContent=error.message;}finally{button.disabled=false;button.removeAttribute('aria-busy');button.textContent='Localizar clientes no Google';}};
 $('fitBtn').after(button);button.closest('.field-map-toolbar').after(feedback);
 const clearFeedback=()=>{feedback.hidden=true;feedback.textContent='';};window.addEventListener('rotamapa:commerce-scope-changed',clearFeedback);new MutationObserver(()=>{if(document.body.classList.contains('auth-locked'))clearFeedback();}).observe(document.body,{attributes:true,attributeFilter:['class']});

 // Use only Google's built-in Pegman experience, documented as unbilled separately.
 // Never construct StreetViewPanorama or request Street View Static imagery.
 const pinPanel=$('pinConfirmPanel'),streetHint=document.createElement('p');streetHint.id='pinStreetViewHint';streetHint.textContent='Para ver a rua, arraste o bonequinho do Google até o ponto desejado. Depende da cobertura do Street View. Volte ao mapa para ajustar e confirmar o pin.';streetHint.hidden=true;pinPanel?.append(streetHint);
 function pinStreetView(){const enabled=!!map?.__google&&!!pinPanel&&!pinPanel.hidden;streetHint.hidden=!enabled;map?.native?.setOptions?.({streetViewControl:enabled});if(!enabled&&map?.__google)map.native?.getStreetView?.().setVisible(false);}
 window.addEventListener('rotamapa:map-replaced',pinStreetView);
 if(pinPanel)new MutationObserver(pinStreetView).observe(pinPanel,{attributes:true,attributeFilter:['hidden']});
 function sweep(){let changed=false;for(const key of Object.keys(localStorage)){const raw=localStorage.getItem(key);if(!raw?.includes('googleExpiresAt'))continue;try{const data=JSON.parse(raw),clean=G.clean(data),next=JSON.stringify(clean);if(next!==JSON.stringify(data)){localStorage.setItem(key,next);changed=true;}}catch{}}if(changed&&typeof clients!=='undefined'){clients=G.clean(clients);for(const [id,candidate] of geoCandidates)geoCandidates.set(id,G.clean(candidate));restoreGeoCandidates();render();if(lastRoute&&JSON.stringify(G.clean(lastRoute))!==JSON.stringify(lastRoute)){lastRoute=null;clearRouteVisual();window.traxioResetNavigation?.();}}}
 sweep();setInterval(sweep,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)sweep();});window.addEventListener('rotamapa:commerce-scope-changed',()=>{scopeKey='';pending=null;allowed=false;sweep();});
 window.RotaMapaGoogle={ready,searchPin:async(query,signal)=>{if(!await ready())throw Error('Google Maps indisponível nesta conta ou ambiente.');await initMap();if(!map?.__google)throw Error('O mapa Google precisa estar disponível para exibir os resultados.');return request({action:'search_pin',query},signal);},locateFree:originalLocate,locateGoogle:async(c,o)=>{if(!await ready())throw Error('Google Maps indisponível nesta conta ou ambiente.');return TraxioGeo.locate(c,o);},ensureMap:()=>initMap(),get active(){return allowed;},strip:G.clean,cleanExport:value=>G.clean(value,{exporting:true})};
});
