(() => {
  const $ = (selector) => document.querySelector(selector);
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const clean = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const parse = (value, fallback = {}) => { try { return JSON.parse(value) || fallback; } catch { return fallback; } };
  const display = (value) => { if (value == null) return ''; if (typeof value !== 'string') return String(value); const parsed = parse(value, null); return Array.isArray(parsed) ? parsed.join(', ') : value; };
  let authenticated = false;
  let clients = [];
  let activeId = '';
  let dirty = false;
  let requestId = 0;
  async function api(path, options = {}) {
    const response = await fetch(`${window.CBC_API_URL}${path}`, { ...options, credentials: 'include', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-CRM-Request': '1' } });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(Array.isArray(result.message) ? result.message.join(' ') : result.message || 'No fue posible completar la operación.');
    return result;
  }
  function list() {
    const term = clean($('#pba-search').value);
    const found = clients.filter((client) => clean(`${client.fullName} ${client.phone || ''}`).includes(term));
    $('#pba-list-status').textContent = `${found.length} de ${clients.length} clientes`;
    $('#pba-client-list').innerHTML = found.length ? found.map((client) => `<article class="record-card"><div class="record-person"><span class="person-avatar teal-bg" aria-hidden="true">▧</span><div><h3>${esc(client.fullName)}</h3><p>${esc(client.phone || 'Teléfono sin registrar')}</p></div></div><div class="record-actions"><button type="button" class="crm-button secondary" data-pba-open="${esc(client.id)}">Abrir PBA</button></div></article>`).join('') : '<p class="empty-state">No hay clientes para mostrar.</p>';
  }
  async function load() {
    if (!authenticated) return;
    const version = ++requestId;
    $('#pba-list-status').textContent = 'Cargando clientes…';
    try { const result = await api('/clients'); if (version !== requestId || !authenticated) return; clients = Array.isArray(result) ? result : []; list(); }
    catch (error) { if (version === requestId && authenticated) $('#pba-list-status').textContent = error.message; }
  }
  function seed(client) {
    const auth = parse(client.dataAuthorization);
    const activity = parse(client.activityPreferences);
    const items = Array.isArray(activity.selectedActivities) ? activity.selectedActivities : [];
    const ranges = Array.isArray(activity.timeRanges) ? activity.timeRanges : [];
    const byActivity = (item) => ranges.find((range) => range.activityId === item.id);
    return {
      userName: client.fullName || '', userId: auth.idNumber || '', age: client.approximateAge == null ? '' : String(client.approximateAge), address: client.address || '',
      planDate: client.visitDate || '', responsible: client.visitAgentName || '',
      activities: items.map((item) => item.title).filter(Boolean).join('\n'),
      frequency: items.map((item) => { const range = byActivity(item); return range ? `${item.title}: ${(range.days || []).join(', ')} · ${range.hoursPerDay} horas${range.startTime && range.endTime ? ` · ${range.startTime}–${range.endTime}` : ''}` : ''; }).filter(Boolean).join('\n'),
      mobility: [display(client.mobilityNeeds), client.mobilityNotes].filter(Boolean).join('\n'),
      visionHearing: [display(client.visionHearingNeeds), client.visionHearingNotes].filter(Boolean).join('\n'),
      hobbies: display(client.preferences), access: display(client.homeAccessConditions),
      meetingPoints: client.address || '', userSignatureName: client.fullName || '', userSignatureId: auth.idNumber || '',
      companySignatureName: 'MARÍA XIMENA VELOSA AMATURE', companySignatureId: '1071172265', companySignatureRole: 'Representante legal · CON BUENA COMPAÑÍA SAS BIC',
      approvalText: 'Declaro que revisé este plan, que refleja mis necesidades y preferencias, que puedo modificarlo cuando quiera y que no me obliga a realizar ninguna actividad.'
    };
  }
  function editor(client) {
    const saved = client.pba?.fields;
    const values = saved && typeof saved === 'object' ? saved : seed(client);
    const v = (key) => esc(values[key] ?? '');
    const input = (key, label, type = 'text', wide = false) => `<label class="${wide ? 'pba-wide' : ''}">${esc(label)}<input name="${key}" type="${type}" value="${v(key)}" /></label>`;
    const area = (key, label, wide = true) => `<label class="${wide ? 'pba-wide' : ''}">${esc(label)}<textarea name="${key}" rows="3">${v(key)}</textarea></label>`;
    const group = (title, content, description = '') => `<section class="pba-section"><h3>${esc(title)}</h3>${description ? `<p>${esc(description)}</p>` : ''}<div class="pba-grid">${content}</div></section>`;
    const risks = Array.from({ length: 4 }, (_, i) => `<div class="pba-row"><strong>Riesgo ${i + 1}</strong>${area(`risk${i}Description`, 'Riesgo identificado', false)}${area(`risk${i}Measure`, 'Medida acordada', false)}${input(`risk${i}Responsible`, 'Responsable')}</div>`).join('');
    const updates = Array.from({ length: 4 }, (_, i) => `<div class="pba-row"><strong>Actualización ${i + 1}</strong>${input(`update${i}Date`, 'Fecha', 'date')}${area(`update${i}Change`, 'Cambio o novedad', false)}${area(`update${i}Approval`, 'Aprobación del usuario (firma o aceptación)', false)}</div>`).join('');
    return `<div class="pba-editor-heading"><div><button type="button" class="crm-text-button" data-pba-back>← Volver a clientes</button><p class="eyebrow purple">ANEXO 2</p><h2>Plan de bienestar y acompañamiento</h2><p>${esc(client.fullName)} · ${saved ? 'Plan guardado' : 'Nuevo plan con datos de la visita'}</p></div><div class="pba-actions"><button type="button" class="crm-button secondary" data-pba-print>Imprimir / guardar PDF</button><button type="submit" form="pba-form" class="crm-button primary">Guardar PBA</button></div></div><form id="pba-form"><p class="pba-notice">Documento no clínico. No registra diagnósticos ni conceptos médicos. Se incluye únicamente la información que el usuario decida compartir voluntariamente para una mejor experiencia de servicio.</p><p class="pba-source">Los datos provenientes de la visita son editables y no modifican el informe original. Revisa y completa el plan antes de compartirlo.</p>
      ${group('Fecha y responsable', input('planDate', 'Fecha', 'date') + input('responsible', 'Responsable de la empresa: nombre y cargo'))}
      ${group('A. Datos del usuario', input('userName', 'Nombre completo') + input('userId', 'Cédula') + input('age', 'Edad') + input('address', 'Domicilio') + input('livesWith', 'Persona con la que vive o vive solo/a', 'text', true))}
      ${group('B. Qué quiere hacer', area('wishes', 'Actividades cotidianas, sociales y de bienestar que desea continuar, en palabras del usuario'))}
      ${group('C. Acompañamiento requerido', area('activities', 'Actividades de acompañamiento') + area('frequency', 'Frecuencia deseada y bloques de horas'))}
      ${group('D. Limitaciones que el usuario desea informar', area('mobility', 'Movilidad') + area('visionHearing', 'Visión / audición') + area('devices', 'Uso de dispositivos') + area('otherLimitations', 'Otras limitaciones'), 'Información de suministro voluntario.')}
      ${group('E. Preferencias', area('rhythm', 'Ritmo y horarios preferidos') + area('communication', 'Trato y comunicación') + area('hobbies', 'Gustos y pasatiempos') + area('confidentiality', 'Personas con quienes no desea compartir información'))}
      ${group('F. Domicilio y puntos de encuentro', area('access', 'Acceso y portería') + area('pets', 'Mascotas') + area('meetingPoints', 'Puntos de encuentro habituales'))}
      <section class="pba-section"><h3>G. Riesgos identificados y medidas acordadas</h3><div class="pba-repeat">${risks}</div></section>
      <section class="pba-section"><h3>G.1 Actualizaciones del PBA</h3><p>Registra los cambios relevantes y la aceptación del usuario cuando corresponda.</p><div class="pba-repeat">${updates}</div></section>
      ${group('Match de acompañamiento', area('matchCompanion', 'Acompañante propuesto o asignado') + area('matchReasons', 'Afinidades y razones del match') + area('matchConditions', 'Condiciones u observaciones para el acompañamiento') + input('matchDate', 'Fecha del match', 'date') + input('matchResponsible', 'Responsable del match'))}
      ${group('H. Aprobación', area('approvalText', 'Declaración de aprobación') + input('approvalCity', 'Ciudad') + input('approvalDate', 'Fecha de aprobación', 'date') + input('companySignatureName', 'Nombre de representante de la empresa') + input('companySignatureId', 'Cédula representante') + input('companySignatureRole', 'Cargo de representante', 'text', true) + input('userSignatureName', 'Nombre del usuario') + input('userSignatureId', 'Cédula del usuario') + area('approvalRecord', 'Registro de firma o aceptación del usuario'))}
      <div class="pba-signatures"><div>______________________________<br>Representante de la empresa</div><div>______________________________<br>Usuario</div></div><p class="pba-save-message" role="status" aria-live="polite"></p><div class="pba-bottom-actions"><button type="submit" class="crm-button primary">Guardar PBA</button></div></form>`;
  }
  async function open(id) {
    const version = ++requestId;
    $('#pba-list-status').textContent = 'Cargando plan…';
    try {
      const client = await api(`/clients/${encodeURIComponent(id)}`);
      if (!authenticated || version !== requestId) return;
      activeId = id; dirty = false;
      $('#pba-list-view').hidden = true; $('#pba-editor').hidden = false;
      $('#pba-editor').innerHTML = editor(client);
      $('#pba-editor').scrollIntoView({ block: 'start' });
    } catch (error) { if (version === requestId && authenticated) $('#pba-list-status').textContent = error.message; }
  }
  document.addEventListener('cbc:authenticated', (event) => { authenticated = event.detail?.role === 'admin'; if (authenticated && location.hash === '#pba') load(); });
  document.addEventListener('cbc:logout', () => { authenticated = false; requestId++; clients = []; activeId = ''; dirty = false; $('#pba-editor').replaceChildren(); $('#pba-editor').hidden = true; $('#pba-list-view').hidden = false; $('#pba-client-list').replaceChildren(); $('#pba-search').value = ''; $('#pba-list-status').textContent = ''; });
  window.addEventListener('hashchange', () => { if (authenticated && location.hash === '#pba' && !activeId) load(); });
  window.addEventListener('beforeunload', (event) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
  $('#pba-search').addEventListener('input', list);
  $('#pba-refresh').addEventListener('click', load);
  $('#pba-client-list').addEventListener('click', (event) => { const button = event.target.closest('[data-pba-open]'); if (button) open(button.dataset.pbaOpen); });
  $('#pba-editor').addEventListener('input', (event) => { if (event.target.form?.id === 'pba-form') { dirty = true; const status = $('.pba-save-message'); if (status) status.textContent = 'Hay cambios sin guardar.'; } });
  $('#pba-editor').addEventListener('click', (event) => {
    if (event.target.closest('[data-pba-back]')) { if (dirty && !confirm('Hay cambios sin guardar. ¿Deseas volver sin guardarlos?')) return; activeId = ''; dirty = false; $('#pba-editor').replaceChildren(); $('#pba-editor').hidden = true; $('#pba-list-view').hidden = false; load(); }
    if (event.target.closest('[data-pba-print]')) {
      if (dirty && !confirm('Hay cambios sin guardar. El PDF incluirá los cambios actuales, pero debes guardar el PBA para conservarlos. ¿Continuar?')) return;
      const form = $('#pba-form');
      form.querySelectorAll('input,textarea').forEach((field) => { const copy = document.createElement('div'); copy.className = 'pba-print-value'; copy.textContent = field.value || '____________________________'; field.after(copy); });
      document.body.classList.add('printing-pba'); window.print(); document.body.classList.remove('printing-pba'); form.querySelectorAll('.pba-print-value').forEach((item) => item.remove());
    }
  });
  $('#pba-editor').addEventListener('submit', async (event) => {
    if (event.target.id !== 'pba-form') return;
    event.preventDefault();
    const form = event.target; const status = form.querySelector('.pba-save-message'); const fields = Object.fromEntries(new FormData(form).entries());
    const buttons = document.querySelectorAll('[form="pba-form"], #pba-form button[type="submit"]'); buttons.forEach((button) => { button.disabled = true; });
    status.textContent = 'Guardando…';
    try { await api(`/clients/${encodeURIComponent(activeId)}/pba`, { method: 'PUT', body: JSON.stringify({ document: JSON.stringify(fields) }) }); dirty = false; status.textContent = 'PBA guardado correctamente.'; }
    catch (error) { status.textContent = error.message; }
    finally { buttons.forEach((button) => { button.disabled = false; }); }
  });
})();
