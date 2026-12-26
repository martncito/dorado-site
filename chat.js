/* Dorado Crew shared chat bot: homepage, phone homepage (/mobile/) and the 7 service pages.
   Markup (#chatLaunch/#chatPanel) lives in each page, styles in chat.css.

   Parser rules (Claude audit, 25 Dec 2026):
   - Work on a normalised lowercase copy; every match is masked out (span
     blanked) so later extraction can never reuse it. Extraction order:
     email/phone, postcode, times, dates, crew, job, venue.
   - A message holding two bookings is split and each segment parsed alone.
     The latest full booking wins as a whole (name/contact kept); the other
     booking is offered as a second job, never dropped silently.
   - Venue + postcode are one object and replace together. Venue comes only
     from a known venue, words next to a postcode, or an at/venue marker,
     never from leftover words.
   - Unresolved questions (weekday clash, which night for early hours,
     am/pm, crew range, impossible date, venue confirm) block sending.
     Typed answers are accepted; identity given out of turn is captured and
     the pending question is asked again. Commands are never names/venues.
   Sends via Web3Forms; mailto fallback stays. */
(function(){
  var launch = document.getElementById('chatLaunch');
  var panel = document.getElementById('chatPanel');
  var body = document.getElementById('chatBody');
  var form = document.getElementById('chatForm');
  var input = document.getElementById('chatText');
  var closeBtn = document.getElementById('chatClose');
  if (!launch || !panel) return;

  var stage = 'idle';
  var answers = {};
  var pending = [];        /* queue of unresolved questions */
  var otherBooking = null; /* second booking seen, offered not dropped */
  var otherState = '';     /* '' | 'offered' | 'added' | 'declined' */
  var transcript = [];
  var started = false;
  var openedAt = 0;
  var sending = false;
  var sendBtn = null;

  function el(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function scroll(){ body.scrollTop = body.scrollHeight; }
  function botMsg(text){ body.appendChild(el('div', 'chat-msg', text)); scroll(); }
  function meMsg(text){ body.appendChild(el('div', 'chat-msg me', text)); scroll(); }
  function clearOpts(){ body.querySelectorAll('.chat-opts').forEach(function(n){ n.remove(); }); }
  function clearSummary(){ body.querySelectorAll('.chat-summary').forEach(function(n){ n.remove(); }); sendBtn = null; }
  function opts(list){
    clearOpts();
    var wrap = el('div', 'chat-opts');
    list.forEach(function(item){
      var b = el('button', null, item.label);
      b.type = 'button';
      b.addEventListener('click', function(){ wrap.remove(); meMsg(item.label); item.onClick(); });
      wrap.appendChild(b);
    });
    body.appendChild(wrap);
    scroll();
  }
  function ask(text, nextStage, placeholder){
    botMsg(text);
    stage = nextStage;
    input.placeholder = placeholder || 'Type your message…';
  }
  function start(){
    body.innerHTML = '';
    answers = {};
    pending = [];
    otherBooking = null;
    otherState = '';
    transcript = [];
    sending = false;
    stage = 'greeting';
    botMsg('Need crew for a job? Send me the date, venue and rough numbers. If you don\'t have everything yet, that\'s fine.');
    opts([
      { label: 'Book crew', onClick: function(){ answers.type = 'Get a quote / book crew'; ask('How many crew, and when? Paste it all in one go if easier.', 'quote-crew', 'e.g. 4 crew, Friday 10pm-2am'); } },
      { label: 'Pricing', onClick: function(){ answers.type = 'Pricing'; botMsg('Every job is quoted individually, no commitment. Tell me crew, date and venue and we will price it.'); stage = 'greeting'; } },
      { label: 'Ask a question', onClick: function(){ answers.type = 'Just ask a question'; ask('Go ahead, ask away.', 'question', 'Type your question…'); } }
    ]);
    input.placeholder = 'Type your message…';
  }

  /* ================= Parsing ================= */
  var WORD_NUM = {one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20};
  var DAYS = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  var DAY_ALIASES = {sun:0,sunday:0,mon:1,monday:1,tue:2,tues:2,tuesday:2,wed:3,weds:3,wednesday:3,thu:4,thur:4,thurs:4,thursday:4,fri:5,friday:5,sat:6,saturday:6};
  var MONTHS = {jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,sept:8,oct:9,nov:10,dec:11};
  var MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var KNOWN_VENUES = [
    { match: /\bex\s?cel(?:\s+london)?\b/, venue: 'ExCeL London', postcode: 'E16 1XL' },
    { match: /\b(?:the\s+)?dorchester\b/, venue: 'The Dorchester', postcode: 'W1K 1QA' },
    { match: /\bally pally\b|\balexandra palace\b/, venue: 'Alexandra Palace', postcode: 'N22 7AY' },
    { match: /\broyal albert hall\b/, venue: 'Royal Albert Hall', postcode: 'SW7 2AP' },
    { match: /\bolympia(?:\s+london)?\b/, venue: 'Olympia London', postcode: 'W14 8UX' },
    { match: /\bkoko\b/, venue: 'KOKO', postcode: 'NW1 7JE' },
    { match: /\bthe o2\b|\bo2 arena\b/, venue: 'The O2', postcode: 'SE10 0DX' },
    { match: /\bnoel coward(?:\s+theatre)?\b/, venue: 'Noël Coward Theatre', postcode: 'WC2N 4AP' },
    { match: /\broundhouse\b/, venue: 'Roundhouse', postcode: 'NW1 8EH' },
    { match: /\bhackney empire\b/, venue: 'Hackney Empire', postcode: 'E8 1EJ' }
  ];
  function titleCase(s){ return s.replace(/\b\w/g, function(c){ return c.toUpperCase(); }); }
  function fmtDate(d){ return titleCase(DAYS[d.getDay()]) + ' ' + d.getDate() + ' ' + MONTH_NAMES[d.getMonth()] + ' ' + d.getFullYear(); }
  function ordinalSuffix(n){ if (n % 100 >= 11 && n % 100 <= 13) return 'th'; return ['th','st','nd','rd'][Math.min(n % 10, 4)] || 'th'; }
  function today0(){ var d = new Date(); d.setHours(0,0,0,0); return d; }
  function addDays(d, n){ var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function daysInMonth(y, m){ return new Date(y, m + 1, 0).getDate(); }

  /* Masked working copy: matched spans become spaces, length preserved. */
  function Work(text){
    this.s = ' ' + text.toLowerCase().replace(/[’]/g, "'") + ' ';
  }
  Work.prototype.mask = function(start, len){
    this.s = this.s.slice(0, start) + new Array(len + 1).join(' ') + this.s.slice(start + len);
  };
  Work.prototype.find = function(re){
    var m = this.s.match(re);
    if (!m) return null;
    return { m: m, index: m.index, text: m[0] };
  };
  Work.prototype.findAll = function(re){
    var out = [], m, r = new RegExp(re.source, 'g');
    while ((m = r.exec(this.s)) !== null) { out.push({ m: m, index: m.index, text: m[0] }); if (m[0].length === 0) r.lastIndex++; }
    return out;
  };
  Work.prototype.take = function(hit){ if (hit) this.mask(hit.index, hit.text.length); return hit; };

  function normTime(h, m, ap){
    h = parseInt(h, 10); m = m ? parseInt(m, 10) : 0;
    if (ap) { ap = ap.toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; }
    if (h > 23 || m > 59) return null;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }
  /* One time token: 00:30, 00.30, 0030, 1800, 6pm, 6:30pm, noon, midnight, 9 */
  var TIME_TOKEN = '(?:noon|midnight|\\d{1,2}[:.]\\d{2}\\s*(?:am|pm)?|\\d{3,4}\\s*(?:am|pm)?|\\d{1,2}\\s*(?:am|pm))';
  function parseTimeToken(tok, inheritAp){
    tok = tok.trim();
    if (tok === 'noon') return '12:00';
    if (tok === 'midnight') return '00:00';
    var m = tok.match(/^(\d{1,2})[:.](\d{2})\s*(am|pm)?$/);
    if (m) return normTime(m[1], m[2], m[3] || inheritAp);
    m = tok.match(/^(\d{3,4})\s*(am|pm)?$/);
    if (m) {
      var digits = m[1].length === 3 ? '0' + m[1] : m[1];
      var hh = parseInt(digits.slice(0, 2), 10), mm = parseInt(digits.slice(2), 10);
      if (hh > 23 || mm > 59) return null;
      return normTime(hh, mm, m[2]);
    }
    m = tok.match(/^(\d{1,2})\s*(am|pm)$/);
    if (m) return normTime(m[1], 0, m[2]);
    m = tok.match(/^(\d{1,2})$/);
    if (m && inheritAp) return normTime(m[1], 0, inheritAp);
    return null;
  }
  function tokenAp(tok){ var m = tok.match(/(am|pm)\s*$/); return m ? m[1] : null; }

  function extractIdentity(w, out){
    var hit = w.find(/[\w.+-]+@[\w-]+\.[\w.]+/);
    if (hit) { out.contact = hit.text; w.take(hit); }
    if (!out.contact) {
      hit = w.find(/(\+44\s?7\d{3}|07\d{3})\s?\d{3}\s?\d{3}\b/);
      if (hit) { out.contact = hit.text.replace(/\s+/g, ' ').trim(); w.take(hit); }
    }
    hit = w.find(/\b(?:i'?m|i am|my name is|this is|name:?)\s+([a-z]+(?:\s+[a-z]+)?)\b/);
    if (hit && !/^(need|looking|after|here|just|a|the|booking|calling)$/.test(hit.m[1].split(' ')[0])) {
      out.name = titleCase(hit.m[1].trim());
      w.take(hit);
    }
    /* name beside an email/phone: "martin martin@example.com" */
    if (!out.name && out.contact) {
      var rest = w.s.replace(/\b(need|crew|book|booking|please|thanks|thank you|hi|hello|actually|my|email|number|contact|is|send|yes|no)\b/g, ' ')
        .replace(/[,.;:!?()]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (/^[a-z]+(?:\s+[a-z]+)?$/.test(rest) && rest.length > 1) out.name = titleCase(rest);
    }
  }

  function parseSegment(text){
    var w = new Work(text);
    var out = { pendings: [] };
    var hit, hits;

    /* 1. email / phone / name */
    extractIdentity(w, out);

    /* 2. postcode (last one in the segment wins), remember where it sat */
    hits = w.findAll(/\b([a-z]{1,2}\d[a-z\d]?)\s*(\d[a-z]{2})\b/);
    var postcodeIndex = -1;
    if (hits.length) {
      hit = hits[hits.length - 1];
      out.postcode = (hit.m[1] + ' ' + hit.m[2]).toUpperCase();
      postcodeIndex = hit.index;
      hits.forEach(function(h){ w.take(h); });
    }

    /* 3. times. Ranges first, every range masked so a time can never be
       re-read as a date (00.30-04.30 is not 30-04). Latest range wins. */
    var rangeRe = new RegExp('\\b(' + TIME_TOKEN + ')\\s*(?:-|–|—|to|until|till)\\s*(' + TIME_TOKEN + ')\\b');
    hits = w.findAll(rangeRe);
    var validRanges = [];
    hits.forEach(function(h){
      var endAp = tokenAp(h.m[2]);
      var start = parseTimeToken(h.m[1], tokenAp(h.m[1]) || endAp);
      var end = parseTimeToken(h.m[2], endAp);
      if (start && end) validRanges.push({ start: start, end: end, hit: h });
    });
    if (validRanges.length) {
      var last = validRanges[validRanges.length - 1];
      out.start = last.start; out.finish = last.end;
      validRanges.forEach(function(r){ w.take(r.hit); });
    }
    /* bare range 9-5: ambiguous, ask am/pm. Values over 12 are not this,
       so date-like 18-01 and time fragments 30-04 never land here. */
    if (!out.start) {
      hit = w.find(/\b(1[0-2]|[1-9])\s*(?:-|–|—|to)\s*(1[0-2]|[1-9])\b(?!\s*(?:crew|lads|guys|people|hands|stagehands))/);
      if (hit && !/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/.test(w.s.slice(hit.index + hit.text.length, hit.index + hit.text.length + 8))) {
        out.ampmRange = { a: parseInt(hit.m[1], 10), b: parseInt(hit.m[2], 10) };
        out.pendings.push({ kind: 'ampm', a: out.ampmRange.a, b: out.ampmRange.b });
        w.take(hit);
      }
    }
    /* duration: "4 hours", "for 4 hrs", "4.5 hours" */
    hit = w.find(/\b(?:for\s+)?(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/);
    if (hit) { out.duration = parseFloat(hit.m[1]); w.take(hit); }
    /* single time, with a role if named: finish 5am, start 9pm, call 22:00 */
    if (!out.start && !out.ampmRange) {
      var roleHit = w.find(new RegExp('\\b(finish|finishes|end|ends|until|till|start|starts|starting|call(?:\\s*time)?|from|at)\\s+(?:at\\s+)?(' + TIME_TOKEN + ')\\b'));
      if (roleHit) {
        var t1 = parseTimeToken(roleHit.m[2]);
        if (t1) {
          if (/^(finish|finishes|end|ends|until|till)$/.test(roleHit.m[1])) { out.finish = t1; out.timeRole = 'finish'; }
          else { out.start = t1; out.timeRole = 'start'; }
          w.take(roleHit);
        }
      }
    }
    if (!out.start && !out.finish && !out.ampmRange) {
      hit = w.find(new RegExp('\\b(' + TIME_TOKEN + ')\\b'));
      if (hit) {
        var t2 = parseTimeToken(hit.m[1]);
        /* a bare 4-digit year is not a time */
        if (t2 && !(/^\d{4}$/.test(hit.m[1].trim()) && parseInt(hit.m[1], 10) >= 2020 && parseInt(hit.m[1], 10) <= 2035)) {
          out.start = t2; out.timeRole = 'start';
          w.take(hit);
        }
      }
    }
    if (out.start && out.duration && !out.finish) {
      var sp = out.start.split(':');
      var mins = parseInt(sp[0], 10) * 60 + parseInt(sp[1], 10) + Math.round(out.duration * 60);
      out.finish = normTime(Math.floor(mins / 60) % 24, mins % 60);
    }

    /* 4. dates */
    parseDate(w, out);

    /* 5. crew */
    parseCrew(w, out);

    /* 6. job type */
    hit = w.find(/\b(get[-\s]?in|get[-\s]?out|load[-\s]?in|load[-\s]?out|fit[-\s]?up|derig|turnaround)\b/);
    if (hit) { out.need = hit.m[1].replace(/\s+/g, '-'); w.take(hit); }

    /* 7. venue: known, postcode-adjacent, or at/venue marker. Never leftover. */
    parseVenue(w, out, postcodeIndex);

    out.hasBookingFields = !!(out.crew || out.crewRange || out.date || out.start || out.finish || out.ampmRange || out.postcode || out.venue);
    out.intent = !!(out.hasBookingFields || /\b(need|book|booking|quote|crew)\b/.test(text.toLowerCase()));
    out.full = !!(out.crew && out.date && (out.venue || out.postcode) && (out.start || out.ampmRange));
    return out;
  }

  function parseDate(w, out){
    var today = today0();
    var hit;
    if ((hit = w.find(/\btomorrow\b/))) { out.date = addDays(today, 1); w.take(hit); return; }
    if ((hit = w.find(/\b(?:tonight|today)\b/))) { out.date = today; w.take(hit); return; }

    var dayNames = Object.keys(DAY_ALIASES).join('|');
    var monthNames = 'jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec';

    /* day + month, either order, optional weekday in front */
    hit = w.find(new RegExp('\\b(?:(' + dayNames + ')\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(' + monthNames + ')[a-z]*(?:\\s+(\\d{4}))?\\b')) ||
          w.find(new RegExp('\\b(?:(' + dayNames + ')\\s+)?(' + monthNames + ')[a-z]*\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(\\d{4}))?\\b'));
    if (hit) {
      var weekday = hit.m[1] ? DAY_ALIASES[hit.m[1]] : -1;
      var day = parseInt(/^\d+$/.test(hit.m[2]) ? hit.m[2] : hit.m[3], 10);
      var mon = MONTHS[/^\d+$/.test(hit.m[2]) ? hit.m[3] : hit.m[2]];
      var yr = hit.m[4] ? parseInt(hit.m[4], 10) : today.getFullYear();
      w.take(hit);
      if (day < 1 || day > daysInMonth(yr, mon)) {
        out.pendings.push({ kind: 'impossible', text: hit.text.trim() });
        return;
      }
      var d = new Date(yr, mon, day);
      if (!hit.m[4] && d < today) d.setFullYear(d.getFullYear() + 1);
      if (weekday >= 0 && d.getDay() !== weekday) { clash(out, weekday, day, d); return; }
      out.date = d;
      return;
    }
    /* slash date d/m[/y]; times are already masked, so no time fragments */
    hit = w.find(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    if (hit) {
      var sd = parseInt(hit.m[1], 10), sm = parseInt(hit.m[2], 10) - 1;
      var sy = hit.m[3] ? parseInt(hit.m[3], 10) : today.getFullYear();
      if (sy < 100) sy += 2000;
      w.take(hit);
      if (sm < 0 || sm > 11 || sd < 1 || sd > daysInMonth(sy, sm)) {
        out.pendings.push({ kind: 'impossible', text: hit.text.trim() });
        return;
      }
      var ds = new Date(sy, sm, sd);
      if (!hit.m[3] && ds < today) ds.setFullYear(ds.getFullYear() + 1);
      out.date = ds;
      return;
    }
    /* weekday + ordinal: "wednesday 18th", "wed 18th", "18th" alone */
    var wdHits = w.findAll(new RegExp('\\b(' + dayNames + ')\\b'));
    var ordHits = w.findAll(/\b(\d{1,2})(?:st|nd|rd|th)\b/);
    var weekday2 = wdHits.length ? DAY_ALIASES[wdHits[wdHits.length - 1].m[1]] : -1;
    if (ordHits.length) {
      var oh = ordHits[ordHits.length - 1];
      var od = parseInt(oh.m[1], 10);
      wdHits.forEach(function(h){ w.take(h); });
      ordHits.forEach(function(h){ w.take(h); });
      if (od < 1 || od > 31) { out.pendings.push({ kind: 'impossible', text: oh.text.trim() }); return; }
      var cand = new Date(today.getFullYear(), today.getMonth(), od);
      if (cand <= today) cand.setMonth(cand.getMonth() + 1);
      /* skip months where the day does not exist (31st in a 30-day month) */
      while (cand.getDate() !== od) cand = new Date(cand.getFullYear(), cand.getMonth() + 1, od);
      if (weekday2 >= 0 && cand.getDay() !== weekday2) { clash(out, weekday2, od, cand); return; }
      out.date = cand;
      return;
    }
    if (weekday2 >= 0) {
      wdHits.forEach(function(h){ w.take(h); });
      var d4 = new Date(today);
      do { d4 = addDays(d4, 1); } while (d4.getDay() !== weekday2);
      out.date = d4;
    }
  }
  /* Weekday and day-of-month disagree: offer the near ordinal date, the
     near weekday date, and the next date where both are true. */
  function clash(out, weekday, dayOfMonth, candidate){
    var alt = new Date(candidate);
    while (alt.getDay() !== weekday) alt = addDays(alt, 1);
    var both = null;
    var probe = new Date(candidate.getFullYear(), candidate.getMonth(), 1);
    for (var i = 0; i < 24 && !both; i++) {
      if (dayOfMonth <= daysInMonth(probe.getFullYear(), probe.getMonth())) {
        var c = new Date(probe.getFullYear(), probe.getMonth(), dayOfMonth);
        if (c > today0() && c.getDay() === weekday) both = c;
      }
      probe.setMonth(probe.getMonth() + 1);
    }
    out.date = candidate;
    out.pendings.push({
      kind: 'clash', weekday: weekday, dayOfMonth: dayOfMonth,
      options: [candidate, alt, both].filter(Boolean),
      note: 'You said ' + titleCase(DAYS[weekday]) + ' ' + dayOfMonth + ordinalSuffix(dayOfMonth) +
            '. ' + fmtDate(candidate) + ' is a ' + titleCase(DAYS[candidate.getDay()]) + '.'
    });
  }

  function parseCrew(w, out){
    var hit;
    var nouns = '(?:crew|stagehands?|hands|lads|guys|people|persons?|men|women)';
    /* range first: 2-3 crew, 2 or 3 lads -> ask */
    hit = w.find(new RegExp('\\b(\\d{1,2})\\s*(?:-|–|—|to|or)\\s*(\\d{1,2})\\s*(?:x\\s*)?' + nouns + '\\b'));
    if (hit) {
      out.crewRange = [hit.m[1], hit.m[2]];
      out.pendings.push({ kind: 'crewRange', options: [hit.m[1], hit.m[2]] });
      w.take(hit);
      return;
    }
    if ((hit = w.find(/\b(?:a\s+)?couple\s+(?:of\s+)?(?:crew|lads|guys|hands|people|stagehands)?\b/)) &&
        /\bcouple\b/.test(hit.text) && (/\b(?:crew|lads|guys|hands|people|stagehands)\b/.test(hit.text) || /\bneed\b/.test(w.s))) {
      out.crew = '2';
      w.take(hit);
      return;
    }
    var hits = w.findAll(new RegExp('\\b(\\d{1,2})\\s*(?:x\\s*)?' + nouns + '\\b'));
    if (hits.length) {
      out.crew = hits[hits.length - 1].m[1];
      hits.forEach(function(h){ w.take(h); });
      return;
    }
    hit = w.find(new RegExp('\\b(' + Object.keys(WORD_NUM).join('|') + ')\\s+' + nouns + '\\b'));
    if (hit) { out.crew = String(WORD_NUM[hit.m[1]]); w.take(hit); return; }
    hit = w.find(/\bcrew\s+(?:of\s+)?(\d{1,2})\b/);
    if (hit) { out.crew = hit.m[1]; w.take(hit); }
  }

  function parseVenue(w, out, postcodeIndex){
    /* known venue: the last one mentioned in the segment wins */
    var best = null;
    KNOWN_VENUES.forEach(function(kv){
      var hits = w.findAll(kv.match);
      hits.forEach(function(h){
        if (!best || h.index > best.hit.index) best = { kv: kv, hit: h };
        w.take(h);
      });
    });
    if (best) {
      out.venue = best.kv.venue;
      if (!out.postcode) {
        out.suggestedPostcode = best.kv.postcode;
        out.pendings.push({ kind: 'venueConfirm', venue: best.kv.venue, postcode: best.kv.postcode });
      } else if (out.postcode !== best.kv.postcode) {
        /* venue + postcode are one object: a stray postcode from another
           booking never sticks to a known venue */
        out.postcode = best.kv.postcode;
      }
      return;
    }
    /* marker: "at the roundhouse", "venue: hackney empire", "@ koko" */
    var hit = w.find(/\b(?:venue\s*(?:is|:)?|at|@|in)\s+(?:the\s+)?([a-z][a-z'&-]*(?:\s+[a-z][a-z'&-]*){0,3})/);
    if (hit) {
      var name = hit.m[1].replace(/\s+(?:on|for|please|thanks|get[-\s]?in|get[-\s]?out)$/, '').trim();
      if (name && !/^(the|a|an|night|home|work)$/.test(name)) {
        out.venue = titleCase(name);
        w.take(hit);
        return;
      }
    }
    /* postcode-adjacent: words immediately before the postcode */
    if (postcodeIndex > 0) {
      var before = w.s.slice(0, postcodeIndex).replace(/[,.;:!?()]+/g, ' ').replace(/\s+/g, ' ').trim();
      var words = before.split(' ').filter(Boolean);
      var stop = /^(need|book|booking|crew|at|in|on|for|the|a|an|venue|is|please|thanks|actually|also|and)$/;
      var picked = [];
      for (var i = words.length - 1; i >= 0 && picked.length < 4; i--) {
        if (!/^[a-z][a-z'&-]*$/.test(words[i]) || stop.test(words[i])) break;
        picked.unshift(words[i]);
      }
      if (picked.length) out.venue = titleCase(picked.join(' '));
    }
  }

  /* Split a message holding two bookings. Each segment parsed alone. */
  function splitBookings(text){
    var starts = [];
    var re = /\b(?:also\s+)?(?:need|book(?:ing)?|another\s+(?:job|booking)|second\s+(?:job|booking))\b/gi;
    var m;
    while ((m = re.exec(text)) !== null) starts.push(m.index);
    /* also split on line breaks where each line carries its own booking */
    if (starts.length < 2) {
      var lines = text.split(/\n|;/).map(function(s){ return s.trim(); }).filter(Boolean);
      if (lines.length > 1 && lines.filter(function(l){ return /\b\d{1,2}\s*(?:crew|lads|guys|hands|people)\b/i.test(l); }).length > 1) return lines;
      return [text];
    }
    var segments = [];
    for (var i = 0; i < starts.length; i++) {
      var seg = text.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : undefined).trim();
      if (seg) segments.push(seg);
    }
    /* keep any lead-in (name/contact) with the first segment */
    if (starts[0] > 0) segments[0] = text.slice(0, starts[0]).trim() + ' ' + segments[0];
    return segments.length > 1 ? segments : [text];
  }

  function parseMessage(text){
    var segments = splitBookings(text);
    var parsed = segments.map(parseSegment);
    var main = parsed[parsed.length - 1];
    var others = parsed.slice(0, -1).filter(function(p){ return p.hasBookingFields; });
    /* identity may sit in any segment; latest booking fields stay clean */
    parsed.forEach(function(p){
      if (p.name && !main.name) main.name = p.name;
      if (p.contact && !main.contact) main.contact = p.contact;
    });
    main.others = others;
    return main;
  }

  /* ================= State ================= */
  function bookingSummary(a){
    var bits = [];
    if (a.crew) bits.push(a.crew + ' crew');
    if (a.dates) bits.push(a.dates);
    if (a.start) bits.push(a.start + (a.finish ? ' to ' + a.finish : ''));
    var loc = [a.venue, a.postcode].filter(Boolean).join(', ');
    if (loc) bits.push(loc);
    if (a.need) bits.push(a.need);
    return bits.join(' · ');
  }
  function parsedSummary(p){
    return bookingSummary({
      crew: p.crew, dates: p.date ? fmtDate(p.date) : '', start: p.start, finish: p.finish,
      venue: p.venue, postcode: p.postcode || p.suggestedPostcode, need: p.need
    });
  }
  function hasBooking(a){ return !!(a.crew || a.dates || a.venue || a.postcode || a.start); }

  function queuePending(list){
    (list || []).forEach(function(p){
      /* a fresh question of the same kind replaces the old one */
      pending = pending.filter(function(q){ return q.kind !== p.kind; });
      pending.push(p);
    });
  }
  function dropPending(kind){ pending = pending.filter(function(q){ return q.kind !== kind; }); }
  function maybeNightPending(){
    if (!answers.start || !answers.dateObj) return;
    var h = parseInt(answers.start.split(':')[0], 10);
    if (h >= 6) { dropPending('night'); return; }
    if (answers.nightResolvedFor === answers.dates + ' ' + answers.start) return;
    if (!pending.some(function(q){ return q.kind === 'night'; })) {
      pending.push({ kind: 'night' });
    }
  }

  function applyParsed(p, original){
    transcript.push(original);
    answers.original = transcript.join(' | ');
    var changed = [];

    /* two bookings in one message: offer the other, never drop it */
    if (p.others && p.others.length && otherState !== 'added') {
      otherBooking = p.others[p.others.length - 1];
      otherState = '';
    }

    /* latest full booking wins as a whole; name/contact survive */
    if (p.full && hasBooking(answers)) {
      var prev = {
        crew: answers.crew, dates: answers.dates, start: answers.start, finish: answers.finish,
        venue: answers.venue, postcode: answers.postcode, need: answers.need
      };
      if (bookingSummary(prev) && bookingSummary(prev) !== parsedSummary(p) && !otherBooking) {
        otherBooking = { summary: bookingSummary(prev) };
        otherState = '';
      }
      answers.crew = ''; answers.dates = ''; answers.dateObj = null;
      answers.start = ''; answers.finish = ''; answers.duration = null;
      answers.venue = ''; answers.postcode = ''; answers.need = '';
      answers.nightResolvedFor = '';
      pending = pending.filter(function(q){ return q.kind === 'impossible'; });
    }

    if (p.hasBookingFields || p.intent) answers.type = 'Get a quote / book crew';
    if (p.crew && p.crew !== answers.crew) { answers.crew = p.crew; changed.push('crew'); }
    if (p.date) {
      answers.dateObj = p.date;
      answers.dates = fmtDate(p.date);
      changed.push('date');
    }
    if (p.timeRole === 'finish' && p.finish && !p.start) {
      if (answers.finish !== p.finish) { answers.finish = p.finish; changed.push('finish'); }
    } else if (p.timeRole === 'start' && p.start && !p.finish) {
      if (answers.start !== p.start) { answers.start = p.start; changed.push('start'); }
    } else {
      if (p.start && p.start !== answers.start) { answers.start = p.start; changed.push('start'); }
      if (p.finish && p.finish !== answers.finish) { answers.finish = p.finish; changed.push('finish'); }
    }
    if (p.duration) {
      answers.duration = p.duration;
      if (answers.start && !answers.finish) {
        var sp = answers.start.split(':');
        var mins = parseInt(sp[0], 10) * 60 + parseInt(sp[1], 10) + Math.round(p.duration * 60);
        answers.finish = normTime(Math.floor(mins / 60) % 24, mins % 60);
      }
    }
    /* venue + postcode replace together */
    if (p.venue) {
      if (p.venue !== answers.venue || (p.postcode || '') !== (answers.postcode || '')) changed.push('venue');
      answers.venue = p.venue;
      answers.postcode = p.postcode || '';
      if (!p.postcode && !p.suggestedPostcode) dropPending('venueConfirm');
    } else if (p.postcode && p.postcode !== answers.postcode) {
      answers.postcode = p.postcode;
      dropPending('venueConfirm');
      changed.push('postcode');
    }
    if (p.need) answers.need = p.need;
    if (p.name) answers.name = p.name;
    if (p.contact) answers.contact = p.contact;

    queuePending(p.pendings);
    if (p.date && !p.pendings.some(function(q){ return q.kind === 'impossible'; })) dropPending('impossible');
    if (p.date || p.start) maybeNightPending();
    answers.location = [answers.venue, answers.postcode].filter(Boolean).join(', ');
    return changed;
  }

  /* ================= Pending questions ================= */
  function presentPending(){
    var q = pending[0];
    if (!q) return false;
    stage = 'pending-' + q.kind;
    if (q.kind === 'clash') {
      botMsg('Date check: ' + q.note + ' Which one?');
      opts(q.options.map(function(d){
        return { label: fmtDate(d), onClick: function(){ resolveClash(d); } };
      }));
    } else if (q.kind === 'night') {
      var d = answers.dateObj;
      var next = addDays(d, 1);
      botMsg('Early hours check: is that ' + answers.start + ' on ' + fmtDate(d) + ' (the night before), or ' +
             titleCase(DAYS[d.getDay()]) + ' night into ' + fmtDate(next) + '?');
      opts([
        { label: answers.start + ' on ' + fmtDate(d), onClick: function(){ resolveNight(false); } },
        { label: titleCase(DAYS[d.getDay()]) + ' night into ' + fmtDate(next), onClick: function(){ resolveNight(true); } }
      ]);
    } else if (q.kind === 'ampm') {
      botMsg('Is that ' + q.a + 'am to ' + q.b + 'pm, or ' + q.a + 'pm to ' + q.b + 'am?');
      opts([
        { label: q.a + 'am-' + q.b + 'pm', onClick: function(){ resolveAmpm('am', 'pm'); } },
        { label: q.a + 'pm-' + q.b + 'am', onClick: function(){ resolveAmpm('pm', 'am'); } }
      ]);
    } else if (q.kind === 'crewRange') {
      botMsg('How many crew exactly, ' + q.options[0] + ' or ' + q.options[1] + '?');
      opts(q.options.map(function(n){
        return { label: n + ' crew', onClick: function(){ answers.crew = n; dropPending('crewRange'); afterResolve(); } };
      }));
    } else if (q.kind === 'impossible') {
      ask('That date does not exist (' + q.text + '). What date is the job?', 'pending-impossible', 'e.g. Wednesday 18th');
    } else if (q.kind === 'venueConfirm') {
      botMsg('Just to confirm the venue: ' + q.venue + ', ' + q.postcode + '?');
      opts([
        { label: 'Yes, ' + q.venue, onClick: function(){
            answers.postcode = q.postcode;
            answers.location = [answers.venue, answers.postcode].filter(Boolean).join(', ');
            dropPending('venueConfirm');
            afterResolve();
          } },
        { label: 'No, different venue', onClick: function(){
            answers.venue = ''; answers.postcode = ''; answers.location = '';
            dropPending('venueConfirm');
            ask('No problem, which venue and postcode?', 'quote-location', 'Venue and postcode');
          } }
      ]);
    }
    return true;
  }
  function resolveClash(d){
    answers.dateObj = d;
    answers.dates = fmtDate(d);
    dropPending('clash');
    maybeNightPending();
    afterResolve();
  }
  function resolveNight(intoNextDay){
    if (intoNextDay && answers.dateObj) {
      answers.dateObj = addDays(answers.dateObj, 1);
      answers.dates = fmtDate(answers.dateObj);
    }
    answers.nightResolvedFor = answers.dates + ' ' + answers.start;
    dropPending('night');
    afterResolve();
  }
  function resolveAmpm(aAp, bAp){
    var q = pending.filter(function(x){ return x.kind === 'ampm'; })[0];
    if (!q) return;
    answers.start = normTime(q.a, 0, aAp);
    answers.finish = normTime(q.b, 0, bAp);
    dropPending('ampm');
    maybeNightPending();
    afterResolve();
  }
  function afterResolve(){
    var line = bookingSummary(answers);
    if (line) botMsg('Got it: ' + line + '.');
    nextMissing();
  }

  /* Typed answers to the pending question. Returns true if consumed. */
  function handlePendingText(text, p){
    var q = pending[0];
    if (!q) return false;
    var low = text.toLowerCase().trim();
    if (q.kind === 'clash') {
      var pick = null;
      q.options.forEach(function(d){
        var dayName = DAYS[d.getDay()];
        var monName = MONTH_NAMES[d.getMonth()].toLowerCase();
        if (new RegExp('\\b(' + dayName + '|' + dayName.slice(0, 3) + ')\\b').test(low) &&
            (low.indexOf(monName) >= 0 || new RegExp('\\b' + d.getDate() + '(?:st|nd|rd|th)?\\b').test(low) || q.options.filter(function(x){ return x.getDay() === d.getDay(); }).length === 1)) pick = d;
        else if (low.indexOf(monName) >= 0 && new RegExp('\\b' + d.getDate() + '(?:st|nd|rd|th)?\\b').test(low)) pick = d;
        else if (new RegExp('^' + d.getDate() + '(?:st|nd|rd|th)?$').test(low)) pick = d;
      });
      if (!pick && p.date && !p.pendings.some(function(x){ return x.kind === 'clash'; })) pick = p.date;
      if (pick) { resolveClash(pick); return true; }
      return false;
    }
    if (q.kind === 'night') {
      var d = answers.dateObj;
      if (/\bnight before\b|\binto (?:the )?(?:morning|same)\b/.test(low) ||
          new RegExp('\\b' + DAYS[addDays(d, -1).getDay()] + '\\b.*\\bnight\\b').test(low) ||
          new RegExp('\\b' + DAYS[d.getDay()] + '\\s+(?:morning|early)\\b').test(low)) { resolveNight(false); return true; }
      if (new RegExp('\\b' + DAYS[d.getDay()] + '\\b.*\\bnight\\b').test(low) ||
          new RegExp('\\binto\\s+' + DAYS[addDays(d, 1).getDay()] + '\\b').test(low) ||
          /\bnext (?:day|morning)\b/.test(low)) { resolveNight(true); return true; }
      if (/^(?:the )?first( one)?$/.test(low)) { resolveNight(false); return true; }
      if (/^(?:the )?second( one)?$/.test(low)) { resolveNight(true); return true; }
      return false;
    }
    if (q.kind === 'ampm') {
      if (/\bday(?:time)?\b/.test(low) || new RegExp(q.a + '\\s*am').test(low) || /^am\b/.test(low)) { resolveAmpm('am', 'pm'); return true; }
      if (/\bnight\b/.test(low) || new RegExp(q.a + '\\s*pm').test(low) || /^pm\b/.test(low)) { resolveAmpm('pm', 'am'); return true; }
      return false;
    }
    if (q.kind === 'crewRange') {
      var m = low.match(/\b(\d{1,2})\b/);
      var word = low.match(new RegExp('\\b(' + Object.keys(WORD_NUM).join('|') + ')\\b'));
      var n = m ? m[1] : (word ? String(WORD_NUM[word[1]]) : null);
      if (n && q.options.indexOf(n) >= 0) { answers.crew = n; dropPending('crewRange'); afterResolve(); return true; }
      if (n && p.crew === n) { answers.crew = n; dropPending('crewRange'); afterResolve(); return true; }
      return false;
    }
    if (q.kind === 'impossible') {
      if (p.date && !p.pendings.some(function(x){ return x.kind === 'impossible'; })) {
        dropPending('impossible');
        return false; /* fall through: applyParsed sets the new date */
      }
      return false;
    }
    if (q.kind === 'venueConfirm') {
      if (/^(yes|yeah|yep|correct|that'?s right|right)\b/.test(low)) {
        answers.postcode = q.postcode;
        answers.location = [answers.venue, answers.postcode].filter(Boolean).join(', ');
        dropPending('venueConfirm');
        afterResolve();
        return true;
      }
      if (/^(no|nope|wrong|different)\b/.test(low)) {
        answers.venue = ''; answers.postcode = ''; answers.location = '';
        dropPending('venueConfirm');
        ask('No problem, which venue and postcode?', 'quote-location', 'Venue and postcode');
        return true;
      }
      return false;
    }
    return false;
  }

  /* ================= Flow ================= */
  function respond(changed){
    clearSummary();
    var line = bookingSummary(answers);
    if (line && changed && changed.length) botMsg('Got it: ' + line + '.');
    nextMissing();
  }
  function nextMissing(){
    if (pending.length) { presentPending(); return; }
    var isBooking = answers.type === 'Get a quote / book crew' || hasBooking(answers);
    if (isBooking) {
      if (!answers.crew) { ask('How many crew do you need?', 'quote-crew', 'e.g. 4'); return; }
      if (!answers.dates) { ask('What date is the job?', 'quote-dates', 'e.g. Wednesday 18th'); return; }
      if (!answers.venue && !answers.postcode) { ask('Where is the job? Venue and postcode if you have it.', 'quote-location', 'e.g. ExCeL London'); return; }
      if (!answers.start) { ask('What time? Start and finish if you know them.', 'quote-times', 'e.g. 00:30-04:30'); return; }
    }
    if (!answers.name && !answers.contact) { ask('Your name and best email or WhatsApp number?', 'identity', 'e.g. Martin, martin@example.com'); return; }
    if (!answers.name) { ask('And your name?', 'identity-name', 'Your name'); return; }
    if (!answers.contact) { ask('Best email or WhatsApp number for you, ' + answers.name.split(' ')[0] + '?', 'identity-contact', 'Email or WhatsApp number'); return; }
    if (otherBooking && otherState === '') {
      otherState = 'offered';
      stage = 'other-booking';
      botMsg('I also saw another booking: ' + (otherBooking.summary || parsedSummary(otherBooking)) + '. Add it as a second job?');
      opts([
        { label: 'Add second job', onClick: function(){ otherState = 'added'; showSummary(); } },
        { label: 'Just this one', onClick: function(){ otherState = 'declined'; showSummary(); } }
      ]);
      return;
    }
    showSummary();
  }

  function escapeHtml(s){
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function showSummary(){
    if (pending.length) { presentPending(); return; }
    clearSummary();
    var card = el('div', 'chat-summary');
    var rows = [];
    if (answers.crew) rows.push(['Crew', answers.crew]);
    if (answers.dates) rows.push(['Date', answers.dates]);
    if (answers.start) rows.push(['Times', answers.start + (answers.finish ? ' to ' + answers.finish : '')]);
    if (answers.duration && !answers.finish) rows.push(['Duration', answers.duration + ' hours']);
    if (answers.venue) rows.push(['Venue', answers.venue]);
    if (answers.postcode) rows.push(['Postcode', answers.postcode]);
    if (answers.need) rows.push(['Job', answers.need]);
    if (otherBooking && otherState === 'added') rows.push(['Second job', otherBooking.summary || parsedSummary(otherBooking)]);
    if (answers.question) rows.push(['Question', answers.question]);
    if (!rows.length && answers.original) rows.push(['Details', answers.original]);
    rows.push(['Name', answers.name || '']);
    rows.push(['Contact', answers.contact || '']);
    var html = '<b>Check this looks right</b>';
    rows.forEach(function(r){ html += '<div class="row"><strong>' + r[0] + '</strong><span>' + escapeHtml(r[1]) + '</span></div>'; });
    if (otherBooking && otherState === 'declined') {
      html += '<div class="note">Other booking mentioned, not added: ' + escapeHtml(otherBooking.summary || parsedSummary(otherBooking)) + '.</div>';
    }
    card.innerHTML = html;
    sendBtn = el('button', 'send', 'Send to Dorado Crew');
    sendBtn.type = 'button';
    sendBtn.addEventListener('click', function(){ sendChat(sendBtn); });
    card.appendChild(sendBtn);
    var again = el('button', 'again', 'Start again');
    again.type = 'button';
    again.addEventListener('click', start);
    card.appendChild(again);
    body.appendChild(card);
    scroll();
    stage = 'done';
    input.placeholder = 'Type a correction…';
  }
  function sendChat(btn){
    var honey = document.getElementById('chatHoney');
    if (sending) return;
    if (pending.length) { botMsg('One thing to confirm first.'); presentPending(); return; }
    if (honey && honey.value) return;
    var wait = openedAt ? 3000 - (Date.now() - openedAt) : 0;
    if (wait > 0) { if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; } setTimeout(function(){ sendChat(btn); }, wait + 50); return; }
    sending = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
    var lines = [];
    lines.push('Name: ' + answers.name);
    lines.push('Contact: ' + answers.contact);
    lines.push('What they need: ' + (answers.type || ''));
    if (answers.crew) lines.push('Crew: ' + answers.crew);
    if (answers.dates) lines.push('Dates: ' + answers.dates);
    if (answers.start) lines.push('Times: ' + answers.start + (answers.finish ? '-' + answers.finish : ''));
    if (answers.duration) lines.push('Duration: ' + answers.duration + ' hours');
    if (answers.location) lines.push('Location: ' + answers.location);
    if (answers.need) lines.push('Job: ' + answers.need);
    if (otherBooking) lines.push((otherState === 'added' ? 'Second job: ' : 'Other booking mentioned (not added): ') + (otherBooking.summary || parsedSummary(otherBooking)));
    if (answers.question) lines.push('Question: ' + answers.question);
    if (answers.original) lines.push('Original messages: ' + answers.original);
    var payload = {
      access_key: '0879e20b-e45c-4260-a3b3-17f41b67b61d',
      subject: 'New chat enquiry , doradocrew.com',
      from_name: 'Dorado Crew website chat',
      replyto: /@/.test(answers.contact || '') ? answers.contact : '',
      name: answers.name,
      contact: answers.contact,
      enquiry_type: answers.type || '',
      crew: answers.crew || '',
      dates: answers.dates || '',
      times: answers.start ? answers.start + (answers.finish ? '-' + answers.finish : '') : '',
      venue: answers.venue || '',
      postcode: answers.postcode || '',
      location: answers.location || '',
      job: answers.need || '',
      second_booking: otherBooking && otherState === 'added' ? (otherBooking.summary || parsedSummary(otherBooking)) : '',
      other_booking_mentioned: otherBooking && otherState !== 'added' ? (otherBooking.summary || parsedSummary(otherBooking)) : '',
      question: answers.question || '',
      original_message: answers.original || '',
      message: lines.join('\n')
    };
    var controller = ('AbortController' in window) ? new AbortController() : null;
    var timer = controller ? setTimeout(function(){ controller.abort(); }, 12000) : null;
    fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      signal: controller ? controller.signal : undefined,
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function(r){ return r.json().then(function(data){ if (!r.ok || !data || (data.success !== true && data.success !== 'true')) throw new Error('send failed'); return data; }); }).then(function(){
      var first = (answers.name || '').split(' ')[0];
      botMsg('Thanks ' + first + ', sent. We will get back to you shortly, usually the same day.');
      stage = 'sent';
      sending = false;
      if (btn) btn.textContent = 'Sent';
    }).catch(function(){
      sending = false;
      var mailto = 'mailto:hello@doradocrew.com?subject=' + encodeURIComponent('New chat enquiry , doradocrew.com') + '&body=' + encodeURIComponent(lines.join('\n'));
      var wa = 'https://wa.me/447908221647?text=' + encodeURIComponent(lines.join('\n'));
      var p = el('div', 'chat-msg', 'Could not send automatically. Your details are saved above. Tap WhatsApp or email and they will be filled in for you.');
      var a = document.createElement('a');
      a.href = wa; a.textContent = 'Send on WhatsApp'; a.style.fontWeight = '600'; a.target = '_blank'; a.rel = 'noopener';
      var b = document.createElement('a');
      b.href = mailto; b.textContent = 'Send by email'; b.style.fontWeight = '600';
      p.appendChild(document.createElement('br')); p.appendChild(a);
      p.appendChild(document.createElement('br')); p.appendChild(b);
      body.appendChild(p);
      scroll();
      if (btn) { btn.disabled = false; btn.textContent = 'Try sending again'; }
    }).then(function(){ if (timer) clearTimeout(timer); });
  }

  var COMMANDS = /^(send|send it|yes|yeah|yep|no|nope|confirm|correct|that'?s right|start again|restart|cancel|help|pricing|price|cost|how much)\.?$/i;
  form.addEventListener('submit', function(e){
    e.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    meMsg(text);
    input.value = '';
    clearOpts();
    var low = text.toLowerCase();

    if (stage === 'sent') { botMsg('That one is already sent. For changes, WhatsApp or email us and we will sort it.'); return; }
    if (/^(start again|restart|cancel)\.?$/i.test(text)) { start(); return; }
    if (stage === 'done' && /^(send|send it|yes|confirm|correct|that'?s right)\.?$/i.test(text)) { sendChat(sendBtn); return; }
    if (stage === 'other-booking') {
      if (/^(yes|yeah|yep|add|add it|add second( job)?|both)\b/i.test(text)) { otherState = 'added'; showSummary(); return; }
      if (/^(no|nope|just this( one)?|only this)\b/i.test(text)) { otherState = 'declined'; showSummary(); return; }
    }

    /* bare commands are never names, venues or questions */
    if (COMMANDS.test(text) && !pending.length && !/pricing|price|cost|how much/i.test(text)) {
      botMsg('Tell me the job details, or tap Book crew to start.');
      return;
    }

    var p = parseMessage(text);

    /* identity out of turn: capture it, then re-ask the pending question */
    if (pending.length && (p.name || p.contact) && !p.hasBookingFields) {
      if (p.name) answers.name = p.name;
      if (p.contact) answers.contact = p.contact;
      transcript.push(text); answers.original = transcript.join(' | ');
      botMsg('Thanks' + (answers.name ? ', ' + answers.name.split(' ')[0] : '') + '. Back to this:');
      presentPending();
      return;
    }
    /* typed answer to the pending question (identity in same message kept) */
    if (pending.length && handlePendingText(text, p)) {
      if (p.name) answers.name = p.name;
      if (p.contact) answers.contact = p.contact;
      transcript.push(text); answers.original = transcript.join(' | ');
      return;
    }
    if (pending.length && COMMANDS.test(text)) { presentPending(); return; }

    /* named-field corrections */
    var corr = low.match(/\bmake it\s+(\d{1,2})\b/) || low.match(/\bcrew\s+(?:to\s+)?(\d{1,2})\b/);
    if (corr && answers.crew) {
      answers.crew = corr[1];
      dropPending('crewRange');
      transcript.push(text); answers.original = transcript.join(' | ');
      respond(['crew']);
      return;
    }
    if (/\bone more\b/.test(low) && answers.crew) {
      answers.crew = String(parseInt(answers.crew, 10) + 1);
      transcript.push(text); answers.original = transcript.join(' | ');
      respond(['crew']);
      return;
    }
    if (/\bone less\b/.test(low) && answers.crew && parseInt(answers.crew, 10) > 1) {
      answers.crew = String(parseInt(answers.crew, 10) - 1);
      transcript.push(text); answers.original = transcript.join(' | ');
      respond(['crew']);
      return;
    }

    if (/pricing|price|cost|how much/i.test(text) && !p.hasBookingFields) {
      botMsg('Every job is quoted individually, no commitment. Tell me crew, date and venue and we will price it.');
      if (!hasBooking(answers)) stage = 'greeting';
      else nextMissing();
      return;
    }

    var changed = applyParsed(p, text);

    /* plain answers to the question just asked */
    if (!p.hasBookingFields && !p.name && !p.contact && !COMMANDS.test(text)) {
      if (stage === 'quote-location' && text.length > 2) {
        answers.venue = titleCase(text.replace(/\s+/g, ' '));
        answers.postcode = '';
        answers.location = answers.venue;
        respond(['venue']); return;
      }
      if (stage === 'quote-crew') {
        var bare = text.match(/^\s*(\d{1,2})\s*$/) || text.toLowerCase().match(new RegExp('^\\s*(' + Object.keys(WORD_NUM).join('|') + ')\\s*$'));
        if (bare) {
          answers.crew = /^\d+$/.test(bare[1]) ? bare[1] : String(WORD_NUM[bare[1]]);
          respond(['crew']); return;
        }
      }
      if (stage === 'identity' || stage === 'identity-name') {
        if (!answers.name && text.split(/\s+/).length <= 4) answers.name = titleCase(text);
        else if (!answers.contact) answers.contact = text;
        nextMissing(); return;
      }
      if (stage === 'identity-contact') { answers.contact = text; nextMissing(); return; }
      if (stage === 'question' || stage === 'greeting') {
        if (p.intent) { respond(changed); return; }
        answers.question = answers.question ? answers.question + ' ' + text : text;
        answers.type = answers.type || 'Just ask a question';
        nextMissing(); return;
      }
    }
    if (p.hasBookingFields || p.name || p.contact || p.intent) { respond(changed); return; }
    answers.question = answers.question ? answers.question + ' ' + text : text;
    nextMissing();
  });

  function openChat(){
    openedAt = Date.now();
    panel.hidden = false;
    launch.setAttribute('aria-expanded', 'true');
    if (!started) { started = true; start(); }
    input.focus();
  }
  function closeChat(){
    panel.hidden = true;
    launch.setAttribute('aria-expanded', 'false');
  }
  launch.addEventListener('click', function(){ if (panel.hidden) openChat(); else closeChat(); });
  closeBtn.addEventListener('click', closeChat);
})();
