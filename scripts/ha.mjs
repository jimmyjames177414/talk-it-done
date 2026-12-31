// Talks to the Home Assistant on this PC, signed in as its one user. The login comes from home-assistant.json and is never shown.
import { readFileSync } from 'node:fs';
import { HA_LOGIN, HA_PORT, parse, script } from './lib.mjs';

const BASE = process.env.TALK_IT_DONE_HA || `http://127.0.0.1:${HA_PORT}`, CLIENT = `${BASE}/`;
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function until(what, fn, ms = 60_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) { const v = await Promise.resolve().then(fn).catch(() => null); if (v) return v; }
  throw new Error(`waited ${ms / 1000} seconds for ${what}`);
}
export const answers = () => until('Home Assistant to answer', () => fetch(`${BASE}/manifest.json`).then(r => r.ok), 90_000);

const post = async (path, body, headers = {}) => { const r = await fetch(BASE + path, { method: 'POST', headers, body }); return { status: r.status, body: await r.json().catch(() => null) }; };
const json = (path, body) => post(path, JSON.stringify(body), { 'Content-Type': 'application/json' });

// The assistant "Talk It Done", which every new Echo gets. engines: { stt_engine, tts_engine }; without them it only reads and writes, and one that is there stays as it is.
// -> its id when it was made or changed
export const ASSISTANT = 'Talk It Done';
export async function assistant(ha, engines) {
  const { pipelines, preferred_pipeline } = await ha.ws({ type: 'assist_pipeline/pipeline/list' }), was = pipelines.find(p => p.name === ASSISTANT);
  if (was && !engines) return null;
  if (!await ha.state('conversation.talk_it_done')) throw new Error('Talk It Done is not in Home Assistant yet');
  const { stt_engine = null, tts_engine = null } = engines || {};
  const want = { name: ASSISTANT, language: 'en', conversation_engine: 'conversation.talk_it_done', conversation_language: 'en', stt_engine, stt_language: stt_engine && 'en', tts_engine, tts_language: tts_engine && 'en_US', tts_voice: null, wake_word_entity: null, wake_word_id: null };
  const p = await ha.ws(was ? { type: 'assist_pipeline/pipeline/update', pipeline_id: was.id, ...want } : { type: 'assist_pipeline/pipeline/create', ...want });
  if (preferred_pipeline !== p.id) await ha.ws({ type: 'assist_pipeline/pipeline/set_preferred', pipeline_id: p.id });
  return p.id;
}

// The entries of an integration that connect to this address. The list does not tell, but the form for a new address has the old one in it
export async function entriesAt(api, domain, host, port) {
  const found = [];
  for (const { entry_id } of await api(`config/config_entries/entry?domain=${domain}`)) {
    const f = await api('config/config_entries/flow', { handler: domain, entry_id }), now = name => f.data_schema?.find(x => x.name === name)?.description?.suggested_value;
    if (f.type === 'form') await api(`config/config_entries/flow/${f.flow_id}`, null, 'DELETE');
    if (now('host') === host && Number(now('port')) === port) found.push(entry_id);
  }
  return found;
}

// A new Home Assistant asks for its first user. -> true when this one was made now
export async function firstUser(username, password) {
  const steps = await fetch(`${BASE}/api/onboarding`).then(r => r.ok ? r.json() : [], () => []);
  if (!steps.some(s => s.step === 'user' && !s.done)) return false;
  const { status, body } = await json('/api/onboarding/users', { client_id: CLIENT, name: 'Home', username, password, language: 'en' });
  if (status !== 200) throw new Error(`Home Assistant did not make its first user (${status})`);
  const { body: t } = await post('/auth/token', new URLSearchParams({ client_id: CLIENT, grant_type: 'authorization_code', code: body.auth_code }));
  // What is left of its first screens: where it stands, which news it sends (none), and which devices it found (none are looked for)
  for (const [step, more] of [['core_config', {}], ['analytics', {}], ['integration', { client_id: CLIENT, redirect_uri: CLIENT }]]) await post(`/api/onboarding/${step}`, JSON.stringify(more), { 'Content-Type': 'application/json', Authorization: `Bearer ${t.access_token}` });
  await post('/auth/revoke', new URLSearchParams({ token: t.refresh_token }));
  return true;
}

