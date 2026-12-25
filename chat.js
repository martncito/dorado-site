/* Dorado Crew shared chat bot: homepage, phone homepage (/mobile/) and the 7 service pages.
   Markup (#chatLaunch/#chatPanel) lives in each page, styles in chat.css
   (chat above the sticky call bar, exactly as the homepage).
   Sends via FormSubmit's random-string endpoint so the inbox address is
   not in the form action; mailto fallback to hello@doradocrew.com stays. */
/* ---- Chat bot: poll first, name + contact before anything is sent ---- */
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
  var started = false;
  var openedAt = 0;
  var sending = false;

  function el(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function botMsg(text){ body.appendChild(el('div', 'chat-msg', text)); body.scrollTop = body.scrollHeight; }
  function meMsg(text){ body.appendChild(el('div', 'chat-msg me', text)); body.scrollTop = body.scrollHeight; }
  function opts(list){
    var wrap = el('div', 'chat-opts');
    list.forEach(function(item){
      var b = el('button', null, item.label);
      b.type = 'button';
      b.addEventListener('click', function(){ wrap.remove(); meMsg(item.label); item.onClick(); });
      wrap.appendChild(b);
    });
    body.appendChild(wrap);
    body.scrollTop = body.scrollHeight;
  }
  function ask(text, nextStage, placeholder){
    botMsg(text);
    stage = nextStage;
    if (placeholder) input.placeholder = placeholder;
    input.focus();
  }
  function start(){
    body.innerHTML = '';
    answers = {};
    stage = 'greeting';
    botMsg("Hi, thanks for messaging Dorado Crew. What do you need?");
    opts([
      { label: 'Get a quote / book crew', onClick: function(){ answers.type = 'Get a quote / book crew'; ask('Where is the job? Venue and area?', 'quote-location', 'e.g. Noël Coward Theatre, West End'); } },
      { label: 'Just ask a question', onClick: function(){ answers.type = 'Just ask a question'; ask("No problem, just ask away, we'll get back to you shortly.", 'question', 'Type your question…'); } },
      { label: 'Pricing', onClick: function(){ answers.type = 'Pricing'; botMsg('We quote every job individually, so if you tell us the location and dates we\'ll give you a clear price, no commitment.'); ask("No problem, just ask away, we'll get back to you shortly.", 'question', 'Type your question…'); } }
    ]);
    input.placeholder = 'Type your message…';
  }
  function askIdentity(){
    ask("What's your name?", 'identity-name', 'Your name');
  }
  function showSummary(){
    if (!answers.name || !answers.contact) { askIdentity(); return; }
    var card = el('div', 'chat-summary');
    var rows = [];
    rows.push(['Name', answers.name]);
    rows.push(['Contact', answers.contact]);
    rows.push(['What they need', answers.type || '']);
    if (answers.location) rows.push(['Location', answers.location]);
    if (answers.dates) rows.push(['Dates', answers.dates]);
    if (answers.times) rows.push(['Times', answers.times]);
    if (answers.crew) rows.push(['Crew', answers.crew]);
    if (answers.need) rows.push(['Job', answers.need]);
    if (answers.question) rows.push(['Question', answers.question]);
    var html = '<b>Here\u2019s what you told us</b>';
    rows.forEach(function(r){ html += '<div><strong>' + r[0] + ':</strong> ' + escapeHtml(r[1]) + '</div>'; });
    card.innerHTML = html;
    var sendBtn = el('button', 'btn btn-ink', 'Send this to Dorado Crew');
    sendBtn.type = 'button';
    sendBtn.style.marginTop = '10px';
    sendBtn.addEventListener('click', function(){ sendBtn.disabled = true; sendBtn.textContent = 'Sending…'; sendChat(sendBtn); });
    card.appendChild(sendBtn);
    var again = el('button', 'btn btn-white', 'Start again');
    again.type = 'button';
    again.style.marginTop = '8px';
    again.addEventListener('click', start);
    card.appendChild(again);
    body.appendChild(card);
    body.scrollTop = body.scrollHeight;
    stage = 'done';
  }
  function escapeHtml(s){
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function sendChat(btn){
    var honey = document.getElementById('chatHoney');
    if (sending) return;
    if ((honey && honey.value) || (openedAt && Date.now() - openedAt < 3000)) { if (btn) { btn.disabled = false; btn.textContent = 'Send this to Dorado Crew'; } return; }
    sending = true;
    var lines = [];
    lines.push('Name: ' + answers.name);
    lines.push('Contact: ' + answers.contact);
    lines.push('What they need: ' + (answers.type || ''));
    if (answers.location) lines.push('Location: ' + answers.location);
    if (answers.dates) lines.push('Dates: ' + answers.dates);
    if (answers.times) lines.push('Times: ' + answers.times);
    if (answers.crew) lines.push('Crew: ' + answers.crew);
    if (answers.original) lines.push('Original message: ' + answers.original);
    if (answers.need) lines.push('Job: ' + answers.need);
    if (answers.question) lines.push('Question: ' + answers.question);
    var payload = {
      _subject: 'New chat enquiry , doradocrew.com',
      _captcha: 'false',
      _template: 'table',
      _honey: '',
      name: answers.name,
      contact: answers.contact,
      enquiry_type: answers.type || '',
      location: answers.location || '',
      venue: answers.venue || '',
      postcode: answers.postcode || '',
      dates: answers.dates || '',
      times: answers.times || '',
      crew: answers.crew || '',
      original_message: answers.original || '',
      job: answers.need || '',
      question: answers.question || '',
      message: lines.join('\n')
    };
    fetch('https://formsubmit.co/ajax/5a191f763e7e35414cce080c74d0a5bc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function(r){ return r.json().then(function(data){ if (!r.ok || !data || (data.success !== true && data.success !== 'true')) throw new Error('send failed'); return data; }); }).then(function(){
      var first = answers.name.split(' ')[0];
      botMsg('Thanks ' + first + ', we\'ll get back to you shortly.');
      stage = 'sent';
    }).catch(function(){
      sending = false;
      var mailto = 'mailto:hello@doradocrew.com?subject=' + encodeURIComponent('New chat enquiry , doradocrew.com') + '&body=' + encodeURIComponent(lines.join('\n'));
      var p = el('div', 'chat-msg', 'Could not send automatically. Tap below to send it by email instead.');
      var a = document.createElement('a');
      a.href = mailto; a.textContent = 'Send by email'; a.style.fontWeight = '600';
      p.appendChild(document.createElement('br')); p.appendChild(a);
      body.appendChild(p);
      body.scrollTop = body.scrollHeight;
      if (btn) { btn.disabled = false; btn.textContent = 'Send this to Dorado Crew'; }
    });
  }
  /* ---- Free-text understanding: "Need 2crew Wednesday 18th 00.30-04.30 The Dorchester W1K 1QA" ---- */
  var WORD_NUM = {one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20};
  var DAYS = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  var MONTHS = {jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,sept:8,oct:9,nov:10,dec:11};
  var MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function fmtDate(d){ return DAYS[d.getDay()].charAt(0).toUpperCase() + DAYS[d.getDay()].slice(1) + ' ' + d.getDate() + ' ' + MONTH_NAMES[d.getMonth()] + ' ' + d.getFullYear(); }
  function normTime(h, m, ap){
    h = parseInt(h, 10); m = m ? parseInt(m, 10) : 0;
    if (ap) { ap = ap.toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; }
    if (h > 23 || m > 59) return null;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }
  function parseBooking(text){
    var t = ' ' + text + ' ';
    var low = t.toLowerCase();
    var out = {};
    var m;
    m = t.match(/\b([A-Za-z]{1,2}\d[A-Za-z\d]?)\s*(\d[A-Za-z]{2})\b/);
    if (m) { out.postcode = (m[1] + ' ' + m[2]).toUpperCase(); t = t.replace(m[0], ' '); low = t.toLowerCase(); }
    m = low.match(/\b(\d{1,2})\s*(?:crew|stagehands?|hands|people|persons?)\b/) || low.match(/\bcrew of\s*(\d{1,2})\b/);
    if (!m) { var wm = low.match(new RegExp('\\b(' + Object.keys(WORD_NUM).join('|') + ')\\s+(?:crew|stagehands?|hands|people)\\b')); if (wm) out.crew = String(WORD_NUM[wm[1]]); }
    else out.crew = m[1];
    if (out.crew) { t = t.replace(new RegExp('\\b(?:\\d{1,2}|' + Object.keys(WORD_NUM).join('|') + ')\\s*(?:crew|stagehands?|hands|people|persons?)\\b', 'i'), ' '); low = t.toLowerCase(); }
    m = low.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:-|–|—|to|until|till)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/);
    if (m) {
      var endAp = m[6], startAp = m[3] || (endAp && parseInt(m[1],10) <= 12 && parseInt(m[4],10) <= 12 ? endAp : null);
      var s = normTime(m[1], m[2], startAp), e = normTime(m[4], m[5], endAp);
      if (s && e) { out.times = s + '-' + e; t = t.replace(new RegExp(m[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' '); low = t.toLowerCase(); }
    }
    var today = new Date(); today.setHours(0,0,0,0);
    var weekday = -1;
    DAYS.forEach(function(d, i){ if (new RegExp('\\b' + d + '\\b').test(low)) weekday = i; });
    var ordinal = low.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/);
    var dayMonth = low.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\b/) || low.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
    if (/\btomorrow\b/.test(low)) { var d1 = new Date(today); d1.setDate(d1.getDate() + 1); out.date = d1; t = t.replace(/tomorrow/i, ' '); }
    else if (/\btonight\b|\btoday\b/.test(low)) { out.date = new Date(today); t = t.replace(/tonight|today/i, ' '); }
    else if (dayMonth) {
      var day = parseInt(dayMonth[1].length <= 2 && /^\d+$/.test(dayMonth[1]) ? dayMonth[1] : dayMonth[2], 10);
      var mon = MONTHS[/^\d+$/.test(dayMonth[1]) ? dayMonth[2] : dayMonth[1]];
      var d2 = new Date(today.getFullYear(), mon, day);
      if (d2 < today) { if (mon === today.getMonth()) out.dateAmbiguous = true; d2.setFullYear(d2.getFullYear() + 1); }
      out.date = d2; t = t.replace(new RegExp(dayMonth[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');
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
      }
      t = t.replace(new RegExp('\\b(?:' + DAYS.join('|') + ')\\b', 'i'), ' ').replace(new RegExp(ordinal[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');
    } else if (weekday >= 0) {
      var d4 = new Date(today);
      do { d4.setDate(d4.getDate() + 1); } while (d4.getDay() !== weekday);
      out.date = d4; t = t.replace(new RegExp('\\b(?:' + DAYS.join('|') + ')\\b', 'i'), ' ');
    }
    var jobM = low.match(/\b(get[-\s]?in|get[-\s]?out|load[-\s]?in|load[-\s]?out|fit[-\s]?up|derig)\b/);
    if (jobM) out.need = jobM[1].replace(/\s+/g, '-').toLowerCase();
    var venue = t.replace(/\b(need|needed|want|book|booking|quote|please|crew|for|at|on|the job|get[-\s]?in|get[-\s]?out|load[-\s]?in|load[-\s]?out|fit[-\s]?up|derig)\b/gi, ' ')
      .replace(/[,.;:!?]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (venue && venue.length > 2 && !/^\d+$/.test(venue)) out.venue = venue.replace(/\b\w/g, function(c){ return c.toUpperCase(); });
    out.intent = !!(out.crew || (out.date && out.times) || (/\b(need|book|quote|crew)\b/i.test(text) && (out.date || out.times || out.postcode)));
    return out;
  }
  function nextMissing(){
    if (!answers.crew) { ask('How many crew do you need?', 'quote-crew', 'e.g. 4'); return; }
    if (!answers.dates) { ask('What date is the job?', 'quote-dates', 'e.g. Wednesday 18th'); return; }
    if (!answers.location) { ask('Where is the job? Venue and area?', 'quote-location', 'e.g. The Dorchester, Mayfair'); return; }
    if (!answers.name || !answers.contact) { askIdentity(); return; }
    showSummary();
  }
  function handleParsed(p, original){
    var wrap = body.querySelector('.chat-opts'); if (wrap) wrap.remove();
    answers.type = 'Get a quote / book crew';
    answers.original = original;
    if (p.crew) answers.crew = p.crew;
    if (p.need) answers.need = p.need;
    if (p.times) answers.times = p.times;
    if (p.venue) answers.venue = p.venue;
    if (p.postcode) answers.postcode = p.postcode;
    if (p.venue || p.postcode) answers.location = [p.venue, p.postcode].filter(Boolean).join(', ');
    if (p.date) answers.dates = fmtDate(p.date);
    var bits = [];
    if (p.crew) bits.push(p.crew + ' crew');
    if (p.date) bits.push(fmtDate(p.date));
    if (p.times) bits.push(p.times.replace('-', ' to '));
    if (answers.location) bits.push(answers.location);
    botMsg('Got it: ' + bits.join(', ') + '.');
    if (p.dateAmbiguous && p.dateAlt) {
      botMsg('Just to check the date, did you mean:');
      opts([
        { label: fmtDate(p.date), onClick: function(){ answers.dates = fmtDate(p.date); nextMissing(); } },
        { label: fmtDate(p.dateAlt), onClick: function(){ answers.dates = fmtDate(p.dateAlt); nextMissing(); } }
      ]);
      stage = 'confirm-date';
      return;
    }
    if (p.dateAmbiguous) botMsg('That date had passed, so I have put ' + fmtDate(p.date) + '. Tell me if that is wrong.');
    nextMissing();
  }
  form.addEventListener('submit', function(e){
    e.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    meMsg(text);
    input.value = '';
    var parsed = (stage.indexOf('quote-') === 0) ? parseBooking(text) : null;
    if (parsed && parsed.intent && (parsed.crew || parsed.times)) { handleParsed(parsed, text); }
    else if (stage === 'quote-location') { answers.location = text; ask('What dates?', 'quote-dates', 'e.g. 12 to 13 Dec'); }
    else if (stage === 'quote-dates') { answers.dates = text; ask('How many crew? You can give different numbers per day, e.g. 2 on 5 Dec, 7 on 12 Dec.', 'quote-crew', 'e.g. 2 on 5 Dec, 7 on 12 Dec'); }
    else if (stage === 'quote-crew') { answers.crew = text; ask('What do you need them for?', 'quote-need', 'e.g. Get-out'); }
    else if (stage === 'quote-need') { answers.need = text; askIdentity(); }
    else if (stage === 'question') { answers.question = text; askIdentity(); }
    else if (stage === 'identity-name') { answers.name = text; ask("What's the best way to reach you? Your email or WhatsApp number?", 'identity-contact', 'Email or WhatsApp number'); }
    else if (stage === 'identity-contact') { answers.contact = text; showSummary(); }
    else if (stage === 'greeting' || stage === 'question') { var p = parseBooking(text); if (p.intent) handleParsed(p, text); else if (/pricing|price|cost|how much/i.test(text)) { botMsg('We quote every job individually. Tell me crew numbers, date and venue and we will price it, no commitment.'); } else { answers.question = text; answers.type = answers.type || 'Just ask a question'; askIdentity(); } }
    else { botMsg("Thanks, we'll get back to you shortly."); }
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
