// French Coach - opt-in location sharing.
// The user turns it on (with a clear consent step), gets a private link, and sends it to whoever they choose.
// Positions are encrypted on the device (AES-GCM) with a key that lives only in the link's #fragment,
// then stored on the app owner's own server (Docker stack in server/), which only ever holds scrambled data.
// Stopping deletes the key, so the old link stops working. Sharing only runs while the app is open, and a banner
// shows it on every screen.
(function(){
'use strict';
// The HTTPS address of the location server (server/ folder, LOC_DOMAIN in its .env), e.g. 'https://loc.example.com'.
// Leave empty to keep the feature switched off.
const LOC_SERVER = '';
const configured = /^https:\/\/./.test(LOC_SERVER) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(LOC_SERVER);
async function rpc(fn, args){
  const res = await fetch(LOC_SERVER.replace(/\/$/, '') + '/rpc/' + fn, {method: 'POST', cache: 'no-store',
    headers: {'Content-Type': 'application/json'}, body: JSON.stringify(args)});
  if (!res.ok) throw new Error('server ' + res.status);
  const t = await res.text();
  return t ? JSON.parse(t) : null;
}
const SITE = 'https://ryavo.github.io/french-coach/';
const KEYST = 'frenchcoach.loc';
const MIN_GAP = 30e3, HEARTBEAT = 120e3, MIN_MOVE = 40, POLL = 20e3;
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast = m => { const t = $('#toast'); if (!t) return; t.textContent = m; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2600); };

let L = {}; try { L = JSON.parse(localStorage.getItem(KEYST)) || {}; } catch(e){}
const saveL = () => localStorage.setItem(KEYST, JSON.stringify(L));
const R = {watch: null, last: null, sentAt: 0, sentPos: null, hb: null, err: '', asking: false};
const supported = !!(navigator.geolocation && window.crypto && crypto.subtle && window.fetch) && configured;

// ---------------------------------------------------------------- crypto helpers
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const rand = n => crypto.getRandomValues(new Uint8Array(n));
const importKey = k => crypto.subtle.importKey('raw', unb64u(k), 'AES-GCM', false, ['encrypt','decrypt']);
async function seal(obj, k){
  const iv = rand(12), ct = await crypto.subtle.encrypt({name:'AES-GCM', iv}, await importKey(k), new TextEncoder().encode(JSON.stringify(obj)));
  const all = new Uint8Array(12 + ct.byteLength); all.set(iv); all.set(new Uint8Array(ct), 12); return b64u(all);
}
async function open(msg, k){
  const all = unb64u(msg.trim());
  const pt = await crypto.subtle.decrypt({name:'AES-GCM', iv: all.slice(0,12)}, await importKey(k), all.slice(12));
  return JSON.parse(new TextDecoder().decode(pt));
}
function shareLink(){
  const base = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : SITE;
  return base + '#see=' + L.id + '.' + L.key;
}
function newIdentity(){ L.id = b64u(rand(18)); L.key = b64u(rand(32)); }

// ---------------------------------------------------------------- sharing (this device)
function dist(a, b){ // metres
  const r = Math.PI/180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) * r / 2), y = (b.lat - a.lat) * r;
  return Math.sqrt(x*x + y*y) * 6371e3;
}
async function send(payload){
  if (!L.id || !L.key) return;
  try {
    const body = await seal(Object.assign({name: L.name || '', sent: Date.now()}, payload), L.key);
    await rpc('put_loc', {p_id: L.id, p_data: body});
    R.err = ''; R.sentAt = Date.now();
  } catch(e){ R.err = navigator.onLine === false ? 'offline - will send when back online' : 'could not reach the server, retrying'; }
  paint();
}
function onPos(p){
  const pos = {lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy), at: p.timestamp || Date.now()};
  R.last = pos; R.err = '';
  const now = Date.now();
  if (!R.sentPos || now - R.sentAt >= MIN_GAP || dist(R.sentPos, pos) >= MIN_MOVE && now - R.sentAt >= 5e3){ R.sentPos = pos; send(pos); }
  else paint();
}
function onErr(e){
  R.err = e.code === 1 ? 'permission denied' : e.code === 2 ? 'position unavailable' : 'timed out, retrying';
  if (e.code === 1){ stop(true); toast('Location permission was refused, so sharing is off.'); }
  paint();
}
function begin(){
  if (R.watch !== null || !L.on) return;
  R.watch = navigator.geolocation.watchPosition(onPos, onErr, {enableHighAccuracy: true, maximumAge: 15e3, timeout: 60e3});
  R.hb = setInterval(() => { if (R.last && Date.now() - R.sentAt >= HEARTBEAT) send(R.last); }, 30e3);
  paint();
}
function halt(){
  if (R.watch !== null) navigator.geolocation.clearWatch(R.watch);
  clearInterval(R.hb); R.watch = null; R.hb = null;
}
async function stop(silent){
  halt();
  if (L.on && !silent) await send({stop: true});
  L = {name: L.name}; saveL(); R.last = R.sentPos = null; R.err = '';
  paint(); if (!silent) toast('Location sharing stopped. The old link no longer works.');
}
async function newLink(){
  if (!confirm('Make a new link? People with the old link will no longer see your location.')) return;
  await send({stop: true});
  newIdentity(); saveL(); R.sentAt = 0; R.sentPos = null; if (R.last) send(R.last);
  paint(); toast('New link ready. Send it to the people you choose.');
}
function startSharing(){
  const name = ($('#locname') && $('#locname').value.trim()) || '';
  if (!$('#locok') || !$('#locok').checked){ toast('Please tick the box to confirm you agree.'); return; }
  L = {on: true, name: name.slice(0, 40), since: Date.now(), consentAt: new Date().toISOString()}; newIdentity(); saveL();
  R.asking = false; begin(); paint();
}
async function copyLink(){
  try { await navigator.clipboard.writeText(shareLink()); toast('Link copied'); }
  catch(e){ prompt('Copy this link:', shareLink()); }
}
async function sendLink(){
  const data = {title: 'My location', text: (L.name ? L.name + ' is' : "I'm") + ' sharing their location with you (French Coach). Open this private link:', url: shareLink()};
  if (navigator.share){ try { await navigator.share(data); } catch(e){} } else copyLink();
}

