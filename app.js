/* ============================================================
   UNO TV ALUMNI MAP
   MAPTILER DATAVIZ V4 EDITION
   Version 6.0

   Features:
   - MapTiler Dataviz v4 Light
   - United States overview with state boundaries
   - Cinematic city-level zoom
   - Randomized alumni rotation
   - No immediate repeats between cycles
   - Headshot preloading
   - Automatic Excel/GitHub data synchronization
   - Yodeck compatibility
   ============================================================ */

'use strict';

/* ============================================================
   01. CONFIGURATION
   ============================================================ */

const DATA_URL = 'alumni.json';
const STATES_URL = 'admin1-us.geojson';

/*
   MAPTILER CONFIGURATION

   Replace YOUR_MAPTILER_KEY with your browser API key.

   IMPORTANT:
   Restrict the key to your GitHub Pages website
   through your MapTiler dashboard.
*/

const MAPTILER_KEY = 'BpfbHi5iMD7hnKK27y0A';

const MAPTILER_STYLE = 'dataviz-v4';

const MAPTILER_TILES =
  'https://api.maptiler.com/maps/' +
  MAPTILER_STYLE +
  '/256/{z}/{x}/{y}.png?key=' +
  encodeURIComponent(MAPTILER_KEY);

const DEFAULTS = {
  overviewSeconds: 8,
  spotlightSeconds: 12,
  transitionSeconds: 2,
  refreshMinutes: 15,
  shuffle: true
};

/* United States geographic configuration */

const US_CENTER = [39.5, -98.5];

const US_ZOOM = 4;

const US_BOUNDS = [
  [24.3, -125.0],
  [49.6, -66.5]
];

/* Cinematic city-level zoom */

const SPOTLIGHT_ZOOM = 11;
const SPOTLIGHT_DURATION = 3.0;

/* ============================================================
   02. APPLICATION STATE
   ============================================================ */

let config = { ...DEFAULTS };

let alumni = [];
let queue = [];
let index = 0;

let map = null;
let tileLayer = null;
let statesLayer = null;
let markers = [];

let activeTimer = null;
let refreshTimer = null;

let startTime = 0;
let duration = 0;

let mode = 'overview';
let pending = null;

let lastAlumniId = null;

const imageCache = new Map();

const $ = id => document.getElementById(id);

/* ============================================================
   03. UTILITIES
   ============================================================ */

function text(id, value) {
  const element = $(id);

  if (element) {
    element.textContent = value ?? '';
  }
}

function valid(a) {
  if (!a || a.published !== true) {
    return false;
  }

  if (
    typeof a.name !== 'string' ||
    !a.name.trim()
  ) {
    return false;
  }

  if (
    a.latitude === null ||
    a.longitude === null ||
    a.latitude === undefined ||
    a.longitude === undefined ||
    a.latitude === '' ||
    a.longitude === ''
  ) {
    return false;
  }

  const latitude = Number(a.latitude);
  const longitude = Number(a.longitude);

  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

function sanitize(a) {
  return {
    id: String(a.id || ''),
    name: String(a.name || ''),
    year: String(a.year || ''),
    city: String(a.city || ''),
    state: String(a.state || ''),
    country: String(a.country || ''),

    latitude: Number(a.latitude),
    longitude: Number(a.longitude),

    employer: String(a.employer || ''),
    role: String(a.role || ''),
    industry: String(a.industry || ''),
    highlight: String(a.highlight || ''),
    headshot: String(a.headshot || ''),

    featured: a.featured === true,
    published: true,

    order:
      a.order !== null &&
      a.order !== undefined &&
      a.order !== '' &&
      Number.isFinite(Number(a.order))
        ? Number(a.order)
        : 9999
  };
}

/* ============================================================
   04. ALUMNI DATA
   ============================================================ */

async function loadData() {
  try {
    const response = await fetch(
      DATA_URL + '?v=' + Date.now(),
      { cache: 'no-store' }
    );

    if (!response.ok) {
      throw new Error(
        'Alumni HTTP ' + response.status
      );
    }

    const data = await response.json();

    if (!Array.isArray(data.alumni)) {
      throw new Error('Invalid alumni array');
    }

    const nextAlumni = data.alumni
      .filter(valid)
      .map(sanitize);

    pending = {
      alumni: nextAlumni,
      config: {
        ...DEFAULTS,
        ...(data.settings || {})
      }
    };

    text(
      'status',
      nextAlumni.length
        ? 'DATA READY'
        : 'NO PUBLISHED ALUMNI'
    );

    console.log(
      'UNO TV: Loaded ' +
      nextAlumni.length +
      ' approved alumni.'
    );

  } catch (error) {
    console.warn(
      'Alumni refresh failed:',
      error
    );

    text(
      'status',
      alumni.length
        ? 'OFFLINE - USING LAST DATA'
        : 'WAITING FOR DATA'
    );

    if (!alumni.length) {
      showEmpty();
    }
  }
}

function applyPending() {
  if (!pending) return;

  alumni = pending.alumni;
  config = pending.config;
  pending = null;

  buildMarkers();
  startDataRefresh();
}

/* ============================================================
   05. RANDOMIZED ALUMNI PLAYLIST
   ============================================================ */

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(
      Math.random() * (i + 1)
    );

    [array[i], array[j]] = [
      array[j],
      array[i]
    ];
  }

  return array;
}

