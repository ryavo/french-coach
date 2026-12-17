'use strict';
/* Bible reader + search: King James Version (English) and Bible David Martin 1744 (French). Both public domain.
   Data files (lazy-loaded, then cached for offline use): bible/kjv.json, bible/martin.json
   Format: [book][chapter][verse] = text. Books are in standard Protestant order (39 OT + 27 NT). */

// English | French | extra aliases (all matched accent-insensitively)
const BK = `Genesis|Genèse|gen,ge,gn
Exodus|Exode|ex,exo,exod
Leviticus|Lévitique|lev,lv
Numbers|Nombres|num,nu,nm,nb
Deuteronomy|Deutéronome|deut,dt,de
Joshua|Josué|josh,jos
Judges|Juges|judg,jdg,jg
Ruth|Ruth|ru,rt
1 Samuel|1 Samuel|1 sam,1 sa,1 s
2 Samuel|2 Samuel|2 sam,2 sa,2 s
1 Kings|1 Rois|1 ki,1 kgs,1 k,1 r
2 Kings|2 Rois|2 ki,2 kgs,2 k,2 r
1 Chronicles|1 Chroniques|1 chr,1 ch
2 Chronicles|2 Chroniques|2 chr,2 ch
Ezra|Esdras|ezr,esd
Nehemiah|Néhémie|neh,ne
Esther|Esther|est,esth
Job|Job|jb
Psalms|Psaumes|ps,psa,pslm,psalm,psaume,pss
Proverbs|Proverbes|pr,prov,prv,proverbe
Ecclesiastes|Ecclésiaste|ecc,eccl,qoh,ec
Song of Solomon|Cantique des Cantiques|song,song of songs,sos,ss,cant,cantique
Isaiah|Ésaïe|isa,is,esaie,es,isaie
Jeremiah|Jérémie|jer,je
Lamentations|Lamentations|lam,la
Ezekiel|Ézéchiel|ezek,eze,ez
Daniel|Daniel|dan,da,dn
Hosea|Osée|hos,ho,os
Joel|Joël|joe,jl
Amos|Amos|am
Obadiah|Abdias|obad,ob,abd
Jonah|Jonas|jon,jnh
Micah|Michée|mic,mi
Nahum|Nahum|nah,na
Habakkuk|Habakuk|hab,hb
Zephaniah|Sophonie|zeph,zep,soph
Haggai|Aggée|hag,hg,agg
Zechariah|Zacharie|zech,zec,zac
Malachi|Malachie|mal,ml
Matthew|Matthieu|matt,mt,mat
Mark|Marc|mrk,mk,mr
Luke|Luc|lk,luk
John|Jean|jn,jhn
Acts|Actes|ac,act,actes des apotres
Romans|Romains|rom,ro,rm
1 Corinthians|1 Corinthiens|1 cor,1 co
2 Corinthians|2 Corinthiens|2 cor,2 co
Galatians|Galates|gal,ga
Ephesians|Éphésiens|eph,ep
Philippians|Philippiens|phil,php,pp
Colossians|Colossiens|col
1 Thessalonians|1 Thessaloniciens|1 thess,1 th,1 thes
2 Thessalonians|2 Thessaloniciens|2 thess,2 th,2 thes
1 Timothy|1 Timothée|1 tim,1 ti
2 Timothy|2 Timothée|2 tim,2 ti
Titus|Tite|tit
Philemon|Philémon|phlm,phm
Hebrews|Hébreux|heb,he
James|Jacques|jas,jm,jac
1 Peter|1 Pierre|1 pet,1 pe,1 pt,1 pi
2 Peter|2 Pierre|2 pet,2 pe,2 pt,2 pi
1 John|1 Jean|1 jn,1 jo,1 jean
2 John|2 Jean|2 jn,2 jo,2 jean
3 John|3 Jean|3 jn,3 jo,3 jean
Jude|Jude|jud
Revelation|Apocalypse|rev,re,apoc,ap,revelations`.split('\n').map((l, i) => { const [en, fr, al] = l.split('|'); return {i, en, fr, al: (al || '').split(',').filter(Boolean)}; });
const OT_COUNT = 39;

// char-by-char accent stripping that keeps string length (so match positions map back to the original text)
const n1 = s => Array.from(s, ch => { const b = ch.normalize('NFD')[0].toLowerCase(); return b === 'œ' ? 'o' : b === 'æ' ? 'a' : b; }).join('');
function bookKey(s){
  s = n1(s).replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^(1st|first|premier|premiere|1er|1re|i) /, '1 ').replace(/^(2nd|second|deuxieme|ii) /, '2 ').replace(/^(3rd|third|troisieme|iii) /, '3 ').replace(/^([123])([a-z])/, '$1 $2');
  return s;
}
const ALIAS = {};
BK.forEach(b => { [b.en, b.fr, ...b.al].forEach(a => { const k = bookKey(a); if (!(k in ALIAS)) ALIAS[k] = b.i; }); });

