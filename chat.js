/* Dorado Crew shared chat bot: homepage, phone homepage (/mobile/) and the 7 service pages.
   Markup (#chatLaunch/#chatPanel) lives in each page, styles in chat.css.
   Free-text first: details accumulate across messages, latest correction wins,
   bot asks only for what is missing. Sends via FormSubmit's random-string
   endpoint; mailto fallback to hello@doradocrew.com stays. */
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
    transcript = [];
    sending = false;
    stage = 'greeting';
    botMsg('Hi, what do you need? Paste the job details if you have them.');
    opts([
      { label: 'Book crew', onClick: function(){ answers.type = 'Get a quote / book crew'; ask('How many crew, and when? Paste it all in one go if easier.', 'quote-crew', 'e.g. 4 crew, Friday 10pm-2am'); } },
      { label: 'Pricing', onClick: function(){ answers.type = 'Pricing'; botMsg('Every job is quoted individually, no commitment. Tell me crew, date and venue and we will price it.'); stage = 'greeting'; } },
      { label: 'Ask a question', onClick: function(){ answers.type = 'Just ask a question'; ask('Go ahead, ask away.', 'question', 'Type your question…'); } }
    ]);
    input.placeholder = 'Type your message…';
  }

  /* ---- Parsing ---- */
  var WORD_NUM = {one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20};
  var DAYS = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  var MONTHS = {jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,sept:8,oct:9,nov:10,dec:11};
  var MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var KNOWN_VENUES = [
    { match: /\bex\s?cel\b/i, venue: 'ExCeL London', postcode: 'E16 1XL' },
    { match: /\bdorchester\b/i, venue: 'The Dorchester', postcode: 'W1K 1QA' },
    { match: /\bally pally\b|\balexandra palace\b/i, venue: 'Alexandra Palace', postcode: 'N22 7AY' },
    { match: /\broyal albert hall\b/i, venue: 'Royal Albert Hall', postcode: 'SW7 2AP' },
    { match: /\bolympia\b/i, venue: 'Olympia London', postcode: 'W14 8UX' },
    { match: /\bkoko\b/i, venue: 'KOKO', postcode: 'NW1 7JE' },
    { match: /\bthe o2\b|\bo2 arena\b/i, venue: 'The O2', postcode: 'SE10 0DX' },
    { match: /\bnoel coward\b/i, venue: 'Noël Coward Theatre', postcode: 'WC2N 4AP' }
  ];
  function fmtDate(d){ return DAYS[d.getDay()].charAt(0).toUpperCase() + DAYS[d.getDay()].slice(1) + ' ' + d.getDate() + ' ' + MONTH_NAMES[d.getMonth()] + ' ' + d.getFullYear(); }
  function normTime(h, m, ap){
    h = parseInt(h, 10); m = m ? parseInt(m, 10) : 0;
    if (ap) { ap = ap.toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; }
    if (h > 23 || m > 59) return null;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }
  function titleCase(s){ return s.replace(/\b\w/g, function(c){ return c.toUpperCase(); }); }

  function parseBooking(text){
    var t = ' ' + text.trim() + ' ';
    var low = t.toLowerCase();
    var out = {};
    var m;
    /* contact details, wherever they appear */
    m = t.match(/[\w.+-]+@[\w-]+\.[\w.]+/);
    if (m) { out.contact = m[0]; t = t.replace(m[0], ' '); low = t.toLowerCase(); }
    if (!out.contact) {
      m = t.match(/(\+44\s?7\d{3}|07\d{3})\s?\d{3}\s?\d{3}\b/);
      if (m) { out.contact = m[0].replace(/\s+/g, ' ').trim(); t = t.replace(m[0], ' '); low = t.toLowerCase(); }
    }
    m = t.match(/\b(?:i'?m|i am|my name is|this is|name:?)\s+([A-Za-z]+(?:\s+[A-Za-z]+)?)\b/i);
    if (m && !/^(need|looking|after|here|just|a|the)$/i.test(m[1].split(' ')[0])) {
      out.name = titleCase(m[1].trim());
      t = t.replace(m[0], ' '); low = t.toLowerCase();
    }
    /* postcode */
    m = t.match(/\b([A-Za-z]{1,2}\d[A-Za-z\d]?)\s*(\d[A-Za-z]{2})\b/);
    if (m) { out.postcode = (m[1] + ' ' + m[2]).toUpperCase(); t = t.replace(m[0], ' '); low = t.toLowerCase(); }
    /* crew: "2crew", "4 crew", "crew of 4", "two crew", bare "2" */
    m = low.match(/\b(\d{1,2})\s*(?:x\s*)?(?:crew|stagehands?|hands|people|persons?)\b/) || low.match(/\bcrew(?:\s+of|:)?\s*(\d{1,2})\b/);
    if (m) out.crew = m[1];
    else {
      var wm = low.match(new RegExp('\\b(' + Object.keys(WORD_NUM).join('|') + ')\\s+(?:crew|stagehands?|hands|people)\\b'));
      if (wm) out.crew = String(WORD_NUM[wm[1]]);
      else if (/^\s*(\d{1,2})\s*$/.test(text)) out.crew = text.trim();
      else if (new RegExp('^\\s*(' + Object.keys(WORD_NUM).join('|') + ')\\s*$', 'i').test(text)) out.crew = String(WORD_NUM[text.trim().toLowerCase()]);
    }
    if (out.crew) { t = t.replace(new RegExp('\\b(?:\\d{1,2}|' + Object.keys(WORD_NUM).join('|') + ')\\s*(?:x\\s*)?(?:crew|stagehands?|hands|people|persons?)\\b', 'i'), ' '); low = t.toLowerCase(); }
    /* times: range, or single start time */
    m = low.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:-|–|—|to|until|till)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/);
    if (m && (m[2] || m[3] || m[5] || m[6] || parseInt(m[1],10) > 12 || parseInt(m[4],10) > 12)) {
      var endAp = m[6], startAp = m[3] || (endAp && parseInt(m[1],10) <= 12 && parseInt(m[4],10) <= 12 ? endAp : null);
      var s = normTime(m[1], m[2], startAp), e = normTime(m[4], m[5], endAp);
      if (s && e) { out.times = s + '-' + e; t = t.replace(m[0], ' '); low = t.toLowerCase(); }
    }
    if (!out.times) {
      m = low.match(/\b(?:at|from|start(?:s|ing)?)?\s*(\d{1,2})[:.](\d{2})\s*(am|pm)?\b/) || low.match(/\b(\d{1,2})\s*(am|pm)\b/);
      if (m) {
        var st = m[3] !== undefined && m[2] && m[2].length === 2 ? normTime(m[1], m[2], m[3]) : normTime(m[1], 0, m[2]);
        if (st) { out.times = st; t = t.replace(m[0], ' '); low = t.toLowerCase(); }
      }
    }
    /* date */
    var today = new Date(); today.setHours(0,0,0,0);
    var weekday = -1;
    DAYS.forEach(function(d, i){ if (new RegExp('\\b' + d + '\\b').test(low)) weekday = i; });
    var ordinal = low.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/);
    var dayMonth = low.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\b/) || low.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
    var slash = low.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
    if (/\btomorrow\b/.test(low)) { var d1 = new Date(today); d1.setDate(d1.getDate() + 1); out.date = d1; t = t.replace(/tomorrow/i, ' '); }
    else if (/\btonight\b|\btoday\b/.test(low)) { out.date = new Date(today); t = t.replace(/tonight|today/i, ' '); }
    else if (dayMonth) {
      var day = parseInt(/^\d+$/.test(dayMonth[1]) ? dayMonth[1] : dayMonth[2], 10);
      var mon = MONTHS[/^\d+$/.test(dayMonth[1]) ? dayMonth[2] : dayMonth[1]];
      var d2 = new Date(today.getFullYear(), mon, day);
      if (d2 < today) d2.setFullYear(d2.getFullYear() + 1);
      out.date = d2; t = t.replace(dayMonth[0], ' ');
    } else if (slash && parseInt(slash[2],10) <= 12) {
      var yr = slash[3] ? parseInt(slash[3],10) : today.getFullYear();
      if (yr < 100) yr += 2000;
      var ds = new Date(yr, parseInt(slash[2],10) - 1, parseInt(slash[1],10));
      if (!slash[3] && ds < today) ds.setFullYear(ds.getFullYear() + 1);
      out.date = ds; t = t.replace(slash[0], ' ');
    } else if (ordinal) {
      var od = parseInt(ordinal[1], 10);
      var d3 = new Date(today.getFullYear(), today.getMonth(), od);
      if (d3 <= today) d3.setMonth(d3.getMonth() + 1);
      out.date = d3;
      if (weekday >= 0 && d3.getDay() !== weekday) {
        out.dateAmbiguous = true;
        var alt = new Date(d3);
        while (alt.getDay() !== weekday) alt.setDate(alt.getDate() + 1);
        out.dateAlt = alt;
        out.dateNote = 'You said ' + titleCase(DAYS[weekday]) + ' ' + od + 'th. ' + fmtDate(d3) + ' is a ' + titleCase(DAYS[d3.getDay()]) + ', the ' + titleCase(DAYS[weekday]) + ' is ' + fmtDate(alt) + '.';
      }
      t = t.replace(new RegExp('\\b(?:' + DAYS.join('|') + ')\\b', 'i'), ' ').replace(ordinal[0], ' ');
    } else if (weekday >= 0) {
      var d4 = new Date(today);
      do { d4.setDate(d4.getDate() + 1); } while (d4.getDay() !== weekday);
      out.date = d4; t = t.replace(new RegExp('\\b(?:' + DAYS.join('|') + ')\\b', 'i'), ' ');
    }
    low = t.toLowerCase();
    /* job type */
    var jobM = low.match(/\b(get[-\s]?in|get[-\s]?out|load[-\s]?in|load[-\s]?out|fit[-\s]?up|derig)\b/);
    if (jobM) { out.need = jobM[1].replace(/\s+/g, '-').toLowerCase(); t = t.replace(jobM[0], ' '); low = t.toLowerCase(); }
    /* known venue */
    KNOWN_VENUES.forEach(function(kv){
      if (!out.venue && kv.match.test(t)) {
        out.venue = kv.venue;
        if (!out.postcode) { out.suggestedPostcode = kv.postcode; out.venueConfirm = true; }
        t = t.replace(kv.match, ' '); low = t.toLowerCase();
      }
    });
    /* leftover words = venue, only when it looks like a booking message */
    var bookingSignal = !!(out.crew || out.date || out.times || out.postcode || out.venue || /\b(need|book|quote|crew|venue)\b/i.test(text));
    if (!out.venue && bookingSignal) {
      var venue = t.replace(/\b(need|needed|want|wanted|book|booking|quote|please|thanks|thank you|hi|hello|actually|sorry|no wait|change|changed|make it|instead|correction|crew|for|at|on|in|the job|job|venue|is|it|a|an)\b/gi, ' ')
        .replace(/[,.;:!?()]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (venue && venue.length > 2 && !/^\d+$/.test(venue) && venue.toLowerCase() !== (out.name || '').toLowerCase()) {
        out.venue = titleCase(venue);
      }
    }
    /* name left beside an email/phone: "Martin martin@example.com" */
    if (!out.name && out.contact) {
      var rest = t.replace(/\b(need|crew|book|please|thanks|hi|hello|actually|my|email|number|contact|is)\b/gi, ' ')
        .replace(/[,.;:!?()]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (/^[A-Za-z]+(?:\s+[A-Za-z]+)?$/.test(rest) && rest.length > 1) {
        out.name = titleCase(rest);
        if (out.venue && out.venue.toLowerCase() === out.name.toLowerCase()) delete out.venue;
      }
    }
    out.intent = !!(bookingSignal || out.crew || out.date || out.times || out.postcode);
    out.hasBookingFields = !!(out.crew || out.date || out.times || out.postcode || out.venue);
    return out;
  }

  /* ---- Accumulate: latest correction wins, nothing resets ---- */
  function merge(p, original){
    transcript.push(original);
    var changed = [];
    if (p.hasBookingFields || p.intent) answers.type = 'Get a quote / book crew';
    if (p.crew && p.crew !== answers.crew) { answers.crew = p.crew; changed.push('crew'); }
    if (p.date) {
      answers.dates = fmtDate(p.date);
      answers.dateNote = p.dateNote || '';
      answers.dateAlt = p.dateAlt ? fmtDate(p.dateAlt) : '';
      changed.push('date');
    }
    if (p.times && p.times !== answers.times) { answers.times = p.times; changed.push('times'); }
    if (p.venue && p.venue !== answers.venue) { answers.venue = p.venue; changed.push('venue'); }
    if (p.postcode && p.postcode !== answers.postcode) { answers.postcode = p.postcode; changed.push('postcode'); }
    if (p.venueConfirm && !answers.postcode) answers.venueConfirm = { venue: p.venue, postcode: p.suggestedPostcode };
    if (answers.postcode) answers.venueConfirm = null;
    if (answers.venue || answers.postcode) answers.location = [answers.venue, answers.postcode].filter(Boolean).join(', ');
    if (p.need) answers.need = p.need;
    if (p.name) answers.name = p.name;
    if (p.contact) answers.contact = p.contact;
    answers.original = transcript.join(' | ');
    return changed;
  }
  function summaryLine(){
    var bits = [];
    if (answers.crew) bits.push(answers.crew + ' crew');
    if (answers.dates) bits.push(answers.dates);
    if (answers.times) bits.push(answers.times.replace('-', ' to '));
    if (answers.location) bits.push(answers.location);
    if (answers.need) bits.push(answers.need);
    return bits.join(' · ');
  }

  function respond(changed, p){
    clearSummary();
    var line = summaryLine();
    if (line && changed && changed.length) botMsg('Got it: ' + line + '.');
    /* venue confirm first (e.g. "excel" with no postcode), date note is kept */
    if (answers.venueConfirm && !(answers.name && answers.contact)) { nextMissing(); return; }
    /* date clash: offer the choice, but typed details still accumulate */
    if (p && p.dateAmbiguous && p.dateAlt) {
      botMsg('Date check: ' + answers.dateNote + ' Which one?');
      opts([
        { label: fmtDate(p.date), onClick: function(){ answers.dates = fmtDate(p.date); answers.dateNote = ''; answers.dateAlt = ''; nextMissing(); } },
        { label: fmtDate(p.dateAlt), onClick: function(){ answers.dates = fmtDate(p.dateAlt); answers.dateNote = ''; answers.dateAlt = ''; nextMissing(); } }
      ]);
      stage = 'confirm-date';
      return;
    }
    nextMissing();
  }
  function nextMissing(){
    var isBooking = answers.type === 'Get a quote / book crew' || answers.crew || answers.dates || answers.location;
    if (isBooking) {
      if (!answers.crew) { ask('How many crew do you need?', 'quote-crew', 'e.g. 4'); return; }
      if (!answers.dates) { ask('What date is the job?', 'quote-dates', 'e.g. Wednesday 18th'); return; }
      if (!answers.location) { ask('Where is the job? Venue and postcode if you have it.', 'quote-location', 'e.g. ExCeL London'); return; }
      if (answers.venueConfirm && !(answers.name && answers.contact)) {
        botMsg('Just to confirm the venue: ' + answers.venueConfirm.venue + ', ' + answers.venueConfirm.postcode + '?');
        opts([
          { label: 'Yes, ' + answers.venueConfirm.venue, onClick: function(){
              answers.postcode = answers.venueConfirm.postcode;
              answers.venueConfirm = null;
              answers.location = [answers.venue, answers.postcode].filter(Boolean).join(', ');
              if (answers.dateAlt) { botMsg('Date check: ' + answers.dateNote + ' Which one?'); opts([
                { label: answers.dates, onClick: function(){ answers.dateNote = ''; answers.dateAlt = ''; nextMissing(); } },
                { label: answers.dateAlt, onClick: function(){ answers.dates = answers.dateAlt; answers.dateNote = ''; answers.dateAlt = ''; nextMissing(); } }
              ]); stage = 'confirm-date'; return; }
              nextMissing();
            } },
          { label: 'No, different venue', onClick: function(){
              answers.venue = ''; answers.location = ''; answers.venueConfirm = null;
              ask('No problem, which venue and postcode?', 'quote-location', 'Venue and postcode');
            } }
        ]);
        stage = 'venue-confirm';
        return;
      }
      if (!answers.times && !(answers.name && answers.contact)) { ask('What time? Start and finish if you know them.', 'quote-times', 'e.g. 00:30-04:30'); return; }
    }
    if (!answers.name && !answers.contact) { ask('Your name and best email or WhatsApp number?', 'identity', 'e.g. Martin, martin@example.com'); return; }
    if (!answers.name) { ask('And your name?', 'identity-name', 'Your name'); return; }
    if (!answers.contact) { ask('Best email or WhatsApp number for you, ' + answers.name.split(' ')[0] + '?', 'identity-contact', 'Email or WhatsApp number'); return; }
    showSummary();
  }

  function escapeHtml(s){
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function showSummary(){
    clearSummary();
    var card = el('div', 'chat-summary');
    var rows = [];
    if (answers.crew) rows.push(['Crew', answers.crew]);
    if (answers.dates) rows.push(['Date', answers.dates]);
    if (answers.times) rows.push(['Times', answers.times.replace('-', ' to ')]);
    if (answers.venue) rows.push(['Venue', answers.venue]);
    if (answers.postcode) rows.push(['Postcode', answers.postcode]);
    if (answers.need) rows.push(['Job', answers.need]);
    if (answers.question) rows.push(['Question', answers.question]);
    rows.push(['Name', answers.name]);
    rows.push(['Contact', answers.contact]);
    var html = '<b>Check this looks right</b>';
    rows.forEach(function(r){ html += '<div class="row"><strong>' + r[0] + '</strong><span>' + escapeHtml(r[1]) + '</span></div>'; });
    if (answers.dateNote) html += '<div class="note">' + escapeHtml(answers.dateNote) + ' We will confirm the date with you.</div>';
    if (answers.venueConfirm) html += '<div class="note">Venue to confirm: ' + escapeHtml(answers.venueConfirm.venue + ', ' + answers.venueConfirm.postcode) + '.</div>';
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
    if (answers.dateNote) lines.push('Date note: ' + answers.dateNote);
    if (answers.times) lines.push('Times: ' + answers.times);
    if (answers.location) lines.push('Location: ' + answers.location);
    if (answers.need) lines.push('Job: ' + answers.need);
    if (answers.question) lines.push('Question: ' + answers.question);
    if (answers.original) lines.push('Original messages: ' + answers.original);
    var payload = {
      _subject: 'New chat enquiry , doradocrew.com',
      _captcha: 'false',
      _template: 'table',
      _honey: '',
      name: answers.name,
      contact: answers.contact,
      enquiry_type: answers.type || '',
      crew: answers.crew || '',
      dates: answers.dates || '',
      date_note: answers.dateNote || '',
      times: answers.times || '',
      venue: answers.venue || '',
      postcode: answers.postcode || '',
      location: answers.location || '',
      job: answers.need || '',
      question: answers.question || '',
      original_message: answers.original || '',
      message: lines.join('\n')
    };
    fetch('https://formsubmit.co/ajax/5a191f763e7e35414cce080c74d0a5bc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function(r){ return r.json().then(function(data){ if (!r.ok || !data || (data.success !== true && data.success !== 'true')) throw new Error('send failed'); return data; }); }).then(function(){
      var first = answers.name.split(' ')[0];
      botMsg('Thanks ' + first + ', sent. We will get back to you shortly, usually the same day.');
      stage = 'sent';
      if (btn) btn.textContent = 'Sent';
    }).catch(function(){
      sending = false;
      var mailto = 'mailto:hello@doradocrew.com?subject=' + encodeURIComponent('New chat enquiry , doradocrew.com') + '&body=' + encodeURIComponent(lines.join('\n'));
      var p = el('div', 'chat-msg', 'Could not send automatically. Tap below to send it by email instead.');
      var a = document.createElement('a');
      a.href = mailto; a.textContent = 'Send by email'; a.style.fontWeight = '600';
      p.appendChild(document.createElement('br')); p.appendChild(a);
      body.appendChild(p);
      scroll();
      if (btn) { btn.disabled = false; btn.textContent = 'Send to Dorado Crew'; }
    });
  }

  form.addEventListener('submit', function(e){
    e.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    meMsg(text);
    input.value = '';
    clearOpts();
    if (stage === 'sent') { botMsg('That one is already sent. For changes, WhatsApp or email us and we will sort it.'); return; }
    if (stage === 'done' && /^(send|send it|yes|confirm|correct|that'?s right)$/i.test(text)) { sendChat(sendBtn); return; }
    if (stage === 'venue-confirm' && answers.venueConfirm) {
      if (/^(yes|yeah|yep|correct|that'?s right|right)$/i.test(text)) {
        answers.postcode = answers.venueConfirm.postcode;
        answers.venueConfirm = null;
        answers.location = [answers.venue, answers.postcode].filter(Boolean).join(', ');
        transcript.push(text); answers.original = transcript.join(' | ');
        if (answers.dateAlt) { botMsg('Date check: ' + answers.dateNote + ' Which one?'); opts([
          { label: answers.dates, onClick: function(){ answers.dateNote = ''; answers.dateAlt = ''; nextMissing(); } },
          { label: answers.dateAlt, onClick: function(){ answers.dates = answers.dateAlt; answers.dateNote = ''; answers.dateAlt = ''; nextMissing(); } }
        ]); stage = 'confirm-date'; return; }
        nextMissing(); return;
      }
      if (/^(no|nope|wrong|different)$/i.test(text)) {
        answers.venue = ''; answers.location = ''; answers.venueConfirm = null;
        transcript.push(text); answers.original = transcript.join(' | ');
        ask('No problem, which venue and postcode?', 'quote-location', 'Venue and postcode'); return;
      }
    }
    var p = parseBooking(text);
    var changed = merge(p, text);
    if (/pricing|price|cost|how much/i.test(text) && !p.hasBookingFields) {
      botMsg('Every job is quoted individually, no commitment. Tell me crew, date and venue and we will price it.');
      if (!answers.crew && !answers.dates) stage = 'greeting';
      return;
    }
    /* stage-specific plain answers the parser cannot know */
    if (!p.hasBookingFields && !p.name && !p.contact) {
      if (stage === 'quote-location' && text.length > 2) {
        answers.venue = titleCase(text.replace(/\s+/g, ' '));
        answers.location = answers.venue;
        respond(['venue'], p); return;
      }
      if (stage === 'quote-dates') { answers.dates = text; answers.dateNote = ''; respond(['date'], p); return; }
      if (stage === 'quote-times') { answers.times = text; respond(['times'], p); return; }
      if (stage === 'identity' || stage === 'identity-name') {
        if (!answers.name && text.split(/\s+/).length <= 4) answers.name = titleCase(text);
        else if (!answers.contact) answers.contact = text;
        nextMissing(); return;
      }
      if (stage === 'identity-contact') { answers.contact = text; nextMissing(); return; }
      if (stage === 'question' || stage === 'greeting') {
        if (p.intent) { respond(changed, p); return; }
        answers.question = answers.question ? answers.question + ' ' + text : text;
        answers.type = answers.type || 'Just ask a question';
        nextMissing(); return;
      }
    }
    if (p.hasBookingFields || p.name || p.contact || p.intent) { respond(changed, p); return; }
    /* anything else: keep it as a note/question, never reset */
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