function buildQueue() {
  queue = [...alumni].sort(
    (a, b) => a.order - b.order
  );

  if (config.shuffle) {
    shuffle(queue);

    /*
       Prevent the first alum in the new cycle
       from matching the last alum shown.
    */

    if (
      queue.length > 1 &&
      queue[0].id === lastAlumniId
    ) {
      const swapIndex =
        1 + Math.floor(
          Math.random() * (queue.length - 1)
        );

      [queue[0], queue[swapIndex]] = [
        queue[swapIndex],
        queue[0]
      ];
    }
  }

  index = 0;
}

/* ============================================================
   06. INITIALIZE MAP
   ============================================================ */

function initMap() {
  if (typeof L === 'undefined') {
    text('status', 'MAP LIBRARY UNAVAILABLE');

    console.error(
      'UNO TV: Leaflet was not loaded.'
    );

    return;
  }

  map = L.map('map', {
    zoomControl: false,
    scrollWheelZoom: false,
    dragging: false,
    doubleClickZoom: false,
    boxZoom: false,
    keyboard: false,
    touchZoom: false,

    attributionControl: true,

    zoomSnap: 0.25,
    minZoom: 2,
    maxZoom: 14,

    worldCopyJump: false,
    preferCanvas: true
  });

  map.setView(
    US_CENTER,
    US_ZOOM
  );

  /* MAPTILER DATAVIZ V4 BASEMAP */

  tileLayer = L.tileLayer(
    MAPTILER_TILES,
    {
      tileSize: 256,
      maxZoom: 19,
      maxNativeZoom: 19,

      attribution:
        '&copy; MapTiler ' +
        '&copy; OpenStreetMap contributors'
    }
  );

  tileLayer.addTo(map);

  tileLayer.on('tileerror', function(error) {
    console.warn(
      'UNO TV: MapTiler tile failed.',
      error
    );
  });

  /* SELF-HOSTED STATE BOUNDARIES */

  loadStatesMap();

  map.invalidateSize();

  console.log(
    'UNO TV: MapTiler Dataviz v4 initialized.'
  );
}

/* ============================================================
   07. LOAD STATE BOUNDARIES
   ============================================================ */

async function loadStatesMap() {
  if (!map) return;

  try {
    const response = await fetch(
      STATES_URL,
      { cache: 'no-cache' }
    );

    if (!response.ok) {
      throw new Error(
        'States HTTP ' + response.status
      );
    }

    const geojson = await response.json();

    if (
      !geojson ||
      geojson.type !== 'FeatureCollection' ||
      !Array.isArray(geojson.features)
    ) {
      throw new Error(
        'Invalid states GeoJSON'
      );
    }

    const lower48 = {
      type: 'FeatureCollection',

      features: geojson.features.filter(
        feature => {
          const properties =
            feature.properties || {};

          const code = String(
            properties.code || ''
          ).toUpperCase();

          const name = String(
            properties.name || ''
          ).toLowerCase();

          return (
            code !== 'AK' &&
            code !== 'HI' &&
            name !== 'alaska' &&
            name !== 'hawaii'
          );
        }
      )
    };

    if (statesLayer) {
      map.removeLayer(statesLayer);
    }

    statesLayer = L.geoJSON(
      lower48,
      {
        style: {
          color: '#858585',
          weight: 1.2,
          opacity: 0.8,

          /* Keep streets visible */
          fillOpacity: 0
        },

        interactive: false
      }
    );

    statesLayer.addTo(map);

    if (mode === 'overview') {
      mapOverview();
    }

    console.log(
      'UNO TV: State boundaries loaded.'
    );

  } catch (error) {
    console.error(
      'UNO TV: State boundaries failed.',
      error
    );

    text(
      'status',
      'STATE BOUNDARIES UNAVAILABLE'
    );
  }
}

