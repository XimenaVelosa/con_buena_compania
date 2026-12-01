(() => {
  const form = document.querySelector('#client-form');
  const panel = document.querySelector('[data-panel="1"]');
  const personal = document.querySelector('#privacy-personal');
  const truth = document.querySelector('#privacy-truth');
  const sensitiveYes = document.querySelector('#privacy-sensitive-yes');
  const sensitiveNo = document.querySelector('#privacy-sensitive-no');
  const signer = document.querySelector('#privacy-signer');
  const idNumber = document.querySelector('#privacy-id-number');
  const email = document.querySelector('#privacy-email');
  const phone = document.querySelector('#privacy-phone');
  const city = document.querySelector('#privacy-city');
  const authorizationDate = document.querySelector('#privacy-date');
  const role = document.querySelector('#privacy-role');
  const basis = document.querySelector('#privacy-basis');
  const error = document.querySelector('#privacy-error');
  const status = document.querySelector('#privacy-status');
  const sensitiveFields = ['mobilityNeeds', 'mobilityNotes', 'visionHearingNeeds', 'visionHearingNotes', 'medicationSupport', 'personalCareSupport'];
  let notice = null;
  let pendingDraft = null;
  let requestId = 0;

  function sensitiveDecision() {
    if (sensitiveYes.checked) return true;
    if (sensitiveNo.checked) return false;
    return null;
  }

  function reuseUserDetails() {
    if (role.value !== 'titular') return;
    const personName = form.elements.namedItem('fullName');
    const personPhone = form.elements.namedItem('phone');
    if (personName) personName.value = signer.value.trim();
    if (personPhone) personPhone.value = phone.value.trim();
  }

  function allowed() {
    return Boolean(notice && personal.checked && truth.checked && sensitiveDecision() !== null && signer.value.trim().length >= 2 && idNumber.value.trim().length >= 4 && email.validity.valid && email.value.trim() && phone.value.trim().length >= 7 && city.value.trim().length >= 2 && authorizationDate.value && ['titular', 'representante'].includes(role.value) && (role.value !== 'representante' || basis.value.trim().length >= 10));
  }

  function serialize() {
    return { personalData: personal.checked, truthfulness: truth.checked, sensitiveData: sensitiveDecision() === true, signerName: signer.value.trim(), idNumber: idNumber.value.trim(), email: email.value.trim(), phone: phone.value.trim(), city: city.value.trim(), authorizationDate: authorizationDate.value, signerRole: role.value, ...(role.value === 'representante' ? { representativeBasis: basis.value.trim() } : {}), version: notice?.version || '', noticeHash: notice?.hash || '' };
  }

  function sync() {
    document.querySelector('#privacy-basis-group').hidden = role.value !== 'representante';
    reuseUserDetails();
    personal.disabled = truth.disabled = sensitiveYes.disabled = sensitiveNo.disabled = !notice;
    signer.disabled = idNumber.disabled = email.disabled = phone.disabled = city.disabled = authorizationDate.disabled = role.disabled = basis.disabled = !notice;
    const basic = allowed();
    const sensitiveAuthorized = sensitiveDecision() === true;
    for (const element of form.querySelectorAll('input, textarea, select, .location-button, [data-activity-action]')) {
      if (panel.contains(element)) continue;
      // The visit place can always be corrected manually. Only the geolocation
      // button remains blocked until the authorization is complete.
      if (['visitDate', 'visitTime', 'visitLocation', 'visitAgentName'].includes(element.name)) continue;
      // The emergency component also controls whether its optional fields are enabled.
      const otherContactInactive = element.matches('[data-emergency-field]') && !document.querySelector('#emergency-add-other').checked;
      element.disabled = !basic || (!sensitiveAuthorized && sensitiveFields.includes(element.name)) || otherContactInactive || Boolean(window.CBC_ACTIVITIES?.isUnavailable(element));
    }
    form.querySelectorAll('[data-sensitive-help]').forEach((item) => { item.hidden = sensitiveAuthorized && basic; });
    document.querySelector('#visit-privacy-help').hidden = basic;
    error.textContent = '';
  }

  function validate() {
    if (allowed()) return true;
    if (!notice) error.textContent = 'Espera a que cargue el aviso o pulsa Actualizar aviso para volver a intentarlo.';
    else if (signer.value.trim().length < 2) { error.textContent = 'Escribe el nombre completo del usuario o titular.'; signer.focus(); }
    else if (idNumber.value.trim().length < 4) { error.textContent = 'Escribe el número de cédula del usuario o titular.'; idNumber.focus(); }
    else if (!email.value.trim() || !email.validity.valid) { error.textContent = 'Escribe un correo electrónico válido.'; email.focus(); }
    else if (phone.value.trim().length < 7) { error.textContent = 'Escribe el teléfono del usuario o titular.'; phone.focus(); }
    else if (city.value.trim().length < 2) { error.textContent = 'Escribe la ciudad donde se manifiesta la autorización.'; city.focus(); }
    else if (!authorizationDate.value) { error.textContent = 'Selecciona la fecha de autorización.'; authorizationDate.focus(); }
    else if (!['titular', 'representante'].includes(role.value)) { error.textContent = 'Indica si autoriza el titular o una persona legitimada para representarlo.'; role.focus(); }
    else if (role.value === 'representante' && basis.value.trim().length < 10) { error.textContent = 'Describe el soporte o fundamento de la representación. El parentesco por sí solo no la acredita.'; basis.focus(); }
    else if (sensitiveDecision() === null) { error.textContent = 'Indica expresamente si la persona autoriza o no el tratamiento de datos sensibles.'; sensitiveYes.focus(); }
    else { error.textContent = 'La persona debe manifestar la autorización de datos personales y la declaración de veracidad para continuar.'; personal.focus(); }
    return false;
  }

  function render() {
    const body = document.querySelector('#privacy-notice-body');
    body.replaceChildren();
    for (const paragraph of notice.paragraphs) {
      const section = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = paragraph.title;
      section.append(heading);
      if (paragraph.title === '2. Finalidades') {
        const list = document.createElement('ol');
        list.className = 'privacy-purpose-list';
        list.type = 'a';
        const purposes = paragraph.text.split(/\s(?=[a-h]\)\s)/).map((item) => item.replace(/^[a-h]\)\s*/, '').trim()).filter(Boolean);
        for (const purpose of purposes) {
          const item = document.createElement('li');
          item.textContent = purpose;
          list.append(item);
        }
        section.append(list);
      } else {
        const text = document.createElement('p');
        text.textContent = paragraph.text;
        section.append(text);
      }
      body.append(section);
    }
    document.querySelector('#privacy-version').textContent = `Versión ${notice.version}`;
    const link = document.querySelector('#privacy-policy-link');
    link.hidden = !notice.policyUrl;
    if (notice.policyUrl && /^https:\/\//.test(notice.policyUrl)) link.href = notice.policyUrl;
    else link.removeAttribute('href');
    status.textContent = 'Lee este aviso a la persona y deja que confirme sus decisiones. No marques las casillas de oficio.';
    sync();
  }

  function restore(data) {
    if (!notice) { pendingDraft = data; return; }
    const current = data?.version === notice.version && data?.noticeHash === notice.hash;
    signer.value = typeof data?.signerName === 'string' ? data.signerName : '';
    idNumber.value = typeof data?.idNumber === 'string' ? data.idNumber : '';
    email.value = typeof data?.email === 'string' ? data.email : '';
    phone.value = typeof data?.phone === 'string' ? data.phone : '';
    city.value = typeof data?.city === 'string' ? data.city : '';
    authorizationDate.value = typeof data?.authorizationDate === 'string' ? data.authorizationDate : new Date().toLocaleDateString('en-CA');
    role.value = ['titular', 'representante'].includes(data?.signerRole) ? data.signerRole : '';
    basis.value = typeof data?.representativeBasis === 'string' ? data.representativeBasis : '';
    personal.checked = true;
    truth.checked = true;
    sensitiveYes.checked = current && data.sensitiveData === true;
    sensitiveNo.checked = current && data.sensitiveData === false;
    sync();
  }

  async function load() {
    const id = ++requestId;
    status.textContent = 'Cargando el aviso de autorización…';
    document.querySelector('#privacy-reload').disabled = true;
    try {
      const result = await window.CBC_CRM.api('/clients/privacy-notice');
      if (id !== requestId || !window.CBC_CRM.user) return;
      if (!Array.isArray(result.paragraphs) || !result.hash || !result.version) throw new Error('No se pudo cargar el aviso de autorización.');
      const previous = pendingDraft || (notice ? serialize() : null);
      notice = result;
      render();
      if (previous) restore(previous);
      pendingDraft = null;
    } catch (exception) {
      if (id !== requestId) return;
      notice = null;
      sync();
      status.textContent = exception.message;
    } finally {
      if (id === requestId) document.querySelector('#privacy-reload').disabled = false;
    }
  }

  function reset() {
    personal.checked = truth.checked = true;
    sensitiveYes.checked = sensitiveNo.checked = false;
    signer.value = idNumber.value = email.value = phone.value = city.value = basis.value = '';
    authorizationDate.value = new Date().toLocaleDateString('en-CA');
    role.value = '';
    pendingDraft = null;
    sync();
  }

  form.addEventListener('input', (event) => { if (panel.contains(event.target)) sync(); });
  form.addEventListener('change', (event) => { if (panel.contains(event.target)) sync(); });
  document.querySelector('#privacy-reload').addEventListener('click', load);
  document.addEventListener('cbc:authenticated', load);
  document.addEventListener('cbc:logout', () => { requestId++; notice = null; reset(); });
  form.querySelectorAll('[data-edit-privacy]').forEach((button) => button.addEventListener('click', () => document.dispatchEvent(new Event('cbc:edit-authorization'))));
  window.CBC_PRIVACY = { allowed, validate, serialize, restore, reset, sync, sensitiveFields, reuseUserDetails };
  authorizationDate.value = new Date().toLocaleDateString('en-CA');
  sync();
})();
