# Assinaturas recorrentes — Mercado Pago

Decisão do titular em 01/12/2026: substituir a integração automática planejada com InfinitePay por assinaturas Mercado Pago, na conta recebedora indicada pelo titular. Não implementar a automação InfinitePay. Nenhuma cobrança de teste real autorizada. No momento desta decisão, não há código de automação de pagamento nem nova migração; os quatro links InfinitePay já publicados precisam ser substituídos quando os novos links forem recebidos.

## Informações necessárias do titular

- Links/IDs dos planos do Mercado Pago, preço, moeda e frequência efetivamente configurados.
- Definição comercial dos anuais: cobrança anual única versus cobrança mensal com duração de doze meses. Parcelamento de compra anual não equivale a recorrência mensal; não converter anúncios ou contratos silenciosamente.
- Credencial privada de produção da aplicação na mesma conta Mercado Pago que recebe as assinaturas. Nome reservado no servidor Vercel: MERCADOPAGO_ACCESS_TOKEN, Secret/Sensitive, Production. Não compartilhar em chat ou arquivos.
- Credencial de backend do Supabase, solicitada anteriormente como SUPABASE_SERVICE_ROLE_KEY, Secret/Sensitive, Production, para persistir somente pagamentos verificados. Conferir apenas presença/metadados.
- Segredo de Webhooks MERCADOPAGO_WEBHOOK_SECRET, após configurar os eventos e o endpoint real publicado. Não orientar cadastro de um endpoint ainda inexistente.
- Credenciais/contas de teste separadas para testes do provedor sem cobranças reais. Public Key somente se a solução escolhida exigir SDK de frontend; não solicitar antecipadamente sem necessidade.

## Fluxo a implementar após definição dos planos

1. Entrar/criar conta RM, sem alterar a autenticação existente; vincular tentativa de contratação à identificação do usuário no servidor.
2. Conferir plano e preço na API do Mercado Pago com credenciais da conta recebedora, sem confiar em valor do navegador. Criar intenção/assinatura identificada por external_reference ligada ao usuário. Link genérico divulgado sozinho não assegura vínculo seguro com a conta RM; não vincular automaticamente pelo e-mail informado no checkout.
3. Direcionar ao checkout hospedado do Mercado Pago, sem coletar cartão no RM.
4. Receber notificações de pagamento e assinatura, validar origem conforme documentação do produto e consultar os objetos oficiais pela API. Autorizar assinatura não equivale a pagamento aprovado. Validar conta recebedora, moeda, valor, plano, referência e transação.
5. Persistir eventos e períodos pagos idempotentes, com unicidade de cobrança e processamento concorrente seguro. Não estender acesso duas vezes em reenvios. Preservar Signature, Insider, QA e concessões existentes.
6. Liberar o plano pelo período efetivamente pago; tratar renovação, atraso, pausa, cancelamento, reembolso e contestação segundo política comercial definida. Cancelamento de futuras cobranças não deve apagar históricos ou automaticamente desconsiderar período já pago.
7. Mostrar estado real, próxima cobrança e vigência na assinatura do RM. Retorno pelo navegador não confirma pagamento sozinho. Usuários não podem consultar/alterar pedidos de outras contas.

## Validação necessária

- Unidades: verificação de notificações, duplicatas, concorrência, pagamento pendente/recusado/aprovado, moeda/valor/recebedor divergentes, referência adulterada e troca de conta.
- Banco local: RLS/EXECUTE, serviço versus usuário, unicidade, período e preservação de acessos especiais.
- Navegador: login/cadastro→checkout, cancelamento/retorno, conferência de status e isolamento entre contas; desktop e celular.
- Provedor: contas/credenciais de teste, sem criar assinaturas reais nem cobrar automaticamente o titular.
- Publicação: projeto Vercel existente e Supabase existente; migração aditiva, rollback registrado e confirmação do domínio. Chaves permanecem no servidor.

## Fontes oficiais consultadas

- https://www.mercadopago.com.br/developers/pt/docs/subscriptions/integration-configuration/subscription-associated-plan
- https://www.mercadopago.com.br/developers/pt/reference/online-payments/subscriptions/create-preapproval/post
- https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/credentials
- https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/notifications/webhooks

Integração pendente de links, condições e credenciais. Não declarar automação concluída, cobrança ativa nem migração dos links existente.

