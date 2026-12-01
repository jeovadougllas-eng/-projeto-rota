# Domínio e caminhos do RotaMapa

Organização solicitada pelo titular em 01/12/2026:

- Aplicativo: https://rotamapa.dougapps.com.br/
- Vitrine: https://rotamapa.dougapps.com.br/vitrine/
- Checkout: https://rotamapa.dougapps.com.br/checkout/?plano=executivo-mensal
- Login: https://rotamapa.dougapps.com.br/login
- Cadastro: https://rotamapa.dougapps.com.br/cadastro
- Recuperação: https://rotamapa.dougapps.com.br/recuperar-senha

A Vercel hospeda o app e cópias dos arquivos estáticos aprovados da vitrine/checkout. O projeto privado no Sites permanece preservado como fonte da vitrine; não é usado um proxy que contorne a sua autenticação. Atualizações no Sites precisam ser incorporadas à cópia antes de publicar no domínio.

## DNS — confirmado em 01/12/2026

Domínio associado e propriedade verificada na Vercel. Titular criou o registro na Cloudflare; Vercel confirmou DNS sem conflito. HTTPS emitido com renovação automática e seis caminhos verificados com HTTP 200. Não há conector Cloudflare disponível nesta sessão.

Registro confirmado, preservando os demais:

- Tipo: CNAME
- Nome: rotamapa
- Destino recomendado pela Vercel para este projeto: 7495d2f22beeefd7.vercel-dns-017.com
- Proxy: desativado / Somente DNS
- TTL: automático

Não trocar nameservers, MX ou os registros do Carteira em Dia. Após propagação, verificar DNS e HTTPS pela Vercel; associação verificada não significa DNS configurado nem certificado pronto.

## Autenticação — configuração externa a conferir

No projeto Supabase existente, Authentication → URL Configuration → Redirect URLs, adicionar os retornos exatos do novo endereço, sem remover os atuais:

- https://rotamapa.dougapps.com.br/
- https://rotamapa.dougapps.com.br/login
- https://rotamapa.dougapps.com.br/cadastro
- https://rotamapa.dougapps.com.br/recuperar-senha

Não mudar usuários, sessões ou o Site URL enquanto a transição não for validada. O conector disponível não oferece atualização dessa configuração; nenhuma alteração de auth foi executada. Senha/e-mail, Google, confirmação e recuperação devem ser conferidos antes de recomendar o novo endereço a todos. Não fazer login real como teste automático: ele pode sincronizar dados reais.

Se a chave de mapas do navegador tiver restrição de referenciador HTTP, incluir https://rotamapa.dougapps.com.br/* na chave existente, mantendo o domínio anterior. Não expor chave de servidor ou afrouxar restrições globais.

## Preservação e transição

Sem redirecionamento forçado do domínio antigo. Origem de navegador determina armazenamento, cache e sessão; entrar no novo endereço não transfere alterações locais automaticamente. Sincronizar pelo endereço antigo e conferir pendências/backup antes de trocar a PWA instalada. Não apagar dados, não desinstalar o app antigo enquanto houver pendências. Aviso na tela de acesso do domínio novo reforça essa orientação.

Checkout permanece sem links oficiais de pagamento; apontar um domínio não habilita cobrança ou ativação de plano.

## Retorno

Endereço anterior https://traxio-preview.vercel.app/ preservado. Voltar ao endereço anterior não exige apagar carteiras nem alterar dados do banco. Domain/DNS e rollout de código podem ser revertidos separadamente, sem remover registros alheios.
