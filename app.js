'use strict';
/* French Coach - speak, get corrected, adaptive spaced practice. No server, no account, no tracking. */

// ------------------------------------------------------------------ helpers
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const LEVELS = {1:{name:'Beginner',cef:'A1'}, 2:{name:'Elementary',cef:'A1+'}, 3:{name:'Pre-intermediate',cef:'A2'}};
const SESSION_LEN = 8;
const GOOD = 85, OK = 60;
const MIN = 60e3, DAY = 864e5;
const INTERVALS = [2*MIN, 10*MIN, DAY, 3*DAY, 7*DAY, 14*DAY]; // by Leitner box 0..5

// ------------------------------------------------------------------ state
const KEY = 'frenchcoach.v1';
function defaults(){ return {level:1, items:{}, hist:[], xp:0, streak:0, lastDay:'', onboarded:false, rate:0.85, showEn:true}; }
function load(){ try { return Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY)||'{}')); } catch(e){ return defaults(); } }
let st = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch(e){} };
const P = id => window.PHRASES.find(p => p.id === id);
const today = () => new Date().toISOString().slice(0,10);

// ------------------------------------------------------------------ speech output
let frVoice = null;
function pickVoice(){
  if (!('speechSynthesis' in window)) return;
  const v = speechSynthesis.getVoices().filter(x => /^fr/i.test(x.lang));
  frVoice = v.find(x => /fr[-_]FR/i.test(x.lang) && /google|natural|premium|enhanced|online/i.test(x.name))
         || v.find(x => /fr[-_]FR/i.test(x.lang)) || v[0] || null;
}
if ('speechSynthesis' in window){ speechSynthesis.onvoiceschanged = pickVoice; pickVoice(); }
function speak(text, slow){
  if (!('speechSynthesis' in window)) { toast('Your browser cannot speak. Try Chrome, Edge or Safari.'); return Promise.resolve(); }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'fr-FR'; if (frVoice) u.voice = frVoice;
  u.rate = slow ? 0.5 : st.rate;
  return new Promise(res => { u.onend = u.onerror = () => res(); speechSynthesis.speak(u); });
}

// ------------------------------------------------------------------ speech input
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canListen = !!SR && !(isIOS && standalone); // iOS home-screen apps cannot use speech recognition
function listenOnce(onInterim){
  return new Promise((resolve, reject) => {
    const r = new SR(); let alts = [], finished = false;
    r.lang = 'fr-FR'; r.interimResults = true; r.maxAlternatives = 5; r.continuous = false;
    r.onresult = e => {
      const R = e.results[e.results.length-1];
      if (R.isFinal) alts = Array.from(R).map(a => a.transcript); else onInterim(R[0].transcript);
    };
    r.onerror = e => { if (finished) return; finished = true; reject(e.error || 'error'); };
    r.onend = () => { if (finished) return; finished = true; alts.length ? resolve(alts) : reject('no-speech'); };
    S.rec = r;
    try { r.start(); } catch(e){ finished = true; reject('error'); }
  });
}

