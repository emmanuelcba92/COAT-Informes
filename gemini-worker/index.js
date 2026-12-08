import { imagePrompt, textPrompt } from './prompts.js';

const MAX_BODY = 12 * 1024 * 1024;
const MAX_TEXT = 140_000;
const ROUTE = '/api/gemini/extract';
const FIELDS = ['dni', 'nombre', 'obraSocial', 'affiliateNumber', 'telefono', 'email'];
const MODEL = 'gemini-3.5-flash-lite';

async function readInput(request) {
  if (Number(request.headers.get('Content-Length')) > MAX_BODY) return { error: 413 };
  const reader = request.body?.getReader();
  if (!reader) return { error: 400 };
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BODY) {
      await reader.cancel();
      return { error: 413 };
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.length; }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(all)); }
  catch { return { error: 400 }; }
}

function imageMime(data) {
  if (data.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(data) || /=[^=]|={3}/.test(data)) return null;
  if (data.startsWith('iVBORw0KGgo')) return 'image/png';
  if (data.startsWith('/9j/')) return 'image/jpeg';
  const header = atob(data.slice(0, 16));
  return header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP' ? 'image/webp' : null;
}

function normalize(rows) {
  if (!Array.isArray(rows)) throw new TypeError();
  return rows.slice(0, 200).filter(x => x && typeof x === 'object').map(row => {
    const obj = Object.fromEntries(FIELDS.map(k => [k, typeof row[k] === 'string' ? row[k].trim().slice(0, 400) || null : null]));
    obj.dni = (obj.dni || '').replace(/\D/g, '');
    return { ...obj, nroAfiliado: obj.affiliateNumber, nombre: obj.nombre || '', obraSocial: obj.obraSocial || '' };
  }).filter(row => row.dni.length >= 6 && row.nombre);
}

export async function handle(request, env, fetcher = fetch) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).includes(origin);
  const headers = { 'Cache-Control': 'no-store', Vary: 'Origin', 'Content-Type': 'application/json' };
  if (allowed) headers['Access-Control-Allow-Origin'] = origin;
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
  const fail = (status, code) => reply(status, { error: code });
  if (url.pathname !== ROUTE) return fail(404, 'NOT_FOUND');
  if (!allowed) return fail(403, 'ORIGIN_DENIED');
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: {
    ...headers, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type'
  } });
  if (request.method !== 'POST') return fail(405, 'METHOD_NOT_ALLOWED');
  const match = request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{20,5000})$/);
  if (!match) return fail(401, 'SIGN_IN_REQUIRED');
  if (!env.GEMINI_API_KEY || !env.FIREBASE_WEB_API_KEY || !env.FIREBASE_PROJECT_ID ||
      !env.AUTH_LIMIT || !env.EXTRACT_LIMIT || env.CLINICAL_AI_ENABLED !== 'true') return fail(503, 'NOT_CONFIGURED');
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '')) return fail(400, 'INVALID_INPUT');

  try {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!(await env.AUTH_LIMIT.limit({ key: ip })).success) return fail(429, 'RATE_LIMITED');
    const token = match[1];
    const lookup = new URL('https://identitytoolkit.googleapis.com/v1/accounts:lookup');
    lookup.searchParams.set('key', env.FIREBASE_WEB_API_KEY);
    const auth = await fetcher(lookup, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken: token }), signal: AbortSignal.timeout(4500)
    });
    if (!auth.ok) return fail([400, 401, 403].includes(auth.status) ? 401 : 503, 'AUTH_FAILED');
    const user = (await auth.json()).users?.[0];
    if (!user || user.disabled || !/^[\w-]{1,128}$/.test(user.localId || '') ||
        !/@coat\.com\.ar$/i.test(user.email || '')) return fail(403, 'ACCESS_DENIED');
    const profile = new URL(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${user.localId}`);
    profile.searchParams.append('mask.fieldPaths', 'role');
    const profileResponse = await fetcher(profile, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(4500) });
    if (!profileResponse.ok) return fail([401, 403, 404].includes(profileResponse.status) ? 403 : 503, 'PROFILE_UNAVAILABLE');
    if (!(await env.EXTRACT_LIMIT.limit({ key: user.localId })).success) return fail(429, 'RATE_LIMITED');

    const input = await readInput(request);
    if (input?.error === 413) return fail(413, 'TOO_LARGE');
    if (!input || typeof input.data !== 'string' || !input.data.trim()) return fail(400, 'INVALID_INPUT');
    let parts;
    if (input.kind === 'image' && input.data.length >= 32) {
      const mimeType = imageMime(input.data);
      if (!mimeType) return fail(400, 'INVALID_IMAGE');
      parts = [{ text: imagePrompt }, { inlineData: { data: input.data, mimeType } }];
    } else if (input.kind === 'text' && input.data.length <= MAX_TEXT) {
      parts = [{ text: textPrompt(input.data) }];
    } else return fail(input.kind === 'text' ? 413 : 400, 'INVALID_INPUT');

    const gemini = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8192 } }),
      signal: AbortSignal.timeout(22000)
    });
    if (!gemini.ok) return fail(gemini.status === 429 ? 429 : 502, 'AI_UNAVAILABLE');
    const result = (await gemini.json()).candidates?.[0];
    const text = result?.content?.parts?.filter(p => !p.thought).map(p => p.text || '').join('');
    if (!text || (result.finishReason && result.finishReason !== 'STOP')) return fail(502, 'AI_INCOMPLETE');
    return reply(200, { patients: normalize(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '').trim())) });
  } catch {
    return fail(502, 'AI_UNAVAILABLE');
  }
}
export default { fetch: (request, env) => handle(request, env) };
