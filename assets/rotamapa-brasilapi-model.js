/* Public BrasilAPI response validation shared by browser and server. */
(function(root){'use strict';
const SOURCE='BrasilAPI · consulta pública',ROOT='https://brasilapi.com.br/api/cnpj/v1/';
function validCnpj(v){if(!/^\d{14}$/.test(v)||/^(\d)\1{13}$/.test(v))return false;for(let size=12;size<=13;size++){let n=0,w=size-7;for(let i=0;i<size;i++){n+=Number(v[i])*w;if(--w<2)w=9;}if(Number(v[size])!==(n%11<2?0:11-n%11))return false;}return true;}
const text=v=>typeof v==='string'?v.trim().slice(0,500):typeof v==='number'&&Number.isFinite(v)?String(v):'';
function parseBrasilApi(value,cnpj){
 if(!validCnpj(cnpj)||!value||typeof value!=='object'||Array.isArray(value)||typeof value.cnpj!=='string'||value.cnpj.replace(/\D/g,'')!==cnpj)throw Error('CNPJ divergente na resposta pública.');
 const name=text(value.razao_social);if(!name)throw Error('Razão social pública não identificada.');
 const phone=text(value.ddd_telefone_1),email=text(value.email),zip=text(value.cep).replace(/\D/g,'');
 const kind=text(value.descricao_tipo_de_logradouro),road=text(value.logradouro),street=kind&&road&&!road.toUpperCase().startsWith(kind.toUpperCase()+' ')?kind+' '+road:road;
 const data={cnpj,name,fantasyName:text(value.nome_fantasia),street,houseNumber:text(value.numero),complement:text(value.complemento),neighborhood:text(value.bairro),city:text(value.municipio),state:/^[A-Z]{2}$/.test(text(value.uf).toUpperCase())?text(value.uf).toUpperCase():'',cep:/^\d{8}$/.test(zip)?zip:'',phone:/^[+\d\s()-]{8,25}$/.test(phone)?phone:'',email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:''};
 const fields=[['Razão social',name],['Nome fantasia',data.fantasyName],['Logradouro',street],['Número',data.houseNumber],['Complemento',data.complement],['Bairro',data.neighborhood],['Município',data.city],['UF',data.state],['CEP',data.cep],['Telefone',data.phone],['E-mail',data.email],['Situação cadastral',text(value.descricao_situacao_cadastral)],['Data de abertura',text(value.data_inicio_atividade)],['CNAE principal',text(value.cnae_fiscal_descricao)],['Porte',text(value.porte)]].filter(([,v])=>v);
 return{...data,companyData:{cnpj,source:SOURCE,url:ROOT+cnpj,checkedAt:new Date().toISOString(),fields}};
}

root.RotaMapaBrasilApi={parse:parseBrasilApi};
})(globalThis);
