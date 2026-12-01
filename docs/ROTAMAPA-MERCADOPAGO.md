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