/* ============================================================
   08. ALUMNI LOCATION MARKERS
   ============================================================ */

function buildMarkers() {
  if (!map) return;

  markers.forEach(item => {
    map.removeLayer(item.marker);
  });

  markers = [];

  alumni.forEach(a => {
    const icon = L.divIcon({
      className: '',
      html: '<div class="marker"></div>',
      iconSize: [20, 20],
      iconAnchor: [10, 10]
    });

    const marker = L.marker(
      [a.latitude, a.longitude],
      {
        icon,
        interactive: false,
        keyboard: false
      }
    ).addTo(map);

    markers.push({
      id: a.id,
      marker
    });
  });
}

function highlightMarker(a) {
  markers.forEach(item => {
    const element = item.marker
      .getElement()
      ?.querySelector('.marker');

    if (!element) return;

    element.classList.toggle(
      'active',
      !!a && item.id === a.id
    );
  });
}

/* ============================================================
   09. MAP CAMERA
   ============================================================ */

function mapOverview() {
  if (map) {
    map.flyToBounds(
      US_BOUNDS,
      {
        padding: [35, 35],
        duration: 1.8,
        easeLinearity: 0.25,
        maxZoom: 5
      }
    );
  }

  highlightMarker(null);
}

function mapSpotlight(a) {
  if (!map) return;

  map.flyTo(
    [a.latitude, a.longitude],
    SPOTLIGHT_ZOOM,
    {
      duration: SPOTLIGHT_DURATION,
      easeLinearity: 0.15
    }
  );

  highlightMarker(a);
}

/* ============================================================
   10. IMAGE PRELOADING
   ============================================================ */

function preloadImage(url) {
  if (!/^https:\/\//i.test(url || '')) {
    return;
  }

  if (imageCache.has(url)) {
    return;
  }

  const image = new Image();

  imageCache.set(url, image);

  image.onerror = () => {
    console.warn(
      'UNO TV: Headshot preload failed.',
      url
    );

    imageCache.delete(url);
  };

  image.src = url;
}

function preloadUpcoming() {
  const nextPerson = queue[index + 1];

  if (nextPerson && nextPerson.headshot) {
    preloadImage(nextPerson.headshot);
  }
}

/* ============================================================
   11. HEADSHOT DISPLAY
   ============================================================ */

function portrait(url) {
  const element = $('portrait');

  if (!element) return;

  element.classList.remove('has-photo');
  element.style.backgroundImage = '';
  element.dataset.request = url || '';

  if (!/^https:\/\//i.test(url || '')) {
    return;
  }

  let image = imageCache.get(url);

  if (!image) {
    preloadImage(url);
    image = imageCache.get(url);
  }

  if (!image) return;

  const showImage = () => {
    if (element.dataset.request !== url) {
      return;
    }

    element.style.backgroundImage =
      `linear-gradient(
        0deg,
        rgba(0,0,0,.12),
        rgba(0,0,0,.12)
      ),url(${JSON.stringify(url)})`;

    element.classList.add('has-photo');
  };

  if (
    image.complete &&
    image.naturalWidth > 0
  ) {
    showImage();
  } else {
    image.addEventListener(
      'load',
      showImage,
      { once: true }
    );

    image.addEventListener(
      'error',
      () => {
        console.warn(
          'UNO TV: Headshot failed.',
          url
        );
      },
      { once: true }
    );
  }
}

/* ============================================================
   12. CINEMATIC PROFILE ANIMATIONS
   ============================================================ */

function resetReveal() {
  const panel =
    document.querySelector('.profile');

  if (panel) {
    panel.classList.remove(
      'is-revealing'
    );
  }

  $('name')?.classList.remove('fade');
}