// ------------------------------------------------------------------ comparing what you said with the target
const NUM = {0:'zero',1:'un',2:'deux',3:'trois',4:'quatre',5:'cinq',6:'six',7:'sept',8:'huit',9:'neuf',10:'dix'};
function tokens(s){
  return s.toLowerCase().replace(/œ/g,'oe').normalize('NFD').replace(/[̀-ͯ]/g,'')
    .replace(/['’‘`]/g,'').replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/).filter(Boolean).map(w => NUM[w] || w);
}
// Words that sound the same in French (speech recognisers pick one at random)
const HOMO = [['est','et','ai','aie','ait','es'],['a','as'],['sais','sait','se','ses'],['sont','son','sons'],['peu','peux','peut'],
  ['veux','veut'],['lait','les','laid'],['pain','pin','peint'],['quel','quelle','quelles','quels'],['ou','ou'],['tu','tut'],
  ['jai','j','gai','ge'],['vais','vait','vet'],['cout','coute','coup'],['mer','mere'],['heure','heures','eure'],['soeur','sur','soeurs'],
  ['fait','fais','fer'],['vous','vout'],['ne','nes'],['mais','mes','met','mets'],['aime','aimes','aiment'],['dans','dent'],['ce','se'],['pas','pat','pa'],['sil','cil']];
const HOMO_MAP = {}; HOMO.forEach((g,i) => g.forEach(w => HOMO_MAP[w] = 'H'+i));
function canon(w){
  if (HOMO_MAP[w]) return HOMO_MAP[w];
  return w.length > 3 ? w.replace(/(ent|es|s|t|x|z|d|e)$/,'') : w;
}
function lev(a, b){
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({length:n+1}, (_,j) => j);
  for (let i=1;i<=m;i++){ const cur=[i]; for (let j=1;j<=n;j++) cur[j] = Math.min(prev[j]+1, cur[j-1]+1, prev[j-1]+(a[i-1]===b[j-1]?0:1)); prev = cur; }
  return prev[n];
}
function sim(a, b, phonetic){
  if (a === b) return 1;
  if (phonetic && canon(a) === canon(b)) return 0.95;
  return 1 - lev(a, b) / Math.max(a.length, b.length);
}
// Align target words with heard words. Returns per-target-word status + extra words.
function compare(target, heard, phonetic){
  const T = tokens(target), H = tokens(heard), n = T.length, m = H.length;
  const D = Array.from({length:n+1}, () => new Array(m+1).fill(0)), B = Array.from({length:n+1}, () => new Array(m+1).fill(0));
  for (let i=1;i<=n;i++){ D[i][0] = i; B[i][0] = 1; }
  for (let j=1;j<=m;j++){ D[0][j] = j; B[0][j] = 2; }
  for (let i=1;i<=n;i++) for (let j=1;j<=m;j++){
    const sub = D[i-1][j-1] + (1 - sim(T[i-1], H[j-1], phonetic)), del = D[i-1][j] + 1, ins = D[i][j-1] + 1;
    const best = Math.min(sub, del, ins); D[i][j] = best; B[i][j] = best === sub ? 0 : best === del ? 1 : 2;
  }
  const words = T.map(w => ({w, status:'miss', heard:''})); let extra = 0, i = n, j = m;
  while (i > 0 || j > 0){
    const b = (i>0 && j>0) ? B[i][j] : (i>0 ? 1 : 2);
    if (b === 0){ const s = sim(T[i-1], H[j-1], phonetic); words[i-1] = {w:T[i-1], heard:H[j-1], status: s>=0.8?'ok': s>=0.5?'close':'miss'}; i--; j--; }
    else if (b === 1){ i--; } else { extra++; j--; }
  }
  const credit = words.reduce((a,x) => a + (x.status==='ok'?1: x.status==='close'?0.5:0), 0);
  const score = Math.max(0, Math.round(100 * credit / (n + 0.5*extra)));
  return {score, words, extra, heard: H.join(' ')};
}
function bestOf(target, alts, phonetic){
  return alts.map(a => Object.assign(compare(target, a, phonetic), {raw:a})).sort((a,b) => b.score - a.score)[0];
}
function tipsFor(res, item){
  const out = [], seen = new Set();
  res.words.filter(x => x.status !== 'ok').forEach(x => {
    if (out.length >= 2) return;
    const hit = window.WORD_TIPS.find(([re]) => re.test(x.w));
    if (hit && !seen.has(hit[1])) { seen.add(hit[1]); out.push(`<b>${esc(x.w)}</b>: ${esc(hit[1])}`); }
  });
  if (res.score < GOOD) out.push(esc(item.tip));
  return out;
}

// ------------------------------------------------------------------ adaptive engine
const item = id => st.items[id] || (st.items[id] = {box:0, due:0, seen:0, best:0});
function levelItems(l){ return window.PHRASES.filter(p => p.lvl === l); }
function dueItems(){ const now = Date.now(); return window.PHRASES.filter(p => p.lvl <= st.level && st.items[p.id] && st.items[p.id].seen && st.items[p.id].due <= now)
  .sort((a,b) => st.items[a.id].due - st.items[b.id].due); }
function newItems(){ return window.PHRASES.filter(p => p.lvl <= st.level && !(st.items[p.id] && st.items[p.id].seen)).sort((a,b) => b.lvl - a.lvl || a.id.localeCompare(b.id)); }
function mastery(l){ const L = levelItems(l); return L.filter(p => st.items[p.id] && st.items[p.id].box >= 2).length / L.length; }
function pickNext(exclude){
  const due = dueItems().filter(p => p.id !== exclude), fresh = newItems().filter(p => p.id !== exclude);
  if (fresh.length && (due.length < 3 || S.done % 3 === 0)) return fresh[0];
  if (due.length) return due[0];
  if (fresh.length) return fresh[0];
  // everything seen and not due: practise weakest item so the learner can always continue
  const all = window.PHRASES.filter(p => p.lvl <= st.level && p.id !== exclude).sort((a,b) => item(a.id).box - item(b.id).box || item(a.id).due - item(b.id).due);
  return all[0] || window.PHRASES[0];
}
function exerciseType(id){
  const it = st.items[id]; if (!it || !it.seen || it.box === 0) return 'repeat';
  return it.box <= 2 ? 'recall' : 'listen';
}
function recordResult(p, best, tries){
  const it = item(p.id), wasNew = !it.seen;
  it.seen++; it.best = Math.max(it.best, best);
  if (best >= GOOD && tries === 1) it.box = Math.min(5, it.box + 1);
  else if (best < OK) it.box = Math.max(0, it.box - 1);
  it.due = Date.now() + INTERVALS[it.box];
  st.hist.push(best - (tries > 1 ? 5*(tries-1) : 0)); st.hist = st.hist.slice(-12);
  st.xp += best >= GOOD ? 15 : best >= OK ? 8 : 2;
  const d = today();
  if (st.lastDay !== d){ const y = new Date(Date.now() - DAY).toISOString().slice(0,10); st.streak = st.lastDay === y ? st.streak + 1 : 1; st.lastDay = d; }
  const msg = adaptLevel();
  save();
  return {msg, wasNew};
}
function adaptLevel(){
  const h = st.hist.slice(-6); if (h.length < 6) return '';
  const avg = h.reduce((a,b) => a + b, 0) / h.length;
  if (st.level < 3 && mastery(st.level) >= 0.7 && avg >= 75){ st.level++; st.hist = []; return `Level up! You are now at level ${st.level} - ${LEVELS[st.level].name}.`; }
  if (st.level > 1 && avg < 40){ st.level--; st.hist = []; return `Let's go back to level ${st.level} for a little while to build a stronger base.`; }
  return '';
}

// ------------------------------------------------------------------ session / UI state
const S = {view:'home', tab:'home', item:null, type:'repeat', phase:'ask', tries:0, best:null, res:null, live:'', typing:false, hint:false,
           listening:false, done:0, total:0, sumScore:0, rec:null, msg:'', open:null, bookLevel:0};
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; render(); });
window.addEventListener('appinstalled', () => { deferredInstall = null; toast('Installed!'); render(); });