// ---- state
const BKEY = 'frenchcoach.bible';
const B = Object.assign({lang:'both', scope:'all', q:'', book:42, ch:3, hl:null, limit:60, loading:false, data:{en:null, fr:null}, norm:{}, msg:''},
  (() => { try { return JSON.parse(localStorage.getItem(BKEY) || '{}'); } catch(e){ return {}; } })());
B.loading = false; B.q = ''; B.hl = null; B.limit = 60;
const saveB = () => { try { localStorage.setItem(BKEY, JSON.stringify({lang:B.lang, scope:B.scope, book:B.book, ch:B.ch})); } catch(e){} };
const FILES = {en:'bible/kjv.json', fr:'bible/martin.json'};
const needed = () => B.lang === 'both' ? ['en', 'fr'] : [B.lang];
const bookOptions = () => `<optgroup label="Old Testament">${BK.slice(0, OT_COUNT).map(b => `<option value="${b.i}">${esc(B.lang === 'fr' ? b.fr : b.en)}</option>`).join('')}</optgroup><optgroup label="New Testament">${BK.slice(OT_COUNT).map(b => `<option value="${b.i}">${esc(B.lang === 'fr' ? b.fr : b.en)}</option>`).join('')}</optgroup>`;
const bname = (i, lang) => lang === 'fr' ? BK[i].fr : BK[i].en;
const title = i => B.lang === 'fr' ? BK[i].fr : B.lang === 'en' ? BK[i].en : (BK[i].en === BK[i].fr ? BK[i].en : BK[i].en + ' · ' + BK[i].fr);
const nCh = i => { const d = B.data.en || B.data.fr; return d ? d[i].length : 1; };
const verses = (lang, b, c) => (B.data[lang] && B.data[lang][b] && B.data[lang][b][c-1]) || [];

async function ensureData(){
  const miss = needed().filter(l => !B.data[l]);
  if (!miss.length) return true;
  B.loading = true; setBody('<div class="card center">📖 Loading the Bible… (first time only, about 1.5 MB per language; it is then saved for offline use)</div>');
  try {
    await Promise.all(miss.map(async l => { const r = await fetch(FILES[l]); if (!r.ok) throw new Error(r.status); B.data[l] = await r.json(); }));
    B.loading = false; return true;
  } catch(e){
    B.loading = false; setBody('<div class="card warn">Could not load the Bible text. Check your internet connection and reopen this tab.</div>'); return false;
  }
}

