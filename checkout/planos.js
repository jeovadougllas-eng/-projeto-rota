/* Valores públicos do RM. Configure somente links oficiais do plano indicado. */
window.checkoutPlans = {
  essencial: {name:'Essencial',cents:0,period:'gratuito',paymentUrl:'',features:['1 carteira de clientes','Até 3 rotas salvas','Cadastro, localização e planejamento','Visitas e vendas manuais']},
  'executivo-mensal': {name:'Executivo mensal',cents:2990,period:'/ mês',paymentUrl:'',features:['Até 3 carteiras e 20 rotas salvas','Pedidos por PDF e faturamento','Agendamentos e lembretes','Rankings e relatórios em Excel']},
  'executivo-anual': {name:'Executivo anual parcelado',cents:29988,installments:12,installmentCents:2499,period:'/ ano',paymentUrl:'',features:['Recursos do Executivo','12 meses de acesso','Até 3 carteiras e 20 rotas salvas','Condições e acesso confirmados na sua conta']},
  'elite-mensal': {name:'Elite mensal',cents:5990,period:'/ mês',paymentUrl:'',features:['Recursos do Executivo','Carteiras e rotas sem limite, sujeitos ao uso justo','Rotas por potencial de compra','Metas e análises avançadas']},
  'elite-anual': {name:'Elite anual parcelado',cents:59988,installments:12,installmentCents:4999,period:'/ ano',paymentUrl:'',features:['Recursos do Elite','12 meses de acesso','Carteiras e rotas sem limite, sujeitos ao uso justo','Condições e acesso confirmados na sua conta']}
};
