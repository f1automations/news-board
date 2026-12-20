// Builds serving.json from curated good-news RSS feeds. No AI, no dependencies.
// Run by .github/workflows/daily-serving.yml every morning; also runnable by hand:
//   node scripts/build-serving.mjs            (writes serving.json)
//   node scripts/build-serving.mjs --dry-run  (prints, writes nothing)
// If no feed works or nothing fresh is found, it exits without touching serving.json,
// so the board keeps showing the last good serving.

import { readFileSync, writeFileSync } from 'node:fs';

// ---------------------------------------------------------------- settings
const FEEDS = [
  { name: 'Good News Network', url: 'https://www.goodnewsnetwork.org/feed/' },
  { name: 'Reasons to be Cheerful', url: 'https://reasonstobecheerful.world/feed/' },
];
const MAX_ITEMS = 4;           // the board allows up to 5
const MAX_PER_FEED = 2;        // keep a mix of outlets
const FRESH_HOURS = [48, 96];  // try the last 2 days, then widen to 4
const MAX_CHARS = 230;         // about two calm sentences on screen
const TIMEZONE = 'America/Vancouver';
const OUT = process.env.SERVING_PATH || 'serving.json';
const DRY = process.argv.includes('--dry-run');

// Stories that don't suit a calm good-news board, even from good-news outlets.
const SKIP_WORDS = /\b(war|killed|dead|death|dies|shooting|attack|murder|crash|disaster|trump|election|lawsuit|sponsored|giveaway|podcast|quiz|newsletter)\b/i;

const EMOJI_RULES = [
  [/\b(whale|ocean|sea|reef|coral|dolphin|turtle|marine|river|lake)\b/i, '🌊'],
  [/\b(bird|eagle|owl|bee|bees|butterfl\w*)\b/i, '🐦'],
  [/\b(wildlife|species|animal|wolf|bear|elephant|tiger|lion|zoo|rescued|crocodile)\b/i, '🐾'],
  [/\b(tree|trees|forest|rewild\w*|plant\w*|garden\w*|park)\b/i, '🌳'],
  [/\b(solar|wind|renewable|clean energy|battery|electric)\b/i, '☀️'],
  [/\b(cancer|vaccine|medical|patients?|health|hospital|disease|therapy|cure)\b/i, '🩺'],
  [/\b(scientists?|researchers?|discover\w*|study|telescope|space)\b/i, '🔬'],
  [/\b(school|students?|children|kids|teacher|library|books?)\b/i, '📚'],
  [/\b(volunteer\w*|donat\w*|kindness|neighbou?rs?|community|homeless)\b/i, '🤝'],
];

// ---------------------------------------------------------------- helpers
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
function decode(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}
function clean(html) {
  return decode(decode(html || ''))
    .replace(/<[^>]+>/g, ' ')
    .replace(/The post .* appeared first on .*$/s, '')
    .replace(/\[(…|\.\.\.)\]|Continue reading.*$|Read more.*$/gis, '')
    .replace(/\s+/g, ' ')
    .trim();
}
function tag(block, name) {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block);
  return m ? m[1] : '';
}

export function parseFeed(xml, feedName) {
  const items = [];
  for (const m of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const b = m[0];
    const title = clean(tag(b, 'title'));
    const link = clean(tag(b, 'link')) || clean(tag(b, 'guid'));
    const date = new Date(clean(tag(b, 'pubDate')) || clean(tag(b, 'dc:date')));
    const desc = clean(tag(b, 'description')) || clean(tag(b, 'content:encoded'));
    if (title && /^https?:\/\//.test(link)) items.push({ title, link, date, desc, feed: feedName });
  }
  return items;
}

// The headline (so the subject is always named), plus the summary's first sentence if it fits.
export function toText(title, desc) {
  let text = /[.!?…]$/.test(title) ? title : title + '.';
  if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS - 1).replace(/\s+\S*$/, '') + '…';
  const first = ((desc.match(/[^.!?]+[.!?]+["’”)]*(\s|$)/g) || [])[0] || '').trim();
  const repeatsTitle = first.toLowerCase().startsWith(title.toLowerCase().slice(0, 30));
  if (first && !repeatsTitle && (text + ' ' + first).length <= MAX_CHARS) text += ' ' + first;
  return text.replace(/!/g, '.').replace(/\.\.+/g, '.');
}

export function pickEmoji(s) {
  for (const [re, e] of EMOJI_RULES) if (re.test(s)) return e;
  return '🌱';
}

const NUMBERS = ['', 'One', 'Two', 'Three', 'Four', 'Five'];
function vancouverNow(now = new Date()) {
  // The workflow passes these from the system's `date`, whose time-zone data is current.
  const { SERVING_DATE, SERVING_WEEKDAY, SERVING_ISO } = process.env;
  if (SERVING_DATE && SERVING_WEEKDAY && SERVING_ISO) return { date: SERVING_DATE, weekday: SERVING_WEEKDAY, iso: SERVING_ISO };
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    weekday: 'long', timeZoneName: 'longOffset',
  }).formatToParts(now).map(p => [p.type, p.value]));
  const offset = (parts.timeZoneName || 'GMT-08:00').replace('GMT', '') || '+00:00';
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: parts.weekday,
    iso: `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`,
  };
}