// ---- reference parsing: "John 3:16", "Jn 3.16-18", "1 Cor 13", "Psaume 23", "gen 1"
function parseRef(q){
  const s = n1(q).replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()
    .replace(/^(1st|first|premier|premiere|1er|1re|i) /, '1 ').replace(/^(2nd|second|deuxieme|ii) /, '2 ').replace(/^(3rd|third|troisieme|iii) /, '3 ');
  const m = s.match(/^((?:[123] ?)?[a-z][a-z'. ]*?)\s*(?:(\d{1,3})(?:\s*[:.,]\s*(\d{1,3})(?:\s*-\s*(\d{1,3}))?)?)?$/);
  if (!m) return null;
  const name = bookKey(m[1]);
  let bi = ALIAS[name];
  if (bi === undefined && m[2] && name.length >= 3){
    const hits = BK.filter(b => bookKey(b.en).startsWith(name) || bookKey(b.fr).startsWith(name));
    if (hits.length === 1) bi = hits[0].i;
  }
  if (bi === undefined) return null;
  return {book:bi, ch:m[2] ? +m[2] : 1, v1:m[3] ? +m[3] : 0, v2:m[4] ? +m[4] : (m[3] ? +m[3] : 0), explicit:!!m[2]};
}

// ---- keyword search
function normData(lang){
  if (B.norm[lang]) return B.norm[lang];
  return B.norm[lang] = B.data[lang].map(b => b.map(c => c.map(v => n1(v))));
}
function parseTerms(q){
  q = q.trim();
  if (/^".+"$/.test(q)) return [n1(q.slice(1, -1)).trim()];
  return n1(q).split(/[^a-z0-9']+/).filter(Boolean);
}
function highlight(text, terms){
  const nt = n1(text), marks = [];
  terms.forEach(t => { if (!t) return; let i = 0; while ((i = nt.indexOf(t, i)) !== -1){ marks.push([i, i + t.length]); i += t.length; } });
  if (!marks.length) return esc(text);
  marks.sort((a, b) => a[0] - b[0]);
  const merged = [marks[0].slice()];
  for (const m of marks.slice(1)){ const l = merged[merged.length-1]; if (m[0] <= l[1]) l[1] = Math.max(l[1], m[1]); else merged.push(m.slice()); }
  let out = '', p = 0; const chars = Array.from(text);
  const nlen = Array.from(nt).length === chars.length;
  merged.forEach(([a, b]) => { out += esc(chars.slice(p, a).join('')) + '<mark>' + esc(chars.slice(a, b).join('')) + '</mark>'; p = b; });
  return out + esc(chars.slice(p).join(''));
}
function search(q){
  const terms = parseTerms(q); if (!terms.join('').length) return {terms, hits:[]};
  const langs = needed(), norms = langs.map(normData), hits = [];
  const lo = B.scope === 'nt' ? OT_COUNT : 0, hi = B.scope === 'ot' ? OT_COUNT : 66;
  for (let b = lo; b < hi; b++) for (let c = 0; c < B.data[langs[0]][b].length; c++){
    const max = Math.max(...langs.map(l => verses(l, b, c+1).length));
    for (let v = 0; v < max; v++){
      if (norms.some(n => { const t = n[b][c][v]; return t && terms.every(w => t.includes(w)); })) hits.push([b, c+1, v+1]);
    }
  }
  return {terms, hits};
}

// ---- rendering
function setBody(html){ const e = $('#bbody'); if (e) e.innerHTML = html; }
function verseHTML(b, c, v, terms, showRef){
  const rows = [];
  if (B.lang !== 'fr'){ const t = verses('en', b, c)[v-1]; if (t) rows.push(`<p class="ven" lang="en">${terms ? highlight(t, terms) : esc(t)}</p>`); }
  if (B.lang !== 'en'){ const t = verses('fr', b, c)[v-1]; if (t) rows.push(`<p class="vfr" lang="fr">${terms ? highlight(t, terms) : esc(t)} <button class="vspeak" data-b="speak" data-bk="${b}" data-c="${c}" data-v="${v}" aria-label="Listen in French">🔊</button></p>`); }
  return rows.join('');
}
function renderRead(){
  const b = B.book, c = B.ch, langs = needed();
  const max = Math.max(...langs.map(l => verses(l, b, c).length));
  const hl = B.hl, parts = [];
  for (let v = 1; v <= max; v++){
    const on = hl && v >= hl.a && v <= hl.b;
    parts.push(`<div class="vs ${on ? 'hl' : ''}" ${on && v === hl.a ? 'id="hlv"' : ''}><span class="vn">${v}</span><div class="vt">${verseHTML(b, c, v)}</div></div>`);
  }
  setBody(`${B.msg ? `<div class="card warn">${esc(B.msg)}</div>` : ''}<h2 class="bt">${esc(title(b))} ${c}</h2><div class="card vwrap">${parts.join('')}</div>
    <div class="row"><button class="btn ghost" data-b="prev">← Previous</button><button class="btn ghost" data-b="next">Next →</button></div>`);
  B.msg = '';
  const h = $('#hlv'); if (h) h.scrollIntoView({block:'center', behavior:'smooth'});
}
function renderResults(q){
  const {terms, hits} = search(q), shown = hits.slice(0, B.limit);
  const where = B.scope === 'ot' ? 'in the Old Testament' : B.scope === 'nt' ? 'in the New Testament' : 'in the whole Bible';
  if (!hits.length){ setBody(`<div class="card">No verses found for “${esc(q)}” ${where}. Try fewer words, or check the spelling.</div>`); return; }
  setBody(`<p class="muted">${hits.length} verse${hits.length > 1 ? 's' : ''} found ${where}${hits.length > B.limit ? ` (showing ${shown.length})` : ''}</p>
    ${shown.map(([b, c, v]) => `<div class="res" data-b="goto" data-bk="${b}" data-c="${c}" data-v="${v}" role="button" tabindex="0"><b>${esc(title(b))} ${c}:${v}</b><div class="vt">${verseHTML(b, c, v, terms)}</div></div>`).join('')}
    ${hits.length > B.limit ? '<button class="btn ghost wide" data-b="more">Show more results</button>' : ''}`);
}
async function refresh(){
  if (!(await ensureData())) return;
  const q = B.q.trim();
  if (q){
    const ref = parseRef(q);
    if (ref){
      const n = nCh(ref.book);
      if (ref.ch < 1 || ref.ch > n){ B.msg = `${bname(ref.book, B.lang)} has ${n} chapter${n > 1 ? 's' : ''}.`; ref.ch = Math.min(Math.max(ref.ch, 1), n); ref.v1 = 0; }
      B.book = ref.book; B.ch = ref.ch; B.hl = ref.v1 ? {a:ref.v1, b:Math.max(ref.v1, ref.v2)} : null; saveB(); syncNav(); renderRead(); return;
    }
    renderResults(q); return;
  }
  renderRead();
}
function syncNav(){
  const bs = $('#bbook'), cs = $('#bch'); if (!bs) return;
  bs.value = B.book;
  cs.innerHTML = Array.from({length:nCh(B.book)}, (_, i) => `<option value="${i+1}" ${i+1 === B.ch ? 'selected' : ''}>${i+1}</option>`).join('');
}
function bibleView(){
  const chip = (k, v, label, cur) => `<button class="chip ${cur === v ? 'on' : ''}" data-b="${k}" data-v="${v}">${label}</button>`;
  return `<h1>Bible</h1>
  <div class="card"><input id="bq" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search a word or a verse: love · amour · John 3:16 · Psaume 23" aria-label="Search the Bible" value="${esc(B.q)}">
    <div class="chips">${chip('lang', 'en', 'English (KJV)', B.lang)}${chip('lang', 'fr', 'Français (Martin 1744)', B.lang)}${chip('lang', 'both', 'Both', B.lang)}</div>
    <div class="chips">${chip('scope', 'all', 'Whole Bible', B.scope)}${chip('scope', 'ot', 'Old Testament', B.scope)}${chip('scope', 'nt', 'New Testament', B.scope)}</div></div>
  <div class="card bnav"><button class="btn ghost sm" data-b="prev" aria-label="Previous chapter">←</button>
    <select id="bbook" aria-label="Book">${bookOptions()}</select>
    <select id="bch" aria-label="Chapter"></select><button class="btn ghost sm" data-b="next" aria-label="Next chapter">→</button></div>
  <div id="bbody"></div>
  <p class="muted small">King James Version (1769) and the Bible David Martin (1744), both in the public domain. Search tips: type several words to find verses containing all of them, put a phrase in "quotes", or type a reference such as <i>Jn 3:16-18</i>, <i>1 Cor 13</i> or <i>Matthieu 5</i>. Books can be typed in English or French.</p>`;
}
function bindBible(){
  const bs = $('#bbook'); if (!bs) return;
  bs.value = B.book; syncNav();
  refresh();
}
function step(d){
  B.hl = null; B.msg = '';
  let b = B.book, c = B.ch + d;
  if (c < 1){ b = (b + 65) % 66; c = nCh(b); } else if (c > nCh(b)){ b = (b + 1) % 66; c = 1; }
  B.book = b; B.ch = c; B.q = ''; const q = $('#bq'); if (q) q.value = ''; saveB(); syncNav(); renderRead(); window.scrollTo(0, 0);
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-b]'); if (!t) return;
  const a = t.dataset.b;
  if (a === 'lang' || a === 'scope'){
    B[a] = t.dataset.v; saveB();
    document.querySelectorAll(`[data-b="${a}"]`).forEach(x => x.classList.toggle('on', x.dataset.v === t.dataset.v));
    if (a === 'lang'){ const bs = $('#bbook'); bs.innerHTML = bookOptions(); bs.value = B.book; }
    B.limit = 60; refresh();
  }
  else if (a === 'prev') step(-1);
  else if (a === 'next') step(1);
  else if (a === 'more'){ B.limit += 60; refresh(); }
  else if (a === 'goto'){ B.book = +t.dataset.bk; B.ch = +t.dataset.c; B.hl = {a:+t.dataset.v, b:+t.dataset.v}; B.q = ''; $('#bq').value = ''; saveB(); syncNav(); renderRead(); }
  else if (a === 'speak'){ const txt = verses('fr', +t.dataset.bk, +t.dataset.c)[+t.dataset.v - 1]; if (txt) speak(txt); }
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.res')){ e.preventDefault(); e.target.click(); } });
let bTimer;
document.addEventListener('input', e => {
  if (e.target.id !== 'bq') return;
  B.q = e.target.value; B.limit = 60; clearTimeout(bTimer); bTimer = setTimeout(refresh, 250);
});
document.addEventListener('change', e => {
  if (e.target.id === 'bbook'){ B.book = +e.target.value; B.ch = 1; B.hl = null; B.q = ''; $('#bq').value = ''; saveB(); syncNav(); refresh(); }
  else if (e.target.id === 'bch'){ B.ch = +e.target.value; B.hl = null; B.q = ''; $('#bq').value = ''; saveB(); refresh(); window.scrollTo(0, 0); }
});
