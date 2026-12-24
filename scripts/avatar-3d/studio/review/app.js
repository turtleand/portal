import { createStage, bytes, referenceFrame } from './scene.js';
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const art = JSON.parse($('#assets').textContent);
$('#assets').remove();
const { stages, names } = art;
const sets = Object.keys(names);
const narrow = matchMedia('(max-width:740px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const stage = $('.stage'),
  dialog = $('dialog');
const url = new URLSearchParams(location.search);
let language = url.get('lang') === 'es' ? 'es' : 'en';
let index = Math.max(
  0,
  stages.findIndex((s) => s.version === (url.get('v') || stages.at(-1).version)),
);
let requested = sets.includes(url.get('set')) ? url.get('set') : 'all',
  tab;
let focus = 'body',
  play = !reduced.matches,
  spin = false,
  night = false,
  serial = 0,
  scene;
const choices = new Map();

const locales = {
  en: {
    review: '3D character review',
    picks: 'My picks',
    compare: 'Compare art directions',
    all: 'All three',
    body: 'Full body',
    face: 'Face',
    shell: 'Shell',
    details: ['Iris', 'Core', 'Wrist', 'Uplink', 'Brace', 'Compass'],
    detail: 'Inspect and activate',
    inspectDetail: 'Tap to replay the reaction · Drag to orbit',
    original: 'Original drawing',
    controls: '3D controls',
    camera: 'Camera',
    reset: 'Reset view',
    more: 'Zoom in',
    less: 'Zoom out',
    spin: 'Turntable',
    light: 'Use studio lighting',
    dark: 'Use twilight lighting',
    pause: 'Pause motion',
    play: 'Play motion',
    hint: 'Drag to orbit together · Tap the face or shell',
    soloHint: 'Drag to orbit · Tap the face or shell',
    fixed: 'Drag to orbit · Use the arrow keys for fine adjustments',
    stages: 'Avatar evolution',
    close: 'Close',
    expand: 'Compare with the original drawing',
    back: 'Show all three',
    pick: 'Pick',
    picked: 'Picked',
    copy: 'Copy my picks',
    copied: 'Copied. Paste your picks into the chat.',
    local: 'Choose one direction for each avatar. Picks stay on this page until you close or reload it.',
    selection: 'Picks to copy',
    none: 'Undecided',
    manual: 'Select and copy the list below.',
    A: 'Round contours and warm enamel',
    B: 'Fine scales and growth rings',
    C: 'Cut bevels and polished edges',
    loading: 'Preparing the models…',
    download: 'Download this 3D model',
    inspect: 'Drag or use the arrows to orbit. Press Enter for a reaction.',
    fallback:
      'Live 3D is unavailable here. You can still compare the renders, download the models and pick your favorites.',
  },
  es: {
    review: 'Estudio de personajes 3D',
    picks: 'Mis favoritos',
    compare: 'Comparar estilos',
    all: 'Los tres',
    body: 'Cuerpo',
    face: 'Rostro',
    shell: 'Caparazón',
    details: ['Iris', 'Núcleo', 'Reloj', 'Enlace', 'Pistón', 'Brújula'],
    detail: 'Ver en detalle y activar',
    inspectDetail: 'Toca para repetir la reacción · Arrastra para girar',
    original: 'Dibujo original',
    controls: 'Controles 3D',
    camera: 'Cámara',
    reset: 'Restablecer vista',
    more: 'Acercar',
    less: 'Alejar',
    spin: 'Giro automático',
    light: 'Usar luz de estudio',
    dark: 'Usar luz de atardecer',
    pause: 'Pausar animación',
    play: 'Reproducir animación',
    hint: 'Arrastra para girar los tres · Toca el rostro o el caparazón',
    soloHint: 'Arrastra para girar · Toca el rostro o el caparazón',
    fixed: 'Arrastra para girar · Usa las flechas para ajustar la vista',
    stages: 'Evolución del avatar',
    close: 'Cerrar',
    expand: 'Comparar con el dibujo original',
    back: 'Mostrar los tres',
    pick: 'Elegir',
    picked: 'Elegido',
    copy: 'Copiar mis favoritos',
    copied: 'Listo. Pega tus favoritos en el chat.',
    local:
      'Elige un estilo para cada avatar. Tus favoritos se conservan hasta que cierres o recargues esta página.',
    selection: 'Favoritos para copiar',
    none: 'Sin decidir',
    manual: 'Selecciona y copia la lista de abajo.',
    A: 'Formas redondas y esmalte cálido',
    B: 'Escamas finas y anillos de crecimiento',
    C: 'Biseles tallados y bordes pulidos',
    loading: 'Preparando los modelos…',
    download: 'Descargar este modelo 3D',
    inspect: 'Arrastra o usa las flechas para girar. Pulsa Intro para ver su reacción.',
    fallback:
      'La vista 3D no está disponible aquí. Puedes comparar las imágenes, descargar los modelos y elegir tus favoritos.',
  },
};

const paths = {
  grid: 'M3 5h4v14H3zM10 5h4v14h-4zM17 5h4v14h-4z',
  star: 'm12 3 2.9 5.9 6.5.94-4.7 4.59 1.1 6.47-5.8-3.06-5.8 3.06 1.1-6.47-4.7-4.59 6.5-.94Z',
  expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  back: 'M4 10h6V4M20 14h-6v6M4 20l6-6M14 10l6-6',
  cube: 'M3.5 7.5 12 2.7l8.5 4.8v9L12 21.3l-8.5-4.8zM3.5 7.5 12 12.3l8.5-4.8M12 12.3v9',
  focus: 'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  detail:
    'M10.3 3c.8 6.4 2.1 8 8.3 9-6.2 1-7.5 2.5-8.3 9-1-6.5-2.1-8-8.3-9 6.2-1 7.3-2.6 8.3-9ZM19 2v5m-2.5-2.5h5',
  shell:
    'M12 2.3 20.5 7v10L12 21.7 3.5 17V7zM12 6.6l4.6 2.6v5.6L12 17.4l-4.6-2.6V9.2zM3.5 7l3.9 2.2M16.6 9.2 20.5 7M12 17.4v4.3',
  drag: 'M12 3v18m-3-15 3-3 3 3M9 18l3 3 3-3M3 12h18M6 9l-3 3 3 3m12-6 3 3-3 3',
  minus: 'M5 12h14',
  plus: 'M5 12h14M12 5v14',
  reset: 'M4 4v6h6M4 10a8.2 8.2 0 1 1 1 7',
  spin: 'M5 8.5c-5 2.5-3.5 8.2 7 8.2 11 0 12.3-6.1 6.6-8.6C16 7 12.7 7 10 7.1M13 4l-3 3 3 3',
  moon: 'M20.5 15.5A9 9 0 0 1 8.5 3.3a9.1 9.1 0 1 0 12 12.2Z',
  sun: 'M7.5 12a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0M12 1.5V4m0 16v2.5M1.5 12H4m16 0h2.5M4.6 4.6l1.8 1.8m11.2 11.2 1.8 1.8M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8',
  pause: 'M6.5 4.5h3v15h-3zM14.5 4.5h3v15h-3z',
  play: 'M7 4.2v15.6L20 12Z',
  close: 'M5 5l14 14M19 5 5 19',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  copy: 'M9 9h11v12H9zM5 15H3V3h12v2',
};
const clone = (selector) => $(selector).content.firstElementChild.cloneNode(true);
function setIcon(el, name) {
  const svg = clone('#icon-template');
  svg.querySelector('path').setAttribute('d', paths[name]);
  el.replaceChildren(svg);
}
const t = (key) => locales[language][key];
const title = (stage) => (language === 'es' ? stage.titleEs : stage.title);
const label = (el, value) => {
  el.title = value;
  el.setAttribute('aria-label', value);
};
const pressed = (el, value) => el.setAttribute('aria-pressed', String(value));

// Only the two image formats embedded by the packager can become image sources.
// Reuse each blob for the lifetime of this document, including repeated tours.
const imageUrls = new Map();
function embeddedImage(value, type) {
  const prefix = 'data:' + type + ';base64,';
  if (typeof value !== 'string' || !value.startsWith(prefix)) return null;
  if (imageUrls.has(value)) return imageUrls.get(value);
  const payload = value.slice(prefix.length);
  if (payload.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return null;
  const source = URL.createObjectURL(new Blob([bytes(payload)], { type }));
  imageUrls.set(value, source);
  return source;
}
const drawings = stages.map((item) => embeddedImage(item.original, 'image/svg+xml'));
function showImage(img, source) {
  if (source) img.src = source;
  else img.removeAttribute('src');
}

// Keep the embedded artwork and labels separate from the review's markup.
const cards = sets.map((set) => {
  const card = clone('#card-template');
  card.dataset.set = set;
  card.querySelector('b').textContent = set;
  card.querySelector('h2').textContent = names[set];
  card.querySelector('p').dataset.t = set;
  return card;
});
$('#panels').append(...cards);
for (const el of $$('[data-icon]')) setIcon(el, el.dataset.icon);

for (const [i, item] of stages.entries()) {
  const entry = clone('#stage-template');
  const row = clone('#choice-template');
  for (const button of [entry, row.querySelector('button')]) {
    button.dataset.index = i;
    showImage(button.querySelector('img'), drawings[i]);
  }
  entry.querySelector('small').textContent = item.version;
  for (const set of sets) {
    const vote = document.createElement('button');
    vote.dataset.vote = set;
    vote.dataset.stage = i;
    vote.textContent = set;
    row.append(vote);
  }
  $('#timeline').append(entry);
  $('#choices').append(row);
}

function picks() {
  $('#picks b').textContent = choices.size + '/' + stages.length;
  $('#copy').disabled = !choices.size;
  $('#copy-message').textContent = '';
  $('#selection').hidden = true;
  for (const el of cards) {
    const selected = el.dataset.set === choices.get(index);
    const button = el.querySelector('.pick');
    el.classList.toggle('chosen', selected);
    pressed(button, selected);
    button.querySelector('span').textContent = t(selected ? 'picked' : 'pick');
    button.setAttribute('aria-label', t('pick') + ' ' + names[el.dataset.set]);
  }
  for (const el of $$('#timeline button')) {
    const i = Number(el.dataset.index);
    const marker = el.querySelector('em');
    marker.textContent = choices.get(i) || '';
    marker.hidden = !choices.has(i);
    label(
      el,
      title(stages[i]) + ' · ' + stages[i].version + (choices.has(i) ? ' · ' + names[choices.get(i)] : ''),
    );
  }
  for (const el of $$('[data-vote]')) {
    const { stage, vote } = el.dataset;
    label(el, title(stages[stage]) + ' · ' + names[vote]);
    pressed(el, choices.get(Number(stage)) === vote);
  }
}
function pick(i, set) {
  if (choices.get(i) === set) choices.delete(i);
  else choices.set(i, set);
  picks();
}
function changeIcon(el, key, svg) {
  el.dataset.icon = svg;
  setIcon(el, svg);
  label(el, t(key));
}
function tools() {
  changeIcon($('#lights'), night ? 'light' : 'dark', night ? 'sun' : 'moon');
  changeIcon($('#motion'), play ? 'pause' : 'play', play ? 'pause' : 'play');
  pressed($('#spin'), spin);
  pressed($('#lights'), night);
  $$('.toolbar button').forEach((el) => {
    el.disabled = narrow.matches && tab === '2D' && !['body', 'detail'].includes(el.dataset.angle);
  });
  $$('[data-angle]').forEach((el) => pressed(el, el.dataset.angle === focus));
  const detail = $('[data-angle=detail]');
  detail.querySelector('span').textContent = t('details')[index];
  label(detail, (play ? t('detail') + ' · ' : '') + t('details')[index]);
  stage.toggleAttribute('data-detail', focus !== 'body');
  stage.toggleAttribute('data-macro', focus === 'detail');
  $('.instruction span').textContent = t(
    !play ? 'fixed' : focus === 'detail' ? 'inspectDetail' : tab === 'all' ? 'hint' : 'soloHint',
  );
  scene?.set(play, spin, night, dialog.open || tab === '2D');
}
function mode(next) {
  if (typeof next === 'string') requested = next;
  tab = narrow.matches ? (requested === 'all' ? 'A' : requested) : requested === '2D' ? 'all' : requested;
  const solo = tab !== 'all';
  stage.toggleAttribute('data-solo', solo);
  stage.toggleAttribute('data-original', tab === '2D');
  cards.forEach((el) => (el.hidden = solo && el.dataset.set !== tab));
  $$('[data-tab]').forEach((el) => {
    const set = el.dataset.tab;
    pressed(el, set === tab);
    if (names[set]) label(el, names[set]);
  });
  tools();
}
function copy() {
  document.documentElement.lang = language;
  document.title = 'Turtleand · ' + t('review');
  $('#language').textContent = language === 'es' ? 'EN' : 'ES';
  label($('#language'), language === 'es' ? 'English' : 'Español');
  $$('[data-t]').forEach((el) => (el.textContent = t(el.dataset.t)));
  $$('[data-label]').forEach((el) => label(el, t(el.dataset.label)));
  $('#version').textContent = stages[index].version;
  $('h1').textContent = title(stages[index]);
  $('#count').textContent =
    String(index + 1).padStart(2, '0') + ' / ' + String(stages.length).padStart(2, '0');
  const original = $('#original');
  original.style.cssText = referenceFrame(index);
  showImage(original, drawings[index]);
  original.alt = title(stages[index]) + ' · 2D';
  cards.forEach((el) => {
    const name = names[el.dataset.set];
    label(el.querySelector('.expand'), name + ' · ' + t('expand'));
    label(el.querySelector('a'), t('download') + ' · ' + name + ' · ' + stages[index].version);
    el.querySelector('.viewport-control').setAttribute(
      'aria-label',
      name + ' · ' + title(stages[index]) + '. ' + t('inspect'),
    );
    el.querySelector('.poster').alt = title(stages[index]) + ' · ' + name;
  });
  for (const el of $$('[data-index]')) {
    const i = Number(el.dataset.index);
    (el.querySelector('.nav-name') || el.querySelector('span')).textContent = title(stages[i]);
    if (i === index) el.setAttribute('aria-current', 'step');
    else el.removeAttribute('aria-current');
  }
  picks();
  mode();
}
function showPosters() {
  document.body.classList.add('flat');
  $('#fallback').hidden = false;
  stage.setAttribute('aria-busy', 'false');
  for (const card of cards) {
    const poster = stages[index].sets[card.dataset.set].poster;
    showImage(card.querySelector('.poster'), embeddedImage(poster, 'image/webp') || drawings[index]);
    card.querySelector('.viewport-control').hidden = true;
  }
}
async function select(i) {
  const id = ++serial;
  index = (i + stages.length) % stages.length;
  copy();
  if (!scene || document.body.classList.contains('flat')) return showPosters();
  stage.setAttribute('aria-busy', 'true');
  try {
    await scene.select(
      index,
      sets.map((set) => stages[index].sets[set].data),
    );
    if (serial === id) stage.setAttribute('aria-busy', 'false');
  } catch (error) {
    console.error(error);
    if (serial === id) showPosters();
  }
}
function command(key) {
  if (key === 'spin') {
    spin = !spin;
    if (spin) play = true;
  }
  if (key === 'lights') night = !night;
  if (key === 'motion') {
    play = !play;
    if (!play) spin = false;
  }
  if (key === 'in' || key === 'out') scene?.zoom(key === 'in' ? 1.18 : 1 / 1.18);
  if (['body', 'face', 'shell', 'detail', 'reset'].includes(key)) {
    spin = false;
    focus = key === 'reset' ? 'body' : key;
    scene?.cameraView(focus);
  }
  tools();
}

for (const el of cards) {
  const set = el.dataset.set;
  el.querySelector('.expand').onclick = () => {
    mode(set);
    el.querySelector('.viewport-control').focus({ preventScroll: true });
  };
  el.querySelector('.pick').onclick = () => pick(index, set);
  const link = el.querySelector('a');
  link.addEventListener('click', () => {
    const file = stages[index].sets[set];
    const resource = URL.createObjectURL(new Blob([bytes(file.data)], { type: 'model/gltf-binary' }));
    link.href = resource;
    link.download = set + '-' + file.file;
    setTimeout(() => URL.revokeObjectURL(resource), 15000);
  });
}
for (const el of $$('[data-tab]')) el.onclick = () => mode(el.dataset.tab);
$('.return').onclick = () => {
  mode('all');
  $('[data-tab="all"]').focus({ preventScroll: true });
};
for (const el of $$('[data-index]'))
  el.onclick = () => {
    if (dialog.open) dialog.close();
    select(Number(el.dataset.index));
  };
for (const el of $$('[data-vote]')) el.onclick = () => pick(Number(el.dataset.stage), el.dataset.vote);
for (const el of $$('.toolbar button')) el.onclick = () => command(el.dataset.angle || el.id);
$('#language').onclick = () => {
  language = language === 'en' ? 'es' : 'en';
  copy();
};
$('#picks').onclick = () => {
  picks();
  dialog.showModal();
  tools();
};
$('#close').onclick = () => dialog.close();
dialog.onclose = tools;
$('#copy').onclick = async () => {
  const text = stages
    .map(
      (s, i) =>
        s.version + '  ' + (choices.has(i) ? choices.get(i) + ' · ' + names[choices.get(i)] : t('none')),
    )
    .join('\n');
  try {
    await navigator.clipboard.writeText(text);
    $('#copy-message').textContent = t('copied');
  } catch {
    $('#copy-message').textContent = t('manual');
    $('#selection').value = text;
    $('#selection').hidden = false;
    $('#selection').select();
  }
};
document.addEventListener('keydown', (event) => {
  if (dialog.open || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
  const key = event.key.toLowerCase();
  if (key === 'escape' || key === '0') mode('all');
  if (['1', '2', '3'].includes(key)) mode(sets[Number(key) - 1]);
  if (key === 'home') {
    command('reset');
    event.preventDefault();
  }
  if (key === '[' || key === ']') select(index + (key === ']' ? 1 : -1));
});
narrow.addEventListener('change', mode);
reduced.addEventListener('change', () => {
  if (reduced.matches) {
    play = spin = false;
    tools();
  }
});
try {
  scene = createStage($('#viewport'), $$('.viewport-control'), art.light, showPosters);
} catch (e) {
  console.error(e);
}
select(index);
