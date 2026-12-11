/* Public dated seasonal artwork only. No account data or personal theme is written. */
(function(){'use strict';
 if(window.TraxioNative||window.Capacitor?.isNativePlatform?.())return;
 const campaigns=Object.freeze([
  Object.freeze({month:'2026-12',id:'natal-2026',label:'Natal · dezembro de 2026',art:'assets/campaigns/natal-ems-dezembro-2026.png',icon:'natal-2026'}),
  Object.freeze({month:'2027-01',id:'verao-2027',label:'Verão · janeiro de 2027',art:'assets/campaigns/verao-ems-janeiro-2027.png',icon:'verao-2027'}),
  Object.freeze({month:'2027-02',id:'carnaval-2027',label:'Carnaval · fevereiro de 2027',art:'assets/campaigns/carnaval-ems-fevereiro-2027.png',icon:'carnaval-2027'})
 ]);
 const links=[...document.querySelectorAll('link[rel="manifest"],link[rel="icon"],link[rel="apple-touch-icon"]')].map(node=>({node,href:node.getAttribute('href')}));
 function identity(c){for(const {node,href}of links){const rel=node.getAttribute('rel'),path=!c?.icon?href:rel==='manifest'?'/assets/campaigns/'+c.icon+'.webmanifest':'/assets/campaigns/'+c.icon+'-icon-'+(rel==='apple-touch-icon'?180:32)+'.png';if(node.getAttribute('href')!==path)node.setAttribute('href',path);}const guide=document.querySelector('#updateIdentityDialog img');if(guide)guide.src=c?.icon?'/assets/campaigns/'+c.icon+'-icon-180.png':'/assets/rotamapa/icon-180.png';}
 function current(date=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(date),month=parts.find(p=>p.type==='year')?.value+'-'+parts.find(p=>p.type==='month')?.value;return campaigns.find(c=>c.month===month)||null;}
 function active(date=new Date()){return !!current(date);}
 function apply(dark=document.body.classList.contains('traxio-dark')){
  const b=document.body,c=current();identity(c);const notice=document.getElementById('rmSeasonalNotice');if(notice){notice.hidden=!c;if(c)notice.textContent='Tema '+c.label+' ativo. Suas escolhas pessoais permanecem salvas e voltam ao terminar o calendário sazonal.';}if(!c){delete b.dataset.rmSeasonal;return false;}const {id,art}=c;
  const backdrop=document.getElementById('rmThemeBackdrop');if(!backdrop)return false;
  b.dataset.rmSeasonal=id;b.dataset.rmTheme=id;b.dataset.rmThemeImages='keep';b.classList.toggle('traxio-dark',dark);
  const values={base:dark?'#06152e':'#eef2f8',panel:dark?'rgba(5,27,60,.96)':'rgba(249,251,255,.98)',solid:dark?'#0b254a':'#f5f8fd',field:dark?'#0d2b50':'#ffffff',ink:dark?'#f7f9ff':'#112c50',muted:dark?'#c9d8ed':'#425675',line:dark?'#718bab':'#7187a4',accent:'#1a5794','on-accent':'#ffffff',chrome:dark?'#071a35':'#f8faff','chrome-ink':dark?'#f7f9ff':'#112c50'};
  for(const [k,v]of Object.entries(values))b.style.setProperty('--rm-theme-'+k,v);
  const image='url("'+new URL(art,document.baseURI).href+'")',wash=dark?'rgba(5,18,44,.14)':'rgba(250,252,255,.58)';
  backdrop.style.setProperty('--rm-bg','linear-gradient('+wash+','+wash+'),'+image);backdrop.style.setProperty('--rm-position','50% 40%');backdrop.style.setProperty('--rm-shade','0');backdrop.style.setProperty('--rm-blur','0px');backdrop.style.setProperty('--rm-gray','0');backdrop.dataset.planet='false';backdrop.dataset.scene=id;
  b.style.setProperty('--rm-seasonal-art',image);b.style.setProperty('--rm-theme-bg',image);
  return true;
 }
 let previous=current()?.id||null;function refresh(){const now=current()?.id||null;if(now||previous!==now)window.RotaMapaThemes?.reapply?.();previous=now;}
 window.RotaMapaSeasonal=Object.freeze({active,apply,current,get id(){return current()?.id||null;}});
 window.addEventListener('rotamapa:account-preferences',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});window.addEventListener('focus',refresh);setInterval(()=>{if(previous!==(current()?.id||null))refresh();},60000);
 apply();
})();
