// Local disposable Postgres only. Synthetic overlapping deliveries of one charge.
import{execFile,execFileSync}from'node:child_process';import{promisify}from'node:util';
const run=promisify(execFile),container=process.argv[2];if(!/^rotamapa-billing-test-\d+$/.test(container||''))throw Error('Local test container required');
const env={...process.env};for(const k of ['DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH'])delete env[k];
const args=['--host=unix:///var/run/docker.sock','exec',container,'psql','-U','postgres','-v','ON_ERROR_STOP=1','-c'];
const q=`SET ROLE service_role;SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);SELECT public.rotamapa_billing_service('payment',jsonb_build_object('id','10000000-0000-4000-8000-000000000001','paymentId','concurrent','merchant','123','currency','BRL','cents',2990,'status','approved','paidAt',date_trunc('day',now()),'updatedAt',now()));`;
await Promise.all(Array.from({length:8},()=>run('docker',[...args,q],{env})));
execFileSync('docker',[...args,`SELECT test.ensure((SELECT count(*)=1 FROM rotamapa_private.billing_payments WHERE id='concurrent'),'Concurrent retries create only one charge');SELECT test.ensure((SELECT until_at=paid_at+interval '1 month' FROM rotamapa_private.billing_payments WHERE id='concurrent'),'Concurrent retries do not stack access periods');`],{env,stdio:'pipe'});
console.log('Eight concurrent webhook retries: one charge and one paid period.');