// ---------------------------------------------------------------- UI: Settings card + banner
const ago = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + ' s ago' : s < 3600 ? Math.round(s/60) + ' min ago' : Math.round(s/3600) + ' h ago'; };
function cardHTML(){
  if (!configured) return `<b>📍 Share my location</b><p class="muted small">Location sharing is not switched on for this version of the app yet.</p>`;
  if (!supported) return `<b>📍 Share my location</b><p class="muted small">This browser cannot share location.</p>`;
  if (L.on){
    const st = R.err ? '⚠️ ' + esc(R.err) : R.sentAt ? '✅ Last sent ' + ago(R.sentAt) + (R.last ? ' · accuracy about ' + R.last.acc + ' m' : '') : '⏳ Finding your position…';
    return `<b>📍 Sharing my location</b>
      <p class="muted small">Only people who have your private link can see where this device is. It updates while French Coach is open.</p>
      <p class="small" id="locstat">${st}</p>
      <input class="locinput" readonly value="${esc(shareLink())}" aria-label="Your private location link" onclick="this.select()">
      <div class="row wrap"><button class="btn primary sm" data-loc="send">📤 Send link</button><button class="btn ghost sm" data-loc="copy">📋 Copy</button><button class="btn ghost sm" data-loc="new">🔄 New link</button></div>
      <button class="btn danger wide" data-loc="stop">■ Stop sharing</button>`;
  }
  if (R.asking) return `<b>📍 Share my location</b>
    <div class="consent small">
      <p><b>Before you turn this on, please read:</b></p>
      <ul>
        <li>This device's position (map point and accuracy) is sent about every 30 seconds while French Coach is open, and less often when you are not moving.</li>
        <li>You get a <b>private link</b>. Only the people <b>you</b> send it to can see your location. Nobody else, not even the app's author.</li>
        <li>Your position is encrypted on this device before it leaves. The app's server only stores the latest scrambled copy, and deletes it after 7 days without updates.</li>
        <li>A banner at the top of the app shows whenever sharing is on. You can stop at any time; the old link then stops working.</li>
      </ul></div>
    <label class="field">Your name, shown to the people you share with (optional)<input id="locname" class="locinput" maxlength="40" value="${esc(L.name || '')}" placeholder="e.g. Christine"></label>
    <label class="field check"><input type="checkbox" id="locok"> I agree to share this device's location with the people I send my link to.</label>
    <div class="row"><button class="btn ghost" data-loc="cancel">Cancel</button><button class="btn primary" data-loc="start">Start sharing</button></div>
    <p class="muted small">Your browser will then ask for permission to use your location.</p>`;
  return `<b>📍 Share my location</b>
    <p class="muted small">Off. You can let family or friends see where this device is, with a private link that only you hand out. Nothing is shared unless you turn this on.</p>
    <button class="btn ghost" data-loc="ask">Set up location sharing…</button>`;
}
function paint(){
  const c = $('#loccard'); if (c) c.innerHTML = cardHTML();
  let bar = $('#locbar');
  if (L.on){
    if (!bar){ bar = document.createElement('div'); bar.id = 'locbar'; bar.setAttribute('role', 'status'); document.body.prepend(bar); }
    bar.innerHTML = `<span>📍 Sharing your location${R.err ? ' (' + esc(R.err) + ')' : ''}</span><button data-loc="stop">Stop</button>`;
    document.body.classList.add('locon');
  } else if (bar){ bar.remove(); document.body.classList.remove('locon'); }
}
setInterval(() => { const s = $('#locstat'); if (s && L.on && R.sentAt && !R.err) s.textContent = '✅ Last sent ' + ago(R.sentAt) + (R.last ? ' · accuracy about ' + R.last.acc + ' m' : ''); }, 10e3);
window.addEventListener('online', () => { if (L.on && R.last) send(R.last); });