// For --remove: what is on this PC goes away also when Home Assistant does not run, or is gone. rest: what is then left in there
export const signInOr = rest => signIn().catch(() => { console.log(`Home Assistant was not reached, so it keeps ${rest}. If you still use it, delete that there: Settings, Devices & services`); return null; });
export async function signIn() {
  const { username, password } = parse(readFileSync(HA_LOGIN, 'utf8'), HA_LOGIN);
  if (!username || !password) throw new Error(`the scripts do not know your Home Assistant login: ${script('home-assistant')} --login asks for it`);
  const flow = await json('/auth/login_flow', { client_id: CLIENT, handler: ['homeassistant', null], redirect_uri: CLIENT });
  const step = await json(`/auth/login_flow/${flow.body?.flow_id}`, { client_id: CLIENT, username, password });
  if (step.body?.type !== 'create_entry') throw new Error(`Home Assistant did not take the login: ${script('home-assistant')} --login asks for it anew`);
  const { body: t } = await post('/auth/token', new URLSearchParams({ client_id: CLIENT, grant_type: 'authorization_code', code: step.body.result }));
  const api = async (path, body, method = body ? 'POST' : 'GET') => {
    const r = await fetch(`${BASE}/api/${path}`, { method, headers: { Authorization: `Bearer ${t.access_token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    if (!r.ok) throw new Error(`Home Assistant answered ${r.status} to ${path.split('?')[0]}`);
    return r.json();
  };
  const ws = body => new Promise((done, no) => {
    const s = new WebSocket(`${BASE.replace('http', 'ws')}/api/websocket`), stop = err => { s.close(); no(err); };
    s.onerror = () => no(new Error('the connection to Home Assistant broke'));
    s.onmessage = e => { const m = JSON.parse(e.data);
      if (m.type === 'auth_required') s.send(JSON.stringify({ type: 'auth', access_token: t.access_token }));
      else if (m.type === 'auth_ok') s.send(JSON.stringify({ id: 1, ...body }));
      else if (m.type === 'auth_invalid') stop(new Error('Home Assistant refused the sign-in'));
      else if (m.type === 'result') { if (!m.success) return stop(new Error(`${body.type}: ${m.error?.message}`)); s.close(); done(m.result); } };
  });
  return {
    api, ws, call: (domain, service, data) => api(`services/${domain}/${service}`, data),
    state: id => api(`states/${id}`).catch(() => null),
    entries: domain => api(`config/config_entries/entry?domain=${domain}`),
    // Fills in an integration's one form: a new entry, or with entry_id the new address of one that is there
    async add(handler, form, entry_id) {
      const f = await api('config/config_entries/flow', { handler, show_advanced_options: false, ...(entry_id && { entry_id }) }), r = f.type === 'form' ? await api(`config/config_entries/flow/${f.flow_id}`, form) : f;
      if (r.type === 'create_entry' || r.reason === 'reconfigure_successful') return;
      if (r.type === 'form') await api(`config/config_entries/flow/${f.flow_id}`, null, 'DELETE').catch(() => {});
      throw new Error(`Home Assistant did not ${entry_id ? 'change' : 'add'} ${handler}: ${r.reason || JSON.stringify(r.errors)}`);
    },
    at: (...where) => entriesAt(api, ...where),
    remove: entry_id => api(`config/config_entries/entry/${entry_id}`, null, 'DELETE'),
    out: () => post('/auth/revoke', new URLSearchParams({ token: t.refresh_token })),       // leaves no sign-in behind
  };
}
