(() => {
  const form = document.querySelector('#client-form');
  const panel = document.querySelector('[data-panel="6"]');
  const options = document.querySelector('#activities-options');
  const status = document.querySelector('#activities-status');
  const error = document.querySelector('#activity-selection-error');
  const contacts = document.querySelector('#activity-taxi-contacts');
  const authorization = document.querySelector('#activity-taxi-authorization');
  const authorizer = document.querySelector('#activity-taxi-authorizer');
  const modeInputs = [...panel.querySelectorAll('[data-activity-transport-mode]')];
  const modes = ['trusted-taxi', 'authorize-taxi', 'not-needed'];
  let catalog = null;
  let pending = null;
  let requestId = 0;
  let contactSequence = 0;
  let previousMode = 'pending';
  let requestedActivities = [];
  const mode = () => modeInputs.find((input) => input.checked)?.value || 'pending';
  const cards = () => [...contacts.querySelectorAll('[data-taxi-contact]')];
  const create = (tag, className = '', text) => {
    const element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const requestFor = (activity) => requestedActivities.find((item) =>
    (item.activityId && item.activityId === activity.id) || normalize(item.title) === normalize(activity.title));
  const minutes = (value) => {
    const [hours, mins] = String(value || '').split(':').map(Number);
    return Number.isFinite(hours) && Number.isFinite(mins) ? (hours * 60) + mins : NaN;
  };
  const endTimeFor = (startTime, hoursPerDay) => {
    const start = minutes(startTime);
    const duration = Number(hoursPerDay) * 60;
    if (!Number.isFinite(start) || !Number.isFinite(duration)) return '';
    const end = (start + duration) % (24 * 60);
    return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
  };
  const readTimeRanges = () => [...options.querySelectorAll('.activity-time-range')].map((range) => ({
    activityId: range.dataset.activityId,
    days: JSON.parse(range.dataset.days || '[]'),
    hoursPerDay: Number(range.dataset.hoursPerDay),
    requestedHoursPerDay: Number(range.dataset.requestedHoursPerDay),
    startTime: range.querySelector('[data-time-start]').value,
    endTime: range.querySelector('[data-time-end]').value,
  })).filter((range) => range.startTime || range.endTime || (range.requestedHoursPerDay && range.hoursPerDay !== range.requestedHoursPerDay));

  function setRangeDuration(range, value) {
    const hours = Number(value);
    const requestedHours = Number(range.dataset.requestedHoursPerDay);
    range.dataset.hoursPerDay = String(hours);
    const select = range.querySelector('[data-duration-hours]');
    if (select) select.value = String(hours);
    const legend = range.querySelector('[data-duration-legend]');
    if (legend) legend.textContent = `¿De qué hora a qué hora serían las ${hours} horas?`;
    const changed = range.querySelector('[data-duration-changed]');
    if (changed) changed.hidden = !Number.isFinite(requestedHours) || hours === requestedHours;
    const start = range.querySelector('[data-time-start]');
    const end = range.querySelector('[data-time-end]');
    if (start?.value && end) end.value = endTimeFor(start.value, hours);
  }

  function applyRequestedActivities() {
    if (!catalog) return;
    const currentRanges = new Map(readTimeRanges().map((range) => [range.activityId, range]));
    catalog.activities.forEach((activity) => {
      const input = options.querySelector(`[data-activity-id="${CSS.escape(activity.id)}"]`);
      const card = input?.closest('.activity-card');
      const requested = requestFor(activity);
      if (!input || !card) return;
      card.querySelector('.activity-requested')?.remove();
      card.querySelectorAll('.activity-time-range').forEach((range) => range.remove());
      card.classList.toggle('from-request', Boolean(requested));
      if (!requested) return;
      input.checked = true;
      const days = Array.isArray(requested.days) ? requested.days.filter(Boolean).join(', ') : '';
      const hours = requested.hoursPerDay ? `${requested.hoursPerDay} horas al día` : '';
      const availability = [days, hours].filter(Boolean).join(' · ');
      const note = create('div', 'activity-requested');
      note.append(create('strong', '', 'Solicitada desde la web'));
      if (availability) note.append(create('span', '', availability));
      const range = create('fieldset', 'activity-time-range');
      range.dataset.activityId = activity.id;
      range.dataset.days = JSON.stringify(Array.isArray(requested.days) ? requested.days : []);
      range.dataset.requestedHoursPerDay = String(requested.hoursPerDay || '');
      const saved = currentRanges.get(activity.id);
      const agreedHours = Number(saved?.hoursPerDay || requested.hoursPerDay || 0);
      range.dataset.hoursPerDay = String(agreedHours);
      const legend = create('legend', '', `¿De qué hora a qué hora serían las ${requested.hoursPerDay || ''} horas?`);
      legend.dataset.durationLegend = '';
      const durationControl = create('div', 'activity-duration-control');
      const durationLabel = create('label', '', 'Duración acordada en la visita');
      const duration = create('select');
      duration.dataset.durationHours = '';
      const durationValues = [...new Set([2, 4, 8, agreedHours].filter(Boolean))].sort((a, b) => a - b);
      durationValues.forEach((hoursValue) => {
        const option = create('option', '', `${hoursValue} horas`);
        option.value = String(hoursValue);
        duration.append(option);
      });
      duration.value = String(agreedHours);
      const changed = create('span', 'activity-duration-changed', 'Ajustado en la visita');
      changed.dataset.durationChanged = '';
      changed.hidden = agreedHours === Number(requested.hoursPerDay);
      duration.addEventListener('change', () => {
        setRangeDuration(range, duration.value);
        form.dispatchEvent(new Event('input', { bubbles: true }));
      });
      durationLabel.append(duration);
      durationControl.append(durationLabel, changed);
      const fields = create('div', 'activity-time-fields');
      for (const [key, label] of [['start', 'Desde'], ['end', 'Hasta']]) {
        const field = create('label', '', label);
        const time = create('input');
        time.type = 'time';
        time.dataset[key === 'start' ? 'timeStart' : 'timeEnd'] = '';
        time.value = key === 'end' && saved?.startTime
          ? endTimeFor(saved.startTime, agreedHours)
          : saved?.[`${key}Time`] || '';
        if (key === 'end') {
          time.readOnly = true;
          time.setAttribute('aria-readonly', 'true');
        } else {
          time.addEventListener('input', () => {
            range.querySelector('[data-time-end]').value = endTimeFor(time.value, range.dataset.hoursPerDay);
            form.dispatchEvent(new Event('input', { bubbles: true }));
          });
        }
        field.append(time); fields.append(field);
      }
      range.append(legend, durationControl, fields);
      setRangeDuration(range, agreedHours);
      card.querySelector('.activity-card-heading').after(note);
      note.after(range);
    });
  }

  function readContacts() {
    return cards().map((card) => Object.fromEntries([...card.querySelectorAll('[data-taxi-field]')].map((input) => [input.dataset.taxiField, input.value.trim()])));
  }

  function addContact(data = {}) {
    if (cards().length >= 5) return;
    const card = create('section', 'taxi-contact-card');
    card.dataset.taxiContact = '';
    const header = create('div', 'taxi-contact-heading');
    header.append(create('h4'));
    const remove = create('button', 'crm-text-button', 'Quitar contacto');
    remove.type = 'button';
    remove.dataset.activityAction = 'remove';
    remove.addEventListener('click', () => {
      card.remove(); sync(); form.dispatchEvent(new Event('input', { bubbles: true }));
    });
    header.append(remove);
    const fields = create('div', 'field-grid');
    const sequence = ++contactSequence;
    for (const [key, label, maximum] of [['name', 'Nombre del conductor o contacto', 160], ['phone', 'Teléfono del taxi o contacto', 40], ['company', 'Empresa / central (opcional)', 160], ['plate', 'Placa del vehículo (opcional)', 20]]) {
      const field = create('label', '', label);
      const input = create('input');
      input.type = key === 'phone' ? 'tel' : 'text';
      input.dataset.taxiField = key;
      input.id = `activity-taxi-${sequence}-${key}`;
      input.maxLength = maximum;
      input.value = typeof data[key] === 'string' ? data[key] : '';
      field.append(input);
      fields.append(field);
    }
    card.append(header, fields);
    contacts.append(card);
  }

  function isUnavailable(element) {
    if (!panel.contains(element)) return false;
    if (!catalog) return true;
    if (element.closest('#activity-trusted-taxis-panel') && mode() !== 'trusted-taxi') return true;
    if (element.closest('#activity-taxi-authorization-panel') && mode() !== 'authorize-taxi') return true;
    if (element.id === 'activity-add-taxi') return cards().length >= 5;
    if (element.dataset.activityAction === 'remove') return cards().length <= 1;
    return false;
  }

  function sync() {
    const currentMode = mode();
    document.querySelector('#activity-trusted-taxis-panel').hidden = currentMode !== 'trusted-taxi';
    document.querySelector('#activity-taxi-authorization-panel').hidden = currentMode !== 'authorize-taxi';
    cards().forEach((card, index) => {
      card.querySelector('h4').textContent = `Contacto de taxi ${index + 1}`;
      card.querySelectorAll('[data-taxi-field]').forEach((input) => { input.required = currentMode === 'trusted-taxi' && ['name', 'phone'].includes(input.dataset.taxiField); });
    });
    authorizer.required = authorization.required = currentMode === 'authorize-taxi';
    if (currentMode === 'authorize-taxi' && previousMode !== currentMode && !authorizer.value.trim() && window.CBC_PRIVACY?.allowed()) authorizer.value = window.CBC_PRIVACY.serialize().signerName;
    previousMode = currentMode;
    if (window.CBC_PRIVACY) window.CBC_PRIVACY.sync();
    else panel.querySelectorAll('input, [data-activity-action]').forEach((element) => { element.disabled = true; });
  }

  function serialize() {
    if (!catalog) return undefined;
    return {
      catalogVersion: catalog?.version || '', catalogHash: catalog?.hash || '',
      selectedIds: [...options.querySelectorAll('input:checked')].map((input) => input.dataset.activityId),
      timeRanges: readTimeRanges(),
      transportMode: mode(),
      taxiContacts: mode() === 'trusted-taxi' ? readContacts() : [],
      taxiCoordinationAuthorized: mode() === 'authorize-taxi' && authorization.checked,
      ...(mode() === 'authorize-taxi' ? { taxiAuthorizationName: authorizer.value.trim() } : {}),
    };
  }

  function draft() {
    if (!catalog && pending) return { ...pending.savedDraft, selection: pending.selection || pending.savedDraft?.selection, legacyActivities: pending.legacyActivities };
    return { transportMode: mode(), taxiContacts: readContacts(), authorizationChecked: authorization.checked, authorizationName: authorizer.value, requestedActivities, timeRanges: readTimeRanges() };
  }

  function restore(selection, savedDraft, legacyActivities) {
    selection ||= savedDraft?.selection;
    legacyActivities ||= savedDraft?.legacyActivities;
    if (!catalog) { pending = { selection, savedDraft, legacyActivities }; return; }
    const current = selection?.catalogVersion === catalog.version && selection?.catalogHash === catalog.hash;
    const ids = current && Array.isArray(selection.selectedIds) ? selection.selectedIds : [];
    options.querySelectorAll('input').forEach((input) => { input.checked = ids.includes(input.dataset.activityId); });
    if (Array.isArray(savedDraft?.requestedActivities)) requestedActivities = savedDraft.requestedActivities;
    applyRequestedActivities();
    const savedRanges = Array.isArray(selection?.timeRanges) ? selection.timeRanges : savedDraft?.timeRanges;
    if (Array.isArray(savedRanges)) {
      savedRanges.forEach((saved) => {
        const range = options.querySelector(`.activity-time-range[data-activity-id="${CSS.escape(saved.activityId || '')}"]`);
        if (!range) return;
        range.querySelector('[data-time-start]').value = saved.startTime || '';
        setRangeDuration(range, saved.hoursPerDay || range.dataset.hoursPerDay);
        if (!saved.startTime) range.querySelector('[data-time-end]').value = saved.endTime || '';
      });
    }
    const savedMode = savedDraft?.transportMode || selection?.transportMode;
    modeInputs.forEach((input) => { input.checked = modes.includes(savedMode) && input.value === savedMode; });
    let oldSelections = [];
    try { oldSelections = JSON.parse(legacyActivities || '[]'); } catch { /* Older drafts may have free text. */ }
    document.querySelector('#activities-updated').hidden = current || !(selection || (Array.isArray(oldSelections) && oldSelections.length));
    contacts.replaceChildren();
    const previousContacts = savedDraft?.taxiContacts || selection?.taxiContacts || [];
    if (Array.isArray(previousContacts)) previousContacts.slice(0, 5).forEach((contact) => addContact(contact && typeof contact === 'object' ? contact : {}));
    if (!cards().length) addContact();
    authorization.checked = Boolean(current && (savedDraft?.authorizationChecked ?? selection?.taxiCoordinationAuthorized));
    authorizer.value = savedDraft?.authorizationName || selection?.taxiAuthorizationName || '';
    sync();
  }

  function render() {
    document.querySelector('#activities-introduction').textContent = catalog.introduction;
    const scope = document.querySelector('#activities-scope');
    scope.textContent = catalog.scopeNotice;
    scope.hidden = false;
    document.querySelector('#activity-taxi-authorization-text').textContent = catalog.taxiAuthorizationText;
    options.replaceChildren();
    catalog.activities.forEach((activity, index) => {
      const card = create('article', 'activity-card');
      const heading = create('div', 'activity-card-heading');
      const title = create('h3');
      const label = create('label', '', activity.title);
      label.htmlFor = `activity-${activity.id}`;
      title.append(label);
      const input = create('input');
      input.type = 'checkbox'; input.name = 'independentActivities'; input.value = activity.title;
      input.id = label.htmlFor; input.dataset.activityId = activity.id;
      input.setAttribute('aria-describedby', `activity-description-${activity.id} activity-exclusions-${activity.id}`);
      heading.append(create('span', 'activity-number', String(index + 1).padStart(2, '0')), title, input);
      const description = create('p', 'activity-description', activity.description);
      description.id = `activity-description-${activity.id}`;
      const exclusions = create('div', 'activity-exclusions');
      exclusions.id = `activity-exclusions-${activity.id}`;
      exclusions.append(create('h4', '', 'No incluye ni se permite'));
      const list = create('ul');
      activity.exclusions.forEach((text) => list.append(create('li', '', text)));
      exclusions.append(list, create('p', 'activity-common-exclusion', catalog.commonExclusion));
      card.append(heading, description, exclusions);
      options.append(card);
    });
  }

  async function load() {
    const id = ++requestId;
    status.textContent = 'Cargando las actividades…';
    document.querySelector('#activities-reload').disabled = true;
    try {
      const result = await window.CBC_CRM.api('/clients/activity-options');
      if (id !== requestId || !window.CBC_CRM.user) return;
      if (!result.version || !/^[a-f0-9]{64}$/.test(result.hash || '') || !Array.isArray(result.activities) || !result.activities.length || !result.activities.every((item) => typeof item.id === 'string' && typeof item.title === 'string' && typeof item.description === 'string' && Array.isArray(item.exclusions)) || new Set(result.activities.map((item) => item.id)).size !== result.activities.length) throw new Error('No se pudieron cargar las actividades. Pulsa Actualizar actividades para volver a intentar.');
      const previous = pending || { selection: catalog ? serialize() : undefined, savedDraft: draft() };
      catalog = result;
      render();
      restore(previous.selection, previous.savedDraft, previous.legacyActivities);
      applyRequestedActivities();
      sync();
      pending = null;
      status.textContent = 'Selecciona las actividades de interés después de revisar su descripción y sus exclusiones.';
    } catch (exception) {
      if (id !== requestId) return;
      status.textContent = exception.message;
      sync();
    } finally { if (id === requestId) document.querySelector('#activities-reload').disabled = false; }
  }

  function validate() {
    error.textContent = '';
    if (!catalog) { error.textContent = 'Carga y revisa las actividades antes de continuar.'; document.querySelector('#activities-reload').focus(); return false; }
    const selection = serialize();
    for (const range of options.querySelectorAll('.activity-time-range')) {
      const start = range.querySelector('[data-time-start]');
      const end = range.querySelector('[data-time-end]');
      const expected = Number(range.dataset.hoursPerDay);
      if (!start.value || !end.value) { error.textContent = 'Pregunta y registra la hora de inicio y de finalización de cada actividad solicitada.'; (start.value ? end : start).focus(); return false; }
      const duration = (minutes(end.value) - minutes(start.value) + (24 * 60)) % (24 * 60);
      if (duration <= 0) { error.textContent = 'La hora de finalización debe ser posterior a la hora de inicio.'; end.focus(); return false; }
      if (Number.isFinite(expected) && duration !== expected * 60) { error.textContent = `La franja debe tener exactamente ${expected} horas, según la solicitud.`; end.focus(); return false; }
    }
    if (selection.selectedIds.length && selection.transportMode === 'pending') { error.textContent = 'Indica cómo se resolverán los traslados de las actividades de interés.'; modeInputs[0].focus(); return false; }
    if (selection.transportMode === 'trusted-taxi') {
      for (const card of cards()) {
        const name = card.querySelector('[data-taxi-field="name"]');
        const phone = card.querySelector('[data-taxi-field="phone"]');
        const digits = phone.value.replace(/\D/g, '');
        if (name.value.trim().length < 2) { error.textContent = 'Escribe el nombre de cada contacto de taxi.'; name.focus(); return false; }
        if (!/^\+?[\d\s().-]{7,40}$/.test(phone.value.trim()) || digits.length < 7 || digits.length > 15) { error.textContent = 'Escribe un teléfono válido para cada contacto de taxi.'; phone.focus(); return false; }
      }
    }
    if (selection.transportMode === 'authorize-taxi') {
      if (authorizer.value.trim().length < 2) { error.textContent = 'Indica quién autoriza la coordinación del taxi.'; authorizer.focus(); return false; }
      if (!authorization.checked) { error.textContent = 'La persona debe marcar la autorización para que podamos buscar y coordinar un taxi de confianza.'; authorization.focus(); return false; }
    }
    return true;
  }

  document.querySelector('#activity-add-taxi').addEventListener('click', () => { addContact(); sync(); form.dispatchEvent(new Event('input', { bubbles: true })); });
  for (const name of ['input', 'change']) form.addEventListener(name, (event) => { if (panel.contains(event.target)) { error.textContent = ''; sync(); } });
  document.querySelector('#activities-reload').addEventListener('click', load);
  document.addEventListener('cbc:prefill-activities', (event) => {
    requestedActivities = Array.isArray(event.detail)
      ? event.detail.map((item) => typeof item === 'string' ? { activityId: item } : item).filter(Boolean)
      : [];
    applyRequestedActivities();
    sync();
  });
  document.addEventListener('cbc:authenticated', load);
  document.addEventListener('cbc:logout', () => {
    requestId++; catalog = null; pending = null; requestedActivities = []; options.replaceChildren();
    document.querySelector('#activities-introduction').textContent = '';
    document.querySelector('#activities-scope').hidden = true;
    reset();
  });
  function reset() {
    pending = null; requestedActivities = [];
    options.querySelectorAll('input').forEach((input) => { input.checked = false; });
    options.querySelectorAll('.activity-card').forEach((card) => { card.classList.remove('from-request'); card.querySelector('.activity-requested')?.remove(); });
    modeInputs.forEach((input) => { input.checked = false; });
    contacts.replaceChildren(); addContact();
    authorizer.value = ''; authorization.checked = false; error.textContent = '';
    document.querySelector('#activities-updated').hidden = true;
    sync();
  }
  window.CBC_ACTIVITIES = { serialize, draft, restore, validate, sync, reset, isUnavailable };
  reset();
})();