document.addEventListener('click', e => {
  const t = e.target.closest('[data-loc]'); if (!t) return;
  switch (t.dataset.loc){
    case 'ask': R.asking = true; paint(); break;
    case 'cancel': R.asking = false; paint(); break;
    case 'start': startSharing(); break;
    case 'stop': if (confirm('Stop sharing your location?')) stop(); break;
    case 'new': newLink(); break;
    case 'copy': copyLink(); break;
    case 'send': sendLink(); break;
    case 'vclose': closeViewer(); break;
    case 'vrefresh': poll(true); break;
  }
});

// ---------------------------------------------------------------- viewer (someone opened a shared link)
const V = {id: null, key: null, timer: null, data: null, state: 'loading'};
function parseHash(){
  const m = /^#see=([A-Za-z0-9_-]{8,64})\.([A-Za-z0-9_-]{40,60})$/.exec(location.hash);
  return m ? {id: m[1], key: m[2]} : null;
}
async function poll(manual){
  if (!V.id) return;
  try {
    const blob = await rpc('get_loc', {p_id: V.id});
    let latest = null;
    if (typeof blob === 'string' && blob){ try { latest = await open(blob, V.key); } catch(e){} }
    V.data = latest; V.state = latest ? (latest.stop ? 'stopped' : 'ok') : 'none';
  } catch(e){ V.state = V.data ? V.state : 'error'; if (manual) toast(navigator.onLine === false ? 'You are offline.' : 'Could not reach the server.'); }
  paintViewer();
}
function viewerHTML(){
  const d = V.data, who = d && d.name ? esc(d.name) : 'Shared device';
  let body;
  if (V.state === 'loading') body = '<p class="muted">Loading…</p>';
  else if (!configured) body = '<p>Location sharing is not switched on in this version of the app.</p>';
  else if (V.state === 'error') body = '<p>⚠️ Could not reach the server. Check your internet connection.</p>';
  else if (V.state === 'none') body = '<p>No location received yet, or this link is no longer active.</p><p class="muted small">The position appears while the person has French Coach open with sharing on.</p>';
  else if (V.state === 'stopped') body = `<p>⏹ ${who} stopped sharing ${ago(d.sent)}.</p>`;
  else {
    const pad = Math.max(0.002, Math.min(0.05, d.acc / 50000)), bb = [d.lon - pad*1.6, d.lat - pad, d.lon + pad*1.6, d.lat + pad].map(x => x.toFixed(5)).join(',');
    body = `<iframe class="locmap" title="Map" loading="lazy" referrerpolicy="no-referrer" src="https://www.openstreetmap.org/export/embed.html?bbox=${bb}&amp;layer=mapnik&amp;marker=${d.lat},${d.lon}"></iframe>
      <p><b>Updated ${ago(d.sent)}</b> · accuracy about ${d.acc} m<br><span class="muted small">${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}</span></p>
      <div class="row wrap"><a class="btn ghost sm" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${d.lat},${d.lon}">Google Maps</a>
      <a class="btn ghost sm" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${d.lat}&amp;mlon=${d.lon}#map=16/${d.lat}/${d.lon}">OpenStreetMap</a></div>`;
  }
  return `<div class="lvhead"><h1>📍 ${who}</h1><button class="btn ghost sm" data-loc="vclose" aria-label="Close">✕</button></div>
    <div class="card">${body}</div>
    <button class="btn ghost wide" data-loc="vrefresh">🔄 Refresh</button>
    <p class="muted small center">This page refreshes every 20 seconds. The location was shared with you privately; please don't pass the link on.</p>`;
}
function paintViewer(){ const v = $('#locview'); if (v) v.innerHTML = viewerHTML(); }
function openViewer(ref){
  V.id = ref.id; V.key = ref.key; V.data = null; V.state = 'loading';
  let v = $('#locview'); if (!v){ v = document.createElement('section'); v.id = 'locview'; document.body.appendChild(v); }
  document.body.classList.add('viewing'); paintViewer();
  clearInterval(V.timer); poll(); V.timer = setInterval(poll, POLL);
}
function closeViewer(){
  clearInterval(V.timer); V.id = V.key = null;
  const v = $('#locview'); if (v) v.remove(); document.body.classList.remove('viewing');
  history.replaceState(null, '', location.pathname + location.search);
}
function checkHash(){ const r = parseHash(); if (r) openViewer(r); }
window.addEventListener('hashchange', checkHash);

// ---------------------------------------------------------------- start
window.LOC = {mount: paint, get on(){ return !!L.on; }};
checkHash();
if (L.on && supported) begin();
paint();
})();