function triggerReveal() {
  const panel =
    document.querySelector('.profile');

  if (!panel) return;

  panel.classList.remove(
    'is-revealing'
  );

  void panel.offsetWidth;

  panel.classList.add(
    'is-revealing'
  );
}

/* ============================================================
   13. EMPTY DISPLAY
   ============================================================ */

function showEmpty() {
  resetReveal();

  text(
    'profile-kicker',
    'UNO TV ALUMNI NETWORK'
  );

  text('name', 'UNO TV Alumni');

  text(
    'role',
    'Add approved alumni to your Excel directory.'
  );

  text('employer', '');
  text('location', '');
  text('highlight', '');
  text('year', '');
  text('counter', 'US ALUMNI NETWORK');

  portrait('');
}

/* ============================================================
   14. ALUMNI SPOTLIGHT
   ============================================================ */

function profile(a) {
  resetReveal();

  text(
    'profile-kicker',
    'ALUMNI SPOTLIGHT'
  );

  text('name', a.name);

  text(
    'year',
    a.year
      ? 'CLASS OF ' + a.year
      : 'UNO TV ALUMNI'
  );

  text('role', a.role);
  text('employer', a.employer);

  text(
    'location',
    [a.city, a.state, a.country]
      .filter(Boolean)
      .join(', ')
  );

  text('highlight', a.highlight);

  text(
    'counter',
    `${index + 1} / ${queue.length} ALUMNI`
  );

  portrait(a.headshot);

  triggerReveal();

  mapSpotlight(a);

  preloadUpcoming();
}

/* ============================================================
   15. OVERVIEW
   ============================================================ */

function overview() {
  mode = 'overview';

  resetReveal();

  applyPending();
  buildQueue();
  mapOverview();

  text(
    'profile-kicker',
    'UNO TV ALUMNI NETWORK'
  );

  text(
    'name',
    'From Omaha to Everywhere'
  );

  text('year', '');

  text(
    'role',
    `${alumni.length} alumni locations and stories`
  );

  text('employer', '');
  text('location', '');
  text('highlight', '');

  text(
    'counter',
    'UNITED STATES OVERVIEW'
  );

  portrait('');

  schedule(
    Math.max(
      2,
      Number(config.overviewSeconds) || 8
    ),
    next
  );
}

/* ============================================================
   16. CONTINUOUS ALUMNI ROTATION
   ============================================================ */

function next() {
  if (!queue.length) {
    overview();
    return;
  }

  if (index >= queue.length) {
    overview();
    return;
  }

  mode = 'spotlight';

  const currentAlum = queue[index];

  profile(currentAlum);

  lastAlumniId = currentAlum.id;

  schedule(
    Math.max(
      3,
      Number(config.spotlightSeconds) || 12
    ),
    () => {
      index++;

      if (index >= queue.length) {
        overview();
      } else {
        mode = 'transition';

        schedule(
          Math.max(
            0,
            Number(config.transitionSeconds) || 2
          ),
          next
        );
      }
    }
  );
}

/* ============================================================
   17. ROTATION TIMER
   ============================================================ */

function schedule(seconds, callback) {
  clearTimeout(activeTimer);

  duration = seconds * 1000;
  startTime = performance.now();

  const progress = $('progress-fill');

  if (progress) {
    progress.style.width = '0';
  }

  activeTimer = setTimeout(
    callback,
    duration
  );
}

/* ============================================================
   18. PROGRESS BAR ANIMATION
   ============================================================ */

function animate(time) {
  const progress = $('progress-fill');

  if (
    progress &&
    duration > 0
  ) {
    const percent = Math.min(
      100,
      Math.max(
        0,
        (time - startTime) /
        duration * 100
      )
    );

    progress.style.width =
      percent + '%';
  }

  requestAnimationFrame(animate);
}

/* ============================================================
   19. AUTOMATIC DATA REFRESH
   ============================================================ */

function startDataRefresh() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
  }

  const minutes = Math.max(
    1,
    Number(config.refreshMinutes) || 15
  );

  refreshTimer = setInterval(
    loadData,
    minutes * 60 * 1000
  );
}

/* ============================================================
   20. APPLICATION STARTUP
   ============================================================ */

async function startApp() {
  initMap();

  await loadData();

  overview();

  startDataRefresh();

  requestAnimationFrame(animate);

  console.log(
    'UNO TV Alumni Map — MapTiler Dataviz v4 started.'
  );
}

startApp();