## Implementação de preparação — 08/12/2026

Fluxo implementado no RM, ainda bloqueado para cobrança sem configuração e homologação do provedor. O comprador informa nome/e-mail de acesso e aceita os termos no checkout; servidor confere plano, preço, frequência e recebedor na API e cria uma contratação exclusiva com external_reference UUID. A URL estática de um plano não é usada diretamente para cobrar: mensal gera preapproval pendente associado ao plano; anual usa a preferência como referência e gera outra preferência com a identificação desta compra. Valores do navegador não determinam cobrança. O e-mail é o destinatário escolhido no RM; a compra só se vincula a uma conta após o Supabase confirmar a propriedade desse e-mail. E-mail retornado pelo pagador do MP e user_metadata não concedem direitos.

Endpoint publicado nesta entrega: `/api/mercadopago-webhook`. Requer assinatura HMAC-SHA256 oficial (id/request-id/ts), busca novamente objetos na API e confere recebedor, BRL, total, referência, vínculo de assinatura e ambiente. Autorizar preapproval não concede acesso; somente uma cobrança aprovada validada. Eventos com referências de outras plataformas são ignorados. Pagamento mensal genérico sem prova de cobrança recorrente aguarda subscription_authorized_payment. Duplicatas são idempotentes; reembolso/chargeback não podem ser desfeitos por aprovação antiga. Qualquer reembolso parcial também suspende o período daquela cobrança, política conservadora desta preparação; outros períodos pagos e concessões manuais são preservados.

Pagamentos e períodos ficam em tabelas privadas. A função de plano efetivo soma somente direitos verificados e mantém precedência de QA, Signature, Insider e concessões existentes. Período mensal = um mês civil a partir da aprovação; anual = doze meses civis a partir da aprovação. Não estender duas vezes por retry. Cancelamento pelo RM interrompe próximas cobranças na API e preserva o período pago. Renovação pendente/recusada não apaga período anterior ainda vigente; expiração/reversão remove somente o direito daquela cobrança. Não excluir clientes ou históricos ao expirar.

Regra de pré-lançamento: contas anteriores ao marco guardado na migração mantêm o beta vigente; cadastros novos passam a Essencial sem pagamento. Não desligar a flag global beta nem gravar concessões em usuários reais. Chaves pessoais, IDs, carteiras e grants existentes permanecem. Esse marco deve ser preservado em hotfixes, sem recriar a tabela.

Envio do acesso: usa o serviço de e-mail Auth do Supabase (OTP/Magic Link, com criação de conta ainda não confirmada quando necessário). O link direciona a `/checkout/acesso.html`, grava a sessão na chave de autenticação existente, remove tokens da URL, confirma o pagamento pela RPC e permite definir senha/dados de perfil antes de entrar. Conta existente pode entrar normalmente e receber o plano após confirmação do e-mail. A página de retorno `/checkout/retorno.html` acompanha o estado usando uma capacidade privada guardada no navegador; parâmetros de retorno do MP não confirmam aprovação. Sem a capacidade, orientar entrar pelo e-mail; não expor pedido de terceiros. Botão de reenviar tem limite de uso.

E-mail tem outbox privada, lease, backoff de até seis horas e tentativas no servidor mesmo com navegador fechado. Cron `rotamapa-billing-mail-v1` roda a cada minuto só quando há envio elegível; endpoint `/api/billing-worker` aceita apenas ticket aleatório de uso único/curta validade, validado por RPC exclusiva do serviço. Nenhuma chave de serviço fica no cron, na URL ou no browser. Com fila vazia, o cron desliga; nova aprovação o acorda. Crash durante envio pode causar repetição do e-mail (sem duplicar acesso). Se o provedor de e-mail estiver indisponível, o pagamento permanece registrado e a entrega é repetida. Ainda é necessário validar remetente, SMTP, limites e entrega real.

### Configuração ainda dependente da conta recebedora

