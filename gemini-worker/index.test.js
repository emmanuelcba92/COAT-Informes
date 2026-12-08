import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './index.js';

const origin = 'https://informescoat.web.app';
const url = 'https://fixture.invalid/api/gemini/extract';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
const ok = { limit: async () => ({ success: true }) };
const env = { ALLOWED_ORIGINS: origin, GEMINI_API_KEY: 'mock-secret', FIREBASE_WEB_API_KEY: 'mock-web-key', FIREBASE_PROJECT_ID: 'mock', AUTH_LIMIT: ok, EXTRACT_LIMIT: ok, CLINICAL_AI_ENABLED: 'true' };
function req(body = {kind:'text',data:'FICTICIO'}, headers = {}, method = 'POST') {
  return new Request(url, { method, headers: {Origin:origin, Authorization:'Bearer aaaabbbbccccddddeeee.ffff', 'Content-Type':'application/json', ...headers}, ...(method === 'POST' ? {body:JSON.stringify(body)} : {}) });
}
function mock(settings = {}) {
  const calls = [];
  return { calls, fetcher: async (u, opts) => {
    u = new URL(u); calls.push(u.hostname);
    if (u.hostname === 'identitytoolkit.googleapis.com') return settings.authCode ? new Response('',{ status:settings.authCode }) : Response.json({ users:[{localId:'staff1',email:settings.email || 'staff@coat.com.ar'}] });
    if (u.hostname === 'firestore.googleapis.com') {
      assert.equal(u.pathname, '/v1/projects/mock/databases/(default)/documents/users/staff1');
      return new Response('',{ status:settings.profileCode || 200 });
    }
    assert.equal(u.hostname,'generativelanguage.googleapis.com');
    assert.equal(opts.headers['x-goog-api-key'],'mock-secret');
    assert.equal(u.search,'');
    const parts = JSON.parse(opts.body).contents[0].parts;
    if (settings.kind === 'image') assert.deepEqual(parts[1].inlineData,{data:PNG,mimeType:'image/png'});
    else assert.match(parts[0].text,/FICTICIO/);
    if (settings.aiCode) return Response.json({message:'mock-secret'},{status:settings.aiCode});
    const row = {nombre:'FICTICIO', dni:'99.999.999', obraSocial:'PRUEBA', affiliateNumber:'DEMO', extra:'no devolver'};
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'no devolver'},{text:JSON.stringify([row,{nombre:'CODIGO',dni:'123'}])}]}}]});
  }};
}
for (const kind of ['image','text']) test('extrae '+kind+' con respuesta mínima y sin cache',async () => {
  const m=mock({kind});const res=await handle(req({kind,data:kind==='image'?PNG:'FICTICIO'}),env,m.fetcher);
  assert.equal(res.status,200); assert.equal(res.headers.get('cache-control'),'no-store');
  assert.deepEqual((await res.json()).patients,[{dni:'99999999',nombre:'FICTICIO',obraSocial:'PRUEBA',affiliateNumber:'DEMO',telefono:null,email:null,nroAfiliado:'DEMO'}]);
  assert.equal(m.calls.length,3);
});
for (const [label, request, overrides, fixture, status, n] of [
  ['origen externo',req(undefined,{Origin:'https://externo.invalid'}),{}, {},403,0],
  ['sin token',req(undefined,{Authorization:''}),{}, {},401,0],
  ['IA desactivada',req(),{CLINICAL_AI_ENABLED:'false'}, {},503,0],
  ['token inválido',req(),{}, {authCode:400},401,1],
  ['dominio ajeno',req(),{}, {email:'intruso@example.invalid'},403,1],
  ['sin perfil',req(),{}, {profileCode:404},403,2],
  ['límite por usuario',req(),{EXTRACT_LIMIT:{limit:async()=>({success:false})}}, {},429,2],
  ['entrada demasiado grande',req(undefined,{'Content-Length':'99999999'}),{}, {},413,2],
  ['imagen inválida',req({kind:'image',data:'aaaa'.repeat(8)}),{}, {},400,2],
  ['sin cuota Gemini',req(),{}, {aiCode:429},429,3],
]) test(label,async () => {
  const m=mock(fixture);const res=await handle(request,{...env,...overrides},m.fetcher);
  assert.equal(res.status,status); assert.equal(m.calls.length,n);assert.doesNotMatch(await res.text(),/mock-secret/);
});
test('preflight permite Firebase pero no otros orígenes',async () => {
  const m=mock();const res=await handle(req(undefined,{},'OPTIONS'),env,m.fetcher);
  assert.equal(res.status,204);assert.equal(res.headers.get('Access-Control-Allow-Origin'),origin);assert.equal(m.calls.length,0);
});
