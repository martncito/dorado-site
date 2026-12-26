/* Dorado Crew shared booking system for service pages.
   Same behaviour as the homepage booking form: crew pill + chips set crew
   for every date, multi-date picker with per-date crew, venue suggestions
   from OpenStreetMap, Web3Forms with success
   check and mailto fallback to hello@doradocrew.com. */
(function(){
  var form = document.getElementById('bookForm');
  if (!form) return;
  var loadedAt = Date.now();

  /* ---- Crew: one pill in step 1, per-date steppers in step 2 ---- */
  var crewHidden = document.getElementById('fCrew');
  var crewCountEl = document.getElementById('crewCount');
  var crewVal = 4;
  function renderCrew(){
    crewVal = Math.max(1, Math.min(60, crewVal));
    crewHidden.value = crewVal;
    if (crewCountEl.textContent !== String(crewVal)) {
      crewCountEl.textContent = crewVal;
      crewCountEl.classList.remove('pop'); void crewCountEl.offsetWidth; crewCountEl.classList.add('pop');
    }
    document.querySelectorAll('.crew-chips button').forEach(function(b){ b.classList.toggle('active', parseInt(b.getAttribute('data-crew'),10)===crewVal); });
    document.querySelectorAll('#dateList .date-row').forEach(function(row){ setRowCrew(row, crewVal); });
    updateSummary();
  }
  function setRowCrew(row, n){
    n = Math.max(1, Math.min(60, n));
    row.setAttribute('data-crew', String(n));
    var out = row.querySelector('.date-crew output');
    if (out) out.innerHTML = '<span>' + n + '</span> <small>crew</small>';
  }
  document.getElementById('crewMinus').addEventListener('click', function(){ crewVal -= 1; renderCrew(); });
  document.getElementById('crewPlus').addEventListener('click', function(){ crewVal += 1; renderCrew(); });
  document.querySelectorAll('.crew-chips button').forEach(function(b){ b.addEventListener('click', function(){ crewVal = parseInt(b.getAttribute('data-crew'),10); renderCrew(); }); });

  /* ---- Multi-date picker, each date with its own crew number ---- */
  var today = new Date();
  function isoOf(d){ return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); }
  var todayIso = isoOf(today);
  var dateList = document.getElementById('dateList');
  var dateSummary = document.getElementById('dateSummary');
  function fmtDate(iso){
    if (!iso) return '';
    var parts = iso.split('-');
    var d = new Date(parseInt(parts[0],10), parseInt(parts[1],10)-1, parseInt(parts[2],10));
    return d.toLocaleDateString('en-GB', { weekday:'short', day:'numeric', month:'short' });
  }
  function getDateEntries(){
    var entries = [];
    dateList.querySelectorAll('.date-row').forEach(function(row){
      var inp = row.querySelector('input[type="date"]');
      if (inp && inp.value) entries.push({ iso: inp.value, crew: parseInt(row.getAttribute('data-crew') || crewVal, 10) });
    });
    entries.sort(function(a,b){ return a.iso < b.iso ? -1 : 1; });
    return entries;
  }
  function getDates(){ return getDateEntries().map(function(e){ return e.iso; }); }
  function updateSummary(){
    var entries = getDateEntries();
    var dsHidden = document.getElementById('datesSummary');
    var dcHidden = document.getElementById('datesCrew');
    if (!entries.length) {
      dateSummary.innerHTML = 'Pick a date to get started.';
      if (dsHidden) dsHidden.value = '';
      if (dcHidden) dcHidden.value = '';
      return;
    }
    var text = entries.map(function(e){ return fmtDate(e.iso) + ', ' + e.crew + ' crew'; }).join(' \u00b7 ');
    if (dsHidden) dsHidden.value = text;
    if (dcHidden) dcHidden.value = text;
    dateSummary.innerHTML = '<strong>' + text + '</strong>';
  }
  var CAL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
  function addDateRow(value, crew){
    var existing = getDates();
    if (value && existing.indexOf(value) !== -1) return null;
    var row = document.createElement('div');
    row.className = 'date-row';
    row.setAttribute('data-crew', String(crew || crewVal));
    var count = dateList.children.length + 1;
    var label = document.createElement('label');
    label.textContent = 'Date ' + count;
    var pick = document.createElement('span');
    pick.className = 'date-pick';
    pick.innerHTML = CAL_SVG + '<span class="date-hint">Choose a date</span><span class="chev">\u2304</span>';
    var inp = document.createElement('input');
    inp.type = 'date'; inp.name = 'dates'; inp.min = todayIso; inp.setAttribute('aria-label', 'Job date ' + count);
    if (value) inp.value = value;
    pick.insertBefore(inp, pick.querySelector('.chev'));
    function refreshPick(){ pick.classList.toggle('has-date', !!inp.value); }
    inp.addEventListener('change', function(){
      var all = getDates();
      var dup = all.filter(function(v){ return v === inp.value; }).length > 1;
      if (dup) { inp.value = ''; }
      refreshPick(); renumber(); updateSummary();
    });
    inp.addEventListener('input', refreshPick);
    pick.addEventListener('click', function(){
      inp.focus();
      if (inp.showPicker) { try { inp.showPicker(); } catch(e){} }
    });
    var stepper = document.createElement('span');
    stepper.className = 'date-crew';
    stepper.innerHTML = '<button type="button" aria-label="One fewer crew on this date">\u2212</button><output></output><button type="button" aria-label="One more crew on this date">+</button>';
    var minusBtn = stepper.querySelectorAll('button')[0];
    var plusBtn = stepper.querySelectorAll('button')[1];
    function bump(delta){
      var n = parseInt(row.getAttribute('data-crew') || crewVal, 10) + delta;
      setRowCrew(row, n);
      updateSummary();
    }
    minusBtn.addEventListener('click', function(){ bump(-1); });
    plusBtn.addEventListener('click', function(){ bump(1); });
    var rm = document.createElement('button');
    rm.type = 'button'; rm.className = 'remove-date'; rm.textContent = '\u00d7'; rm.setAttribute('aria-label','Remove this date');
    rm.addEventListener('click', function(){
      if (dateList.children.length <= 1) { inp.value = ''; refreshPick(); updateSummary(); return; }
      row.remove(); renumber(); updateSummary();
    });
    row.appendChild(label); row.appendChild(pick); row.appendChild(stepper); row.appendChild(rm);
    dateList.appendChild(row);
    setRowCrew(row, crew || crewVal);
    refreshPick(); renumber(); updateSummary();
    return inp;
  }
  function renumber(){
    dateList.querySelectorAll('.date-row').forEach(function(r, idx){ var l = r.querySelector('label'); if (l) l.textContent = 'Date ' + (idx+1); });
  }
  addDateRow('');
  document.getElementById('addDateBtn').addEventListener('click', function(){
    var inp = addDateRow('');
    if (inp) { var pick = inp.closest('.date-pick'); if (pick) pick.click(); }
  });
  var runPicker = document.getElementById('runPicker');
  var runStart = document.getElementById('runStart');
  var runEnd = document.getElementById('runEnd');
  runStart.min = todayIso; runEnd.min = todayIso;
  document.getElementById('addRunBtn').addEventListener('click', function(){
    runPicker.classList.toggle('open');
    if (runPicker.classList.contains('open')) runStart.focus();
  });
  document.getElementById('addRunCancel').addEventListener('click', function(){ runPicker.classList.remove('open'); });
  document.getElementById('addRunConfirm').addEventListener('click', function(){
    if (!runStart.value || !runEnd.value) return;
    var s = new Date(runStart.value + 'T12:00:00');
    var e = new Date(runEnd.value + 'T12:00:00');
    if (e < s) { var t = s; s = e; e = t; }
    var cur = new Date(s); var guard = 0;
    if (getDates().length === 0 && dateList.children.length === 1) dateList.innerHTML = '';
    while (cur <= e && guard < 62) { addDateRow(isoOf(cur)); cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1, 12); guard++; }
    if (!dateList.children.length) addDateRow('');
    runPicker.classList.remove('open');
    updateSummary();
  });
  renderCrew();

  /* ---- Venue / location search (OpenStreetMap Nominatim, no key) ---- */
  (function(){
    var venue = document.getElementById('fVenue');
    var box = document.getElementById('venueSuggest');
    var mapHidden = document.getElementById('fVenueMap');
    if (!venue) return;
    var timer = null, seq = 0;
    function setMaps(q){
      if (mapHidden) mapHidden.value = (q && q.trim().length >= 3) ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q.trim()) : '';
    }
    venue.addEventListener('input', function(){
      var q = venue.value.trim();
      setMaps(q);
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
                setMaps(item.display_name);
                venue.focus();
              });
              box.appendChild(b);
            });
            box.hidden = false;
          })
          .catch(function(){ box.hidden = true; });
      }, 300);
    });
    document.addEventListener('click', function(e){
      if (!venue.parentElement.contains(e.target)) { box.hidden = true; }
    });
  })();

  /* ---- Sent state (also handles ?sent=1 return) ---- */
  function showSent(){
    var sentBox = document.getElementById('sentBox');
    if (sentBox) { sentBox.hidden = false; sentBox.focus({ preventScroll:true }); }
    form.hidden = true;
  }
  if (/[?&]sent=1/.test(location.search)) {
    showSent();
    var sb = document.getElementById('sentBox');
    if (sb) sb.scrollIntoView({ block:'center' });
  }

  /* ---- Submit: validate, then Web3Forms AJAX with success check ---- */
  var sending = false;
  form.addEventListener('submit', function(e){
    e.preventDefault();
    if (sending) return;
    function val(id){ var el=document.getElementById(id); return el ? el.value.trim() : ''; }
    var err = document.getElementById('formError');
    function showErr(msg, focusId){
      if (err) { err.textContent = msg; err.style.display = 'block'; }
      var bad = focusId && document.getElementById(focusId);
      if (bad) {
        bad.focus();
        bad.classList.add('bad');
        bad.addEventListener('input', function(){ bad.classList.remove('bad'); }, { once:true });
      }
      [err, bad].forEach(function(el){ if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } });
    }
    if (err) err.style.display = 'none';
    if (!val('fName') || !val('fEmail')) {
      showErr('Please add your name and email so we can reply to you.', !val('fName') ? 'fName' : 'fEmail');
      return;
    }
    if (!getDateEntries().length) {
      showErr('Please pick at least one date. Tap a date to choose it.');
      var firstPick = document.querySelector('#dateList .date-pick');
      if (firstPick) firstPick.click();
      return;
    }
    if (!val('fVenue')) {
      showErr('Please add the venue or rough location. Where is the job?', 'fVenue');
      return;
    }
    updateSummary();
    var honey = form.querySelector('input[name="_honey"]');
    if ((honey && honey.value) || Date.now() - loadedAt < 3000) { showSent(); return; }

    var send = form.querySelector('button[type="submit"]');
    sending = true;
    send.disabled = true;
    send.textContent = 'Sending…';

    var fd = new FormData(form);
    var payload = {};
    fd.forEach(function(v, k){
      if (k === 'dates') { if (v) payload[k] = payload[k] ? payload[k] + ', ' + v : v; }
      else payload[k] = v;
    });
    delete payload.redirect;
    delete payload._honey;
    delete payload.botcheck;
    payload.replyto = payload.email || '';

    function fallback(){
      sending = false;
      send.disabled = false;
      send.textContent = 'Request Crew Availability & Quote';
      var lines = [
        'Name: ' + val('fName'),
        'Company: ' + val('fCompany'),
        'Email: ' + val('fEmail'),
        'Phone: ' + val('fPhone'),
        'Type of job: ' + val('fType'),
        'Crew per date: ' + val('fCrew'),
        'Dates: ' + val('datesSummary'),
        'Venue: ' + val('fVenue'),
        'Details: ' + val('fDetails')
      ];
      var mailto = 'mailto:hello@doradocrew.com?subject=' + encodeURIComponent(payload.subject || 'New crew enquiry , doradocrew.com') + '&body=' + encodeURIComponent(lines.join('\n'));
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
      showSent();
      var sb = document.getElementById('sentBox');
      if (sb) sb.scrollIntoView({ block:'center' });
    }).catch(fallback).then(function(){ if (timer) clearTimeout(timer); });
  });
  window.addEventListener('pageshow', function(){
    var send = form.querySelector('button[type="submit"]');
    if (send && !sending) { send.disabled = false; send.textContent = 'Request Crew Availability & Quote'; }
  });
})();
