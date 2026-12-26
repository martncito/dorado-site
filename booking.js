/* Dorado Crew shared 3-step booking form: homepage, mobile and every
   service page run this one engine so behaviour cannot drift.
   Step 1 dates (multi-date + run of dates), Step 2 crew per day with
   call/finish/overnight/breaks, Step 3 details. Web3Forms AJAX with
   12s timeout, success check, WhatsApp/email fallback, honeypot and
   timing anti-bot, venue suggestions from OpenStreetMap. */
(function(){
  var form = document.getElementById('bookForm');
  if (!form) return;
  var loadedAt = Date.now();
  form.classList.add('js-steps');
  form.setAttribute('novalidate', '');

  var today = new Date();
  function isoOf(d){ return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); }
  var todayIso = isoOf(today);
  function fmtDate(iso, withWeekday){
    if (!iso) return '';
    var p = iso.split('-');
    var d = new Date(parseInt(p[0],10), parseInt(p[1],10)-1, parseInt(p[2],10));
    return d.toLocaleDateString('en-GB', withWeekday ? { weekday:'short', day:'numeric', month:'short' } : { day:'numeric', month:'short' });
  }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function el(id){ return document.getElementById(id); }
  function val(id){ var e = el(id); return e ? e.value.trim() : ''; }

  /* ---- State ---- */
  function blankEntry(iso){ return { iso: iso || '', crew: 4, call: '', finish: '', overnight: false, overnightAuto: false, overnightManual: false, breaks: '' }; }
  var entries = [blankEntry('')];
  var step = 1;
  var FIELD_IDS = ['fName','fCompany','fEmail','fPhone','fType','fVenue','fVenueMap','fDetails'];
  function syncVenueMap(){
    var venue = el('fVenue'), mapHidden = el('fVenueMap');
    if (!venue || !mapHidden) return;
    var q = venue.value.trim();
    mapHidden.value = q.length >= 3 ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q) : '';
  }
  var storeKey = 'dorado-booking-v1:' + location.pathname;
  function save(){
    try {
      var fields = {};
      FIELD_IDS.forEach(function(id){ var e = el(id); if (e) fields[id] = e.value; });
      sessionStorage.setItem(storeKey, JSON.stringify({ entries: entries, fields: fields, step: step }));
    } catch(e){}
  }
  function restore(){
    try {
      var raw = sessionStorage.getItem(storeKey);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data.entries && data.entries.length) {
        entries = data.entries.filter(function(e){ return e && (!e.iso || e.iso >= todayIso); })
          .map(function(e){ var b = blankEntry(e.iso || ''); b.crew = Math.max(1, Math.min(60, parseInt(e.crew,10) || 4)); b.call = e.call || ''; b.finish = e.finish || ''; b.overnight = !!e.overnight;
            b.overnightAuto = typeof e.overnightAuto === 'boolean' ? e.overnightAuto : (b.overnight && !!b.call && !!b.finish && b.finish < b.call);
            b.overnightManual = typeof e.overnightManual === 'boolean' ? e.overnightManual : (b.overnight && !b.overnightAuto);
            b.breaks = e.breaks || ''; return b; });
        if (!entries.length) entries = [blankEntry('')];
      }
      if (data.fields) FIELD_IDS.forEach(function(id){
        var e = el(id);
        if (e && typeof data.fields[id] === 'string' && data.fields[id]) e.value = data.fields[id];
      });
      if (data.step >= 1 && data.step <= 3 && entries.some(function(e){ return e.iso; })) step = data.step;
      syncVenueMap();
    } catch(e){}
  }
  function clearSaved(){ try { sessionStorage.removeItem(storeKey); } catch(e){} }

  function sortedEntries(){ return entries.filter(function(e){ return e.iso; }).slice().sort(function(a,b){ return a.iso < b.iso ? -1 : 1; }); }

  /* ---- Summary (dark, live) + hidden payload fields ---- */
  function updateSummary(){
    var list = sortedEntries();
    var pill = el('summaryPillText');
    var tbody = el('bookSummaryBody');
    var ds = el('datesSummary'), dc = el('datesCrew'), bs = el('bookingSummary'), fc = el('fCrew');
    if (!list.length) {
      if (pill) pill.textContent = 'Pick a date to get started.';
      if (tbody) tbody.innerHTML = '<tr><td colspan="4">Pick a date and your enquiry will show here.</td></tr>';
      if (ds) ds.value = ''; if (dc) dc.value = ''; if (bs) bs.value = ''; if (fc) fc.value = '4';
      return;
    }
    var pillText = list.map(function(e){ return fmtDate(e.iso) + ': ' + e.crew + ' crew'; }).join(' · ');
    if (pill) pill.textContent = pillText;
    var full = list.map(function(e){
      return fmtDate(e.iso, true) + ': ' + e.crew + ' crew, call ' + (e.call || 'TBC') +
        ', finish ' + (e.finish || 'TBC') + (e.overnight ? ' overnight' : '') +
        (e.breaks ? ', breaks: ' + e.breaks : '');
    }).join(' | ');
    if (ds) ds.value = pillText;
    if (dc) dc.value = pillText;
    if (bs) bs.value = full;
    if (fc) fc.value = list.map(function(e){ return e.crew; }).join(', ');
    if (tbody) tbody.innerHTML = list.map(function(e){
      return '<tr><td>' + esc(fmtDate(e.iso, true)) + '</td><td>' + e.crew + '</td><td>' + esc(e.call || 'TBC') +
        '</td><td>' + esc(e.finish || 'TBC') + (e.overnight && e.finish ? ' (overnight)' : '') + '</td></tr>';
    }).join('');
  }

  /* ---- Errors ---- */
  function showError(stepNo, msg, focusEl){
    var err = el('stepError' + stepNo) || el('formError');
    if (err) { err.textContent = msg; err.style.display = 'block'; }
    if (focusEl) {
      focusEl.classList.add('bad');
      focusEl.addEventListener('input', function(){ focusEl.classList.remove('bad'); }, { once:true });
      focusEl.focus();
    }
    [err, focusEl].forEach(function(x){ if (x) { x.classList.remove('shake'); void x.offsetWidth; x.classList.add('shake'); } });
  }
  function clearErrors(){
    [1,2,3].forEach(function(n){ var e = el('stepError' + n); if (e) { e.style.display = 'none'; e.textContent = ''; } });
    var fe = el('formError'); if (fe) { fe.style.display = 'none'; fe.textContent = ''; }
  }

  /* ---- Step 1: dates ---- */
  var CAL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
  function dateLabel(i){ return i === 0 ? 'Date' : (i === 1 ? 'Second date' : 'Date ' + (i + 1)); }
  function renderDates(){
    var list = el('dateList');
    list.innerHTML = '';
    entries.forEach(function(entry, i){
      var row = document.createElement('div');
      row.className = 'bk-date-row';
      var label = document.createElement('label');
      label.textContent = dateLabel(i);
      label.htmlFor = 'bkDate' + i;
      var line = document.createElement('div');
      line.className = 'bk-date-line';
      var pick = document.createElement('span');
      pick.className = 'date-pick' + (entry.iso ? ' has-date' : '');
      pick.innerHTML = CAL_SVG + '<span class="date-hint">Choose a date</span><span class="chev" aria-hidden="true">⌄</span>';
      var inp = document.createElement('input');
      inp.type = 'date'; inp.id = 'bkDate' + i; inp.name = 'dates'; inp.min = todayIso;
      inp.setAttribute('aria-label', dateLabel(i));
      if (entry.iso) inp.value = entry.iso;
      pick.insertBefore(inp, pick.querySelector('.chev'));
      inp.addEventListener('change', function(){
        var v = inp.value;
        if (v && v < todayIso) {
          pick.classList.add('has-date');
          showError(1, fmtDate(v, true) + ' is in the past. Pick a date from today onwards.', inp);
          return;
        }
        if (v && entries.some(function(e, j){ return j !== i && e.iso === v; })) {
          inp.value = entry.iso || '';
          pick.classList.toggle('has-date', !!inp.value);
          showError(1, fmtDate(v, true) + ' is already added. Pick a different date.', inp);
          return;
        }
        entry.iso = v;
        pick.classList.toggle('has-date', !!v);
        clearErrors(); updateSummary(); save();
      });
      inp.addEventListener('input', function(){ pick.classList.toggle('has-date', !!inp.value); });
      pick.addEventListener('click', function(e){
        if (e.target === inp) return;
        inp.focus();
        if (inp.showPicker) { try { inp.showPicker(); } catch(err){} }
      });
      line.appendChild(pick);
      if (entries.length > 1) {
        var rm = document.createElement('button');
        rm.type = 'button'; rm.className = 'bk-remove'; rm.textContent = '×';
        rm.setAttribute('aria-label', 'Remove ' + (entry.iso ? fmtDate(entry.iso, true) : dateLabel(i).toLowerCase()));
        rm.addEventListener('click', function(){
          entries.splice(i, 1);
          renderDates(); updateSummary(); save();
        });
        line.appendChild(rm);
      }
      row.appendChild(label); row.appendChild(line);
      list.appendChild(row);
    });
  }
  el('addDateBtn').addEventListener('click', function(){
    entries.push(blankEntry(''));
    renderDates(); save();
    var inputs = el('dateList').querySelectorAll('input[type="date"]');
    var last = inputs[inputs.length - 1];
    if (last) { last.focus(); if (last.showPicker) { try { last.showPicker(); } catch(e){} } }
  });
  var runPicker = el('runPicker'), runStart = el('runStart'), runEnd = el('runEnd');
  runStart.min = todayIso; runEnd.min = todayIso;
  el('addRunBtn').addEventListener('click', function(){
    var open = runPicker.classList.toggle('open');
    el('addRunBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) runStart.focus();
  });
  el('addRunCancel').addEventListener('click', function(){ runPicker.classList.remove('open'); });
  el('addRunConfirm').addEventListener('click', function(){
    if (!runStart.value || !runEnd.value) { showError(1, 'Pick a start and end date for the run.', !runStart.value ? runStart : runEnd); return; }
    if (runStart.value < todayIso) { showError(1, fmtDate(runStart.value, true) + ' is in the past. Pick a start date from today onwards.', runStart); return; }
    if (runEnd.value < todayIso) { showError(1, fmtDate(runEnd.value, true) + ' is in the past. Pick an end date from today onwards.', runEnd); return; }
    if (runEnd.value < runStart.value) { showError(1, 'The end date is before the start date. Check the run and try again.', runEnd); return; }
    var s = new Date(runStart.value + 'T12:00:00');
    var e = new Date(runEnd.value + 'T12:00:00');
    var dayCount = Math.round((e - s) / 86400000) + 1;
    if (dayCount > 62) { showError(1, 'That run is ' + dayCount + ' days. Add up to 62 days at a time, or message us for a longer run.', runEnd); return; }
    entries = entries.filter(function(x){ return x.iso; });
    var cur = new Date(s), added = 0;
    while (cur <= e) {
      var iso = isoOf(cur);
      if (!entries.some(function(x){ return x.iso === iso; })) { entries.push(blankEntry(iso)); added++; }
      cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1, 12);
    }
    if (!entries.length) entries = [blankEntry('')];
    entries.sort(function(a,b){ return a.iso < b.iso ? -1 : 1; });
    runPicker.classList.remove('open');
    clearErrors(); renderDates(); updateSummary(); save();
    if (!added) showError(1, 'Those dates are already added.');
  });

  /* ---- Step 2: crew + times per day ---- */
  function renderCrew(){
    var list = el('crewList');
    list.innerHTML = '';
    sortedEntries().forEach(function(entry){
      var card = document.createElement('div');
      card.className = 'bk-crew-card';
      var top = document.createElement('div');
      top.className = 'bk-crew-top';
      var when = document.createElement('span');
      when.className = 'bk-crew-date';
      when.textContent = fmtDate(entry.iso, true);
      var stepper = document.createElement('span');
      stepper.className = 'bk-stepper';
      stepper.setAttribute('role', 'group');
      stepper.setAttribute('aria-label', 'Crew on ' + fmtDate(entry.iso, true));
      var minus = document.createElement('button');
      minus.type = 'button'; minus.textContent = '−';
      minus.setAttribute('aria-label', 'One fewer crew on ' + fmtDate(entry.iso, true));
      var out = document.createElement('output');
      out.textContent = entry.crew;
      out.setAttribute('aria-live', 'polite');
      out.setAttribute('aria-label', entry.crew + ' crew');
      var plus = document.createElement('button');
      plus.type = 'button'; plus.textContent = '+';
      plus.setAttribute('aria-label', 'One more crew on ' + fmtDate(entry.iso, true));
      function paintStepper(){
        minus.disabled = entry.crew <= 1;
        plus.disabled = entry.crew >= 60;
      }
      function bump(delta){
        entry.crew = Math.max(1, Math.min(60, entry.crew + delta));
        out.textContent = entry.crew;
        out.setAttribute('aria-label', entry.crew + ' crew');
        paintStepper();
        updateSummary(); save();
      }
      paintStepper();
      minus.addEventListener('click', function(){ bump(-1); });
      plus.addEventListener('click', function(){ bump(1); });
      stepper.appendChild(minus); stepper.appendChild(out); stepper.appendChild(plus);
      top.appendChild(when); top.appendChild(stepper);
      card.appendChild(top);

      var details = document.createElement('details');
      details.className = 'bk-times';
      if (entry.call || entry.finish || entry.breaks || entry.overnight) details.open = true;
      var summary = document.createElement('summary');
      summary.textContent = 'Call, finish & breaks';
      details.appendChild(summary);
      var grid = document.createElement('div');
      grid.className = 'bk-times-grid';
      grid.innerHTML =
        '<label>Call time<input type="time" class="dt-call" aria-label="Call time on ' + esc(fmtDate(entry.iso, true)) + '"></label>' +
        '<label>Expected finish<input type="time" class="dt-finish" aria-label="Expected finish on ' + esc(fmtDate(entry.iso, true)) + '"></label>' +
        '<label class="bk-overnight"><input type="checkbox" class="dt-overnight"> Overnight shift</label>' +
        '<label class="bk-breaks-field">Breaks, if known<input type="text" class="dt-breaks" maxlength="120" placeholder="e.g. 30 mins paid"></label>' +
        '<p class="bk-time-note" role="alert" hidden></p>';
      var callInp = grid.querySelector('.dt-call');
      var finishInp = grid.querySelector('.dt-finish');
      var overInp = grid.querySelector('.dt-overnight');
      var breaksInp = grid.querySelector('.dt-breaks');
      var timeNote = grid.querySelector('.bk-time-note');
      callInp.value = entry.call; finishInp.value = entry.finish;
      overInp.checked = entry.overnight; breaksInp.value = entry.breaks;
      function paintTimeNote(){
        var clash = entry.call && entry.finish && entry.finish === entry.call;
        timeNote.hidden = !clash;
        if (clash) timeNote.textContent = 'Finish is the same as the call time. Check the times, that would be a 24-hour shift.';
        finishInp.classList.toggle('bad', !!clash);
      }
      function syncTimes(ev){
        entry.call = callInp.value;
        entry.finish = finishInp.value;
        if (ev && ev.target === overInp) {
          entry.overnightManual = true;
          entry.overnightAuto = false;
        } else if (entry.call && entry.finish && entry.finish < entry.call) {
          if (!overInp.checked && !entry.overnightManual) { overInp.checked = true; entry.overnightAuto = true; }
        } else if (entry.overnightAuto && !entry.overnightManual) {
          overInp.checked = false;
          entry.overnightAuto = false;
        }
        entry.overnight = overInp.checked;
        entry.breaks = breaksInp.value.trim();
        paintTimeNote();
        updateSummary(); save();
      }
      paintTimeNote();
      grid.addEventListener('input', syncTimes);
      grid.addEventListener('change', syncTimes);
      details.appendChild(grid);
      card.appendChild(details);
      list.appendChild(card);
    });
  }

  /* ---- Step navigation ---- */
  function goToStep(n, focusTitle){
    step = n;
    form.querySelectorAll('.bk-panel').forEach(function(panel){
      var active = parseInt(panel.getAttribute('data-step'), 10) === n;
      panel.classList.toggle('active', active);
      panel.setAttribute('aria-hidden', active ? 'false' : 'true');
    });
    form.querySelectorAll('.bk-progress span').forEach(function(bar, i){
      bar.classList.toggle('on', i < n);
    });
    var count = el('bkStepCount');
    if (count) count.textContent = 'Step ' + n + ' of 3';
    var progress = el('bkProgress');
    if (progress) progress.setAttribute('aria-valuenow', String(n));
    if (n === 2) renderCrew();
    updateSummary(); save();
    if (focusTitle) {
      var title = form.querySelector('.bk-panel[data-step="' + n + '"] .bk-title');
      if (title) title.focus({ preventScroll: false });
      form.scrollIntoView({ block: 'start' });
    }
  }
  function validateStep1(){
    var inputs = el('dateList').querySelectorAll('input[type="date"]');
    inputs.forEach(function(inp, i){ if (entries[i]) entries[i].iso = inp.value || ''; });
    var pastIdx = entries.findIndex(function(e){ return e.iso && e.iso < todayIso; });
    if (pastIdx !== -1) {
      showError(1, fmtDate(entries[pastIdx].iso, true) + ' is in the past. Pick a date from today onwards.', inputs[pastIdx]);
      return false;
    }
    var emptyIdx = entries.findIndex(function(e){ return !e.iso; });
    if (!sortedEntries().length || emptyIdx !== -1) {
      showError(1, sortedEntries().length ? 'Pick a date for every row, or remove the empty one.' : 'Pick at least one date to continue.',
        inputs[Math.max(0, emptyIdx)] || inputs[0]);
      return false;
    }
    clearErrors();
    return true;
  }
  function validateStep2(){
    var clash = sortedEntries().filter(function(e){ return e.call && e.finish && e.finish === e.call; })[0];
    if (clash) {
      showError(2, 'On ' + fmtDate(clash.iso, true) + ' the finish is the same as the call time (' + clash.call + '). Check the times, that would be a 24-hour shift.');
      var cards = el('crewList').querySelectorAll('.bk-crew-card');
      var idx = sortedEntries().indexOf(clash);
      if (cards[idx]) {
        var det = cards[idx].querySelector('.bk-times');
        if (det) det.open = true;
        var fin = cards[idx].querySelector('.dt-finish');
        if (fin) fin.focus();
      }
      return false;
    }
    clearErrors();
    return true;
  }
  el('nextToCrew').addEventListener('click', function(){ if (validateStep1()) goToStep(2, true); });
  el('backToDates').addEventListener('click', function(){ clearErrors(); goToStep(1, true); });
  el('nextToDetails').addEventListener('click', function(){ if (validateStep2()) goToStep(3, true); });
  el('backToCrew').addEventListener('click', function(){ clearErrors(); goToStep(2, true); });
  var editBtn = el('summaryEdit');
  if (editBtn) editBtn.addEventListener('click', function(){ clearErrors(); goToStep(1, true); });

  /* ---- Venue / location search (OpenStreetMap Nominatim, no key) ---- */
  (function(){
    var venue = el('fVenue'), box = el('venueSuggest');
    if (!venue || !box) return;
    var timer = null, seq = 0;
    syncVenueMap();
    venue.addEventListener('input', function(){
      var q = venue.value.trim();
      syncVenueMap();
      if (timer) clearTimeout(timer);
      if (q.length < 3) { box.hidden = true; box.innerHTML = ''; return; }
      var mySeq = ++seq;
      timer = setTimeout(function(){
        fetch('https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&countrycodes=gb&q=' + encodeURIComponent(q), { headers: { 'Accept': 'application/json' } })
          .then(function(r){ return r.json(); })
          .then(function(list){
            if (mySeq !== seq) return;
            if (!list || !list.length) { box.hidden = true; box.innerHTML = ''; return; }
            box.innerHTML = '';
            list.forEach(function(item){
              var b = document.createElement('button');
              b.type = 'button';
              b.textContent = item.display_name;
              b.addEventListener('click', function(){
                venue.value = item.display_name;
                box.hidden = true; box.innerHTML = '';
                syncVenueMap();
                venue.focus(); save();
              });
              box.appendChild(b);
            });
            box.hidden = false;
          })
          .catch(function(){ box.hidden = true; });
      }, 300);
    });
    document.addEventListener('click', function(e){
      if (!venue.parentElement.contains(e.target)) box.hidden = true;
    });
  })();

  /* ---- "Book this" shortcuts set the job type ---- */
  var typeSelect = el('fType');
  document.querySelectorAll('[data-book-type]').forEach(function(link){
    link.addEventListener('click', function(){
      var label = link.getAttribute('data-book-type');
      for (var i = 0; i < typeSelect.options.length; i++) {
        if (typeSelect.options[i].text === label) { typeSelect.selectedIndex = i; break; }
      }
      form.classList.add('flash');
      setTimeout(function(){ form.classList.remove('flash'); }, 1600);
      save();
    });
  });

  /* ---- Sent state (also handles ?sent=1 return) ---- */
  function showSent(){
    var sentBox = el('sentBox');
    if (sentBox) { sentBox.hidden = false; sentBox.focus({ preventScroll:true }); }
    form.hidden = true;
  }
  if (/[?&]sent=1/.test(location.search)) {
    showSent();
    var sb = el('sentBox');
    if (sb) sb.scrollIntoView({ block:'center' });
  }

  /* ---- Save details as they type (leave and return) ---- */
  form.addEventListener('input', function(){ var e = el('stepError' + step); if (e) e.style.display = 'none'; save(); });
  form.addEventListener('change', save);
  /* Enter in a field must not jump steps or submit early (e.g. Breaks). */
  form.addEventListener('keydown', function(e){
    if (e.key !== 'Enter') return;
    var t = e.target;
    if (!t || t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON') return;
    if (step < 3 || t.id === 'fVenue') e.preventDefault();
  });

  /* ---- Submit ---- */
  var sending = false;
  var submitBtn = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', function(e){
    e.preventDefault();
    if (sending) return;
    if (step === 1) { if (validateStep1()) goToStep(2, true); return; }
    if (step === 2) { if (validateStep2()) goToStep(3, true); return; }
    clearErrors();
    if (!validateStep1()) { goToStep(1, true); return; }
    if (!validateStep2()) { goToStep(2, true); validateStep2(); return; }
    if (!val('fName')) { showError(3, 'Please add your name so we know who to reply to.', el('fName')); return; }
    if (!val('fEmail') || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('fEmail'))) {
      showError(3, 'Please add a valid email so we can reply to you.', el('fEmail')); return;
    }
    if (val('fPhone') && !/^\+?\d{7,15}$/.test(val('fPhone').replace(/[\s().-]/g, ''))) {
      showError(3, 'That phone number does not look right. Check it, or leave it blank and we will reply by email.', el('fPhone')); return;
    }
    if (!val('fVenue')) { showError(3, 'Please add the venue or rough location. Where is the job?', el('fVenue')); return; }
    syncVenueMap();
    updateSummary();
    var honey = form.querySelector('input[name="_honey"]');
    if ((honey && honey.value) || Date.now() - loadedAt < 3000) { clearSaved(); showSent(); return; }

    sending = true;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Sending…'; }

    var payload = {};
    new FormData(form).forEach(function(v, k){
      if (k === 'dates') { if (v) payload[k] = payload[k] ? payload[k] + ', ' + v : v; }
      else payload[k] = v;
    });
    delete payload.redirect;
    delete payload._honey;
    delete payload.botcheck;
    payload.replyto = payload.email || '';
    if (!payload.source_page) payload.source_page = location.pathname;

    var lines = [
      'Name: ' + val('fName'),
      'Company: ' + val('fCompany'),
      'Email: ' + val('fEmail'),
      'Phone: ' + val('fPhone'),
      'Type of job: ' + val('fType'),
      'Dates: ' + (el('bookingSummary') ? el('bookingSummary').value : val('datesSummary')),
      'Venue: ' + val('fVenue'),
      'Details: ' + val('fDetails')
    ];
    function fallback(){
      sending = false;
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Get my quote'; }
      var mailto = 'mailto:hello@doradocrew.com?subject=' + encodeURIComponent(payload.subject || 'New crew enquiry , doradocrew.com') + '&body=' + encodeURIComponent(lines.join('\n'));
      var err = el('formError');
      if (err) {
        err.innerHTML = 'Could not send automatically. Your details are still here. <a href="https://wa.me/447908221647?text=' + encodeURIComponent(lines.join('\n')) + '" target="_blank" rel="noopener">Send on WhatsApp</a> or <a href="' + mailto + '">send by email</a>, filled in for you.';
        err.style.display = 'block';
        err.scrollIntoView({ block:'center' });
      }
    }
    var controller = ('AbortController' in window) ? new AbortController() : null;
    var timer = controller ? setTimeout(function(){ controller.abort(); }, 12000) : null;
    fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      signal: controller ? controller.signal : undefined,
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function(r){
      return r.json().then(function(data){
        if (!r.ok || !data || (data.success !== true && data.success !== 'true')) throw new Error('send failed');
        return data;
      });
    }).then(function(){
      clearSaved();
      showSent();
      var box = el('sentBox');
      if (box) box.scrollIntoView({ block:'center' });
    }).catch(fallback).then(function(){ if (timer) clearTimeout(timer); });
  });
  window.addEventListener('pageshow', function(){
    if (submitBtn && !sending) { submitBtn.disabled = false; submitBtn.textContent = 'Get my quote'; }
  });

  /* ---- Init ---- */
  restore();
  renderDates();
  goToStep(step, false);
  updateSummary();
})();

/* Hide the floating contact bar and chat button while the booking form is on screen */
(function(){
  var f = document.getElementById('bookForm');
  if (!f || !('IntersectionObserver' in window)) return;
  new IntersectionObserver(function(entries){
    document.body.classList.toggle('in-booking', entries[0].isIntersecting);
  }, { rootMargin: '0px 0px -40% 0px' }).observe(f);
})();