1. Criar aplicação **RotaMapa**, separada de Carteira em Dia, na conta recebedora correta. Checkout Pro atende anual; API de Assinaturas atende mensal. Não reutilizar silenciosamente credenciais/links da outra plataforma.
2. Manter `SUPABASE_SERVICE_ROLE_KEY` já cadastrada na Vercel. Não expor nem copiar em chat.
3. Na Vercel Production/Sensitive: `MERCADOPAGO_ACCESS_TOKEN` de produção e `MERCADOPAGO_WEBHOOK_SECRET` obtido na configuração de Webhooks da aplicação. Credenciais de teste separadas em ambiente de teste; código bloqueia TEST-/MERCADOPAGO_TEST_MODE em Production.
4. Configurar notificações de pagamentos, assinaturas e cobranças de assinaturas para `https://rotamapa.dougapps.com.br/api/mercadopago-webhook`. Tipos esperados: `payment`, `subscription_preapproval`, `subscription_authorized_payment`. Não usar o endpoint billing-worker como webhook.
5. Fornecer links completos oficiais dos quatro planos. Mensais: preapproval_plan_id (cobrança automática mensal, sem trial nesta implementação). Anuais: Checkout Pro de compra única com 12 meses de acesso, parcelável até 12 vezes. Uma assinatura anual recorrente não equivale a essa compra. Links curtos ou de outra modalidade precisam ser conferidos/conversão para a referência completa, sem redirecionamento cego. Configuração do servidor `MERCADOPAGO_PLANS_JSON` mapeia os slugs executivo-mensal/executivo-anual/elite-mensal/elite-anual aos links; não é segredo, mas é validada na API antes de qualquer checkout.
6. Preços existentes preservados: Executivo mensal R$29,90, anual R$299,88; Elite mensal R$59,90, anual R$599,88. Valores R$69,90/R$690 citados antes eram hipotéticos e não foram aplicados. Qualquer mudança deve atualizar apresentação e catálogo do servidor em conjunto. Parcelamento sem juros depende da conta/configuração comercial MP; o código não promete que o provedor absorverá juros. Limite de 12 parcelas não garante aprovação das 12 para todo comprador/meio de pagamento.
7. No Supabase Auth, conferir SMTP próprio apto a usuários externos, remetente e quota. Mailer padrão do Supabase não deve ser tratado como serviço transacional de lançamento. Autorizar redirect exato `https://rotamapa.dougapps.com.br/checkout/acesso.html`, preservando URLs existentes de login/recuperação e domínio antigo. Não foi possível conferir essa configuração privada pelo conector disponível; nenhuma entrega real foi testada.
8. Homologar com contas/credenciais/cartões de teste do MP e e-mail controlado: aprovação, pendência, recusa, renovação, cancelamento, reembolso, callback duplicado, cadastro e login. Não fazer cobrança real para validar. Após configuração Production, fazer redeploy do mesmo código para carregar as variáveis. Não declarar venda automática pronta antes dessa conferência.

### Operação e rollback

`GET /api/billing` informa disponibilidade efetiva de cada plano sem revelar credenciais. Sem links/credenciais corretos, frontend e servidor bloqueiam início. Nenhum link InfinitePay continua disponível no checkout atualizado. Migração aditiva não ativa cobranças nem escreve em dados comerciais existentes. Banco local usa dados sintéticos e HTTP/Cron simulados. Os testes de modelo/navegador NÃO equivalem à homologação do MP ou entrega SMTP real.

Rollback preferencial: bloquear links/retirar configuração de contratação e publicar hotfix; manter ledger e cron para entregar acessos já pagos. Voltar somente o deployment para versão anterior mantém os períodos e o cálculo de direitos no banco, mas remove os endpoints novos de webhook/e-mail/contratação, comprometendo renovações e entregas. Portanto não restaurar 1.19.20 depois de vendas sem preservar esses endpoints. Não reverter a função de direitos do banco depois de vendas sem preservar períodos adquiridos. Antes de primeira venda, rollback para dpl_HvGjqxvMwc1zA4WUNgzjLjoFSZSq é possível mantendo novas tabelas; não apagar ledger, usuários ou grants.

Fontes adicionais: tipos públicos do SDK oficial https://github.com/mercadopago/sdk-nodejs/tree/master/src/clients/preApproval e https://github.com/mercadopago/sdk-nodejs/tree/master/src/clients/payment; Auth https://supabase.com/docs/guides/auth/auth-email-passwordless e SMTP https://supabase.com/docs/guides/auth/auth-smtp. Algumas páginas MP de documentação retornaram HTTP403 neste ambiente; não supor homologação real das respostas de API sem credenciais de teste.
