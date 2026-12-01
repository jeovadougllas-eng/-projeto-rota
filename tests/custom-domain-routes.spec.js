import{readFileSync}from'node:fs';
import{test,expect}from'playwright/test';import{prepare}from'./fixtures/browser.js';
test('login, registration and recovery routes open the correct real form without changing saved clients',async({page})=>{await prepare(page,{authenticated:false,records:[]});if(process.env.TRAXELO_PWA_BASE)await page.route(process.env.TRAXELO_PWA_BASE+'/**',r=>r.request().method()==='GET'&&!new URL(r.request().url()).pathname.startsWith('/api/')?r.continue():r.abort());for(const [path,form]of [['/login','#authForm'],['/cadastro','#authRegisterForm'],['/recuperar-senha','#authForgotForm']]){await page.goto(path);await expect(page.locator(form)).toBeVisible();await expect(page.locator('#authScreen')).toBeVisible();expect(await page.locator('#authScreen img').first().evaluate(i=>i.complete&&i.naturalWidth>0)).toBe(true);expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('projeto_rota_mapa_v1')||'[]'))).toEqual([]);}});
test('storefront and root checkout assets load under the future shared origin paths',async({page})=>{await page.goto('/vitrine/');await expect(page.locator('h1')).toContainText('Rotas inteligentes');await page.locator('[data-cycle=annual]').click();await expect(page.locator('[data-checkout-plan=executivo]')).toHaveAttribute('href','/checkout/?plano=executivo-anual');await page.locator('[data-checkout-plan=executivo]').click();await expect(page).toHaveURL(/\/checkout\/\?plano=executivo-anual/);await expect(page.locator('#checkout-value')).toContainText('299,88');await expect(page.locator('a.checkout-button').first()).toHaveAttribute('href','https://loja.infinitepay.io/dougllasref/upp8621-rotamapa-executivo---anual-parcelado');await expect(page.locator('#payment-note')).toContainText('24,99');expect(await page.locator('.brand-cut img').evaluate(i=>i.complete&&i.naturalWidth>0)).toBe(true);await page.getByRole('link',{name:'Voltar aos planos'}).click();await expect(page).toHaveURL(/\/vitrine\/#acesso/);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);});
test('Essencial goes directly to registration in both billing cycles and from its legacy checkout',async({page})=>{
 await prepare(page,{authenticated:false,records:[]});
 if(process.env.TRAXELO_PWA_BASE)await page.route(process.env.TRAXELO_PWA_BASE+'/**',r=>r.request().method()==='GET'&&!new URL(r.request().url()).pathname.startsWith('/api/')?r.continue():r.abort());
 await page.goto('/vitrine/');
 const free=page.locator('[data-checkout-plan=essencial]');
 await expect(free).toHaveAttribute('href','/cadastro');
 for(const cycle of ['annual','monthly']){await page.locator('[data-cycle='+cycle+']').click();await expect(free).toHaveAttribute('href','/cadastro');}
 await free.click();await expect(page).toHaveURL(/\/cadastro$/);await expect(page.locator('#authRegisterForm')).toBeVisible();
 await page.goto('/checkout/?plano=essencial');await expect(page.locator('#payment-provider')).toBeHidden();await expect(page.locator('a.checkout-button').first()).toBeHidden();
 await page.getByRole('link',{name:'Criar minha conta grátis'}).click();await expect(page).toHaveURL(/\/cadastro$/);await expect(page.locator('#authRegisterForm')).toBeVisible();
});
test('paid plans keep their exact InfinitePay destination when configured',async({page})=>{
 await page.route('**/checkout/planos.js',async route=>{await route.fulfill({contentType:'application/javascript',body:readFileSync(new URL('../checkout/planos.js',import.meta.url),'utf8')+"\nfor(const key of ['executivo-mensal','executivo-anual','elite-mensal','elite-anual'])window.checkoutPlans[key].paymentUrl='https://checkout.infinitepay.io/rm-test/'+key;"});});
 for(const slug of ['executivo-mensal','executivo-anual','elite-mensal','elite-anual']){await page.goto('/checkout/?plano='+slug);const pay=page.locator('a.checkout-button').first();await expect(pay).toBeVisible();await expect(pay).toHaveAttribute('href','https://checkout.infinitepay.io/rm-test/'+slug);await expect(page.locator('#checkout-free')).toBeHidden();}
});

test('all supplied official payment links match the exact plan and amount',async({page})=>{
 const cases=[['executivo-mensal','ovz4825-rotamapa-executivo---mensal','29,90'],['executivo-anual','upp8621-rotamapa-executivo---anual-parcelado','299,88'],['elite-mensal','nrd4966-rotamapa-elite---mensal','59,90'],['elite-anual','rpg0820-rotamapa-elite---anual-parcelado','599,88']];
 for(const [slug,path,price]of cases){await page.goto('/checkout/?plano='+slug);await expect(page.locator('a.checkout-button').first()).toHaveAttribute('href','https://loja.infinitepay.io/dougllasref/'+path);await expect(page.locator('#checkout-value')).toContainText(price);await expect(page.locator('#checkout-free')).toBeHidden();await expect(page.locator('#checkout-status')).toContainText('não confirma pagamento');}
 await page.goto('/checkout/?plano=invalid');await expect(page.locator('a.checkout-button').first()).toBeHidden();
});