function toast(t){ const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3500); }

function startSession(){ S.done = 0; S.sumScore = 0; S.msg = ''; S.view = 'session'; S.total = SESSION_LEN; S.item = null; nextCard(); }
function nextCard(){
  if (S.done >= S.total){ S.view = 'summary'; render(); return; }
  const p = pickNext(S.item && S.item.id);
  S.item = p; S.type = exerciseType(p.id); S.tries = 0; S.best = null; S.res = null; S.live = ''; S.hint = false; S.typing = !canListen;
  S.phase = (st.items[p.id] && st.items[p.id].seen) ? 'ask' : 'intro';
  render();
  if (S.phase === 'ask' && S.type !== 'recall') setTimeout(() => speak(p.fr), 350);
}

// ------------------------------------------------------------------ rendering
function explain(p, open){
  return `<details class="explain" ${open?'open':''}><summary>Why this sentence works</summary>
    <div class="parts">${p.parts.map(([f,e]) => `<div class="part"><b>${esc(f)}</b><span>${esc(e)}</span></div>`).join('')}</div>
    <p><b>The logic:</b> ${esc(p.why)}</p>
    <p><b>How to say it:</b> <span class="say">${esc(p.say)}</span><br><span class="muted">${esc(p.tip)}</span></p></details>`;
}
function audioButtons(p){
  return `<div class="row"><button class="btn ghost" data-act="listen">🔊 Listen</button><button class="btn ghost" data-act="slow">🐢 Slowly</button></div>`;
}
function micArea(){
  if (S.typing || !canListen) return `<form class="typebox" data-act="typed"><input id="typed" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Type the French sentence" aria-label="Type your answer">
      <button class="btn primary" type="submit">Check</button></form>
      ${canListen ? `<button class="link" data-act="usemic">🎤 Use my voice instead</button>` : `<p class="muted small">Voice recognition is not available here (${isIOS && standalone ? 'iPhone home-screen apps cannot use it - open this page in Safari for voice' : 'try Chrome, Edge or Safari'}). You can still type and listen.</p>`}`;
  return `<div class="micwrap"><button class="mic ${S.listening?'on':''}" data-act="mic" aria-label="${S.listening?'Stop':'Speak'}">${S.listening?'■':'🎤'}</button>
      <div class="live">${S.listening ? (S.live ? '“'+esc(S.live)+'”' : 'Listening… speak now') : 'Tap the microphone and say it'}</div></div>
      <button class="link" data-act="usetype">⌨️ Type instead</button>`;
}
function resultView(p){
  const r = S.res, pct = r.score, cls = pct >= GOOD ? 'good' : pct >= OK ? 'mid' : 'bad';
  const head = pct >= GOOD ? 'Très bien ! Excellent.' : pct >= OK ? 'Almost there - good effort.' : 'Not quite yet - listen and try again.';
  const words = r.words.map(x => `<span class="w ${x.status}" title="${x.status==='ok'?'Correct':x.heard?'I heard: '+esc(x.heard):'Missing'}">${esc(x.w)}</span>`).join(' ');
  const fixes = r.words.filter(x => x.status !== 'ok').map(x => x.heard ? `You said “<b>${esc(x.heard)}</b>” instead of “<b>${esc(x.w)}</b>”.` : `I didn't hear “<b>${esc(x.w)}</b>”.`);
  const tips = tipsFor(r, p);
  return `<div class="result ${cls}"><div class="score">${pct}%</div><div><b>${head}</b>${S.tries>1?`<div class="muted small">Attempt ${S.tries}</div>`:''}</div></div>
    <div class="card"><div class="muted small">Target (green = right, amber = close, red = needs work)</div><div class="words">${words}</div>
    <div class="muted small" style="margin-top:.6rem">I heard: <i>“${esc(r.raw)}”</i></div>
    ${fixes.length?`<ul class="fixes">${fixes.map(f=>`<li>${f}</li>`).join('')}</ul>`:''}
    ${tips.length?`<div class="tip">💡 ${tips.join('<br>💡 ')}</div>`:''}</div>
    ${explain(p, pct < GOOD)}
    <div class="row sticky"><button class="btn ghost" data-act="listen">🔊 Hear it</button><button class="btn ghost" data-act="retry">↺ Try again</button><button class="btn primary" data-act="next">${S.done+1>=S.total?'Finish':'Next'} →</button></div>`;
}
function sessionView(){
  const p = S.item, lvl = LEVELS[p.lvl];
  const bar = `<div class="progress"><i style="width:${Math.round(100*S.done/S.total)}%"></i></div>
    <div class="topline"><button class="link" data-act="quit">✕ Quit</button><span class="muted small">Card ${Math.min(S.done+1,S.total)} / ${S.total} · Level ${p.lvl}</span></div>`;
  if (S.phase === 'intro') return bar + `<div class="card big"><span class="badge">New phrase</span>
      <h2 class="fr">${esc(p.fr)}</h2><p class="en">${esc(p.en)}</p><p class="say">${esc(p.say)}</p>${audioButtons(p)}</div>
      ${explain(p, true)}
      <div class="row sticky"><button class="btn primary wide" data-act="startask">I'm ready - let me say it 🎤</button></div>`;
  if (S.phase === 'result') return bar + resultView(p);
  // ask
  let prompt;
  if (S.type === 'repeat') prompt = `<span class="badge">Listen &amp; repeat</span><h2 class="fr">${esc(p.fr)}</h2>${st.showEn?`<p class="en">${esc(p.en)}</p>`:''}${audioButtons(p)}`;
  else if (S.type === 'recall') prompt = `<span class="badge alt">Say it in French</span><h2 class="en2">${esc(p.en)}</h2>${S.hint?`<h3 class="fr small-fr">${esc(p.fr)}</h3><p class="say">${esc(p.say)}</p>`:`<button class="link" data-act="hint">💡 Show a hint</button>`}${audioButtons(p)}`;
  else prompt = `<span class="badge alt2">Listen, then say it back</span><div class="bigspeak"><button class="btn round" data-act="listen" aria-label="Play">🔊</button></div>
      ${S.hint?`<h3 class="fr small-fr">${esc(p.fr)}</h3><p class="en">${esc(p.en)}</p>`:`<button class="link" data-act="hint">💡 Show the text</button>`}<div class="row"><button class="btn ghost" data-act="slow">🐢 Slowly</button></div>`;
  return bar + `<div class="card big">${prompt}</div>${micArea()}`;
}
function homeView(){
  const due = dueItems().length, fresh = newItems().length, L = st.level;
  const pct = Math.round(100 * mastery(L));
  const install = deferredInstall ? `<button class="btn ghost wide" data-act="install">⬇️ Install this app on your device</button>`
    : (!standalone && isIOS ? `<p class="muted small">To install on iPhone/iPad: tap <b>Share</b> → <b>Add to Home Screen</b>.</p>` : '');
  return `<h1>Bonjour Christine 👋</h1><p class="dedic">French Coach · <i>For my Christine</i> ❤️</p>
    <div class="stats"><div><b>${st.streak}</b><span>day streak</span></div><div><b>${st.xp}</b><span>points</span></div><div><b>${due}</b><span>to review</span></div></div>
    <div class="card"><div class="lvl"><b>Level ${L}: ${LEVELS[L].name}</b><span class="muted">${LEVELS[L].cef}</span></div>
      <div class="progress"><i style="width:${pct}%"></i></div><div class="muted small">${pct}% of this level mastered · ${fresh} new phrases waiting</div></div>
    <button class="btn primary wide big" data-act="start">▶ Start today's lesson (${SESSION_LEN} phrases)</button>
    ${!canListen?`<div class="card warn">🎤 Voice recognition isn't available in this browser${isIOS&&standalone?' (iPhone home-screen apps can\'t use it - open the website in Safari)':' - use Chrome, Edge or Safari for speaking practice'}. You can still listen and type your answers.</div>`:''}
    <div class="card"><b>How it works</b><ol class="how"><li>You <b>hear</b> a phrase and see a word-by-word explanation.</li><li>You <b>say it</b> out loud. I compare what I hear with the sentence and mark every word.</li><li>Phrases you struggle with come back sooner; phrases you know come back later. Your level adapts to you.</li></ol></div>
    ${install}`;
}
function bookView(){
  const lv = S.bookLevel;
  const list = window.PHRASES.filter(p => !lv || p.lvl === lv);
  return `<h1>Phrasebook</h1><div class="chips">${[0,1,2,3].map(l => `<button class="chip ${lv===l?'on':''}" data-act="booklvl" data-v="${l}">${l?'Level '+l:'All'}</button>`).join('')}</div>
    ${list.map(p => { const it = st.items[p.id], open = S.open === p.id; return `<div class="card pb"><div class="pbhead"><div><div class="fr small-fr">${esc(p.fr)}</div><div class="muted small">${esc(p.en)}</div></div>
      <div class="row nowrap"><span class="dot b${it?it.box:0}" title="Mastery"></span><button class="btn ghost sm" data-act="say" data-id="${p.id}" aria-label="Play">🔊</button><button class="btn ghost sm" data-act="open" data-id="${p.id}" aria-label="Explain">${open?'▲':'▼'}</button></div></div>
      ${open?explain(p, true).replace('<details','<details').replace(/<summary>.*?<\/summary>/,''):''}</div>`; }).join('')}`;
}
function settingsView(){
  return `<h1>Settings</h1><div class="card">
    <label class="field">Voice speed: <b>${Math.round(st.rate*100)}%</b><input type="range" min="0.5" max="1.1" step="0.05" value="${st.rate}" data-act="rate"></label>
    <label class="field check"><input type="checkbox" ${st.showEn?'checked':''} data-act="showen"> Show English translation on "listen &amp; repeat" cards</label></div>
  <div class="card"><b>Your level</b><div class="chips" style="margin-top:.5rem">${[1,2,3].map(l => `<button class="chip ${st.level===l?'on':''}" data-act="setlevel" data-v="${l}">${l} · ${LEVELS[l].name}</button>`).join('')}</div>
    <p class="muted small">The app adjusts this automatically, but you can set it yourself.</p></div>
  <div class="card"><b>Microphone / voice</b><p class="muted small">Speech recognition: ${canListen?'✅ available':'❌ not available'}<br>French voice: ${frVoice?'✅ '+esc(frVoice.name):'⚠️ none found - install a French voice in your device\'s language settings'}</p>
    <button class="btn ghost" data-act="listen-test">🔊 Test French voice</button></div>
  ${deferredInstall?`<button class="btn ghost wide" data-act="install">⬇️ Install this app</button>`:''}
  <button class="btn danger wide" data-act="reset">Reset all progress</button>
  <p class="muted small center">All progress is stored only on this device.</p>`;
}
function summaryView(){
  const avg = S.total ? Math.round(S.sumScore / S.total) : 0;
  return `<div class="card big center"><div class="trophy">🎉</div><h2>Lesson complete!</h2><p>Average pronunciation score: <b>${avg}%</b></p>
    ${S.msg?`<p class="levelmsg">${esc(S.msg)}</p>`:''}<p class="muted">${avg>=85?'Magnifique ! Your level will keep rising.':avg>=60?'Bien joué ! The tricky phrases will come back for review.':'Every beginner starts here. Short, daily practice works best.'}</p></div>
    <div class="row"><button class="btn ghost" data-act="home">Home</button><button class="btn primary" data-act="start">Another lesson</button></div>`;
}
function onboardView(){
  return `<h1>Bienvenue ! 🇫🇷</h1><p>I'll teach you French by <b>listening</b> to you speak, <b>correcting</b> you, and <b>explaining the logic</b> of every sentence. Where are you starting from?</p>
    <button class="btn card choice" data-act="onboard" data-v="1"><b>Total beginner</b><span class="muted">I know almost no French</span></button>
    <button class="btn card choice" data-act="onboard" data-v="2"><b>I know a little</b><span class="muted">Greetings, introductions, a few verbs</span></button>
    <button class="btn card choice" data-act="onboard" data-v="3"><b>I can say simple sentences</b><span class="muted">I know present tense and basic past</span></button>
    <p class="muted small">Don't worry - I adapt automatically if I guess wrong. Allow microphone access when your browser asks.</p>`;
}
function render(){
  const app = $('#app');
  const inSession = S.view === 'session' || S.view === 'summary';
  document.body.classList.toggle('hidenav', inSession || !st.onboarded);
  if (!st.onboarded) app.innerHTML = onboardView();
  else if (S.view === 'session') app.innerHTML = sessionView();
  else if (S.view === 'summary') app.innerHTML = summaryView();
  else app.innerHTML = S.tab === 'book' ? bookView() : S.tab === 'settings' ? settingsView() : homeView();
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  window.scrollTo(0, 0);
}

