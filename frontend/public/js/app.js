/* ClinicFlow single-page app: hash router + views for patients, doctors and admins. */
(function () {
  'use strict';

  const { session } = window.api;
  const view = document.getElementById('view');
  const nav = document.getElementById('nav');
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // ---------- helpers ----------
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseDate = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
  const time12 = (s) => {
    const [h, m] = s.slice(11, 16).split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
  };
  const prettyDate = (s) => { const d = parseDate(s); return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const money = (n) => `Rs ${Number(n).toLocaleString()}`;
  const statusLabel = (s) => (s === 'no_show' ? 'no-show' : s);

  let toastTimer;
  function toast(message, kind) {
    const el = document.getElementById('toast');
    el.textContent = message;
    el.className = `toast ${kind || ''}`;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
  }

  function errorBox(err) {
    return `<div class="alert error" role="alert" data-testid="error">${esc(err.message || err)}</div>`;
  }

  function render(html) {
    view.innerHTML = html;
    view.focus({ preventScroll: true });
  }

  function homeFor(user) {
    if (!user) return '#/';
    return { patient: '#/book', doctor: '#/schedule', admin: '#/dashboard' }[user.role] || '#/';
  }

  // ---------- navigation ----------
  function renderNav() {
    const user = session.user;
    const route = window.location.hash || '#/';
    const link = (href, text, id) => `<a href="${href}" data-testid="nav-${id}" class="${route === href ? 'active' : ''}">${text}</a>`;
    if (!user) {
      nav.innerHTML = link('#/login', 'Log in', 'login') + link('#/register', 'Create account', 'register');
      return;
    }
    const links = {
      patient: link('#/book', 'Book appointment', 'book') + link('#/appointments', 'My appointments', 'appointments'),
      doctor: link('#/schedule', 'My schedule', 'schedule'),
      admin: link('#/dashboard', 'Dashboard', 'dashboard') + link('#/admin/appointments', 'Appointments', 'admin-appointments') + link('#/admin/doctors/new', 'Add doctor', 'add-doctor'),
    }[user.role] || '';
    nav.innerHTML = `${links}<span class="who" data-testid="current-user">${esc(user.name)}</span>
      <button type="button" id="logout" data-testid="logout">Log out</button>`;
    document.getElementById('logout').onclick = () => {
      session.clear();
      toast('You have been logged out');
      window.location.hash = '#/login';
    };
  }

  // ---------- views ----------
  function viewLanding() {
    render(`
      <section class="hero">
        <div>
          <span class="tag">For patients, doctors and clinic staff</span>
          <h1>Book a doctor in under a minute. No phone queues.</h1>
          <p class="muted">ClinicFlow shows every doctor's real free time slots, stops double-bookings,
            and gives the clinic a live view of each day's schedule.</p>
          <ul>
            <li>Pick a specialty, a doctor and an open slot</li>
            <li>Cancel online and free the slot for someone else</li>
            <li>Doctors see their day and record completed visits and no-shows</li>
            <li>Admins track utilisation and no-show rates per doctor</li>
          </ul>
          <div class="row"><a class="btn" href="#/register" data-testid="cta-register">Create a free account</a>
            <a class="btn secondary" href="#/login">I already have one</a></div>
        </div>
        <div class="card">
          <h2 style="margin-top:0">Our specialties</h2>
          <div id="spec-list" class="list"><p class="muted">Loading…</p></div>
        </div>
      </section>`);
    window.api.get('/specialties').then(({ specialties }) => {
      document.getElementById('spec-list').innerHTML = specialties.map((s) => `
        <div class="spread"><span>${esc(s.name)}</span><span class="muted small">${s.doctors} doctor${s.doctors === 1 ? '' : 's'}</span></div>`).join('')
        || '<p class="muted">No doctors yet.</p>';
    }).catch((e) => { document.getElementById('spec-list').innerHTML = errorBox(e); });
  }

  function viewLogin() {
    render(`
      <div class="card auth">
        <h1>Log in</h1>
        <p class="muted">Welcome back to ClinicFlow.</p>
        <div id="form-error"></div>
        <form id="login-form" novalidate>
          <div class="field"><label for="email">Email</label>
            <input id="email" name="email" type="email" autocomplete="username" required data-testid="login-email"></div>
          <div class="field"><label for="password">Password</label>
            <input id="password" name="password" type="password" autocomplete="current-password" required data-testid="login-password"></div>
          <button class="btn block" type="submit" data-testid="login-submit">Log in</button>
        </form>
        <p class="small muted">New here? <a href="#/register">Create an account</a></p>
      </div>`);
    document.getElementById('login-form').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const btn = f.querySelector('button');
      btn.disabled = true;
      try {
        const { token, user } = await window.api.post('/auth/login', { email: f.email.value, password: f.password.value });
        session.save(token, user);
        toast(`Welcome, ${user.name}`);
        window.location.hash = homeFor(user);
      } catch (err) {
        document.getElementById('form-error').innerHTML = errorBox(err);
        btn.disabled = false;
      }
    };
  }

  function viewRegister() {
    render(`
      <div class="card auth">
        <h1>Create your patient account</h1>
        <p class="muted">You will use it to book and manage appointments.</p>
        <div id="form-error"></div>
        <form id="register-form" novalidate>
          <div class="field"><label for="name">Full name</label>
            <input id="name" name="name" autocomplete="name" required data-testid="register-name"></div>
          <div class="field"><label for="email">Email</label>
            <input id="email" name="email" type="email" autocomplete="email" required data-testid="register-email"></div>
          <div class="field"><label for="phone">Phone (optional)</label>
            <input id="phone" name="phone" type="tel" autocomplete="tel" placeholder="+92 300 0000000" data-testid="register-phone"></div>
          <div class="field"><label for="password">Password</label>
            <input id="password" name="password" type="password" autocomplete="new-password" required data-testid="register-password">
            <span class="small muted">At least 8 characters with letters and numbers.</span></div>
          <button class="btn block" type="submit" data-testid="register-submit">Create account</button>
        </form>
      </div>`);
    document.getElementById('register-form').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const btn = f.querySelector('button');
      btn.disabled = true;
      try {
        const { token, user } = await window.api.post('/auth/register', {
          name: f.name.value, email: f.email.value, phone: f.phone.value, password: f.password.value,
        });
        session.save(token, user);
        toast('Account created');
        window.location.hash = '#/book';
      } catch (err) {
        document.getElementById('form-error').innerHTML = errorBox(err);
        btn.disabled = false;
      }
    };
  }

  // --- patient: book ---
  async function viewBook() {
    const state = { specialty: null, doctor: null, date: null, slot: null, doctors: [] };
    render(`
      <div class="spread"><div><h1>Book an appointment</h1>
        <p class="muted">Choose a specialty, a doctor, then a free time.</p></div></div>
      <div id="chips" class="chips"></div>
      <div id="doctors" class="grid cols-2"><p class="muted">Loading doctors…</p></div>
      <section id="picker" hidden>
        <h2 id="picker-title"></h2>
        <div id="days" class="days" data-testid="days"></div>
        <div id="slots" class="slots" data-testid="slots"></div>
      </section>
      <section id="confirm" class="card summary" hidden></section>`);

    let specialties;
    try {
      [{ specialties }, { doctors: state.doctors }] = await Promise.all([window.api.get('/specialties'), window.api.get('/doctors')]);
    } catch (err) {
      document.getElementById('doctors').innerHTML = errorBox(err);
      return;
    }

    const chipsEl = document.getElementById('chips');
    const drawChips = () => {
      chipsEl.innerHTML = [{ name: null, label: 'All' }, ...specialties.map((s) => ({ name: s.name, label: s.name }))]
        .map((s) => `<button type="button" class="chip" data-spec="${esc(s.name || '')}" aria-pressed="${state.specialty === s.name}" data-testid="specialty">${esc(s.label)}</button>`).join('');
    };
    chipsEl.onclick = (e) => {
      const b = e.target.closest('.chip');
      if (!b) return;
      state.specialty = b.dataset.spec || null;
      drawChips();
      drawDoctors();
    };

    const drawDoctors = () => {
      const list = state.doctors.filter((d) => !state.specialty || d.specialty === state.specialty);
      document.getElementById('doctors').innerHTML = list.map((d) => `
        <button type="button" class="card doctor" data-id="${d.id}" aria-pressed="${state.doctor && state.doctor.id === d.id}" data-testid="doctor-card">
          <div class="spread"><h3>${esc(d.name)}</h3><span class="tag">${esc(d.specialty)}</span></div>
          <div class="muted small">${esc(d.bio || '')}</div>
          <div class="meta"><span>Room ${esc(d.room || '-')}</span><span>${d.slot_minutes} min visits</span><span>${money(d.fee)}</span>
            <span>${d.days.map((x) => WEEKDAYS[x]).join(' · ')}</span></div>
        </button>`).join('') || '<div class="empty">No doctors in this specialty yet.</div>';
    };
    document.getElementById('doctors').onclick = (e) => {
      const card = e.target.closest('.doctor');
      if (!card) return;
      state.doctor = state.doctors.find((d) => d.id === Number(card.dataset.id));
      state.slot = null;
      drawDoctors();
      drawDays();
    };

    const drawDays = () => {
      const picker = document.getElementById('picker');
      picker.hidden = false;
      document.getElementById('picker-title').textContent = `Pick a day with ${state.doctor.name}`;
      const days = [];
      const today = new Date();
      for (let i = 0; i < 14; i += 1) {
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
        days.push({ iso: isoDate(d), d, works: state.doctor.days.includes(d.getDay()) });
      }
      if (!state.date || !days.find((x) => x.iso === state.date && x.works)) {
        const first = days.find((x) => x.works);
        state.date = first ? first.iso : null;
      }
      document.getElementById('days').innerHTML = days.map((x) => `
        <button type="button" class="day" data-date="${x.iso}" ${x.works ? '' : 'disabled'} aria-pressed="${x.iso === state.date}" data-testid="day">
          <small>${WEEKDAYS[x.d.getDay()]}</small><b>${x.d.getDate()}</b><small>${MONTHS[x.d.getMonth()]}</small></button>`).join('');
      drawSlots();
      picker.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    document.getElementById('days').onclick = (e) => {
      const b = e.target.closest('.day');
      if (!b || b.disabled) return;
      state.date = b.dataset.date;
      state.slot = null;
      drawDays();
    };

    const drawSlots = async () => {
      const el = document.getElementById('slots');
      drawConfirm();
      if (!state.date) { el.innerHTML = '<div class="empty">This doctor has no working days in the next 2 weeks.</div>'; return; }
      el.innerHTML = '<p class="muted">Loading times…</p>';
      try {
        const { slots } = await window.api.get(`/doctors/${state.doctor.id}/slots?date=${state.date}`);
        const free = slots.filter((s) => s.available).length;
        el.innerHTML = slots.length ? slots.map((s) => `
          <button type="button" class="slot" data-start="${s.start}" ${s.available ? '' : 'disabled'}
            aria-pressed="${state.slot === s.start}" data-testid="${s.available ? 'slot-free' : 'slot-taken'}">${time12(s.start)}</button>`).join('')
          + (free ? '' : '<div class="empty" style="grid-column:1/-1">Fully booked on this day. Try another day.</div>')
          : '<div class="empty" style="grid-column:1/-1">No times on this day.</div>';
      } catch (err) {
        el.innerHTML = errorBox(err);
      }
    };
    document.getElementById('slots').onclick = (e) => {
      const b = e.target.closest('.slot');
      if (!b || b.disabled) return;
      state.slot = b.dataset.start;
      document.querySelectorAll('.slot').forEach((s) => s.setAttribute('aria-pressed', String(s === b)));
      drawConfirm();
    };

    const drawConfirm = () => {
      const el = document.getElementById('confirm');
      if (!state.slot) { el.hidden = true; return; }
      el.hidden = false;
      el.innerHTML = `
        <div><b>${esc(state.doctor.name)}</b> · ${esc(state.doctor.specialty)}<br>
          <span class="muted">${prettyDate(state.slot)} at ${time12(state.slot)} · Room ${esc(state.doctor.room || '-')} · ${money(state.doctor.fee)}</span></div>
        <div class="row" style="flex:1;justify-content:flex-end">
          <input id="reason" placeholder="Reason for visit (optional)" maxlength="300" style="min-width:220px;flex:1" data-testid="reason">
          <button type="button" class="btn" id="book-btn" data-testid="confirm-booking">Confirm booking</button>
        </div>`;
      document.getElementById('book-btn').onclick = async (ev) => {
        ev.target.disabled = true;
        try {
          await window.api.post('/appointments', {
            doctorId: state.doctor.id, startAt: state.slot, reason: document.getElementById('reason').value,
          });
          toast('Appointment booked');
          window.location.hash = '#/appointments';
        } catch (err) {
          toast(err.message, 'error');
          ev.target.disabled = false;
          if (err.status === 409) { state.slot = null; drawSlots(); }
        }
      };
    };

    drawChips();
    drawDoctors();
  }

  // --- patient: my appointments ---
  async function viewMyAppointments() {
    render('<h1>My appointments</h1><div id="lists"><p class="muted">Loading…</p></div>');
    const draw = async () => {
      const el = document.getElementById('lists');
      try {
        const { upcoming, past } = await window.api.get('/appointments/mine');
        const card = (a, canCancel) => `
          <div class="card appt" data-testid="appointment">
            <div class="when">${time12(a.start_at)}<small>${prettyDate(a.start_at)}</small></div>
            <div><b>${esc(a.doctor_name)}</b> · ${esc(a.specialty)} · Room ${esc(a.room || '-')}
              ${a.reason ? `<div class="muted small">${esc(a.reason)}</div>` : ''}
              ${a.doctor_notes ? `<div class="small">Doctor's note: ${esc(a.doctor_notes)}</div>` : ''}</div>
            <div class="row"><span class="status ${a.status}" data-testid="appointment-status">${statusLabel(a.status)}</span>
              ${canCancel ? `<button class="btn danger small" data-cancel="${a.id}" data-testid="cancel-appointment">Cancel</button>` : ''}</div>
          </div>`;
        el.innerHTML = `
          <h2>Upcoming (${upcoming.length})</h2>
          <div class="list" data-testid="upcoming">${upcoming.map((a) => card(a, true)).join('')
            || '<div class="card empty">No upcoming appointments. <a href="#/book">Book one now</a>.</div>'}</div>
          <h2>History</h2>
          <div class="list" data-testid="history">${past.map((a) => card(a, false)).join('') || '<div class="card empty">Nothing here yet.</div>'}</div>`;
      } catch (err) {
        el.innerHTML = errorBox(err);
      }
    };
    document.getElementById('lists').onclick = async (e) => {
      const b = e.target.closest('[data-cancel]');
      if (!b) return;
      if (!window.confirm('Cancel this appointment? The slot will be released for other patients.')) return;
      b.disabled = true;
      try {
        await window.api.patch(`/appointments/${b.dataset.cancel}/cancel`);
        toast('Appointment cancelled');
        draw();
      } catch (err) {
        toast(err.message, 'error');
        b.disabled = false;
      }
    };
    draw();
  }

  // --- doctor: schedule ---
  async function viewSchedule() {
    let date = isoDate(new Date());
    render(`
      <div class="spread"><div><h1>My schedule</h1><p class="muted" id="sched-sub"></p></div>
        <div class="row"><button class="btn secondary small" id="prev" aria-label="Previous day">◀</button>
          <input type="date" id="date" data-testid="schedule-date">
          <button class="btn secondary small" id="next" aria-label="Next day">▶</button>
          <button class="btn secondary small" id="today">Today</button></div></div>
      <div id="sched-stats" class="grid cols-4" style="margin:1rem 0"></div>
      <div id="sched" class="list"></div>`);
    const dateInput = document.getElementById('date');
    const shift = (n) => { const d = parseDate(date); d.setDate(d.getDate() + n); date = isoDate(d); draw(); };
    document.getElementById('prev').onclick = () => shift(-1);
    document.getElementById('next').onclick = () => shift(1);
    document.getElementById('today').onclick = () => { date = isoDate(new Date()); draw(); };
    dateInput.onchange = () => { if (dateInput.value) { date = dateInput.value; draw(); } };

    async function draw() {
      dateInput.value = date;
      document.getElementById('sched-sub').textContent = prettyDate(date);
      const el = document.getElementById('sched');
      try {
        const { summary, appointments } = await window.api.get(`/doctor/schedule?date=${date}`);
        const stat = (v, l) => `<div class="card stat"><div class="value">${v}</div><div class="label">${l}</div></div>`;
        document.getElementById('sched-stats').innerHTML = stat(summary.total, 'Patients today') + stat(summary.booked, 'Waiting')
          + stat(summary.completed, 'Completed') + stat(summary.no_show, 'No-shows');
        const canClose = date <= isoDate(new Date());
        el.innerHTML = appointments.map((a) => `
          <div class="card appt" data-testid="schedule-item">
            <div class="when">${time12(a.start_at)}<small>to ${time12(a.end_at)}</small></div>
            <div><b>${esc(a.patient_name)}</b> <span class="muted small">${esc(a.patient_phone || a.patient_email)}</span>
              <div class="muted small">${esc(a.reason || 'No reason given')}</div>
              ${a.status === 'booked' && canClose ? `<input class="small" placeholder="Visit notes (optional)" data-notes="${a.id}" style="margin-top:.4rem;width:100%">` : ''}
              ${a.doctor_notes ? `<div class="small">Notes: ${esc(a.doctor_notes)}</div>` : ''}</div>
            <div class="row"><span class="status ${a.status}">${statusLabel(a.status)}</span>
              ${a.status === 'booked' && canClose ? `
                <button class="btn small" data-status="completed" data-id="${a.id}" data-testid="mark-completed">Completed</button>
                <button class="btn secondary small" data-status="no_show" data-id="${a.id}" data-testid="mark-no-show">No-show</button>` : ''}</div>
          </div>`).join('') || '<div class="card empty">No appointments on this day.</div>';
      } catch (err) {
        el.innerHTML = errorBox(err);
      }
    }
    document.getElementById('sched').onclick = async (e) => {
      const b = e.target.closest('[data-status]');
      if (!b) return;
      b.disabled = true;
      const notesEl = document.querySelector(`[data-notes="${b.dataset.id}"]`);
      try {
        await window.api.patch(`/appointments/${b.dataset.id}/status`, { status: b.dataset.status, notes: notesEl ? notesEl.value : '' });
        toast('Visit updated');
        draw();
      } catch (err) {
        toast(err.message, 'error');
        b.disabled = false;
      }
    };
    draw();
  }

  // --- admin ---
  async function viewDashboard() {
    render('<h1>Clinic dashboard</h1><p class="muted">Live numbers for the next 7 days.</p><div id="dash"><p class="muted">Loading…</p></div>');
    const el = document.getElementById('dash');
    try {
      const { totals, doctors } = await window.api.get('/admin/stats');
      const stat = (v, l, id) => `<div class="card stat" data-testid="stat-${id}"><div class="value">${v}</div><div class="label">${l}</div></div>`;
      el.innerHTML = `
        <div class="grid cols-4" style="margin:1rem 0">
          ${stat(totals.today, 'Appointments today', 'today')}${stat(totals.upcoming, 'Upcoming bookings', 'upcoming')}
          ${stat(totals.doctors, 'Active doctors', 'doctors')}${stat(totals.patients, 'Registered patients', 'patients')}</div>
        <div class="card table-wrap"><h2 style="margin-top:0">Doctors</h2>
          <table data-testid="doctor-stats"><thead><tr><th>Doctor</th><th>Specialty</th><th>Booked (7 days)</th><th>Utilisation</th>
            <th>Completed</th><th>No-shows</th><th>No-show rate</th><th>Cancelled</th></tr></thead>
          <tbody>${doctors.map((d) => `<tr>
            <td><b>${esc(d.name)}</b></td><td>${esc(d.specialty)}</td><td>${d.bookedNext7Days} / ${d.capacityNext7Days}</td>
            <td><div class="row"><div class="bar"><span style="width:${d.utilization}%"></span></div>${d.utilization}%</div></td>
            <td>${d.completed}</td><td>${d.noShow}</td>
            <td><span class="status ${d.noShowRate >= 20 ? 'no_show' : 'completed'}">${d.noShowRate}%</span></td><td>${d.cancelled}</td></tr>`).join('')}
          </tbody></table></div>`;
    } catch (err) {
      el.innerHTML = errorBox(err);
    }
  }

  async function viewAdminAppointments() {
    let date = isoDate(new Date());
    render(`<div class="spread"><h1>All appointments</h1><input type="date" id="date"></div><div id="list" class="card table-wrap" style="margin-top:1rem"></div>`);
    const input = document.getElementById('date');
    input.value = date;
    const draw = async () => {
      const el = document.getElementById('list');
      try {
        const { appointments } = await window.api.get(`/admin/appointments?date=${date}`);
        el.innerHTML = appointments.length ? `<table><thead><tr><th>Time</th><th>Patient</th><th>Doctor</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>
          ${appointments.map((a) => `<tr><td>${time12(a.start_at)}</td><td>${esc(a.patient_name)}</td><td>${esc(a.doctor_name)}<div class="muted small">${esc(a.specialty)}</div></td>
            <td class="small">${esc(a.reason || '')}</td><td><span class="status ${a.status}">${statusLabel(a.status)}</span></td>
            <td>${a.status === 'booked' ? `<button class="btn danger small" data-cancel="${a.id}">Cancel</button>` : ''}</td></tr>`).join('')}
          </tbody></table>` : '<div class="empty">No appointments on this day.</div>';
      } catch (err) {
        el.innerHTML = errorBox(err);
      }
    };
    input.onchange = () => { if (input.value) { date = input.value; draw(); } };
    document.getElementById('list').onclick = async (e) => {
      const b = e.target.closest('[data-cancel]');
      if (!b || !window.confirm('Cancel this appointment for the patient?')) return;
      try { await window.api.patch(`/appointments/${b.dataset.cancel}/cancel`); toast('Cancelled'); draw(); } catch (err) { toast(err.message, 'error'); }
    };
    draw();
  }

  function viewAddDoctor() {
    const hourRow = (wd = 1, s = '09:00', e = '13:00') => `
      <div class="hours-row"><select name="wd">${WEEKDAYS.map((d, i) => `<option value="${i}" ${i === wd ? 'selected' : ''}>${d}</option>`).join('')}</select>
        <input type="time" name="start" value="${s}"><input type="time" name="end" value="${e}">
        <button type="button" class="btn secondary small" data-remove aria-label="Remove">✕</button></div>`;
    render(`
      <div class="card" style="max-width:720px;margin:0 auto">
        <h1>Add a doctor</h1><p class="muted">Creates the doctor's login and weekly working hours.</p>
        <div id="form-error"></div>
        <form id="doc-form" novalidate>
          <div class="grid cols-2">
            <div class="field"><label for="d-name">Full name</label><input id="d-name" name="name" required></div>
            <div class="field"><label for="d-email">Login email</label><input id="d-email" name="email" type="email" required></div>
            <div class="field"><label for="d-pass">Temporary password</label><input id="d-pass" name="password" type="password" autocomplete="new-password" required></div>
            <div class="field"><label for="d-spec">Specialty</label><input id="d-spec" name="specialty" list="spec-options" required>
              <datalist id="spec-options"></datalist></div>
            <div class="field"><label for="d-room">Room</label><input id="d-room" name="room"></div>
            <div class="field"><label for="d-slot">Visit length (minutes)</label><input id="d-slot" name="slotMinutes" type="number" min="5" max="120" value="20"></div>
            <div class="field"><label for="d-fee">Consultation fee (Rs)</label><input id="d-fee" name="fee" type="number" min="0" value="2000"></div>
          </div>
          <div class="field"><label for="d-bio">Short bio</label><textarea id="d-bio" name="bio" maxlength="500"></textarea></div>
          <label>Working hours</label>
          <div id="hours">${hourRow(1)}${hourRow(3)}${hourRow(5)}</div>
          <button type="button" class="btn secondary small" id="add-hours">+ Add hours</button>
          <div style="margin-top:1rem"><button class="btn" type="submit">Create doctor</button></div>
        </form>
      </div>`);
    window.api.get('/specialties').then(({ specialties }) => {
      document.getElementById('spec-options').innerHTML = specialties.map((s) => `<option value="${esc(s.name)}">`).join('');
    }).catch(() => {});
    const hoursEl = document.getElementById('hours');
    document.getElementById('add-hours').onclick = () => hoursEl.insertAdjacentHTML('beforeend', hourRow(2));
    hoursEl.onclick = (e) => { if (e.target.closest('[data-remove]')) e.target.closest('.hours-row').remove(); };
    document.getElementById('doc-form').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const hours = [...hoursEl.querySelectorAll('.hours-row')].map((r) => ({
        weekday: Number(r.querySelector('[name=wd]').value), start: r.querySelector('[name=start]').value, end: r.querySelector('[name=end]').value,
      }));
      try {
        const { doctor } = await window.api.post('/admin/doctors', {
          name: f.name.value, email: f.email.value, password: f.password.value, specialty: f.specialty.value,
          room: f.room.value, slotMinutes: Number(f.slotMinutes.value), fee: Number(f.fee.value), bio: f.bio.value, hours,
        });
        toast(`${doctor.name} added`);
        window.location.hash = '#/dashboard';
      } catch (err) {
        document.getElementById('form-error').innerHTML = errorBox(err);
      }
    };
  }

  // ---------- router ----------
  const routes = {
    '#/': { view: viewLanding },
    '#/login': { view: viewLogin, guest: true },
    '#/register': { view: viewRegister, guest: true },
    '#/book': { view: viewBook, role: 'patient' },
    '#/appointments': { view: viewMyAppointments, role: 'patient' },
    '#/schedule': { view: viewSchedule, role: 'doctor' },
    '#/dashboard': { view: viewDashboard, role: 'admin' },
    '#/admin/appointments': { view: viewAdminAppointments, role: 'admin' },
    '#/admin/doctors/new': { view: viewAddDoctor, role: 'admin' },
  };

  function route() {
    const hash = window.location.hash || '#/';
    const r = routes[hash];
    const user = session.user;
    if (!r) { window.location.hash = '#/'; return; }
    if ((r.guest || hash === '#/') && user) { window.location.hash = homeFor(user); return; }
    if (r.role && (!user || user.role !== r.role)) { window.location.hash = user ? homeFor(user) : '#/login'; return; }
    renderNav();
    r.view();
  }

  window.addEventListener('hashchange', route);
  fetch('/version.json').then((r) => r.json()).then((v) => {
    document.getElementById('version').textContent = `v${v.version}`;
  }).catch(() => {});
  route();
}());
