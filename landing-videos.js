// Videos públicos por actividad: enlace directo MP4/WebM o ruta local /videos/.
// Ejemplo: { src: '/videos/citas-medicas.mp4', poster: '/images/service-medical.jpg' }
window.CBC_ACTIVITY_VIDEOS = {
  'medical-appointments': null,
  'shopping-support': null,
  'personal-errands': null,
  'pharmacy-pickup': null,
  'institutional-procedures': null,
  'digital-support': null,
  'wellbeing-home': null,
  'wellbeing-outside': null,
  'family-album': null,
  ...(window.CBC_ACTIVITY_VIDEOS || {}),
};