// ------------------------------------------------------------------ actions
async function attemptSpoken(){
  if (S.listening){ try { S.rec && S.rec.stop(); } catch(e){} return; }
  speechSynthesis && speechSynthesis.cancel();
  S.listening = true; S.live = ''; refreshMic();
  try {
    const alts = await listenOnce(t => { S.live = t; refreshMic(); });
    S.listening = false; submit(alts, true);
  } catch(err){
    S.listening = false; S.live = ''; refreshMic();
    const m = {'not-allowed':'Microphone blocked. Allow microphone access in your browser, or type instead.','service-not-allowed':'Microphone blocked. Allow microphone access in your browser, or type instead.',
      'no-speech':"I didn't hear anything. Tap the microphone and try again.",'audio-capture':'No microphone found.','network':'Speech recognition needs an internet connection.','aborted':''};
    if (m[err] !== '') toast(m[err] || 'Speech recognition problem (' + err + '). You can type instead.');
  }
}
function refreshMic(){
  const mic = document.querySelector('.mic'); if (!mic) return;
  mic.classList.toggle('on', S.listening); mic.textContent = S.listening ? '■' : '🎤';
  const l = document.querySelector('.live'); if (l) l.textContent = S.listening ? (S.live ? '“'+S.live+'”' : 'Listening… speak now') : 'Tap the microphone and say it';
}
function submit(alts, spoken){
  const res = bestOf(S.item.fr, alts, spoken);
  S.tries++; S.res = res; S.phase = 'result';
  if (!S.best || res.score > S.best.score) S.best = res;
  render();
  if (res.score < OK) setTimeout(() => speak(S.item.fr, true), 500);
}
function finishCard(){
  const p = S.item, b = S.best ? S.best.score : 0;
  const r = recordResult(p, b, Math.max(1, S.tries));
  if (r.msg) S.msg = r.msg;
  S.done++; S.sumScore += b;
  if (r.msg) toast(r.msg);
  nextCard();
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act],nav button'); if (!t) return;
  if (t.matches('nav button')){ S.view = 'home'; S.tab = t.dataset.tab; render(); return; }
  const a = t.dataset.act, p = S.item;
  switch (a){
    case 'onboard': st.level = +t.dataset.v; st.onboarded = true; save(); render(); break;
    case 'start': startSession(); break;
    case 'quit': try{S.rec&&S.rec.abort();}catch(_){} S.listening=false; speechSynthesis.cancel(); S.view='home'; S.tab='home'; render(); break;
    case 'home': S.view = 'home'; S.tab = 'home'; render(); break;
    case 'listen': speak(p.fr); break;
    case 'slow': speak(p.fr, true); break;
    case 'say': speak(P(t.dataset.id).fr); break;
    case 'open': S.open = S.open === t.dataset.id ? null : t.dataset.id; render(); break;
    case 'booklvl': S.bookLevel = +t.dataset.v; render(); break;
    case 'startask': S.phase = 'ask'; render(); speak(p.fr); break;
    case 'mic': attemptSpoken(); break;
    case 'usetype': S.typing = true; render(); setTimeout(() => { const i = $('#typed'); i && i.focus(); }, 50); break;
    case 'usemic': S.typing = false; render(); break;
    case 'hint': S.hint = true; render(); break;
    case 'retry': S.phase = 'ask'; S.res = null; render(); break;
    case 'next': finishCard(); break;
    case 'install': if (deferredInstall){ deferredInstall.prompt(); deferredInstall.userChoice.finally(() => { deferredInstall = null; render(); }); } break;
    case 'setlevel': st.level = +t.dataset.v; st.hist = []; save(); render(); break;
    case 'listen-test': speak('Bonjour ! Je m\'appelle Claude. Enchanté.'); break;
    case 'reset': if (confirm('Erase all progress on this device?')){ st = defaults(); save(); S.view='home'; S.tab='home'; render(); } break;
  }
});
document.addEventListener('submit', e => {
  if (e.target.dataset.act !== 'typed') return; e.preventDefault();
  const v = $('#typed').value.trim(); if (v) submit([v], false);
});
document.addEventListener('input', e => {
  const a = e.target.dataset.act;
  if (a === 'rate'){ st.rate = +e.target.value; save(); e.target.closest('.field').querySelector('b').textContent = Math.round(st.rate*100)+'%'; }
});
document.addEventListener('change', e => {
  if (e.target.dataset.act === 'showen'){ st.showEn = e.target.checked; save(); }
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.FC = {compare, tokens, bestOf}; // exposed for testing
render();
