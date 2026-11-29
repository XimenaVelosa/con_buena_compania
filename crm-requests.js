(() => {
  const $ = (selector) => document.querySelector(selector);
  const dialog = $('#crm-request-dialog');
  const form = $('#crm-request-form');
  const details = $('#crm-request-details');
  const activities = $('#crm-request-activities');
  const normalize = (value) => String(value || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let options;
  let departmentCode;

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function optionInput(type, name, value, text) {
    const label = node('label');
    const input = node('input');
    input.type = type;
    input.name = name;
    input.value = value;
    label.append(input, node('span', text));
    return label;
  }

  function fillList(selector, values) {
    const list = $(selector);
    list.replaceChildren(...values.sort((a, b) => a.localeCompare(b, 'es')).map((value) => {
      const item = node('option');
      item.value = value;
      return item;
    }));
  }

  function syncLocations() {
    if (!options) return undefined;
    const department = form.elements.namedItem('department');
    const municipality = form.elements.namedItem('municipality');
    const selected = Object.entries(options.departments).find(([, entry]) => normalize(entry.name) === normalize(department.value));
    if (departmentCode !== selected?.[0]) {
      departmentCode = selected?.[0];
      fillList('#crm-request-municipalities', selected ? Object.values(selected[1].municipalities) : []);
    }
    municipality.disabled = !selected;
    const municipalityCode = selected && Object.entries(selected[1].municipalities).find(([, value]) => normalize(value) === normalize(municipality.value))?.[0];
    department.setCustomValidity(department.value && !selected ? 'Selecciona un departamento de la lista.' : '');
    municipality.setCustomValidity(municipality.value && !municipalityCode ? 'Selecciona una ciudad o municipio de la lista.' : '');
    return municipalityCode;
  }

  function schedule(activityId) {
    const wrapper = node('section', '', 'crm-request-schedule');
    wrapper.dataset.activityId = activityId;
    const hours = node('fieldset', '', 'crm-request-hours');
    hours.append(node('legend', '¿Cuántas horas al día?'));
    const hourOptions = node('div', '', 'crm-request-hour-options');
    for (const value of [2, 4, 8]) hourOptions.append(optionInput('radio', `hours-${activityId}`, String(value), `${value} horas`));
    hours.append(hourOptions);
    const days = node('fieldset', '', 'crm-request-days');
    days.append(node('legend', 'Días para esta actividad'));
    const dayOptions = node('div', '', 'crm-request-day-options');
    for (const day of options.days) dayOptions.append(optionInput('checkbox', `days-${activityId}`, day, day));
    days.append(dayOptions);
    wrapper.append(hours, days);
    return wrapper;
  }

  function renderSchedule(input) {
    const item = input.closest('[data-activity-id]');
    item.querySelector('.crm-request-schedule')?.remove();
    if (input.checked) item.append(schedule(input.value));
  }

  async function loadOptions() {
    if (options) return;
    $('#crm-request-loading').hidden = false;
    try {
      options = await window.CBC_CRM.api('/service-requests/options');
      const groups = options.groups.map((group) => {
        const fieldset = node('fieldset', '', 'crm-request-group');
        fieldset.append(node('legend', group.title));
        for (const activity of group.activities) {
          const item = node('div');
          item.dataset.activityId = activity.id;
          const label = optionInput('checkbox', 'activities', activity.id, activity.title);
          label.className = 'crm-request-activity';
          item.append(label, node('p', activity.description));
          fieldset.append(item);
        }
        return fieldset;
      });
      $('#crm-request-groups').replaceChildren(...groups);
      $('#crm-request-scope').textContent = options.scope;
      $('#crm-request-notice').textContent = options.notice.text;
      fillList('#crm-request-departments', Object.values(options.departments).map((entry) => entry.name));
      syncLocations();
      form.hidden = false;
      $('#crm-request-loading').hidden = true;
    } catch (error) {
      $('#crm-request-loading').textContent = error.message;
    }
  }

  function reset() {
    form.reset();
    departmentCode = undefined;
    $('#crm-request-groups').querySelectorAll('.crm-request-schedule').forEach((item) => item.remove());
    $('#crm-request-details-error').textContent = '';
    $('#crm-request-submit-error').textContent = '';
    details.hidden = false;
    activities.hidden = true;
    syncLocations();
  }

  function validateContact() {
    const phonePattern = /^\+?\d{7,15}$/;
    for (const name of ['phone', 'alternatePhone']) {
      const input = form.elements.namedItem(name);
      const value = input.value.trim().replace(/[\s().-]/g, '');
      input.setCustomValidity((name === 'alternatePhone' && !value) || phonePattern.test(value) ? '' : 'Escribe un número de celular válido.');
    }
    const municipalityCode = syncLocations();
    if (!details.reportValidity() || !municipalityCode) {
      $('#crm-request-details-error').textContent = 'Revisa los datos obligatorios y selecciona la ubicación desde las listas.';
      return undefined;
    }
    return municipalityCode;
  }

  function availability() {
    return [...$('#crm-request-groups').querySelectorAll('input[name="activities"]:checked')].map((input) => ({
      activityId: input.value,
      hoursPerDay: Number(form.querySelector(`input[name="hours-${input.value}"]:checked`)?.value),
      days: [...form.querySelectorAll(`input[name="days-${input.value}"]:checked`)].map((day) => day.value),
    }));
  }

  $('#new-request').addEventListener('click', async () => {
    reset();
    dialog.showModal();
    await loadOptions();
    $('#crm-request-title').focus();
  });
  $('#close-crm-request').addEventListener('click', () => dialog.close());
  document.addEventListener('cbc:logout', () => { if (dialog.open) dialog.close(); });
  $('#crm-request-next').addEventListener('click', () => {
    $('#crm-request-details-error').textContent = '';
    if (!validateContact()) return;
    details.hidden = true;
    activities.hidden = false;
    dialog.scrollTop = 0;
    activities.querySelector('legend').focus();
  });
  $('#crm-request-back').addEventListener('click', () => {
    activities.hidden = true;
    details.hidden = false;
    dialog.scrollTop = 0;
  });
  $('#crm-request-groups').addEventListener('change', (event) => {
    if (event.target.name === 'activities') renderSchedule(event.target);
  });
  for (const name of ['department', 'municipality']) form.elements.namedItem(name).addEventListener('input', syncLocations);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = $('#crm-request-submit-error');
    error.textContent = '';
    const municipalityCode = syncLocations();
    const selected = availability();
    if (!selected.length) return void (error.textContent = 'Selecciona al menos una actividad.');
    if (selected.some((item) => ![2, 4, 8].includes(item.hoursPerDay))) return void (error.textContent = 'Selecciona 2, 4 u 8 horas para cada actividad.');
    if (selected.some((item) => !item.days.length)) return void (error.textContent = 'Selecciona al menos un día para cada actividad.');
    if (!municipalityCode) return void (error.textContent = 'Revisa el departamento y la ciudad o municipio.');
    const data = new FormData(form);
    const cleanPhone = (name) => String(data.get(name) || '').trim().replace(/[\s().-]/g, '');
    const save = $('#crm-request-save');
    save.disabled = true;
    save.textContent = 'Guardando…';
    try {
      await window.CBC_CRM.api('/service-requests', { method: 'POST', body: JSON.stringify({
        id: crypto.randomUUID(), fullName: String(data.get('fullName')).trim(), email: String(data.get('email')).trim(),
        phone: cleanPhone('phone'), ...(cleanPhone('alternatePhone') ? { alternatePhone: cleanPhone('alternatePhone') } : {}),
        departmentCode, municipalityCode, activities: selected.map((item) => item.activityId), activityAvailability: selected,
        hoursPerDay: Math.max(...selected.map((item) => item.hoursPerDay)), days: [...new Set(selected.flatMap((item) => item.days))],
        authorized: data.has('authorized'), noticeVersion: options.notice.version,
      }) });
      dialog.close();
      document.dispatchEvent(new CustomEvent('cbc:request-saved'));
    } catch (caught) {
      error.textContent = caught.message;
    } finally {
      save.disabled = false;
      save.textContent = 'Guardar solicitud';
    }
  });
})();
