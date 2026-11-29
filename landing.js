(() => {
  const legacyViews = ['#home', '#clients', '#visits', '#new-visit'];
  function redirectLegacyView() {
    if (!legacyViews.includes(location.hash)) return false;
    location.replace(`/crm${location.hash}`);
    return true;
  }
  if (redirectLegacyView()) return;
  window.addEventListener('hashchange', redirectLegacyView);

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const menuButton = document.querySelector('#menu-toggle');
  const navigation = document.querySelector('#public-navigation');
  const contactsMenu = document.querySelector('.header-contacts');

  function closeMenu(restoreFocus = false) {
    navigation.dataset.open = 'false';
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.setAttribute('aria-label', 'Abrir menú de navegación');
    contactsMenu.open = false;
    if (restoreFocus) menuButton.focus();
  }
  menuButton.addEventListener('click', () => {
    const open = menuButton.getAttribute('aria-expanded') !== 'true';
    navigation.dataset.open = String(open);
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Cerrar menú de navegación' : 'Abrir menú de navegación');
  });
  navigation.addEventListener('click', (event) => { if (event.target.closest('a')) closeMenu(); });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (menuButton.getAttribute('aria-expanded') === 'true') closeMenu(true);
    else if (contactsMenu.open) { contactsMenu.open = false; contactsMenu.querySelector('summary').focus(); }
  });
  document.addEventListener('click', (event) => { if (contactsMenu.open && !contactsMenu.contains(event.target)) contactsMenu.open = false; });
  const desktopLayout = matchMedia('(min-width:1040px)');
  if (desktopLayout.addEventListener) desktopLayout.addEventListener('change', () => closeMenu());
  else desktopLayout.addListener(() => closeMenu());

  const slider = document.querySelector('#public-activities');
  const cards = [...slider.querySelectorAll('.service-card')];
  const previousButton = document.querySelector('#activities-previous');
  const nextButton = document.querySelector('#activities-next');
  const pad = (value) => String(value).padStart(2, '0');
  let sliderFrame = 0;
  function sliderPosition() {
    const step = cards[0].getBoundingClientRect().width + parseFloat(getComputedStyle(slider).columnGap || '16');
    return Math.max(0, Math.min(cards.length - 1, Math.round(slider.scrollLeft / step)));
  }
  function updateSlider() {
    previousButton.disabled = slider.scrollLeft <= 2;
    nextButton.disabled = slider.scrollWidth - slider.clientWidth - slider.scrollLeft <= 2;
    const viewport = slider.getBoundingClientRect();
    const visible = cards.map((card, index) => ({ index, rect: card.getBoundingClientRect() })).filter(({ rect }) => Math.min(viewport.right, rect.right) - Math.max(viewport.left, rect.left) > rect.width * .5);
    const first = visible[0]?.index ?? sliderPosition();
    const last = visible.at(-1)?.index ?? first;
    document.querySelector('#activities-position').textContent = `${pad(first + 1)}${last > first ? `–${pad(last + 1)}` : ''} / ${pad(cards.length)}`;
  }
  function slide(direction) {
    const step = cards[0].getBoundingClientRect().width + parseFloat(getComputedStyle(slider).columnGap || '16');
    slider.scrollBy({ left: step * direction, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }
  previousButton.addEventListener('click', () => slide(-1));
  nextButton.addEventListener('click', () => slide(1));
  slider.addEventListener('keydown', (event) => {
    if (event.target !== slider) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); slide(event.key === 'ArrowRight' ? 1 : -1); }
    if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); slider.scrollTo({ left: event.key === 'Home' ? 0 : slider.scrollWidth, behavior: reducedMotion.matches ? 'auto' : 'smooth' }); }
  });
  slider.addEventListener('scroll', () => { cancelAnimationFrame(sliderFrame); sliderFrame = requestAnimationFrame(updateSlider); }, { passive: true });
  window.addEventListener('resize', updateSlider);
  updateSlider();

  const howSection = document.querySelector('#como-funciona');
  if (howSection && !reducedMotion.matches && 'IntersectionObserver' in window) {
    howSection.classList.add('steps-animate-ready');
    const stepsObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        howSection.classList.toggle('steps-visible', entry.isIntersecting);
      });
    }, { threshold: 0.35 });
    stepsObserver.observe(howSection);
  }

  const commonExclusion = 'El acompañante no puede conducir vehículos.';
  const transportExclusion = 'Prestar transporte o conducir vehículos para trasladar a la persona o sus artículos. Si se necesita transporte de un tercero, el cliente asume el costo del traslado.';
  const activitiesWithOutings = new Set([
    'medical-appointments', 'shopping-support', 'personal-errands', 'pharmacy-pickup',
    'institutional-procedures', 'wellbeing-outside',
  ]);
  const services = {
    'medical-appointments': {
      description: 'Recoger al USUARIO en su domicilio, coordinar un medio de transporte, acompañarlo durante el desplazamiento y su permanencia en la institución, apoyarlo con orientación sobre agendamiento, ubicación, turnos, documentos que debe llevar, trámites básicos y acompañar su regreso a casa. No incluye procedimientos médicos ni interpretación de diagnósticos.',
      exclusions: ['Realizar valoraciones médicas, terapias o procedimientos de enfermería.', 'Interpretar diagnósticos o resultados, formular tratamientos o administrar medicamentos.'],
    },
    'shopping-support': {
      description: 'Acompañamiento a supermercado o tienda, apoyo para ubicar artículos, transportar productos y regresar al domicilio. El USUARIO decide qué compra y realiza los pagos.',
      exclusions: ['Decidir las compras o manejar dinero, tarjetas o claves sin autorización del USUARIO.', 'Cargar objetos que superen las condiciones seguras acordadas para el acompañamiento.'],
    },
    'personal-errands': {
      description: 'Acompañamiento durante desplazamientos, turnos, orientación y organización de documentos, respetando la privacidad, la autonomía y las decisiones financieras o jurídicas del USUARIO.',
      exclusions: ['Solicitar o utilizar claves, tarjetas o contraseñas.', 'Firmar documentos, representar a la persona o realizar operaciones financieras en su nombre.', 'Retener documentos o dinero de la persona.'],
    },
    'pharmacy-pickup': {
      description: 'Acompañar al USUARIO o, con su autorización escrita y la documentación correspondiente, realizar sin su presencia la solicitud, recogida y entrega de medicamentos previamente autorizados.',
      exclusions: ['Gestionar una recogida sin la autorización o documentación requerida.', 'Administrar medicamentos, modificar dosis o decidir sustituciones.', 'Brindar orientación clínica o asumir cuidados de enfermería.'],
    },
    'institutional-procedures': {
      description: 'Acompañamiento para desplazamientos, ubicación de oficinas, gestión de turnos, organización documental y comprensión de los procedimientos administrativos. Los actos que requieren la voluntad y el consentimiento del USUARIO los realiza personalmente el USUARIO.',
      exclusions: ['Ejercer representación legal, financiera o sanitaria.', 'Suplantar a la persona, firmar por ella o tomar decisiones sin su consentimiento.', 'Realizar transacciones bancarias o acceder a claves y datos financieros.'],
    },
    'digital-support': {
      description: 'Apoyo en el uso, configuración y ajustes básicos de celulares, televisores, computadores, tabletas y otros dispositivos, incluyendo conectividad, accesibilidad, aplicaciones y funciones generales.',
      exclusions: ['Hacer transacciones bancarias, manejar contraseñas o claves, ni acceder a información financiera o sensible.', 'Realizar reparaciones electrónicas o instalaciones eléctricas.', 'Eliminar archivos o modificar información sin autorización de la persona.'],
    },
    'wellbeing-home': {
      description: 'Acompañamiento en el domicilio mediante juegos de mesa, lectura, conversación, actividades creativas, ejercicios recreativos de memoria, pasatiempos y actividades sociales. Son actividades recreativas y de bienestar, no terapias clínicas.',
      exclusions: ['Realizar terapias clínicas o cuidados de enfermería.', 'Hacer higiene personal, suministrar medicamentos o prestar vigilancia permanente.', 'Realizar tareas del hogar o asumir actividades de servicio doméstico.'],
    },
    'wellbeing-outside': {
      description: 'Acompañamiento fuera del hogar mediante juegos de mesa, lectura, conversación, actividades creativas, ejercicios recreativos de memoria, pasatiempos y actividades sociales. Son actividades recreativas y de bienestar, no terapias clínicas.',
      exclusions: ['Realizar terapias clínicas o cuidados de enfermería.', 'Hacer higiene personal, suministrar medicamentos o prestar vigilancia permanente.'],
    },
    'family-album': {
      description: 'Actividad de acompañamiento en la que el usuario reconstruye y documenta su historia de vida a partir de fotografías, álbumes familiares, cartas, anécdotas, recuerdos y objetos significativos. A través de conversaciones y espacios de creatividad, se construye un álbum personalizado que reúne las diferentes etapas de su vida, sus experiencias, logros, viajes, vínculos afectivos, tradiciones y momentos memorables.',
      exclusions: ['Retirar fotos o documentos originales, o publicar o compartir el material familiar sin tu autorización.'],
    },
  };

  const dialog = document.querySelector('#service-dialog');
  const activityVideo = document.querySelector('#service-video');
  const videoPlaceholder = document.querySelector('#service-video-placeholder');
  const videoError = document.querySelector('#service-video-error');
  let videoActivity = null;
  let opener = null;
  function videoUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    try {
      const url = new URL(value, location.href);
      if (url.username || url.password || !['http:', 'https:'].includes(url.protocol)) return '';
      if (url.protocol === 'http:' && url.origin !== location.origin) return '';
      return url.href;
    } catch { return ''; }
  }
  function stopVideo() {
    activityVideo.pause();
    activityVideo.removeAttribute('src');
    activityVideo.removeAttribute('poster');
    activityVideo.load();
    activityVideo.hidden = true;
    videoPlaceholder.hidden = false;
    videoError.hidden = true;
  }
  function prepareVideo(id) {
    stopVideo();
    videoActivity = id;
    const config = window.CBC_ACTIVITY_VIDEOS?.[id];
    const src = videoUrl(typeof config === 'string' ? config : config?.src);
    if (!src) { videoError.hidden = !config; return; }
    const poster = videoUrl(config?.poster);
    if (poster) activityVideo.poster = poster;
    activityVideo.src = src;
    activityVideo.hidden = false;
    videoPlaceholder.hidden = true;
  }
  activityVideo.addEventListener('error', () => {
    if (!activityVideo.getAttribute('src')) return;
    activityVideo.hidden = true;
    videoPlaceholder.hidden = false;
    videoError.hidden = false;
  });
  document.querySelector('#service-video-retry').addEventListener('click', () => { if (videoActivity) prepareVideo(videoActivity); });
  function openService(link) {
    const service = services[link.dataset.service];
    if (!service) return;
    const card = link.closest('.service-card');
    const title = card.querySelector('h3').textContent;
    const photo = card.querySelector('img');
    opener = link;
    document.querySelector('#service-dialog-title').textContent = title;
    document.querySelector('#service-dialog-number').textContent = card.querySelector('.service-number').textContent;
    const modalPhoto = document.querySelector('#service-dialog-image');
    modalPhoto.src = photo.currentSrc || photo.src;
    modalPhoto.alt = photo.alt;
    document.querySelector('#service-dialog-description').textContent = service.description;
    prepareVideo(link.dataset.service);
    const exclusions = document.querySelector('#service-dialog-exclusions');
    const items = [...service.exclusions];
    if (activitiesWithOutings.has(link.dataset.service) && link.dataset.service !== 'medical-appointments') items.push(transportExclusion);
    if (link.dataset.service !== 'family-album') items.push(commonExclusion);
    exclusions.replaceChildren(...items.map((text) => { const item = document.createElement('li'); item.textContent = text; return item; }));
    document.body.classList.add('dialog-open');
    dialog.showModal();
  }
  slider.addEventListener('click', (event) => { const link = event.target.closest('[data-service]'); if (link) { event.preventDefault(); openService(link); } });
  document.querySelector('#service-dialog-close').addEventListener('click', () => dialog.close());
  document.querySelector('#service-consult').addEventListener('click', () => {
    const activityLink = opener;
    dialog.addEventListener('close', () => {
      document.dispatchEvent(new CustomEvent('cbc:request-activity', { detail: activityLink }));
    }, { once: true });
    dialog.close();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => { stopVideo(); videoActivity = null; document.body.classList.remove('dialog-open'); if (opener?.isConnected) opener.focus(); });

  document.querySelector('#copyright-year').textContent = String(new Date().getFullYear());

  document.querySelectorAll('.service-card img, #service-dialog-image').forEach((image) => image.addEventListener('error', () => {
    if (!image.src.endsWith('/images/companionship-hero.jpg')) { image.src = '/images/companionship-hero.jpg'; image.alt = 'Imagen ilustrativa de acompañamiento cotidiano'; }
  }));
})();
