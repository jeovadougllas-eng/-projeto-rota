/* Public December artwork only. No account data or personal theme is written. */
(function(){'use strict';
 if(window.TraxioNative||window.Capacitor?.isNativePlatform?.())return;
 const id='natal-2026',art='assets/campaigns/natal-ems-dezembro-2026.png';
 function active(date=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(date);return parts.find(p=>p.type==='year')?.value==='2026'&&parts.find(p=>p.type==='month')?.value==='12';}
 function apply(dark=document.body.classList.contains('traxio-dark')){
  const b=document.body;if(!active()){delete b.dataset.rmSeasonal;return false;}
  const backdrop=document.getElementById('rmThemeBackdrop');if(!backdrop)return false;
  b.dataset.rmSeasonal=id;b.dataset.rmTheme=id;b.dataset.rmThemeImages='keep';b.classList.toggle('traxio-dark',dark);
  const values={base:dark?'#06152e':'#eef2f8',panel:dark?'rgba(5,27,60,.96)':'rgba(249,251,255,.98)',solid:dark?'#0b254a':'#f5f8fd',field:dark?'#0d2b50':'#ffffff',ink:dark?'#f7f9ff':'#112c50',muted:dark?'#c9d8ed':'#425675',line:dark?'#718bab':'#7187a4',accent:'#1a5794','on-accent':'#ffffff',chrome:dark?'#071a35':'#f8faff','chrome-ink':dark?'#f7f9ff':'#112c50'};
  for(const [k,v]of Object.entries(values))b.style.setProperty('--rm-theme-'+k,v);
  const image='url("'+new URL(art,document.baseURI).href+'")',wash=dark?'rgba(5,18,44,.14)':'rgba(250,252,255,.58)';
  backdrop.style.setProperty('--rm-bg','linear-gradient('+wash+','+wash+'),'+image);backdrop.style.setProperty('--rm-position','50% 40%');backdrop.style.setProperty('--rm-shade','0');backdrop.style.setProperty('--rm-blur','0px');backdrop.style.setProperty('--rm-gray','0');backdrop.dataset.planet='false';backdrop.dataset.scene=id;
  b.style.setProperty('--rm-seasonal-art',image);b.style.setProperty('--rm-theme-bg',image);
  return true;
 }
 let previous=active();function refresh(){const now=active();if(now||previous!==now)window.RotaMapaThemes?.reapply?.();previous=now;}
 window.RotaMapaSeasonal=Object.freeze({active,apply,id});
 window.addEventListener('rotamapa:account-preferences',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});window.addEventListener('focus',refresh);setInterval(()=>{if(previous!==active())refresh();},60000);
 apply();
})();
