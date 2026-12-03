(() => {
  const $ = (selector) => document.querySelector(selector);
  let user = null;
  let records = [];
  let scheduledVisits = [];
  let accounts = [];
  let serviceActivities = [];
  let revision = 0;
  let detailId = null;
  let requestsRevision = 0;
  let requestPage = 1;
  let requestRecords = [];
  let scheduledRequest = null;
  let quotationPrintTitle = 'Cotización 1';
  let quotationRequestId = null;
  let quotationClientId = null;
  let companionSelectedDate = '';
  const dialog = $('#client-detail');
  const scheduleVisitDialog = $('#schedule-visit-dialog');
  const quotationDialog = $('#quotation-dialog');
  const knownRoutes = ['home', 'clients', 'visits', 'pba', 'interviews', 'requests', 'users', 'new-visit'];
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
    accounts = [];
    serviceActivities = [];
    revision++;
    requestsRevision++;
    requestPage = 1;
    companionSelectedDate = '';
    dialog.close();
    $('#crm-app').hidden = true;
    $('#companion-app').hidden = true;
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
      lock('La contraseña de esta cuenta debe actualizarse antes de ingresar.');
      return;
    }
    user = account;
    $('#login-form').reset();
    $('#login-screen').hidden = true;
    if (user.role === 'companion') {
      $('#crm-app').hidden = true;
      $('#companion-name').textContent = user.displayName;
      $('#companion-app').hidden = false;
      companionSelectedDate = bogotaDateKey();
      await loadCompanionOrders();
      return;
    }
    $('#companion-app').hidden = true;
    $('#crm-app').hidden = false;
    $('#admin-name').textContent = user.displayName;
    $('#admin-role').textContent = 'Administrador';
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

  function bogotaDateKey() {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const part = (type) => parts.find((item) => item.type === type)?.value || '';
    return `${part('year')}-${part('month')}-${part('day')}`;
  }

  function companionDateKey(value) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value);
    const part = (type) => parts.find((item) => item.type === type)?.value || '';
    return `${part('year')}-${part('month')}-${part('day')}`;
  }

  function companionDate(value) {
    return new Date(`${value}T12:00:00-05:00`);
  }

  function nextDateForWeekday(weekday) {
    const weekdays = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    const target = weekdays.indexOf(weekday);
    const today = companionDate(bogotaDateKey());
    const current = (today.getDay() + 6) % 7;
    if (target < 0) return bogotaDateKey();
    today.setDate(today.getDate() + ((target - current + 7) % 7));
    return companionDateKey(today);
  }

  function renderCompanionWeek() {
    const selected = companionDate(companionSelectedDate || bogotaDateKey());
    const monday = new Date(selected);
    const weekday = selected.getDay() || 7;
    monday.setDate(selected.getDate() - weekday + 1);
    const today = bogotaDateKey();
    $('#companion-week').innerHTML = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(monday);
      day.setDate(monday.getDate() + index);
      const key = companionDateKey(day);
      const selectedDay = key === companionSelectedDate;
      const todayLabel = key === today ? '<small>Hoy</small>' : '';
      const label = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', weekday: 'short' }).format(day).replace('.', '');
      return `<button type="button" data-companion-date="${key}" class="${selectedDay ? 'active' : ''}"${selectedDay ? ' aria-current="date"' : ''}><span>${escape(label)}</span><strong>${day.getDate()}</strong>${todayLabel}</button>`;
    }).join('');
  }

  async function loadCompanionOrders(serviceDate = companionSelectedDate || bogotaDateKey()) {
    if (!user || user.role !== 'companion') return;
    companionSelectedDate = typeof serviceDate === 'string' ? serviceDate : companionSelectedDate || bogotaDateKey();
    serviceDate = companionSelectedDate;
    const container = $('#companion-orders');
    const refreshButton = $('#companion-refresh');
    renderCompanionWeek();
    $('#companion-services-date').textContent = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(companionDate(serviceDate));
    $('#companion-status').textContent = '';
    refreshButton.disabled = true;
    container.innerHTML = '<p class="empty-state">Cargando tus servicios…</p>';
    try {
      const orders = await api(`/companion/orders?date=${encodeURIComponent(serviceDate)}`);
      container.innerHTML = orders.length ? orders.map((order) => {
        const started = order.status === 'in_progress' && order.startedAt;
        const startedTime = started ? new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' }).format(new Date(order.startedAt)) : '';
        return `<article class="companion-order ${started ? 'started' : ''}"><div class="companion-order-time"><strong>${escape(order.startTime)}</strong><span>${escape(order.hours)} horas</span></div><div><span class="companion-order-state">${started ? `Iniciado a las ${escape(startedTime)}` : 'Pendiente'}</span><h3>${escape(order.clientName)}</h3><p>${escape(order.activity)}</p><div class="meeting-point"><small>Punto de encuentro</small><strong>${escape(order.address)}</strong></div>${order.notes ? `<p class="companion-order-notes">${escape(order.notes)}</p>` : ''}</div><div class="companion-order-actions"><a class="crm-button secondary" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.address)}" target="_blank" rel="noopener noreferrer">Abrir mapa</a><button type="button" class="crm-button primary" data-start-service="${escape(order.id)}"${started ? ' disabled' : ''}>${started ? 'Servicio iniciado' : 'Iniciar servicio'}</button></div></article>`;
      }).join('') : '<div class="empty-state"><p>No tienes servicios asignados para este día.</p></div>';
    } catch (error) { container.replaceChildren(); $('#companion-status').textContent = error.message; }
    finally { refreshButton.disabled = false; }
  }

  function quotationLink(request, clientId = '') {
    if (!request?.quotation) return '';
    const quote = request.quotation;
    const approved = Boolean(quote.approved && quote.approvalDate && quote.approvedBy && quote.approvalMethod);
    return `<button type="button" class="request-saved-quotation-link"${clientId ? ` data-quotation-client="${escape(clientId)}"` : ''} data-quotation-request="${escape(request.id)}">${approved ? 'Cotización aprobada ✓' : 'Cotización guardada ✓'}</button>`;
  }

  function recordCard(record, visit = false, completedRequest = null) {
    const initials = String(record.fullName || '?').trim().split(/\s+/).slice(0, 2).map((name) => name.charAt(0)).join('').toUpperCase();
    const quote = quotationLink(completedRequest, record.id);
    const status = completedRequest ? '<span class="visit-status completed">Visita realizada ✓</span>' : '';
    return `<article class="record-card"><div class="record-person"><span class="person-avatar" aria-hidden="true">${escape(initials)}</span><div>${status}<h3>${escape(record.fullName)}</h3><p>${escape(visit ? record.visitLocation || 'Lugar sin registrar' : record.phone || 'Teléfono sin registrar')}</p></div></div><div class="record-meta"><strong>${escape(visit ? `Visita: ${date(record.visitDate)}` : record.address || 'Dirección sin registrar')}</strong><span>${escape(visit ? record.visitAgentName || 'Responsable sin registrar' : `Registro: ${date(record.createdAt)}`)}</span></div><div class="record-actions"><button type="button" class="crm-button secondary" data-detail="${escape(record.id)}">${visit ? 'Ver informe' : 'Ver ficha'} →</button>${quote}<button type="button" class="record-delete-button" data-delete-client="${escape(record.id)}" data-delete-name="${escape(record.fullName)}">Eliminar</button></div></article>`;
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
    const pending = scheduledVisits.filter((record) => record.scheduledVisit?.status !== 'completed' && plain([record.fullName, record.scheduledVisit?.visitLocation, record.scheduledVisit?.visitAgentName].join(' ')).includes(visitQuery));
    const completedByClient = new Map(scheduledVisits.filter((record) => record.scheduledVisit?.status === 'completed' && record.scheduledVisit.clientId).map((record) => [record.scheduledVisit.clientId, record]));
    const pendingHtml = pending.map((record) => `<article class="record-card pending-visit-card"><div class="record-person"><span class="person-avatar teal-bg" aria-hidden="true">◷</span><div><span class="visit-status pending">Pendiente por visitar</span><h3>${escape(record.fullName)}</h3><p>${escape(record.phone)}</p></div></div><div class="record-meta"><strong>${escape(`${date(record.scheduledVisit.visitDate)} · ${record.scheduledVisit.visitTime}`)}</strong><span>${escape(record.scheduledVisit.visitLocation)}</span>${record.scheduledVisit.visitAddressDetails ? `<small>${escape(`Acceso: ${record.scheduledVisit.visitAddressDetails}`)}</small>` : ''}<small>${escape(`Responsable: ${record.scheduledVisit.visitAgentName}`)}</small></div><div class="record-actions">${quotationLink(record)}<button type="button" class="crm-button schedule-secondary" data-start-visit="${escape(record.id)}">Iniciar visita</button><button type="button" class="record-delete-button" data-delete-request="${escape(record.id)}" data-delete-name="${escape(record.fullName)}">Eliminar</button></div></article>`).join('');
    const completedHtml = visits.map((record) => recordCard(record, true, completedByClient.get(record.id))).join('');
    $('#visit-records').innerHTML = pendingHtml + completedHtml || '<div class="empty-state"><p>No hay visitas para mostrar.</p></div>';
    $('#visits-count').textContent = `${pending.length} pendientes · ${visits.length} realizadas`;
  }

  async function refresh() {
    if (!user) return;
    const currentRevision = ++revision;
    document.querySelectorAll('[data-refresh]').forEach((button) => { button.disabled = true; });
    if (!records.length) for (const selector of ['#recent-records', '#client-records', '#visit-records']) $(selector).innerHTML = '<p class="empty-state" role="status">Cargando registros…</p>';
    try {
      const [result, scheduled, users, activityCatalog] = await Promise.all([api('/clients'), api('/service-requests/scheduled'), api('/users'), api('/clients/activity-options')]);
      if (currentRevision !== revision || !user) return;
      if (!Array.isArray(result)) throw new Error('El sistema no devolvió un listado válido.');
      records = result;
      scheduledVisits = Array.isArray(scheduled) ? scheduled : [];
      accounts = Array.isArray(users) ? users : [];
      serviceActivities = Array.isArray(activityCatalog?.activities) ? activityCatalog.activities : [];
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
    const quotationApproved = Boolean(record.quotation?.approved && record.quotation?.approvalDate && record.quotation?.approvedBy && record.quotation?.approvalMethod);
    const quotationStatus = quotationApproved ? 'Cotización aprobada ✓' : 'Cotización guardada ✓';
    const action = record.scheduledVisit?.status === 'completed'
      ? `<button type="button" class="request-saved-quotation-link" data-quotation-client="${escape(record.scheduledVisit.clientId)}" data-quotation-request="${escape(record.id)}">${quotationStatus}</button><span class="request-scheduled-badge completed">Visita realizada ✓</span>`
      : record.scheduledVisit
      ? `<span class="request-scheduled-badge" title="Visita agendada para el ${escape(date(record.scheduledVisit.visitDate))}">Agendada ✓</span><button type="button" class="request-saved-quotation-link" data-quotation-request="${escape(record.id)}">${quotationStatus}</button>`
      : record.quotation
      ? `<button type="button" class="request-saved-quotation-link" data-quotation-request="${escape(record.id)}">${quotationStatus}</button>${quotationApproved ? `<button type="button" class="crm-button schedule-secondary" data-schedule-request="${escape(record.id)}">Agendar visita</button>` : '<span class="quotation-approval-pending">Pendiente de aprobación</span>'}`
      : `<button type="button" class="crm-button schedule-secondary" data-quotation-request="${escape(record.id)}">Crear cotización</button>`;
    return `<details class="request-record"><summary><div class="request-summary-main"><div class="request-summary-identity"><strong>${escape(record.fullName)}</strong><span class="request-expand-hint">Ver información</span></div><span>${escape(record.municipality)}, ${escape(record.department)} · ${escape(date(record.createdAt))}</span></div><div class="request-summary-actions">${action}</div></summary><div class="detail-section"><dl>${fields.map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl><h3>Actividades y disponibilidad</h3><ul>${availability}</ul><div class="request-detail-actions"><button type="button" class="request-delete-button" data-delete-request="${escape(record.id)}" data-delete-name="${escape(record.fullName)}">Eliminar solicitud</button></div></div></details>`;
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
    const requestedActivity = (title, days, hours) => `<li><strong>${escape(title)}</strong><div class="requested-activity-meta"><span class="requested-days">${escape((days || []).join(', ') || 'Días sin registrar')}</span><span class="requested-hours">${escape(hours)} horas al día</span></div></li>`;
    $('#schedule-visit-activities').innerHTML = availability.length
      ? availability.map((activity) => requestedActivity(activity.title, activity.days, activity.hoursPerDay)).join('')
      : scheduledRequest.activities.map((activity) => requestedActivity(activity, scheduledRequest.days, scheduledRequest.hoursPerDay)).join('');
    scheduleVisitDialog.showModal();
  }

  function closeVisitSchedule() {
    scheduledRequest = null;
    scheduleVisitDialog.close();
  }

  const parseJson = (value, fallback = {}) => { try { return typeof value === 'string' ? JSON.parse(value) : value || fallback; } catch { return fallback; } };
  const money = (value) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(Number(value) || 0);

  async function openQuotation(clientId, requestId) {
    const sourceRequest = scheduledVisits.find((item) => item.id === requestId) || requestRecords.find((item) => item.id === requestId);
    if (!sourceRequest) return notice('No encontramos la información asociada a la cotización.');
    try {
      const client = clientId ? await api(`/clients/${encodeURIComponent(clientId)}`) : {
        id: null, fullName: sourceRequest.fullName, phone: sourceRequest.phone,
        requesterName: sourceRequest.fullName, createdAt: sourceRequest.createdAt,
        address: `${sourceRequest.municipality}, ${sourceRequest.department}`,
      };
      const authorization = parseJson(client.dataAuthorization);
      const preferences = parseJson(client.activityPreferences, { selectedActivities: [], timeRanges: [] });
      const ranges = Array.isArray(preferences.timeRanges) ? preferences.timeRanges : [];
      const selected = Array.isArray(preferences.selectedActivities) ? preferences.selectedActivities : [];
      const requested = Array.isArray(sourceRequest.activityAvailability) ? sourceRequest.activityAvailability : [];
      const services = selected.length ? selected.map((activity) => {
        const range = ranges.find((item) => item.activityId === activity.id) || requested.find((item) => item.activityId === activity.id) || {};
        return { title: activity.title, hours: Number(range.hoursPerDay) || '', days: Array.isArray(range.days) ? range.days : [] };
      }) : requested.map((item) => ({ title: item.title, hours: item.hoursPerDay, days: item.days || [] }));
      const userName = client.fullName || sourceRequest.fullName;
      const userId = authorization.idNumber || client.idNumber || client.documentNumber;
      const userPhone = client.phone || sourceRequest.phone;
      const userEmail = client.email || sourceRequest.email;
      const userAddress = client.address || client.visitLocation || `${sourceRequest.municipality || ''}${sourceRequest.department ? `, ${sourceRequest.department}` : ''}`.trim();
      const contractorName = client.payerName || client.requesterName || userName;
      const contractorIsUser = plain(contractorName) === plain(userName);
      const contractorId = contractorIsUser ? userId : (client.payerName ? client.guardianIdNumber : authorization.idNumber);
      const contractorPhone = contractorIsUser ? userPhone : (client.payerName ? client.guardianPhone : client.phone);
      const contractorEmail = contractorIsUser ? userEmail : sourceRequest.email;
      const contractorAddress = contractorIsUser ? userAddress : client.guardianAddress;
      const formalSupport = authorization.signerRole === 'representante';
      const partyCards = [
        `<div><h3>CON BUENA COMPAÑÍA SAS BIC</h3><p>NIT 902114587-3<br>Manizales, barrio Colseguros, Cl. 72 16A-23<br>gerencia@conbuenacompania.com</p><p>Representante legal: María Ximena Velosa Amature · CC 1071172265</p></div>`,
        `<div><h3>Usuario</h3><p><strong>${escape(userName || 'Por definir')}</strong><br>CC ${escape(userId || 'Por definir')}<br>${escape(userPhone || 'Teléfono por definir')}<br>${escape(userEmail || 'Correo por definir')}<br>Dirección habitual de encuentro: ${escape(userAddress || 'Dirección por definir')}</p>${contractorIsUser ? '<p class="quotation-party-note">El contratante y el usuario son la misma persona.</p>' : ''}</div>`,
      ];
      if (!contractorIsUser) partyCards.splice(1, 0, `<div><h3>Contratante</h3><p><strong>${escape(contractorName || 'Por definir')}</strong><br>CC ${escape(contractorId || 'Por definir')}<br>${escape(contractorPhone || 'Teléfono por definir')}<br>${escape(contractorEmail || 'Correo por definir')}<br>Dirección: ${escape(contractorAddress || 'Dirección por definir')}</p><p>Contrata para otra persona.</p></div>`);
      if (formalSupport) partyCards.push(`<div><h3>Persona de apoyo formal</h3><p>Existe: ${escape(authorization.signerName || contractorName)}.<br>Soporte: ${escape(authorization.representativeBasis || 'Por anexar')}.</p></div>`);
      quotationPrintTitle = `${String(client.fullName || 'Cliente').replace(/[\\/:*?"<>|]/g, '-')} - Cotización 1`;
      quotationRequestId = sourceRequest.id;
      quotationClientId = client.id || null;
      const quoteNumber = `CBC-${String(client.createdAt || new Date().toISOString()).slice(0, 10).replaceAll('-', '')}-${String(client.id || sourceRequest.id).slice(0, 6).toUpperCase()}`;
      const savedQuotation = sourceRequest.quotation || {};
      const approvalMethods = ['Llamada', 'WhatsApp', 'Correo electrónico', 'Firma presencial'];
      const approvalOptions = approvalMethods.map((method) => `<option value="${escape(method)}"${savedQuotation.approvalMethod === method ? ' selected' : ''}>${escape(method)}</option>`).join('');
      const savedItems = Array.isArray(sourceRequest.quotation?.items) ? sourceRequest.quotation.items : [];
      const rows = services.map((service, index) => `<tr><td>${escape(service.title)}</td><td>${escape(service.hours || 'Por definir')}</td><td>${escape(service.days.length ? service.days.join(', ') : 'Por definir')}</td><td><input id="quote-rate-${index}" data-quote-rate aria-label="Valor por hora de ${escape(service.title)}" type="number" min="0" step="1000" value="${escape(savedItems[index]?.hourlyRate || '')}" data-hours="${escape(service.hours || 0)}" data-frequency="${service.days.length || 1}" placeholder="$ 0" /></td><td data-quote-row-total>$ 0</td></tr>`).join('');
      $('#quotation-content').innerHTML = `<img class="quotation-watermark" src="/brand-logo.png" alt="" aria-hidden="true" /><section class="quotation-approval"><h2>Aprobación de la cotización</h2><div class="quotation-approval-fields"><label>Fecha de aprobación<input id="quotation-approval-date" type="date" value="${escape(savedQuotation.approvalDate || '')}" /></label><label>Aprobado por<input id="quotation-approved-by" type="text" maxlength="160" value="${escape(savedQuotation.approvedBy || '')}" placeholder="Nombre de la persona" /></label><label>Medio<select id="quotation-approval-method"><option value="">Seleccionar</option>${approvalOptions}</select></label></div></section><div class="quotation-heading"><div class="quotation-brand"><div><strong>ANEXO 1</strong><h1>Cotización comercial y orden de servicio</h1></div></div><dl><div><dt>Cotización No.</dt><dd>${escape(quoteNumber)}</dd></div><div><dt>Fecha</dt><dd>${escape(date(new Date().toISOString()))}</dd></div><div><dt>Vigencia</dt><dd>15 días calendario</dd></div></dl></div>
      <section><h2>Datos de las partes</h2><div class="quotation-parties">${partyCards.join('')}</div></section>
      <section><h2>1. Servicios cotizados</h2><div class="quotation-table-wrap"><table><thead><tr><th>Servicio</th><th>Bloque (horas)</th><th>Frecuencia</th><th>Valor por hora (IVA incluido)</th><th>Valor total (IVA incluido)</th></tr></thead><tbody>${rows || '<tr><td colspan="5">No hay servicios seleccionados.</td></tr>'}</tbody><tfoot><tr><th colspan="4">INVERSIÓN TOTAL</th><th id="quotation-total">$ 0</th></tr></tfoot></table></div><p><small>* Valores en COP, IVA incluido. El total se calcula con el número de días indicado para cada actividad.</small></p><p>Los servicios se prestan por bloques de dos (2), cuatro (4) u ocho (8) horas. El tiempo incluye desplazamientos y esperas. El tiempo adicional se cobra por fracciones de treinta (30) minutos a la misma tarifa, con aceptación previa.</p></section>
      <section><h2>Alcance del servicio</h2><h3>2. Qué incluye el precio</h3><ul><li>Acompañamiento de un prestador identificado durante el tiempo contratado y coordinación por la empresa.</li><li>Conocimiento del cliente y Plan de Bienestar y Acompañamiento.</li><li>Reporte al finalizar cada servicio.</li><li>Coordinación de transporte cuando se requiera; el trayecto no está incluido.</li><li>Atención de emergencias conforme al protocolo.</li></ul><h3>3. Qué NO incluye el precio</h3><ul><li>Transporte, peajes y parqueaderos.</li><li>Compras, medicamentos, alimentos, bebidas, entradas, ropa y artículos.</li><li>Derechos, tarifas, copagos y costos de trámites.</li><li>Servicios de aliados, reparaciones e insumos tecnológicos.</li></ul><h3>4. Qué NO hace la empresa</h3><p>No presta servicios de salud, enfermería, cuidado personal o vigilancia permanente; no administra medicamentos, conduce vehículos, maneja claves, tarjetas o dinero del usuario, ni firma por él.</p><h3>5. Seguros y respaldo</h3><p>Las coberturas contratadas, sus límites, exclusiones y deducibles se informarán y podrán solicitarse antes de la aceptación.</p></section>
      <section><h2>Condiciones comerciales</h2><h3>6. Pago, cancelación y reembolso</h3><p>Pago anticipado por bloque en la cuenta de ahorros Bancolombia 37300004307. La cancelación o reprogramación no tiene costo con 24 horas de anticipación. No hay permanencia mínima ni renovación automática.</p><h3>7. Información y advertencias antes de aceptar</h3><ol type="a"><li>Es un servicio de acompañamiento y bienestar, no de enfermería ni cuidado.</li><li>Existen riesgos inherentes a salir y movilizarse; se gestionarán mediante el Plan de Bienestar y Acompañamiento.</li><li>La información de salud es voluntaria y se usa para planear el servicio con seguridad.</li><li>La persona usuaria conserva sus decisiones y debe conocer y aceptar el servicio.</li><li>Deben informarse cambios que puedan afectar el acompañamiento.</li></ol><h3>8. Solicitudes adicionales y cambios</h3><p>Todo servicio, tiempo o actividad adicional debe cotizarse y confirmarse previamente por comercial@conbuenacompania.com.</p></section>
      <section><h2>9. Aceptación de los Términos y Condiciones y Orden de Servicio</h2><p>La aceptación confirma la recepción y explicación de esta cotización, el resumen del servicio y los Términos y Condiciones. Junto con el Plan de Bienestar y Acompañamiento y las órdenes posteriores, integran el contrato de prestación de servicios.</p><div class="quotation-signatures"><span class="quotation-signature-space" aria-hidden="true"></span><p>______________________________<br><strong>MARÍA XIMENA VELOSA AMATURE</strong><br>CC 1071172265<br>Representante legal</p><p>______________________________<br><strong>${escape(contractorName || 'CONTRATANTE')}</strong><br>CC ${escape(contractorId || 'Por definir')}<br>CONTRATANTE</p><p>______________________________<br><strong>${escape(client.fullName)}</strong><br>CC ${escape(authorization.idNumber || 'Por definir')}<br>USUARIO</p></div></section>`;
      $('#save-quotation').textContent = 'Guardar cotización';
      quotationDialog.showModal();
      updateQuotationTotal();
    } catch (error) { notice(error.message); }
  }

  function updateQuotationTotal() {
    let total = 0;
    $('#quotation-content').querySelectorAll('[data-quote-rate]').forEach((input) => {
      const rowTotal = (Number(input.value) || 0) * (Number(input.dataset.hours) || 0) * (Number(input.dataset.frequency) || 1);
      input.closest('tr').querySelector('[data-quote-row-total]').textContent = money(rowTotal);
      total += rowTotal;
    });
    const target = $('#quotation-total'); if (target) target.textContent = money(total);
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
    document.title = `${{ home: 'Inicio', clients: 'Clientes', visits: 'Visitas', pba: 'PBA', interviews: 'Entrevistas RH', requests: 'Solicitudes', users: 'Usuarios', 'new-visit': 'Nueva visita' }[selected]} · Con Buena Compañía`;
    if (selected === 'new-visit') document.dispatchEvent(new Event('cbc:open-visit'));
    if (selected === 'requests') loadRequests();
    if (selected === 'users') loadUsers();
  }

  async function loadUsers() {
    if (!user || user.role !== 'admin') return;
    const status = $('#users-status');
    status.textContent = 'Cargando usuarios…';
    $('#refresh-users').disabled = true;
    try {
      const users = await api('/users');
      accounts = Array.isArray(users) ? users : [];
      $('#users-list').innerHTML = users.length ? users.map((account) => `<article class="user-row"><span class="person-avatar ${account.role === 'admin' ? 'purple-bg' : 'teal-bg'}" aria-hidden="true">${escape(account.displayName.charAt(0).toUpperCase())}</span><div class="user-row-identity"><strong>${escape(account.displayName)}</strong><span>@${escape(account.username)}${account.id === user.id ? ' · Tu cuenta' : ''}</span></div><span class="user-role-badge ${escape(account.role)}">${account.role === 'admin' ? 'Administrador' : 'Acompañante'}</span><div class="user-row-actions"><button type="button" class="user-reset-trigger" data-reset-user="${escape(account.id)}">Restablecer contraseña</button>${account.id !== user.id ? `<button type="button" class="record-delete-button" data-delete-user="${escape(account.id)}" data-delete-name="${escape(account.displayName)}">Eliminar</button>` : ''}</div><form class="user-reset-form" data-user-password-form="${escape(account.id)}"${account.id === user.id ? ' data-current-user="true"' : ''} hidden><p>Asigna una contraseña nueva de mínimo 12 caracteres.</p><label>Nueva contraseña<input name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required /></label><label>Confirmar contraseña<input name="confirmation" type="password" minlength="12" maxlength="128" autocomplete="new-password" required /></label><p class="crm-error" data-password-error role="alert"></p><div><button type="button" class="crm-button secondary" data-cancel-reset>Cancelar</button><button type="submit" class="crm-button primary">Guardar nueva contraseña</button></div></form></article>`).join('') : '<div class="empty-state">No hay usuarios registrados.</div>';
      status.textContent = `${users.length} usuario${users.length === 1 ? '' : 's'} registrado${users.length === 1 ? '' : 's'}`;
    } catch (error) { status.textContent = error.message; }
    finally { $('#refresh-users').disabled = false; }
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
    ['10 · Contacto de emergencia', [['emergencyContacts', 'Contactos de emergencia']]],
    ['11 · Observaciones finales', [['finalNotes', 'Observaciones finales']]],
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
      if (range) lines.push(`Disponibilidad: ${(range.days || []).join(', ')} · ${range.hoursPerDay} horas al día${range.requestedHoursPerDay && Number(range.requestedHoursPerDay) !== Number(range.hoursPerDay) ? ` (ajustada en la visita; solicitud inicial: ${range.requestedHoursPerDay} horas)` : ''}`, `Franja acordada: ${range.startTime} a ${range.endTime}`);
    }
    if (data.scopeNotice) lines.push('', 'Condiciones de todas las actividades:', data.scopeNotice);
    const modes = { 'trusted-taxi': 'Cuenta con taxi de confianza', 'authorize-taxi': 'Autoriza buscar y coordinar un taxi de un tercero', 'not-needed': 'Actividad en casa o traslado resuelto por la persona', pending: 'Por definir' };
    lines.push('', `Traslados: ${modes[data.transportMode] || 'Sin registrar'}`);
    if (Array.isArray(data.taxiContacts)) data.taxiContacts.forEach((contact, index) => lines.push(`Contacto de taxi ${index + 1}: ${contact.name || 'Sin nombre'}`, `Teléfono: ${contact.phone || 'Sin registrar'}`, ...(contact.company ? [`Empresa / central: ${contact.company}`] : []), ...(contact.plate ? [`Placa: ${contact.plate}`] : [])));
    if (data.taxiAuthorization?.accepted === true) lines.push('', 'Coordinación de taxi autorizada expresamente', `Autoriza: ${data.taxiAuthorization.authorizedBy || 'Sin registrar'}`, `Fecha de registro: ${data.taxiAuthorization.recordedAt || 'Sin registrar'}`, data.taxiAuthorization.text || '');
    else lines.push('', 'No hay autorización registrada para que Con Buena Compañía busque un taxi.');
    return lines.join('\n');
  }

  const reportSectionLinks = [
    ['report-summary', 'Resumen general'], ['report-visit', 'Datos de la visita'], ['report-authorization', 'Autorizaciones'],
    ['report-person', 'Información de la persona'], ['report-guardian', 'Solicitud y acudiente'], ['report-mobility', 'Movilidad'],
    ['report-senses', 'Visión y audición'], ['report-activities', 'Actividades y horarios'], ['report-preferences', 'Preferencias'],
    ['report-environment', 'Entorno y seguridad'], ['report-emergency', 'Contacto de emergencia'],
    ['report-closing', 'Observaciones finales'],
  ];

  function reportValue(record, key) {
    if (key === 'visitDate') return date(record[key]);
    if (key === 'emergencyContacts') return emergencyContactsText(record[key]);
    return fieldText(record[key]);
  }

  function reportFields(record, fields) {
    return `<dl class="report-field-grid">${fields.map(([key, label]) => `<div class="report-field"><dt>${escape(label)}</dt><dd>${escape(reportValue(record, key))}</dd></div>`).join('')}</dl>`;
  }

  function reportSection(id, number, title, description, content) {
    return `<section id="${id}" class="report-section"><header class="report-section-heading"><span>${number}</span><div><h3>${escape(title)}</h3>${description ? `<p>${escape(description)}</p>` : ''}</div></header>${content}</section>`;
  }

  function authorizationReport(value) {
    if (!value) return `<div class="report-empty">Este informe anterior no tiene una autorización registrada en el sistema. No se presume su aceptación.</div>`;
    const data = parseJson(value, null);
    if (!data || typeof data !== 'object') return `<div class="report-empty">${escape(fieldText(value))}</div>`;
    const authorizationCard = (title, accepted, detail) => `<article class="authorization-card"><span class="authorization-state ${accepted ? 'accepted' : 'declined'}">${accepted ? 'Autorizado' : 'No autorizado'}</span><h4>${escape(title)}</h4><p>${escape(detail)}</p></article>`;
    const role = data.signerRole === 'titular' ? 'Titular de los datos' : 'Representante o persona legitimada';
    return `<div class="authorization-grid">${authorizationCard('Tratamiento de datos personales', data.personalData === true, data.personalData === true ? 'Autorización registrada' : 'Sin autorización registrada')}${authorizationCard('Declaración de veracidad', data.truthfulness === true, data.truthfulness === true ? 'Declaración confirmada' : 'Sin confirmación registrada')}${authorizationCard('Tratamiento de datos sensibles', data.sensitiveData === true, data.sensitiveData === true ? 'Autorización expresa registrada' : 'No autorizado')}</div><dl class="report-field-grid compact"><div class="report-field"><dt>Responsable</dt><dd>${escape(data.signerName || 'Sin registrar')}</dd></div><div class="report-field"><dt>Calidad</dt><dd>${escape(role)}</dd></div><div class="report-field"><dt>Fecha</dt><dd>${escape(data.recordedAt || 'Sin registrar')}</dd></div><div class="report-field"><dt>Versión</dt><dd>${escape(data.version || 'Sin registrar')}</dd></div>${data.representativeBasis ? `<div class="report-field wide"><dt>Fundamento de representación</dt><dd>${escape(data.representativeBasis)}</dd></div>` : ''}</dl><details class="report-legal-details"><summary>Consultar texto legal completo</summary><div class="legal-copy">${escape(data.noticeText || 'Sin registrar')}</div></details>`;
  }

  function parseEmergencyContacts(value) {
    const contacts = parseJson(value, []);
    return Array.isArray(contacts) ? contacts.filter((contact) => contact && contact.type !== 'note') : [];
  }

  function activitiesReport(record) {
    const data = parseJson(record.activityPreferences, {});
    const activities = Array.isArray(data.selectedActivities) ? data.selectedActivities : [];
    const ranges = Array.isArray(data.timeRanges) ? data.timeRanges : [];
    const serviceOrders = Array.isArray(record.serviceOrders) ? record.serviceOrders : [];
    const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    const calendar = `<div class="weekly-calendar" aria-label="Disponibilidad semanal">${days.map((day) => {
      const slots = activities.flatMap((activity) => {
        const range = ranges.find((item) => item.activityId === activity.id);
        return range && Array.isArray(range.days) && range.days.includes(day) ? [{ title: activity.title, start: range.startTime, end: range.endTime, hours: range.hoursPerDay, adjusted: range.requestedHoursPerDay && Number(range.requestedHoursPerDay) !== Number(range.hoursPerDay) }] : [];
      }).sort((first, second) => String(first.start || '24:00').localeCompare(String(second.start || '24:00')));
      return `<article class="calendar-day"><h4>${day}</h4>${slots.length ? slots.map((slot) => {
        const scheduled = serviceOrders.some((order) => order.activity === slot.title && order.status !== 'completed' && new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', weekday: 'long' }).format(new Date(`${order.serviceDate}T12:00:00-05:00`)).toLocaleLowerCase('es') === day.toLocaleLowerCase('es'));
        return `<div class="calendar-slot"><strong>${escape(slot.title)}</strong><span>${escape(slot.start && slot.end ? `${slot.start}–${slot.end}` : 'Horario sin registrar')}${slot.hours ? ` · ${escape(slot.hours)} h` : ''}</span>${slot.adjusted ? '<small>Ajustado en la visita</small>' : ''}${scheduled ? '<span class="calendar-order-state">Orden agendada ✓</span>' : `<button type="button" class="calendar-order-action" data-schedule-activity="${escape(slot.title)}" data-schedule-weekday="${escape(day)}" data-schedule-time="${escape(slot.start || '')}" data-schedule-hours="${escape(slot.hours || '')}">Agendar orden</button>`}</div>`;
      }).join('') : '<p>Sin disponibilidad registrada</p>'}</article>`;
    }).join('')}</div>`;
    const transportModes = { 'trusted-taxi': 'Cuenta con taxi de confianza', 'authorize-taxi': 'Autoriza buscar y coordinar un taxi de un tercero', 'not-needed': 'Actividad en casa o traslado resuelto por la persona', pending: 'Por definir' };
    const taxiContacts = Array.isArray(data.taxiContacts) ? data.taxiContacts : [];
    const generalConditions = `<div class="general-conditions"><article><h4>Condiciones generales del servicio</h4><p>${escape(data.scopeNotice || 'Sin condiciones generales registradas.')}</p></article><article><h4>Traslados y coordinación</h4><p>${escape(transportModes[data.transportMode] || 'Sin registrar')}</p>${taxiContacts.length ? `<ul>${taxiContacts.map((contact) => `<li>${escape(contact.name || 'Sin nombre')} · ${escape(contact.phone || 'Sin teléfono')}${contact.company ? ` · ${escape(contact.company)}` : ''}${contact.plate ? ` · ${escape(contact.plate)}` : ''}</li>`).join('')}</ul>` : ''}<p>${data.taxiAuthorization?.accepted === true ? `Autorización registrada por ${escape(data.taxiAuthorization.authorizedBy || 'persona sin registrar')} el ${escape(data.taxiAuthorization.recordedAt || 'fecha sin registrar')}.` : 'No hay autorización registrada para coordinar un taxi.'}</p>${data.taxiAuthorization?.text ? `<details class="report-legal-details"><summary>Texto completo de la autorización de taxi</summary><div class="legal-copy">${escape(data.taxiAuthorization.text)}</div></details>` : ''}</article></div>`;
    return `<div class="report-subsection weekly-only"><h4>Semana acordada</h4>${calendar}</div>${generalConditions}<div class="report-field standalone"><dt>Observaciones sobre las actividades</dt><dd>${escape(fieldText(record.independenceNotes))}</dd></div>`;
  }

  function buildClientReport(record) {
    const preferences = parseJson(record.activityPreferences, {});
    const activityCount = Array.isArray(preferences.selectedActivities) && preferences.selectedActivities.length ? preferences.selectedActivities.length : (Array.isArray(parseJson(record.independentActivities, [])) ? parseJson(record.independentActivities, []).length : 0);
    const authorization = parseJson(record.dataAuthorization, {});
    const summary = `<section id="report-summary" class="report-section report-summary"><div class="report-summary-heading"><div><span class="eyebrow purple">RESUMEN GENERAL</span><h3>Información clave para consultar rápidamente</h3></div><p>Indicadores calculados únicamente con los datos registrados en la visita.</p></div><div class="report-indicators"><article><small>Fecha de visita</small><strong>${escape(date(record.visitDate))}</strong></article><article><small>Actividades acordadas</small><strong>${activityCount}</strong></article><article><small>Contactos de emergencia</small><strong>${parseEmergencyContacts(record.emergencyContacts).length}</strong></article><article><small>Datos personales</small><strong>${authorization.personalData === true ? 'Autorizados' : 'No autorizados'}</strong></article></div></section>`;
    const menu = `<aside class="report-side-nav"><p>Contenido del informe</p><nav>${reportSectionLinks.map(([id, label], index) => `<a href="#${id}" data-report-section="${id}"${index === 0 ? ' class="active"' : ''}>${escape(label)}</a>`).join('')}</nav></aside>`;
    const visit = reportSection('report-visit', '01', 'Datos de la visita', 'Información de realización y responsable.', reportFields(record, sections[0][1]));
    const auth = reportSection('report-authorization', '02', 'Autorizaciones y veracidad', 'Estados registrados y texto legal presentado.', authorizationReport(record.dataAuthorization));
    const person = reportSection('report-person', '03', 'Información de la persona', '', reportFields(record, sections[2][1]));
    const guardian = reportSection('report-guardian', '04', 'Solicitud y acudiente', '', reportFields(record, sections[3][1]));
    const mobility = reportSection('report-mobility', '05', 'Movilidad', 'Apoyos y condiciones observadas.', reportFields(record, sections[4][1]));
    const senses = reportSection('report-senses', '06', 'Visión y audición', 'Condiciones relevantes para un acompañamiento seguro.', reportFields(record, sections[5][1]));
    const activities = reportSection('report-activities', '07', 'Actividades, alcance y disponibilidad', 'Actividades acordadas y horarios registrados.', activitiesReport(record));
    const affinities = reportSection('report-preferences', '08', 'Preferencias y afinidades', '', reportFields(record, sections[7][1]));
    const environment = reportSection('report-environment', '09', 'Entorno y seguridad', 'Condiciones generales del entorno y apoyos.', reportFields(record, sections[8][1]));
    const emergency = reportSection('report-emergency', '10', 'Contacto de emergencia', 'Personas registradas para atender una situación de emergencia.', reportFields(record, sections[9][1]));
    const closing = reportSection('report-closing', '11', 'Observaciones finales', 'Notas de cierre registradas durante la visita.', reportFields(record, sections[10][1]));
    return `<div class="client-report-layout">${menu}<main class="client-report-main">${summary}${visit}${auth}${person}${guardian}${mobility}${senses}${activities}${affinities}${environment}${emergency}${closing}</main></div>`;
  }

  function serviceOrdersContent(record) {
    const activities = serviceActivities.map((activity) => activity.title).filter(Boolean);
    const options = activities.map((activity) => `<option value="${escape(activity)}">${escape(activity)}</option>`).join('');
    const companions = accounts.filter((account) => account.role === 'companion');
    const companionOptions = companions.map((account) => `<option value="${escape(account.id)}">${escape(account.displayName)}</option>`).join('');
    const orders = Array.isArray(record.serviceOrders) ? record.serviceOrders : [];
    const statusLabels = { scheduled: 'Programada', in_progress: 'En curso', completed: 'Completada' };
    const orderList = orders.length ? `<div class="service-order-table-wrap"><table class="service-order-table"><thead><tr><th>Actividad</th><th>Fecha</th><th>Horario</th><th>Duración</th><th>Estado</th><th>Acompañante</th><th>Reporte</th></tr></thead><tbody>${orders.slice().reverse().map((order) => `<tr><td><strong>${escape(order.activity)}</strong>${order.notes ? `<small>${escape(order.notes)}</small>` : ''}</td><td>${escape(date(order.serviceDate))}</td><td>${escape(order.startTime)}</td><td>${escape(order.hours)} horas</td><td><span class="service-order-status ${escape(order.status)}">${escape(statusLabels[order.status] || 'Programada')}</span></td><td>${escape(order.assignedCompanionName || 'Sin asignar')}</td><td><span class="service-order-no-report">${order.status === 'completed' ? 'Pendiente' : '—'}</span></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty-state">Este cliente todavía no tiene órdenes de servicio.</p>';
    return `<div class="service-orders-panel"><header class="service-orders-heading"><div><h3>Nueva orden de servicio</h3><p>Agenda un acompañamiento para este cliente.</p></div><button type="button" class="crm-button service-new-order-button" data-focus-service-order>＋ Nueva orden</button></header>${companions.length ? '' : '<p class="notice">Crea al menos un usuario con rol Acompañante antes de programar la orden.</p>'}<form data-service-order-form="${escape(record.id)}" class="service-order-form"><section class="service-order-form-section"><h4><span aria-hidden="true">▱</span> Información del servicio</h4><div class="service-order-fields"><label class="wide">Actividad <small>${activities.length} disponibles</small><select name="activity" required><option value="">Seleccionar actividad</option><optgroup label="Actividades disponibles">${options}</optgroup><option value="__other__">Otra actividad por evaluar</option></select></label><label class="wide service-order-other" hidden>Descripción de la otra actividad<textarea name="otherActivity" maxlength="500" rows="3" placeholder="Describe la actividad solicitada para evaluar su alcance, condiciones y viabilidad"></textarea><small>Esta solicitud quedará registrada para evaluación antes de confirmar el servicio.</small></label><label>Acompañante<select name="companionUserId" required><option value="">Seleccionar acompañante</option>${companionOptions}</select></label><label>Fecha<input name="serviceDate" type="date" min="${new Date().toLocaleDateString('en-CA')}" required /></label></div></section><section class="service-order-form-section"><h4><span aria-hidden="true">□</span> Programación</h4><div class="service-order-fields"><label>Hora de inicio<input name="startTime" type="time" required /></label><label>Duración<select name="hours" required><option value="">Seleccionar</option><option value="2">2 horas</option><option value="4">4 horas</option><option value="8">8 horas</option></select></label></div></section><section class="service-order-form-section"><h4><span aria-hidden="true">⌖</span> Ubicación e indicaciones</h4><div class="service-order-fields"><label class="wide">Punto de encuentro<input name="address" type="text" maxlength="300" value="${escape(record.address || '')}" required /></label><label class="wide">Observaciones<textarea name="notes" maxlength="500" rows="3" placeholder="Indicaciones importantes para prestar el servicio"></textarea></label></div></section><div class="service-order-submit"><p class="crm-error" data-service-order-error role="alert"></p><button type="submit" class="crm-button primary"${companions.length ? '' : ' disabled'}>Crear orden de servicio</button></div></form><section class="service-order-history"><h3>Órdenes de servicio anteriores</h3>${orderList}</section></div>`;
  }

  async function openDetail(id) {
    detailId = id;
    $('#detail-title').textContent = 'Cargando ficha…';
    $('#detail-content').textContent = '';
    if (!dialog.open) dialog.showModal();
    try {
      const record = await api(`/clients/${encodeURIComponent(id)}`);
      if (detailId !== id || !dialog.open || !user) return;
      $('#detail-title').textContent = record.fullName;
      $('#detail-visit-date').textContent = `Visita: ${date(record.visitDate)}`;
      dialog.querySelectorAll('[data-client-tab]').forEach((tab) => tab.classList.toggle('active', tab.dataset.clientTab === 'report'));
      $('#detail-content').innerHTML = `<div data-client-panel="report">${buildClientReport(record)}</div><div data-client-panel="orders" hidden>${serviceOrdersContent(record)}</div>`;
      const orderTable = dialog.querySelector('.service-order-table');
      if (orderTable) {
        orderTable.querySelector('thead tr').insertAdjacentHTML('beforeend', '<th>Acciones</th>');
        (record.serviceOrders || []).slice().reverse().forEach((order, index) => {
          const row = orderTable.querySelectorAll('tbody tr')[index];
          row?.insertAdjacentHTML('beforeend', `<td><div class="service-order-actions"><button type="button" data-edit-service-order="${escape(order.id)}">Editar</button><button type="button" data-delete-service-order="${escape(order.id)}">Eliminar</button></div></td>`);
        });
      }
      const serviceActivityLabel = dialog.querySelector('[data-service-order-form] select[name="activity"]')?.closest('label');
      if (serviceActivityLabel) {
        if (serviceActivityLabel.firstChild?.nodeType === Node.TEXT_NODE) serviceActivityLabel.firstChild.textContent = 'Actividad del servicio';
        serviceActivityLabel.querySelector(':scope > small')?.remove();
      }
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
  $('#companion-logout').addEventListener('click', logout);
  $('#companion-refresh').addEventListener('click', () => loadCompanionOrders());
  document.addEventListener('click', async (event) => {
    const dayButton = event.target.closest('[data-companion-date]');
    if (dayButton) {
      await loadCompanionOrders(dayButton.dataset.companionDate);
      return;
    }
    const button = event.target.closest('[data-start-service]');
    if (!button) return;
    button.disabled = true;
    button.textContent = 'Iniciando…';
    $('#companion-status').textContent = '';
    try {
      await api(`/companion/orders/${encodeURIComponent(button.dataset.startService)}/start`, { method: 'POST', body: '{}' });
      await loadCompanionOrders();
    } catch (error) { $('#companion-status').textContent = error.message; button.disabled = false; button.textContent = 'Iniciar servicio'; }
  });
  $('#toggle-new-user-password').addEventListener('click', () => {
    const input = $('#new-user-password');
    input.type = input.type === 'password' ? 'text' : 'password';
    $('#toggle-new-user-password').textContent = input.type === 'password' ? 'Ver' : 'Ocultar';
  });
  $('#refresh-users').addEventListener('click', loadUsers);
  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-reset-user]');
    if (trigger) {
      const form = document.querySelector(`[data-user-password-form="${CSS.escape(trigger.dataset.resetUser)}"]`);
      if (form) { form.hidden = false; form.querySelector('input').focus(); }
      return;
    }
    const cancel = event.target.closest('[data-cancel-reset]');
    if (cancel) { const form = cancel.closest('[data-user-password-form]'); form.reset(); form.hidden = true; }
  });
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-delete-user]');
    if (!button) return;
    if (!window.confirm(`¿Eliminar definitivamente el usuario ${button.dataset.deleteName}? Perderá de inmediato el acceso al CRM.`)) return;
    button.disabled = true;
    try {
      await api(`/users/${encodeURIComponent(button.dataset.deleteUser)}`, { method: 'DELETE' });
      await loadUsers();
      notice('Usuario eliminado correctamente.');
    } catch (error) { notice(error.message); button.disabled = false; }
  });
  document.addEventListener('submit', async (event) => {
    const form = event.target.closest('[data-user-password-form]');
    if (!form) return;
    event.preventDefault();
    if (!form.reportValidity()) return;
    const password = form.elements.password.value;
    const confirmation = form.elements.confirmation.value;
    const error = form.querySelector('[data-password-error]');
    if (password !== confirmation) { error.textContent = 'Las contraseñas no coinciden.'; return; }
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    button.textContent = 'Guardando…';
    error.textContent = '';
    try {
      await api(`/users/${encodeURIComponent(form.dataset.userPasswordForm)}/password`, { method: 'PATCH', body: JSON.stringify({ password }) });
      if (form.dataset.currentUser === 'true') { lock('Tu contraseña fue actualizada. Ingresa nuevamente con la nueva contraseña.'); return; }
      form.reset();
      form.hidden = true;
      notice('Contraseña actualizada. Las sesiones anteriores de ese usuario fueron cerradas.');
    } catch (submitError) { error.textContent = submitError.message; }
    finally { button.disabled = false; button.textContent = 'Guardar nueva contraseña'; }
  });
  $('#user-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const button = $('#create-user-button');
    const error = $('#user-form-error');
    const data = new FormData(form);
    button.disabled = true;
    button.textContent = 'Creando…';
    error.textContent = '';
    try {
      await api('/users', { method: 'POST', body: JSON.stringify({ displayName: data.get('displayName'), username: data.get('username'), password: data.get('password'), role: data.get('role') }) });
      form.reset();
      $('#new-user-password').type = 'password';
      $('#toggle-new-user-password').textContent = 'Ver';
      await loadUsers();
      notice('Usuario creado correctamente.');
    } catch (submitError) { error.textContent = submitError.message; }
    finally { button.disabled = false; button.textContent = 'Crear usuario'; }
  });
  $('#close-detail').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { detailId = null; $('#detail-content').replaceChildren(); });
  document.addEventListener('click', (event) => { const button = event.target.closest('[data-detail]'); if (button) openDetail(button.dataset.detail); });
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-client-tab]');
    if (!button) return;
    const clientDialog = button.closest('#client-detail');
    if (!clientDialog) return;
    clientDialog.querySelectorAll('[data-client-tab]').forEach((tab) => tab.classList.toggle('active', tab === button));
    clientDialog.querySelectorAll('[data-client-panel]').forEach((panel) => { panel.hidden = panel.dataset.clientPanel !== button.dataset.clientTab; });
  });
  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-report-section]');
    if (!link) return;
    event.preventDefault();
    const target = document.getElementById(link.dataset.reportSection);
    if (!target) return;
    dialog.querySelectorAll('[data-report-section]').forEach((item) => item.classList.toggle('active', item === link));
    const header = dialog.querySelector('.client-detail-header');
    const dialogTop = dialog.getBoundingClientRect().top;
    const targetTop = target.getBoundingClientRect().top;
    const top = dialog.scrollTop + targetTop - dialogTop - (header?.offsetHeight || 0) - 16;
    dialog.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  });
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-focus-service-order]');
    if (!button) return;
    const form = dialog.querySelector('[data-service-order-form]');
    if (form?.dataset.editOrderId) {
      delete form.dataset.editOrderId;
      form.reset();
      form.elements.serviceDate.min = new Date().toLocaleDateString('en-CA');
      form.elements.activity.dispatchEvent(new Event('change', { bubbles: true }));
      form.querySelector('[type="submit"]').textContent = 'Crear orden de servicio';
      dialog.querySelector('.service-orders-heading h3').textContent = 'Nueva orden de servicio';
    }
    const activity = dialog.querySelector('[data-service-order-form] select[name="activity"]');
    activity?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => activity?.focus(), 350);
  });
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-schedule-activity]');
    if (!button) return;
    const ordersTab = dialog.querySelector('[data-client-tab="orders"]');
    ordersTab?.click();
    const form = dialog.querySelector('[data-service-order-form]');
    if (!form) return;
    if (form.dataset.editOrderId) dialog.querySelector('[data-focus-service-order]')?.click();
    form.elements.activity.value = button.dataset.scheduleActivity;
    form.elements.serviceDate.value = nextDateForWeekday(button.dataset.scheduleWeekday);
    form.elements.startTime.value = button.dataset.scheduleTime || '';
    form.elements.hours.value = button.dataset.scheduleHours || '';
    form.elements.activity.dispatchEvent(new Event('change', { bubbles: true }));
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => form.elements.companionUserId.focus(), 350);
  });
  document.addEventListener('change', (event) => {
    const activity = event.target.closest('[data-service-order-form] select[name="activity"]');
    if (!activity) return;
    const form = activity.closest('[data-service-order-form]');
    const otherField = form.querySelector('.service-order-other');
    const description = form.elements.otherActivity;
    const isOther = activity.value === '__other__';
    otherField.hidden = !isOther;
    description.disabled = !isOther;
    description.required = isOther;
    if (isOther) description.focus();
    else description.value = '';
  });
  document.addEventListener('click', async (event) => {
    const edit = event.target.closest('[data-edit-service-order]');
    const remove = event.target.closest('[data-delete-service-order]');
    if (!edit && !remove) return;
    const clientId = detailId;
    const orderId = edit?.dataset.editServiceOrder || remove.dataset.deleteServiceOrder;
    if (remove) {
      if (!window.confirm('¿Eliminar esta orden de servicio? Esta acción no se puede deshacer.')) return;
      remove.disabled = true;
      try {
        await api(`/clients/${encodeURIComponent(clientId)}/service-orders/${encodeURIComponent(orderId)}`, { method: 'DELETE' });
        await openDetail(clientId);
        dialog.querySelector('[data-client-tab="orders"]')?.click();
      } catch (err) { window.alert(err.message); remove.disabled = false; }
      return;
    }
    try {
      const record = await api(`/clients/${encodeURIComponent(clientId)}`);
      const order = (record.serviceOrders || []).find((item) => item.id === orderId);
      const form = dialog.querySelector('[data-service-order-form]');
      if (!order || !form || detailId !== clientId) return;
      form.dataset.editOrderId = order.id;
      const select = form.elements.activity;
      const isOther = order.activity.startsWith('Otra actividad por evaluar: ');
      if (!isOther && !Array.from(select.options).some((option) => option.value === order.activity)) select.add(new Option(order.activity, order.activity));
      select.value = isOther ? '__other__' : order.activity;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      if (isOther) form.elements.otherActivity.value = order.activity.slice('Otra actividad por evaluar: '.length);
      form.elements.companionUserId.value = order.assignedCompanionId;
      form.elements.serviceDate.removeAttribute('min');
      form.elements.serviceDate.value = order.serviceDate;
      form.elements.startTime.value = order.startTime;
      form.elements.hours.value = String(order.hours);
      form.elements.address.value = order.address || '';
      form.elements.notes.value = order.notes || '';
      form.querySelector('[type="submit"]').textContent = 'Guardar cambios';
      dialog.querySelector('.service-orders-heading h3').textContent = 'Editar orden de servicio';
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) { window.alert(err.message); }
  });
  document.addEventListener('submit', async (event) => {
    const form = event.target.closest('[data-service-order-form]');
    if (!form) return;
    event.preventDefault();
    if (!form.reportValidity()) return;
    const submit = form.querySelector('[type="submit"]');
    const error = form.querySelector('[data-service-order-error]');
    const data = new FormData(form);
    const activity = data.get('activity') === '__other__' ? `Otra actividad por evaluar: ${String(data.get('otherActivity') || '').trim()}` : data.get('activity');
    submit.disabled = true;
    submit.textContent = 'Guardando…';
    error.textContent = '';
    try {
      const orderId = form.dataset.editOrderId;
      await api(`/clients/${encodeURIComponent(form.dataset.serviceOrderForm)}/service-orders${orderId ? `/${encodeURIComponent(orderId)}` : ''}`, { method: orderId ? 'PUT' : 'POST', body: JSON.stringify({ activity, companionUserId: data.get('companionUserId'), serviceDate: data.get('serviceDate'), startTime: data.get('startTime'), hours: Number(data.get('hours')), address: data.get('address'), notes: data.get('notes') }) });
      await openDetail(form.dataset.serviceOrderForm);
      const ordersTab = dialog.querySelector('[data-client-tab="orders"]');
      ordersTab.click();
    } catch (submitError) { error.textContent = submitError.message; }
    finally { submit.disabled = false; submit.textContent = form.dataset.editOrderId ? 'Guardar cambios' : 'Crear orden de servicio'; }
  });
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
  $('#close-quotation').addEventListener('click', () => quotationDialog.close());
  function quotationData() {
    const inputs = [...$('#quotation-content').querySelectorAll('[data-quote-rate]')];
    const items = inputs.map((input) => {
      const hours = Number(input.dataset.hours) || 0;
      const frequency = Number(input.dataset.frequency) || 1;
      const hourlyRate = Number(input.value) || 0;
      return { title: input.closest('tr').querySelector('td').textContent.trim(), hours, frequency, hourlyRate, total: hours * frequency * hourlyRate };
    });
    if (!quotationRequestId || items.some((item) => item.hourlyRate <= 0)) { notice('Ingresa un valor por hora válido para cada servicio.'); return null; }
    const approvalDate = $('#quotation-approval-date').value;
    const approvedBy = $('#quotation-approved-by').value.trim();
    const approvalMethod = $('#quotation-approval-method').value;
    const approvalValues = [approvalDate, approvedBy, approvalMethod];
    const approved = approvalValues.every(Boolean);
    if (!approved && approvalValues.some(Boolean)) { notice('Para registrar la aprobación, completa la fecha, la persona y el medio.'); return null; }
    return { ...(quotationClientId ? { clientId: quotationClientId } : {}), items, approved, ...(approved ? { approvalDate, approvedBy, approvalMethod } : {}) };
  }

  $('#save-quotation').addEventListener('click', async () => {
    const data = quotationData();
    if (!data) return;
    const button = $('#save-quotation');
    button.disabled = true;
    button.textContent = 'Guardando…';
    try {
      const result = await api(`/service-requests/${encodeURIComponent(quotationRequestId)}/quotation`, { method: 'POST', body: JSON.stringify(data) });
      const sourceRequest = scheduledVisits.find((item) => item.id === quotationRequestId) || requestRecords.find((item) => item.id === quotationRequestId);
      if (sourceRequest) sourceRequest.quotation = result.quotation;
      loadRequests(requestPage);
      button.textContent = 'Guardada ✓';
    } catch (error) { notice(error.message); }
    finally { button.disabled = false; if (button.textContent !== 'Guardada ✓') button.textContent = 'Guardar cotización'; }
  });
  $('#print-quotation').addEventListener('click', () => {
    if (!quotationData()) return;
    const previousTitle = document.title;
    document.title = quotationPrintTitle;
    document.body.classList.add('printing-quotation');
    const restoreTitle = () => { document.title = previousTitle; document.body.classList.remove('printing-quotation'); window.removeEventListener('afterprint', restoreTitle); };
    window.addEventListener('afterprint', restoreTitle);
    window.print();
  });
  $('#print-client-report').addEventListener('click', () => {
    const reportTab = dialog.querySelector('[data-client-tab="report"]');
    if (reportTab) reportTab.click();
    const previousTitle = document.title;
    const details = [...dialog.querySelectorAll('.report-legal-details')];
    const previousStates = details.map((item) => item.open);
    details.forEach((item) => { item.open = true; });
    document.title = `${$('#detail-title').textContent} - Informe de visita inicial`;
    document.body.classList.add('printing-client-report');
    const restoreReport = () => {
      document.title = previousTitle;
      document.body.classList.remove('printing-client-report');
      details.forEach((item, index) => { item.open = previousStates[index]; });
      window.removeEventListener('afterprint', restoreReport);
    };
    window.addEventListener('afterprint', restoreReport);
    window.print();
  });
  const markQuotationUnsaved = (event) => {
    if (event.target.matches('[data-quote-rate]')) updateQuotationTotal();
    if ($('#save-quotation').textContent === 'Guardada ✓') $('#save-quotation').textContent = 'Guardar cotización';
  };
  $('#quotation-content').addEventListener('input', markQuotationUnsaved);
  $('#quotation-content').addEventListener('change', markQuotationUnsaved);
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-quotation-request]');
    if (button) { event.preventDefault(); event.stopPropagation(); openQuotation(button.dataset.quotationClient, button.dataset.quotationRequest); }
  });
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-delete-request]');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    if (!window.confirm(`¿Eliminar definitivamente la solicitud de ${button.dataset.deleteName}? Esta acción no se puede deshacer.`)) return;
    button.disabled = true;
    try {
      await api(`/service-requests/${encodeURIComponent(button.dataset.deleteRequest)}`, { method: 'DELETE' });
      await loadRequests(requestPage);
    } catch (error) {
      notice(error.message);
      button.disabled = false;
    }
  });
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-delete-client]');
    if (!button) return;
    event.preventDefault();
    if (!window.confirm(`¿Eliminar definitivamente la ficha y la visita de ${button.dataset.deleteName}? Esta acción no se puede deshacer.`)) return;
    button.disabled = true;
    try {
      await api(`/clients/${encodeURIComponent(button.dataset.deleteClient)}`, { method: 'DELETE' });
      if (detailId === button.dataset.deleteClient && dialog.open) dialog.close();
      await refresh();
      notice('Cliente y registro de visita eliminados correctamente.');
    } catch (error) { notice(error.message); button.disabled = false; }
  });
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
