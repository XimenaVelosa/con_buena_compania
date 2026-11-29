(() => {
  const $ = (selector) => document.querySelector(selector);
  let user = null;
  let records = [];
  let scheduledVisits = [];
  let revision = 0;
  let detailId = null;
  let requestsRevision = 0;
  let requestPage = 1;
  let requestRecords = [];
  let scheduledRequest = null;
  const dialog = $('#client-detail');
  const scheduleVisitDialog = $('#schedule-visit-dialog');
  const knownRoutes = ['home', 'clients', 'visits', 'requests', 'new-visit'];
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  const plain = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function notice(message) {
    $('#crm-notice').textContent = message;
    $('#crm-notice').hidden = !message;
  }

  async function api(path, options = {}) {
    let response;
    try {
      response = await fetch(`${window.CBC_API_URL}${path}`, { ...options, credentials: 'include', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-CRM-Request': '1', ...options.headers } });
    } catch {
      throw new Error('No pudimos conectar con el sistema. Comprueba tu conexión y vuelve a intentar.');
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 && user) lock('Tu sesión venció. Ingresa nuevamente para continuar.');
      const message = Array.isArray(data.message) ? data.message.join(' ') : data.message;
      throw new Error(message || 'No se pudo completar la solicitud. Vuelve a intentar.');
    }
    return data;
  }

  function lock(message = '') {
    const oldUser = user;
    user = null;
    records = [];
    scheduledVisits = [];
    revision++;
    requestsRevision++;
    requestPage = 1;
    dialog.close();
    $('#crm-app').hidden = true;
    $('#login-screen').hidden = false;
    $('#login-error').textContent = message;
    $('#client-search').value = '';
    $('#visit-search').value = '';
    for (const selector of ['#recent-records', '#client-records', '#visit-records', '#detail-content', '#request-records']) $(selector).replaceChildren();
    $('#requests-pages').hidden = true;
    document.dispatchEvent(new CustomEvent('cbc:logout', { detail: oldUser }));
  }

  async function enter(account) {
    if (account.mustChangePassword) {
      lock('El administrador debe actualizar la contraseña de esta cuenta para habilitar el acceso.');
      return;
    }
    user = account;
    $('#login-form').reset();
    $('#login-screen').hidden = true;
    $('#crm-app').hidden = false;
    $('#admin-name').textContent = user.displayName;
    $('.admin-avatar').textContent = user.displayName.charAt(0).toUpperCase();
    notice('');
    document.dispatchEvent(new CustomEvent('cbc:authenticated', { detail: user }));
    route();
    await refresh();
  }

  function date(value) {
    if (!value) return 'Sin fecha';
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
    return match ? `${match[3]}/${match[2]}/${match[1]}` : String(value);
  }

  function recordCard(record, visit = false) {
    const initials = String(record.fullName || '?').trim().split(/\s+/).slice(0, 2).map((name) => name.charAt(0)).join('').toUpperCase();
    return `<article class="record-card"><div class="record-person"><span class="person-avatar" aria-hidden="true">${escape(initials)}</span><div><h3>${escape(record.fullName)}</h3><p>${escape(visit ? record.visitLocation || 'Lugar sin registrar' : record.phone || 'Teléfono sin registrar')}</p></div></div><div class="record-meta"><strong>${escape(visit ? `Visita: ${date(record.visitDate)}` : record.address || 'Dirección sin registrar')}</strong><span>${escape(visit ? record.visitAgentName || 'Responsable sin registrar' : `Registro: ${date(record.createdAt)}`)}</span></div><button type="button" class="crm-button secondary" data-detail="${escape(record.id)}">${visit ? 'Ver informe' : 'Ver ficha'} →</button></article>`;
  }

  function renderList(selector, data, visit = false) {
    $(selector).innerHTML = data.length ? data.map((record) => recordCard(record, visit)).join('') : '<div class="empty-state"><p>No hay registros para mostrar.</p><a class="crm-button secondary" href="#new-visit">Registrar una visita</a></div>';
  }

  function render() {
    $('#stat-clients').textContent = records.length;
    $('#stat-visits').textContent = records.length;
    const today = new Date();
    const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    $('#stat-month').textContent = records.filter((record) => record.visitDate?.startsWith(month)).length;
    renderList('#recent-records', records.slice(0, 5));
    const query = plain($('#client-search').value.trim());
    const clients = records.filter((record) => plain([record.fullName, record.phone, record.address].join(' ')).includes(query));
    renderList('#client-records', clients);
    $('#clients-count').textContent = `${clients.length} de ${records.length} registros`;
    const visitQuery = plain($('#visit-search').value.trim());
    const visits = records.filter((record) => plain([record.fullName, record.visitLocation, record.visitAgentName].join(' ')).includes(visitQuery));
    const pending = scheduledVisits.filter((record) => plain([record.fullName, record.scheduledVisit?.visitLocation, record.scheduledVisit?.visitAgentName].join(' ')).includes(visitQuery));
    const pendingHtml = pending.map((record) => `<article class="record-card pending-visit-card"><div class="record-person"><span class="person-avatar teal-bg" aria-hidden="true">◷</span><div><span class="visit-status pending">Pendiente por visitar</span><h3>${escape(record.fullName)}</h3><p>${escape(record.phone)}</p></div></div><div class="record-meta"><strong>${escape(`${date(record.scheduledVisit.visitDate)} · ${record.scheduledVisit.visitTime}`)}</strong><span>${escape(record.scheduledVisit.visitLocation)}</span>${record.scheduledVisit.visitAddressDetails ? `<small>${escape(`Acceso: ${record.scheduledVisit.visitAddressDetails}`)}</small>` : ''}<small>${escape(`Responsable: ${record.scheduledVisit.visitAgentName}`)}</small></div><button type="button" class="crm-button schedule-secondary" data-start-visit="${escape(record.id)}">Iniciar visita</button></article>`).join('');
    const completedHtml = visits.map((record) => recordCard(record, true)).join('');
    $('#visit-records').innerHTML = pendingHtml + completedHtml || '<div class="empty-state"><p>No hay visitas para mostrar.</p></div>';
    $('#visits-count').textContent = `${pending.length} pendientes · ${visits.length} realizadas`;
  }

  async function refresh() {
    if (!user) return;
    const currentRevision = ++revision;
    document.querySelectorAll('[data-refresh]').forEach((button) => { button.disabled = true; });
    if (!records.length) for (const selector of ['#recent-records', '#client-records', '#visit-records']) $(selector).innerHTML = '<p class="empty-state" role="status">Cargando registros…</p>';
    try {
      const [result, scheduled] = await Promise.all([api('/clients'), api('/service-requests/scheduled')]);
      if (currentRevision !== revision || !user) return;
      if (!Array.isArray(result)) throw new Error('El sistema no devolvió un listado válido.');
      records = result;
      scheduledVisits = Array.isArray(scheduled) ? scheduled : [];
      notice('');
      render();
    } catch (error) {
      if (user && currentRevision === revision) {
        notice(error.message);
        for (const selector of ['#recent-records', '#client-records', '#visit-records']) $(selector).innerHTML = '<p class="empty-state">No se pudieron cargar los registros. Pulsa Actualizar para volver a intentar.</p>';
      }
    } finally {
      document.querySelectorAll('[data-refresh]').forEach((button) => { button.disabled = false; });
    }
  }

  function requestCard(record) {
    const fields = [
      ['Correo electrónico', record.email],
      ['Celular', record.phone],
      ['Celular alternativo', record.alternatePhone || 'Sin registrar'],
    ];
    const availability = Array.isArray(record.activityAvailability) && record.activityAvailability.length
      ? record.activityAvailability.map((activity) => `<li><strong>${escape(activity.title)}</strong> — ${escape(activity.days.join(', '))} · ${escape(activity.hoursPerDay)} horas al día</li>`).join('')
      : record.activities.map((activity) => `<li>${escape(activity)} — ${escape(record.days.join(', '))} · ${escape(record.hoursPerDay)} horas al día</li>`).join('');
    const action = record.scheduledVisit
      ? `<span class="request-scheduled-badge" title="Visita agendada para el ${escape(date(record.scheduledVisit.visitDate))}">Agendada ✓</span>`
      : `<button type="button" class="crm-button schedule-secondary" data-schedule-request="${escape(record.id)}">Agendar visita</button>`;
    return `<details class="request-record"><summary><div class="request-summary-main"><div class="request-summary-identity"><strong>${escape(record.fullName)}</strong><span class="request-expand-hint">Ver información</span></div><span>${escape(record.municipality)}, ${escape(record.department)} · ${escape(date(record.createdAt))}</span></div><div class="request-summary-actions">${action}</div></summary><div class="detail-section"><dl>${fields.map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl><h3>Actividades y disponibilidad</h3><ul>${availability}</ul></div></details>`;
  }

  async function loadRequests(page = 1) {
    const current = ++requestsRevision;
    const status = $('#requests-status');
    const pages = $('#requests-pages');
    const refreshButton = $('#refresh-requests');
    refreshButton.disabled = true;
    pages.hidden = true;
    status.hidden = false;
    status.textContent = 'Cargando solicitudes…';
    $('#request-records').replaceChildren();
    try {
      const result = await api(`/service-requests?page=${page}`);
      if (!user || current !== requestsRevision) return;
      if (!Array.isArray(result.items)) throw new Error('No pudimos cargar las solicitudes.');
      requestRecords = result.items;
      requestPage = page;
      $('#request-records').innerHTML = result.items.map(requestCard).join('');
      status.textContent = result.items.length ? '' : 'Aún no hay solicitudes.';
      status.hidden = Boolean(result.items.length);
      $('#requests-page').textContent = `Página ${page}`;
      $('#requests-previous').disabled = page === 1;
      $('#requests-next').disabled = !result.hasNext;
      pages.hidden = page === 1 && !result.hasNext;
    } catch (error) {
      if (user && current === requestsRevision) status.textContent = error.message;
    } finally {
      if (current === requestsRevision) refreshButton.disabled = false;
    }
  }

  function openVisitSchedule(id) {
    scheduledRequest = requestRecords.find((record) => record.id === id) || null;
    if (!scheduledRequest) return;
    $('#schedule-visit-form').reset();
    $('#schedule-visit-form').elements.visitDate.min = new Date().toLocaleDateString('en-CA');
    $('#schedule-visit-error').textContent = '';
    $('#schedule-visit-person').textContent = `${scheduledRequest.fullName} · ${scheduledRequest.phone}`;
    const availability = Array.isArray(scheduledRequest.activityAvailability) ? scheduledRequest.activityAvailability : [];
    $('#schedule-visit-activities').innerHTML = availability.length
      ? availability.map((activity) => `<li><strong>${escape(activity.title)}</strong>${escape(activity.days.join(', '))} · ${escape(activity.hoursPerDay)} horas al día</li>`).join('')
      : scheduledRequest.activities.map((activity) => `<li><strong>${escape(activity)}</strong>${escape(scheduledRequest.days.join(', '))} · ${escape(scheduledRequest.hoursPerDay)} horas al día</li>`).join('');
    scheduleVisitDialog.showModal();
  }

  function closeVisitSchedule() {
    scheduledRequest = null;
    scheduleVisitDialog.close();
  }

  function route() {
    if (!user) return;
    const requested = location.hash.slice(1) || 'home';
    const selected = knownRoutes.includes(requested) ? requested : 'home';
    document.querySelectorAll('[data-view]').forEach((view) => { view.hidden = view.dataset.view !== selected; });
    document.querySelectorAll('[data-route]').forEach((link) => {
      if (link.dataset.route === (selected === 'new-visit' ? 'visits' : selected)) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.title = `${{ home: 'Inicio', clients: 'Clientes', visits: 'Visitas', requests: 'Solicitudes', 'new-visit': 'Nueva visita' }[selected]} · Con Buena Compañía`;
    if (selected === 'new-visit') document.dispatchEvent(new Event('cbc:open-visit'));
    if (selected === 'requests') loadRequests();
  }

  const sections = [
    ['01 · Datos de la visita', [['visitDate', 'Fecha'], ['visitTime', 'Hora'], ['visitLocation', 'Lugar / zona'], ['visitAgentName', 'Responsable de la visita'], ['visitLatitude', 'Latitud'], ['visitLongitude', 'Longitud']]],
    ['02 · Autorización y veracidad', [['dataAuthorization', 'Registro de la autorización']]],
    ['03 · Información de la persona', [['fullName', 'Nombre completo'], ['approximateAge', 'Edad'], ['phone', 'Teléfono'], ['address', 'Dirección de residencia']]],
    ['04 · Solicitud y acudiente', [['requesterName', 'Persona que solicita'], ['requesterRelationship', 'Parentesco'], ['payerName', 'Nombre completo del acudiente'], ['guardianIdNumber', 'Cédula del acudiente'], ['guardianAddress', 'Dirección del acudiente'], ['guardianPhone', 'Celular del acudiente'], ['knowsVisit', 'Conoce y acepta la visita']]],
    ['05 · Movilidad', [['mobilityNeeds', 'Movilidad y apoyos'], ['mobilityNotes', 'Observaciones']]],
    ['06 · Visión y audición', [['visionHearingNeeds', 'Condiciones y apoyos'], ['visionHearingNotes', 'Riesgos y observaciones']]],
    ['07 · Actividades que le interesaría contratar', [['independentActivities', 'Actividades de interés'], ['independenceNotes', 'Observaciones sobre las actividades'], ['activityPreferences', 'Alcance, exclusiones y coordinación de taxi']]],
    ['08 · Preferencias y afinidades', [['preferences', 'Pasatiempos y temas de conversación']]],
    ['09 · Entorno y seguridad', [['homeAccessConditions', 'Condiciones del entorno'], ['medicationSupport', 'Medicamentos y procedimientos'], ['personalCareSupport', 'Cuidado personal'], ['homeSafetyNotes', 'Seguridad'], ['homeSafetyConditions', 'Condiciones especiales']]],
    ['10 · Cierre', [['outingConditions', 'Condiciones para salidas'], ['transportPlan', 'Transporte'], ['emergencyContacts', 'Contactos de emergencia'], ['visitConclusion', 'Conclusión'], ['recommendedServices', 'Servicios recomendados'], ['nextContact', 'Próximo contacto'], ['finalNotes', 'Observaciones finales']]],
  ];

  function authorizationText(value) {
    if (!value) return 'Este informe anterior no tiene una autorización registrada en el sistema. No se presume su aceptación.';
    let data;
    try { data = JSON.parse(value); } catch { return String(value); }
    if (!data || typeof data !== 'object') return 'Sin registro verificable de autorización.';
    return [`Persona: ${data.signerName || 'Sin registrar'}`, `Calidad: ${data.signerRole === 'titular' ? 'Titular' : 'Representante o persona legitimada'}`, ...(data.representativeBasis ? [`Fundamento de representación: ${data.representativeBasis}`] : []), `Datos personales: ${data.personalData === true ? 'Autorizados' : 'No autorizados'}`, `Veracidad: ${data.truthfulness === true ? 'Confirmada' : 'No confirmada'}`, `Datos sensibles: ${data.sensitiveData === true ? 'Autorizados de forma explícita' : 'No autorizados'}`, `Fecha de registro: ${data.recordedAt || 'Sin registrar'}`, `Versión: ${data.version || 'Sin registrar'}`, '', 'Texto presentado:', data.noticeText || 'Sin registrar'].join('\n');
  }

  function emergencyContactsText(value) {
    let contacts;
    try { contacts = JSON.parse(value); } catch { return fieldText(value); }
    if (!Array.isArray(contacts)) return fieldText(value);
    if (!contacts.length) return 'Sin contactos registrados';
    return contacts.map((contact) => {
      if (!contact || typeof contact !== 'object') return String(contact ?? '');
      if (contact.type === 'note') return `Notas anteriores: ${typeof contact.text === 'string' ? contact.text : ''}`;
      const title = contact.type === 'guardian' ? 'Acudiente' : 'Contacto de emergencia adicional';
      return [title, `Nombre: ${contact.fullName || 'Sin registrar'}`, `Cédula: ${contact.idNumber || 'Sin registrar'}`, `Dirección: ${contact.address || 'Sin registrar'}`, `Celular: ${contact.phone || 'Sin registrar'}`].join('\n');
    }).join('\n\n');
  }

  function fieldText(value) {
    if (typeof value === 'boolean') return value ? 'Sí' : 'No';
    if (value === null || value === undefined || value === '') return 'Sin registrar';
    if (typeof value === 'string' && value.startsWith('[')) {
      try { const array = JSON.parse(value); if (Array.isArray(array)) return array.length ? array.join(' · ') : 'Sin selecciones'; } catch { /* Show the original value if older data is not JSON. */ }
    }
    return String(value);
  }

  function activityPreferencesText(value) {
    if (!value) return 'Sin información adicional registrada.';
    let data;
    try { data = JSON.parse(value); } catch { return fieldText(value); }
    if (!data || !Array.isArray(data.selectedActivities)) return fieldText(value);
    const lines = [`Versión de las actividades: ${data.catalogVersion || 'Sin registrar'}`];
    for (const activity of data.selectedActivities) {
      lines.push('', activity.title || '', activity.description || '', 'No incluye ni se permite:', ...(Array.isArray(activity.exclusions) ? activity.exclusions.map((item) => `• ${item}`) : []));
      const range = Array.isArray(data.timeRanges) ? data.timeRanges.find((item) => item.activityId === activity.id) : null;
      if (range) lines.push(`Disponibilidad: ${(range.days || []).join(', ')} · ${range.hoursPerDay} horas al día`, `Franja acordada: ${range.startTime} a ${range.endTime}`);
    }
    if (data.scopeNotice) lines.push('', 'Condiciones de todas las actividades:', data.scopeNotice);
    const modes = { 'trusted-taxi': 'Cuenta con taxi de confianza', 'authorize-taxi': 'Autoriza buscar y coordinar un taxi de un tercero', 'not-needed': 'Actividad en casa o traslado resuelto por la persona', pending: 'Por definir' };
    lines.push('', `Traslados: ${modes[data.transportMode] || 'Sin registrar'}`);
    if (Array.isArray(data.taxiContacts)) data.taxiContacts.forEach((contact, index) => lines.push(`Contacto de taxi ${index + 1}: ${contact.name || 'Sin nombre'}`, `Teléfono: ${contact.phone || 'Sin registrar'}`, ...(contact.company ? [`Empresa / central: ${contact.company}`] : []), ...(contact.plate ? [`Placa: ${contact.plate}`] : [])));
    if (data.taxiAuthorization?.accepted === true) lines.push('', 'Coordinación de taxi autorizada expresamente', `Autoriza: ${data.taxiAuthorization.authorizedBy || 'Sin registrar'}`, `Fecha de registro: ${data.taxiAuthorization.recordedAt || 'Sin registrar'}`, data.taxiAuthorization.text || '');
    else lines.push('', 'No hay autorización registrada para que Con Buena Compañía busque un taxi.');
    return lines.join('\n');
  }

  async function openDetail(id) {
    detailId = id;
    $('#detail-title').textContent = 'Cargando ficha…';
    $('#detail-content').textContent = '';
    dialog.showModal();
    try {
      const record = await api(`/clients/${encodeURIComponent(id)}`);
      if (detailId !== id || !dialog.open || !user) return;
      $('#detail-title').textContent = record.fullName;
      const recordSections = sections.map(([title, fields]) => title.startsWith('07 ·') && !record.activityPreferences ? ['07 · Actividades del formulario anterior', fields.filter(([key]) => key !== 'activityPreferences').map(([key, label]) => [key, key === 'independentActivities' ? 'Actividades registradas anteriormente' : label])] : [title, fields]);
      $('#detail-content').innerHTML = recordSections.map(([title, fields]) => `<section class="detail-section"><h3>${escape(title)}</h3><dl>${fields.map(([key, label]) => `<div><dt>${escape(label)}</dt><dd>${escape(key === 'visitDate' ? date(record[key]) : key === 'dataAuthorization' ? authorizationText(record[key]) : key === 'emergencyContacts' ? emergencyContactsText(record[key]) : key === 'activityPreferences' ? activityPreferencesText(record[key]) : fieldText(record[key]))}</dd></div>`).join('')}</dl></section>`).join('');
    } catch (error) {
      if (dialog.open && detailId === id) { $('#detail-title').textContent = 'No se pudo abrir la ficha'; $('#detail-content').textContent = error.message; }
    }
  }

  $('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    $('#login-error').textContent = '';
    $('#login-submit').disabled = true;
    try {
      const result = await api('/auth/login', { method: 'POST', body: JSON.stringify({ username: $('#login-user').value.trim(), password: $('#login-password').value }) });
      await enter(result.user);
    } catch (error) { $('#login-error').textContent = error.message; }
    finally { $('#login-submit').disabled = false; }
  });

  $('#toggle-password').addEventListener('click', () => {
    const visible = $('#login-password').type === 'password';
    $('#login-password').type = visible ? 'text' : 'password';
    $('#toggle-password').textContent = visible ? 'Ocultar' : 'Ver';
    $('#toggle-password').setAttribute('aria-pressed', String(visible));
    $('#toggle-password').setAttribute('aria-label', visible ? 'Ocultar contraseña' : 'Mostrar contraseña');
  });

  async function logout() {
    try { await api('/auth/logout', { method: 'POST', body: '{}' }); lock(); }
    catch (error) { notice(error.message); }
  }
  $('#logout-button').addEventListener('click', logout);
  $('#close-detail').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { detailId = null; $('#detail-content').replaceChildren(); });
  document.addEventListener('click', (event) => { const button = event.target.closest('[data-detail]'); if (button) openDetail(button.dataset.detail); });
  $('#client-search').addEventListener('input', render);
  $('#visit-search').addEventListener('input', render);
  document.querySelectorAll('[data-refresh]').forEach((button) => button.addEventListener('click', refresh));
  $('#refresh-requests').addEventListener('click', () => loadRequests());
  $('#requests-next').addEventListener('click', () => loadRequests(requestPage + 1));
  $('#requests-previous').addEventListener('click', () => loadRequests(requestPage - 1));
  document.addEventListener('click', (event) => { const button = event.target.closest('[data-schedule-request]'); if (button) { event.preventDefault(); event.stopPropagation(); openVisitSchedule(button.dataset.scheduleRequest); } });
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-start-visit]');
    if (!button) return;
    const record = scheduledVisits.find((item) => item.id === button.dataset.startVisit);
    if (!record?.scheduledVisit) return;
    const visit = record.scheduledVisit;
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(visit.visitLocation)}`, '_blank', 'noopener');
    location.hash = 'new-visit';
    requestAnimationFrame(() => document.dispatchEvent(new CustomEvent('cbc:schedule-visit', { detail: {
      request: record, visitDate: visit.visitDate, visitTime: visit.visitTime,
      visitLocation: visit.visitAddressDetails ? `${visit.visitLocation}. ${visit.visitAddressDetails}` : visit.visitLocation,
      visitAgentName: visit.visitAgentName,
      confirmationMethod: visit.confirmationMethod,
    } })));
  });
  $('#close-schedule-visit').addEventListener('click', closeVisitSchedule);
  $('#cancel-schedule-visit').addEventListener('click', closeVisitSchedule);
  scheduleVisitDialog.addEventListener('close', () => { scheduledRequest = null; });
  $('#schedule-visit-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    $('#schedule-visit-error').textContent = '';
    if (!form.reportValidity() || !scheduledRequest) return;
    const data = new FormData(form);
    const record = scheduledRequest;
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    submit.textContent = 'Agendando…';
    try {
      await api(`/service-requests/${encodeURIComponent(record.id)}/schedule`, { method: 'POST', body: JSON.stringify({ visitDate: data.get('visitDate'), visitTime: data.get('visitTime'), visitLocation: data.get('visitLocation'), visitAddressDetails: data.get('visitAddressDetails'), visitAgentName: data.get('visitAgentName'), confirmationMethod: data.get('confirmationMethod') }) });
      closeVisitSchedule();
      location.hash = 'visits';
      await refresh();
    } catch (error) { $('#schedule-visit-error').textContent = error.message; }
    finally { submit.disabled = false; submit.textContent = 'Agendar visita'; }
  });
  document.addEventListener('cbc:request-saved', () => loadRequests(1));
  window.addEventListener('hashchange', route);
  document.addEventListener('cbc:visit-saved', refresh);
  window.CBC_CRM = { api, get user() { return user; } };
  $('#login-submit').disabled = true;
  api('/auth/session')
    .then((result) => enter(result.user))
    .catch((error) => { if (!error.message.includes('Ingresa')) $('#login-error').textContent = error.message; })
    .finally(() => { $('#login-submit').disabled = false; });
})();
