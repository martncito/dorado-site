/* Dorado Crew: per-date call/finish/overnight/breaks + booking summary.
   Shared enhancement for every booking form (homepage, mobile, service
   pages) so the fields and summary cannot drift between pages. */
(function(){
  var form = document.getElementById('bookForm');
  if (!form) return;
  var style = document.createElement('style');
  style.textContent =
    '.date-times{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;margin:8px 0 4px;flex:1 1 100%;width:100%;min-width:0;box-sizing:border-box}' +
    '.date-times label{font-size:.82rem;font-weight:600;color:var(--muted,#4a453c);display:block;min-width:0;white-space:normal}' +
    '.date-times input[type=time],.date-times input[type=text]{width:100%;min-height:44px;margin-top:4px;padding:8px 10px;border:1px solid var(--line,#e3d7bd);border-radius:10px;font-size:16px;background:#fff;color:var(--ink,#1c1a17);box-sizing:border-box;min-width:0;max-width:100%}' +
    '.date-times .overnight{display:flex;align-items:center;gap:8px;min-height:44px;font-size:.9rem}' +
    '.date-times .overnight input{width:20px;height:20px;accent-color:#b08d3a}' +
    '.book-summary{margin:18px 0 0;border:1px solid var(--line,#e3d7bd);border-radius:14px;overflow:hidden;background:#fff;color:var(--ink-2,#1c1a17)}' +
    'form.book .book-summary td{color:var(--ink-2,#1c1a17)}' +
    '.book-summary h3{margin:0;padding:12px 14px 8px;font-size:1rem}' +
    '.book-summary table{width:100%;border-collapse:collapse;font-size:.92rem;table-layout:auto}' +
    '@media (max-width:400px){.date-times{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.book-summary th,.book-summary td{padding:8px 8px}}' +
    '.book-summary th,.book-summary td{padding:8px 14px;text-align:left;border-top:1px solid var(--line,#e3d7bd)}' +
    '.book-summary th{font-size:.78rem;text-transform:uppercase;letter-spacing:.04em;color:var(--muted,#4a453c)}' +
    'form.book .book-clarify,.book-clarify{font-size:.9rem;color:var(--muted,#4a453c);margin:12px 0 0}' +
    'form.book .form-privacy{color:var(--muted,#4a453c)}';
  document.head.appendChild(style);

  var hidden = document.createElement('input');
  hidden.type = 'hidden'; hidden.name = 'booking_summary'; hidden.id = 'bookingSummary';
  form.appendChild(hidden);

  var summary = document.createElement('div');
  summary.className = 'book-summary'; summary.id = 'bookSummary';
  summary.innerHTML = '<h3>Your enquiry</h3><table><thead><tr><th>Date</th><th>Crew</th><th>Call</th><th>Finish</th></tr></thead><tbody><tr><td colspan="4">Pick a date above and your enquiry will show here.</td></tr></tbody></table>';
  var clarify = document.createElement('p');
  clarify.className = 'book-clarify';
  clarify.textContent = 'We’ll check availability and respond with a clear quotation, usually the same day. Your booking is not confirmed until we agree the details.';
  var submitBtn = form.querySelector('button[type="submit"]');
  var submitWrap = submitBtn ? submitBtn.parentElement : null;
  if (submitWrap) { form.insertBefore(summary, submitWrap); form.insertBefore(clarify, submitWrap); }
  else { form.appendChild(summary); form.appendChild(clarify); }
  if (submitBtn) submitBtn.textContent = 'Request Crew Availability & Quote';

  function fmt(iso){
    var p = iso.split('-');
    var d = new Date(+p[0], +p[1]-1, +p[2]);
    return d.toLocaleDateString('en-GB', { weekday:'short', day:'numeric', month:'short' });
  }
  function rows(){ return Array.prototype.slice.call(form.querySelectorAll('#dateList .date-row')); }
  function enhance(row){
    if (row.querySelector('.date-times')) return;
    var box = document.createElement('div');
    box.className = 'date-times';
    box.innerHTML =
      '<label>Call time<input type="time" class="dt-call" aria-label="Call time"></label>' +
      '<label>Expected finish<input type="time" class="dt-finish" aria-label="Expected finish time"></label>' +
      '<label class="overnight"><input type="checkbox" class="dt-overnight"> Overnight shift</label>' +
      '<label>Breaks, if known<input type="text" class="dt-breaks" maxlength="120" placeholder="e.g. 30 mins paid"></label>';
    row.appendChild(box);
    box.addEventListener('input', update);
    box.addEventListener('change', update);
  }
  function update(){
    var entries = [];
    rows().forEach(function(row){
      enhance(row);
      var date = row.querySelector('input[type="date"]');
      if (!date || !date.value) return;
      var call = row.querySelector('.dt-call').value;
      var finish = row.querySelector('.dt-finish').value;
      var overnight = row.querySelector('.dt-overnight').checked ||
        (call && finish && finish <= call);
      if (overnight && finish) row.querySelector('.dt-overnight').checked = true;
      entries.push({
        iso: date.value,
        crew: row.getAttribute('data-crew') ||
          (document.getElementById('fCrew') || {}).value || '',
        call: call, finish: finish, overnight: overnight,
        breaks: row.querySelector('.dt-breaks').value.trim()
      });
    });
    entries.sort(function(a,b){ return a.iso < b.iso ? -1 : 1; });
    summary.hidden = false;
    if (!entries.length) {
      summary.querySelector('tbody').innerHTML =
        '<tr><td colspan="4">Pick a date above and your enquiry will show here.</td></tr>';
      hidden.value = '';
      return;
    }
    summary.querySelector('tbody').innerHTML = entries.map(function(e){
      return '<tr><td>' + fmt(e.iso) + '</td><td>' + e.crew + '</td><td>' + (e.call || 'TBC') +
        '</td><td>' + (e.finish || 'TBC') + (e.overnight && e.finish ? ' (overnight)' : '') + '</td></tr>';
    }).join('');
    hidden.value = entries.map(function(e){
      return fmt(e.iso) + ': ' + e.crew + ' crew, call ' + (e.call || 'TBC') +
        ', finish ' + (e.finish || 'TBC') + (e.overnight ? ' overnight' : '') +
        (e.breaks ? ', breaks: ' + e.breaks : '');
    }).join(' | ');
  }
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('click', function(){ setTimeout(update, 50); });
  form.addEventListener('submit', update, true);
  window.addEventListener('pageshow', update);
  new MutationObserver(update).observe(document.getElementById('dateList') || form, { childList:true });
  update();
})();