export function buildServing(allItems, previousUrls = new Set(), now = new Date()) {
  const seen = new Set();
  const log = (label, list) => { if (!process.env.QUIET) console.log(`  ${label}: ${list.length}`); return list; };
  log('fetched', allItems);
  const usable = allItems
    .filter(it => !isNaN(it.date) && it.date <= new Date(now.getTime() + 3600e3))
    .filter(it => !previousUrls.has(it.link))
    .filter(it => !SKIP_WORDS.test(toText(it.title, it.desc)))
    .filter(it => { const k = it.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => b.date - a.date);
  log('usable (dated, new, not skipped, unique)', usable);

  let picked = [];
  for (const hours of FRESH_HOURS) {
    const cutoff = now.getTime() - hours * 3600e3;
    const perFeed = {};
    picked = [];
    for (const it of usable) {
      if (it.date.getTime() < cutoff) continue;
      if ((perFeed[it.feed] = (perFeed[it.feed] || 0) + 1) > MAX_PER_FEED) continue;
      picked.push(it);
      if (picked.length === MAX_ITEMS) break;
    }
    if (picked.length >= 3) break;
  }
  if (picked.length === 0) return null;

  const t = vancouverNow(now);
  return {
    schema_version: 1,
    brand: 'Information Detox - I🧠P',
    date: t.date,
    timezone: TIMEZONE,
    updated_at: t.iso,
    opening: `Good morning. ${NUMBERS[picked.length]} bright ${picked.length === 1 ? 'one' : 'ones'} for your ${t.weekday} 🌱`,
    quiet: false,
    items: picked.map(it => ({
      emoji: pickEmoji(it.title),
      category: 'good_news',
      text: toText(it.title, it.desc),
      source_name: it.feed,
      source_url: it.link,
    })),
  };
}

// Same rules as serving.schema.json (and the board's own check in app.js).
export function validate(d) {
  const errs = [];
  if (d.schema_version !== 1) errs.push('schema_version');
  for (const k of ['date', 'opening']) if (typeof d[k] !== 'string') errs.push(k);
  if (!Array.isArray(d.items) || d.items.length > 5) errs.push('items');
  else d.items.forEach((it, i) => {
    if (typeof it.emoji !== 'string' || typeof it.text !== 'string' || !it.text.trim()) errs.push(`items[${i}]`);
    if (it.category !== 'good_news') errs.push(`items[${i}].category`);
  });
  return errs;
}

// ---------------------------------------------------------------- main
async function fetchFeed(feed) {
  const res = await fetch(feed.url, {
    headers: { 'User-Agent': 'news-board-good-news/1.0 (+https://github.com/f1automations/news-board)', Accept: 'application/rss+xml, application/xml, text/xml' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseFeed(await res.text(), feed.name);
}

async function main() {
  // The workflow tries several times each morning (GitHub may delay scheduled runs by hours).
  // The first run that gets through publishes; later ones stop here. FORCE=1 overrides.
  try {
    const current = JSON.parse(readFileSync(OUT, 'utf8'));
    if (current.date === vancouverNow().date && process.env.FORCE !== '1') {
      console.log(`Today's serving (${current.date}) is already published; nothing to do.`);
      return;
    }
  } catch { /* no usable current file: build one */ }

  const results = await Promise.allSettled(FEEDS.map(fetchFeed));
  const all = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') { console.log(`${FEEDS[i].name}: ${r.value.length} items`); all.push(...r.value); }
    else console.log(`${FEEDS[i].name}: failed (${r.reason?.message || r.reason})`);
  });

  let previous = new Set();
  try { previous = new Set(JSON.parse(readFileSync(OUT, 'utf8')).items.map(i => i.source_url)); } catch { /* no previous file */ }

  const serving = buildServing(all, previous);
  if (!serving) { console.log('No fresh good news found; leaving serving.json as it is.'); return; }
  const errs = validate(serving);
  if (errs.length) { console.error('Built serving failed validation:', errs.join(', ')); process.exitCode = 1; return; }

  const json = JSON.stringify(serving, null, 2) + '\n';
  if (DRY) { console.log(json); return; }
  writeFileSync(OUT, json);
  console.log(`Wrote ${OUT} with ${serving.items.length} items for ${serving.date}.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
