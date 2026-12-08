# Google Maps — Web/PWA

Implementação usa duas variáveis de produção no Vercel, sem valores em código ou documentação:

- `GOOGLE_MAPS_BROWSER_API_KEY`: SDK Maps JavaScript, restrita no Google Cloud ao site `https://traxio-preview.vercel.app/*` e somente Maps JavaScript API. Embora cadastrada como Secret no Vercel, esta chave precisa chegar ao navegador para carregar o mapa; a restrição de referenciador é indispensável.
- `GOOGLE_MAPS_SERVER_API_KEY`: somente Places API (New) e Geocoding API; usada exclusivamente pela função `/api/google-location`. Não usar restrição de sites nesta chave de servidor. Restringir por IP apenas se houver saída fixa contratada/configurada.

O projeto Google `rotamapa-maps` e seu faturamento são independentes da conta GitHub/OAuth do aplicativo. Nenhum cliente, sessão, carteira ou histórico foi migrado de provedor.

## Comportamento

A importação e a busca automática consultam primeiro nome fantasia/razão social com endereço, município e UF. Se necessário, consultam o endereço no Geocoding. Uma correspondência compatível e sem ambiguidade é salva automaticamente; diferentes unidades ou endereços imprecisos ficam para revisão. Nenhum serviço garante precisão em todos os estabelecimentos. Pins confirmados manualmente não são substituídos.

No mapa, **Localizar clientes no Google** inicia o fluxo existente de busca em lote, com progresso, pausa e retomada. O seletor de serviço também permite Google. Os serviços gratuitos permanecem disponíveis pelo seletor e em ambientes sem as variáveis.

Quando há resultados Google, o mapa usa Google Maps, incluindo atribuição nativa e opção satélite; não apresenta esses resultados sobre OpenStreetMap/MapLibre. GPS, ajuste manual e desenho das rotas usam uma camada de compatibilidade. A roteirização pelas ruas existente continua com OSRM; este trabalho não habilita a API Routes nem navegação viária Google embutida.

## Uso e cache

Durante a validação, o servidor exige conta Signature, Insider já autorizado ou operador existente. Não concede novas permissões e não ativa convidados.

Cada carregamento autorizado do SDK e cada chamada externa de Places/Geocoding exige reserva transacional no Supabase: 400 reservas por usuário/dia, 2.000 por projeto/dia e 3.000 por projeto/mês, calendário America/Fortaleza. São limites de chamadas deste backend, não limites monetários nem garantias sobre todo o faturamento Google: a chave pública do SDK e usos externos ao aplicativo não passam pelo contador. Alertas de orçamento R$100 configurados no Cloud não bloqueiam cobranças. Não foram estimados preços ou franquias como se fossem garantidos.

**Regra vigente desde 08/12/2026 (1.20.1):** a confirmação do ponto cadastral não vence. Localização manualmente confirmada ou automaticamente validada por endereço recebe `locationPersistenceVersion:1` e permanece enquanto o cliente/carteira estiver ativo, salvo alteração ou limpeza explícita do usuário. A proveniência permanece em `locationProvider`; não se copia nome/endereço do resultado sobre o cadastro próprio. A antiga regra de expirar também os pontos aceitos foi substituída após incidente: 48 pontos válidos do titular foram indevidamente tratados como vencidos.

Somente sugestões brutas ainda não confirmadas e evidências de resposta temporária mantêm o prazo de cache. Limpeza local/servidor preserva o ponto cadastral aceito. CSV/JSON e snapshots pessoais mantêm coordenadas confirmadas. Rotas resolvem os clientes pelos IDs existentes; a expiração de uma sugestão não devolve um cliente confirmado para pendente. O servidor também protege contra uma cópia antiga que tente sincronizar latitude/longitude nulas sem `locationClearedAt` posterior à confirmação. Limpeza deliberada, alteração real do ponto, exclusão e estado inativo permanecem respeitados.

A documentação atual dos termos foi consultada em 08/12/2026, incluindo a seção 6.3.2 de uso direto por usuário da Geocoding API. Esta mudança não autoriza um cache compartilhado de resultados Google nem a redistribuição de conteúdo de Places; dados e pontos cadastrais permanecem isolados por conta e carteira, com proveniência preservada. O cache de sugestões/evidência de API continua separado da confirmação cadastral. Quotas, atribuição, chave, critérios de compatibilidade e mapas não foram alterados nesta correção.


## Preparação e publicação

1. Validar `supabase/migrations/20261110204232_google_location_limits.sql` no banco local isolado.
2. Aplicar a migração revisada e `docs/sql/enable-google-cache-cron.sql` ao Supabase autorizado, sem dados sintéticos. Conferir o job `rotamapa-google-cache-expiry` ativo e suas execuções.
3. Publicar o commit revisado no projeto Vercel existente, target production, após checks Web/PWA. As duas variáveis já estão restritas a Production; prévias sem variáveis usam a alternativa gratuita.
4. Verificar `/api/google-location` (GET informa apenas configuração; POST sem sessão deve dar401), recursos públicos e PWA. Não efetuar login real como teste automatizado.
5. Titular valida uma busca real pelo próprio navegador, verificando pins e consumo no Google Cloud. Não declarar precisão para os157 clientes antes dessa validação.

Rollback imediato antes de consultas Google: deployment Web/PWA1.9.2 `dpl_DtGGg8HSGZntQ795k4YRhFJ4raiU`. Depois de existir cache Google nos aparelhos, preferir uma publicação1.10.0 com a integração desativada, preservando o tratamento de expiração local; a1.9.2 não conhece esses metadados. Não remover o job de expiração enquanto existir cache Google; a migração é aditiva e não altera memberships. Android e OTA permanecem suspensos.

Referências: [políticas Places](https://developers.google.com/maps/documentation/places/web-service/policies), [termos específicos](https://cloud.google.com/maps-platform/terms/maps-service-terms), [restrições de chaves](https://developers.google.com/maps/api-security-best-practices), [Supabase Cron](https://supabase.com/docs/guides/cron).
