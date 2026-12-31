import { Wllama } from 'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.0.0/esm/index.js';
import plugins from './plugins.js';

const $ = id => document.getElementById(id);
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let key, salt, llm, abort, timer, saving = Promise.resolve();
let state = { chat: [], files: [], presets: { Assistant: 'You are a helpful assistant.', Coder: 'You are a careful programmer. Put code in fenced blocks.', Analyst: 'You analyze markets. State uncertainty and risks.' }, sys: 'You are a helpful assistant.' };

// Encrypted vault: PBKDF2 + AES-GCM, ciphertext only on disk
async function unlock(pass) {
  const old = JSON.parse(localStorage.getItem('vault') || 'null');
  salt = old ? unb64(old.salt) : crypto.getRandomValues(new Uint8Array(16));
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  if (old) state = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(old.iv) }, key, unb64(old.data))));
}
function save() {
  saving = saving.then(async () => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(state)));
    localStorage.setItem('vault', JSON.stringify({ salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) }));
  }).catch(() => $('status').textContent = 'Could not save: storage full. Remove some files.');
}

// Markdown: everything is escaped first, so model output cannot inject HTML
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const md = s => esc(s).split('```').map((p, i) => i % 2
  ? `<pre><code>${p.replace(/^\w*\n/, '')}</code></pre>${/^(python|py)\n/.test(p) ? '<button class="run">Run Python</button>' : ''}`
  : p.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^#{1,6} (.+)$/gm, '<b>$1</b>')).join('');

function bubble(m) {
  const d = document.createElement('div'); d.className = 'm ' + m.role; d.innerHTML = md(m.content);
  $('log').append(d); $('log').scrollTop = $('log').scrollHeight; return d;
}
function add(role, content, local) { const m = { role, content, local }; state.chat.push(m); bubble(m); save(); }

function render() {
  $('log').replaceChildren(); state.chat.forEach(bubble);
  $('sys').value = state.sys; $('bridge').value = state.bridge || ''; $('pc').value = state.pc || '';
  $('preset').replaceChildren(new Option('Load a preset', ''), ...Object.keys(state.presets).map(n => new Option(n)));
  $('files').replaceChildren(...state.files.map((f, i) => {
    const l = document.createElement('label'), c = document.createElement('input'), x = document.createElement('button');
    c.type = 'checkbox'; c.checked = f.on; c.onchange = () => { f.on = c.checked; save(); };
    x.textContent = 'Delete'; x.onclick = e => { e.preventDefault(); state.files.splice(i, 1); save(); render(); };
    l.append(c, ' ' + f.name + ' ', x); return l;
  }));
}

async function get(url) {
  const r = await fetch(url); if (!r.ok) throw Error('Request failed: ' + r.status); return r.json();
}
async function rh(path, body) {
  if (!state.bridge?.startsWith('https://') || !state.pc) throw Error('Add your bridge address and passcode in the sidebar.');
  const r = await fetch(state.bridge.replace(/\/$/, '') + path, { method: body ? 'POST' : 'GET', headers: { 'X-Passcode': state.pc, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw Error(JSON.stringify(j)); return j;
}
function python(code) {
  return new Promise(done => {
    const w = new Worker('pyworker.js');
    const end = out => { clearTimeout(t); w.terminate(); done('```\n' + out + '\n```'); };
    const t = setTimeout(() => end('Stopped after 60s'), 60000);
    w.onmessage = e => end(e.data); w.onerror = e => end(e.message); w.postMessage(code);
  });
}
function watch(symbol) {
  clearInterval(timer);
  if (!symbol) { $('tick').textContent = 'Live feed off'; return 'Feed stopped.'; }
  const poll = async () => {
    try { const q = (await get(`https://api.coinbase.com/v2/prices/${symbol}/spot`)).data;
      $('tick').textContent = `${symbol}  ${q.amount}  Coinbase spot, ${new Date().toLocaleTimeString()}`;
    } catch (e) { $('tick').textContent = 'Feed error: ' + e.message; }
  };
  poll(); timer = setInterval(poll, 5000); return 'Watching ' + symbol;
}

async function load(fn) {
  try {
    $('status').textContent = 'Loading...';
    await llm?.exit();
    llm = new Wllama({ default: 'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.0.0/esm/wasm/wllama.wasm' });
    await fn({ n_ctx: 4096, jinja: true, progressCallback: p => $('status').textContent = `Downloading ${Math.round(p.loaded / p.total * 100)}%` });
    $('status').textContent = 'Model ready';
  } catch (e) { llm = null; $('status').textContent = 'Load failed: ' + e.message; }
}

$('f').onsubmit = async e => {
  e.preventDefault();
  if (abort) return abort.abort();
  const text = $('q').value.trim(); if (!text) return;
  $('q').value = '';
  if (text[0] === '/') {
    const [name, ...args] = text.slice(1).split(/\s+/);
    const p = plugins.find(p => p.name === name);
    add('user', text, true);
    try { add('assistant', p ? await p.run(args, { get, rh, python, watch, raw: text.slice(name.length + 1).trim() }) : plugins.map(p => p.help).join('\n'), true); }
    catch (err) { add('assistant', err.message, true); }
    return;
  }
  if (!llm) { $('q').value = text; $('status').textContent = 'Load a model first'; return; }
  add('user', text);
  const docs = state.files.filter(f => f.on).map(f => `\n\nFile ${f.name}:\n${f.text}`).join('');
  // Tool results (account data) stay out of the model context
  const messages = [{ role: 'system', content: state.sys + docs }, ...state.chat.filter(m => !m.local).slice(-20).map(({ role, content }) => ({ role, content }))];
  const reply = { role: 'assistant', content: '' }, el = bubble(reply);
  abort = new AbortController(); $('send').textContent = 'Stop';
  try {
    await llm.createChatCompletion({ messages, max_tokens: 1024, temperature: 0.7, stream: true, abortSignal: abort.signal,
      onData: c => { reply.content += c.choices[0]?.delta?.content || ''; el.innerHTML = md(reply.content); $('log').scrollTop = $('log').scrollHeight; } });
  } catch (err) { if (!abort.signal.aborted) reply.content += '\nError: ' + err.message; }
  state.chat.push(reply); el.innerHTML = md(reply.content); save();
  abort = null; $('send').textContent = 'Send';
};
$('q').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!abort) $('f').requestSubmit(); } };
$('log').onclick = async e => {
  if (e.target.className !== 'run') return;
  const code = e.target.previousElementSibling.textContent;
  if (confirm('Run this code in the Python sandbox?')) add('assistant', await python(code), true);
};
navigator.serviceWorker?.register('sw.js');
$('open').onclick = async () => {
  try {
    if ($('pass').value.length < 8) throw Error('Use at least 8 characters.');
    await unlock($('pass').value); $('pass').value = '';
    $('lock').hidden = true; save(); render();
  } catch (e) { $('err').textContent = e.name === 'OperationError' ? 'Wrong passphrase.' : e.message; }
};
$('gguf').onchange = e => { const f = [...e.target.files]; if (f.length) load(o => llm.loadModel(f, o)); };
$('hf').onclick = () => load(o => llm.loadModelFromHF({ repo: $('repo').value.trim(), file: $('file').value.trim() }, o));
$('preset').onchange = e => { if (e.target.value) { state.sys = $('sys').value = state.presets[e.target.value]; save(); } };
$('sys').onchange = e => { state.sys = e.target.value; save(); };
$('save').onclick = () => { const n = prompt('Preset name'); if (n) { state.presets[n] = $('sys').value; save(); render(); } };
$('bridge').onchange = e => { state.bridge = e.target.value.trim(); save(); };
$('pc').onchange = e => { state.pc = e.target.value; save(); };
$('add').onchange = async e => { for (const f of e.target.files) state.files.push({ name: f.name, text: (await f.text()).slice(0, 8000), on: true }); e.target.value = ''; save(); render(); };
$('clear').onclick = () => { if (confirm('Delete this chat?')) { state.chat = []; save(); render(); } };
$('export').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([state.chat.map(m => `## ${m.role}\n\n${m.content}`).join('\n\n')]));
  a.download = 'chat.md'; a.click();
};
