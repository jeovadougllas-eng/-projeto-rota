/* Select installation metadata before the browser sees any manifest. No storage or redirects. */
(function(){'use strict';
 const campaigns=Object.freeze([
  Object.freeze({month:'2026-12',id:'natal-2026',label:'Natal · dezembro de 2026',art:'assets/campaigns/natal-ems-dezembro-2026.png',icon:'natal-2026'}),
  Object.freeze({month:'2027-01',id:'verao-2027',label:'Verão · janeiro de 2027',art:'assets/campaigns/verao-ems-janeiro-2027.png',icon:'verao-2027'}),
  Object.freeze({month:'2027-02',id:'carnaval-2027',label:'Carnaval · fevereiro de 2027',art:'assets/campaigns/carnaval-ems-fevereiro-2027.png',icon:'carnaval-2027'})
 ]);
 function current(date=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(date),month=parts.find(p=>p.type==='year')?.value+'-'+parts.find(p=>p.type==='month')?.value;return campaigns.find(c=>c.month===month)||null;}
 window.RotaMapaSeasonalCalendar=Object.freeze({current});
 if(!document.head?.appendChild)return;
 const c=window.TraxioNative||window.Capacitor?.isNativePlatform?.()||location.protocol==='capacitor:'?null:current();
 for(const[rel,fallback,size]of[['manifest','/iphone.webmanifest',null],['apple-touch-icon','/assets/rotamapa/icon-180.png?v=1.3.1',180],['icon','/assets/rotamapa/icon-32.png?v=1.3.1',32]]){
  const link=document.createElement('link');link.rel=rel;link.dataset.rmDefaultHref=fallback;link.href=c?'/assets/campaigns/'+c.icon+(rel==='manifest'?'.webmanifest':'-icon-'+size+'.png'):fallback;if(size){link.sizes=size+'x'+size;link.type='image/png';}document.head.appendChild(link);
 }
})();
