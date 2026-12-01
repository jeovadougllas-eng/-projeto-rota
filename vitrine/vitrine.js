(() => {
  const desktop = document.getElementById('scene-desktop');
  const phone = document.getElementById('scene-phone');
  const caption = document.getElementById('scene-caption');
  const chapters = [...document.querySelectorAll('.chapter')];
  const motion = matchMedia('(min-width:920px) and (prefers-reduced-motion:no-preference)');
  let observer;
  function setupMotion() {
    observer?.disconnect();
    document.documentElement.classList.toggle('motion-ready', motion.matches && 'IntersectionObserver' in window);
    if (!document.documentElement.classList.contains('motion-ready')) return;
    observer = new IntersectionObserver(entries => {
      const current = entries.find(entry => entry.isIntersecting)?.target;
      if (!current) return;
      desktop.src = 'media/' + current.dataset.scene + '.png';
      phone.src = 'media/' + current.dataset.phone + '.png';
      caption.textContent = current.dataset.caption;
      phone.animate?.([{opacity:.4,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],{duration:260,easing:'ease-out'});
    }, {rootMargin:'-32% 0px -38% 0px'});
    chapters.forEach(chapter => observer.observe(chapter));
  }
  motion.addEventListener('change', setupMotion);
  const reduceMotion = matchMedia('(prefers-reduced-motion:reduce)');
  setupMotion();

  if ('IntersectionObserver' in window) {
    const entranceStyles = [
      ['.hero', 'zoom', 'rise'],
      ['.bridge', 'slide-in', 'unfold'],
      ['.section-title', 'unfold', 'rise'],
      ['.chapter:nth-child(1)', 'slide-in', 'rise'],
      ['.chapter:nth-child(2)', 'zoom', 'slide-in'],
      ['.chapter:nth-child(3)', 'unfold', 'slide-out'],
      ['.sequence', 'rise', 'unfold'],
      ['.demo', 'slide-out', 'rise'],
      ['.pricing', 'zoom', 'slide-in'],
      ['.faq', 'unfold', 'rise'],
      ['.closing', 'slide-in', 'zoom'],
    ];

    const entranceObserver = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        entranceObserver.unobserve(target);
        if (!reduceMotion.matches) target.classList.add('text-entered');
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -5% 0px' });

    const headingSelector = 'h1, h2, h3, .hero-tagline';
    for (const [selector, titleStyle, copyStyle] of entranceStyles) {
      for (const section of document.querySelectorAll(selector)) {
        const elements = section.querySelectorAll(
          headingSelector + ', p:not(.price), figcaption, summary, .actions'
        );
        elements.forEach(target => {
          if (target.closest('.sticky-view')) return;
          target.dataset.entrance = target.matches(headingSelector) ? titleStyle : copyStyle;
          entranceObserver.observe(target);
        });
      }
    }

    const priceCountDuration = 1850;
    const priceFormat = new Intl.NumberFormat('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
    const priceObserver = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (!isIntersecting) continue;
        priceObserver.unobserve(target);
        if (reduceMotion.matches) continue;
        const price = Number(target.dataset.price);
        let start;
        const visible = target.cloneNode();
        visible.removeAttribute('data-price');
        visible.setAttribute('aria-hidden', 'true');
        visible.style.minInlineSize = target.getBoundingClientRect().width + 'px';
        visible.textContent = priceFormat.format(0);
        target.classList.add('price-reader');
        target.after(visible);
        function tick(now) {
          start ??= now;
          const progress = Math.min((now - start) / priceCountDuration, 1);
          const cents = reduceMotion.matches ? price : Math.round(price * (1 - (1 - progress) ** 1.5));
          visible.textContent = priceFormat.format(cents / 100);
          if (progress < 1 && !reduceMotion.matches) requestAnimationFrame(tick);
          else {
            target.classList.remove('price-reader');
            visible.remove();
          }
        }
        requestAnimationFrame(tick);
      }
    }, { threshold: .55 });
    document.querySelectorAll('[data-price]').forEach(item => priceObserver.observe(item));
  }


 const scenes={rotas:{name:'Mapa e planejamento do RotaMapa',text:'Veja seus clientes no mapa e prepare a sequência de visitas.'},clientes:{name:'Cadastro de clientes no RotaMapa',text:'Organize a carteira, consulte dados e selecione os clientes que quer exportar.'},comercial:{name:'Central Comercial do RotaMapa',text:'Acesse campanhas, materiais, catálogos e projeções.'},painel:{name:'Painel inicial do RotaMapa',text:'Encontre os próximos passos para sua rotina comercial.'}};
 const image=document.querySelector('#demo-image img'),link=document.getElementById('demo-link'),description=document.getElementById('demo-description');
 document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));const key=button.dataset.view;image.src='media/'+key+'.png';image.alt=scenes[key].name;description.textContent=scenes[key].text;link.href='demo/#'+key;link.textContent='Explorar o tour de '+({rotas:'rotas',clientes:'clientes',comercial:'comercial',painel:'painel'})[key];}));
 document.querySelectorAll('[data-cycle]').forEach(button=>button.addEventListener('click',()=>{const annual=button.dataset.cycle==='annual';document.querySelectorAll('[data-cycle]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));document.querySelectorAll('.price-card').forEach(card=>{const value=card.querySelector('[data-monthly]'),cents=Number(value.dataset[annual?'annual':'monthly']);value.classList.remove('price-reader');card.querySelectorAll('.price strong[aria-hidden=true]').forEach(el=>el.remove());value.dataset.price=String(cents);value.textContent=(cents/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});card.querySelector('.price-unit').textContent=annual?'/ ano':'/ mês';const checkout=card.querySelector('[data-checkout-plan]');if(checkout){const key=checkout.dataset.checkoutPlan;checkout.href=key==='essencial'?'/cadastro':'/checkout/?plano='+key+(annual?'-anual':'-mensal');}card.querySelector('.plan-term').textContent=cents===0?'Gratuito':annual?'Até 12x de R$ '+(cents/1200).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' · 12 meses de acesso':'Plano mensal';});}));
})();
