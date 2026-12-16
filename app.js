/* =====================================================
   UNO TV ALUMNI MAP
   BROADCAST MODERN — US EDITION
   Cinematic City-Level Zoom
   Version 4.3
   ===================================================== */

'use strict';

/* =====================================================
   01. CONFIGURATION
   ===================================================== */

const DATA_URL = 'alumni.json';
const STATES_URL = 'admin1-us.geojson';

const DEFAULTS = {
  overviewSeconds: 8,
  spotlightSeconds: 12,
  transitionSeconds: 2,
  refreshMinutes: 15,
  shuffle: true
};

// United States overview
const US_CENTER = [39.5, -98.5];
const US_ZOOM = 4;

// City-level spotlight
const SPOTLIGHT_ZOOM = 11;
const SPOTLIGHT_DURATION = 3.0;

// Geographic bounds of the contiguous United States
const US_BOUNDS = [
  [24.3, -125.0],
  [49.6, -66.5]
];

let config = { ...DEFAULTS };

let alumni = [];
let queue = [];
let index = 0;

let map = null;
let statesLayer = null;
let markers = [];

let activeTimer = null;
let refreshTimer = null;

let startTime = 0;
let duration = 0;

let mode = 'overview';
let pending = null;

const $ = id => document.getElementById(id);

/* =====================================================
   02. TEXT UTILITIES
   ===================================================== */

function text(id, value) {
  const element = $(id);

  if (element) {
    element.textContent = value ?? '';
  }
}

/* =====================================================
   03. ALUMNI VALIDATION
   ===================================================== */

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

/* =====================================================
   04. LOAD ALUMNI DATA
   ===================================================== */

async function loadData() {
  try {
    const response = await fetch(
      DATA_URL + '?v=' + Date.now(),
      { cache: 'no-store' }
    );

    if (!response.ok) {
      throw new Error(
        'Alumni data HTTP ' + response.status
      );
    }

    const data = await response.json();

    if (!Array.isArray(data.alumni)) {
      throw new Error('Invalid alumni array');
    }

    const nextAlumni = data.alumni
      .filter(valid)
      .map(sanitize);

    const nextConfig = {
      ...DEFAULTS,
      ...(data.settings || {})
    };

    pending = {
      alumni: nextAlumni,
      config: nextConfig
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
      'Alumni data refresh failed:',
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

/* =====================================================
   05. APPLY UPDATED DATA
   ===================================================== */

function applyPending() {
  if (!pending) return;

  alumni = pending.alumni;
  config = pending.config;
  pending = null;

  buildMarkers();
  startDataRefresh();
}

/* =====================================================
   06. ALUMNI PLAYLIST
   ===================================================== */

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(
      Math.random() * (i + 1)
    );

    [array[i], array[j]] = [
      array[j], array[i]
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
  }

  index = 0;
}

/* =====================================================
   07. INITIALIZE US MAP
   ===================================================== */

function initMap() {
  if (typeof L === 'undefined') {
    text('status', 'MAP LIBRARY UNAVAILABLE');
    console.error('Leaflet was not loaded.');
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

    attributionControl: false,

    zoomSnap: 0.25,
    minZoom: 2,
    maxZoom: 14,

    worldCopyJump: false,
    preferCanvas: true
  });

  map.setView(US_CENTER, US_ZOOM);

  loadStatesMap();
}

/* =====================================================
   08. LOAD SELF-HOSTED STATE BOUNDARIES
   ===================================================== */

async function loadStatesMap() {
  if (!map) return;

  try {
    const response = await fetch(
      STATES_URL,
      { cache: 'no-cache' }
    );

    if (!response.ok) {
      throw new Error(
        'States map HTTP ' + response.status
      );
    }

    const geojson = await response.json();

    if (
      !geojson ||
      geojson.type !== 'FeatureCollection' ||
      !Array.isArray(geojson.features)
    ) {
      throw new Error(
        'Invalid US states GeoJSON file'
      );
    }

    if (statesLayer) {
      map.removeLayer(statesLayer);
    }

    // Display the contiguous 48 states
    const lower48 = {
      type: 'FeatureCollection',
      features: geojson.features.filter(feature => {
        const properties = feature.properties || {};

        const stateCode = String(
          properties.code || ''
        ).toUpperCase();

        const stateName = String(
          properties.name || ''
        ).toLowerCase();

        return (
          stateCode !== 'AK' &&
          stateCode !== 'HI' &&
          stateName !== 'alaska' &&
          stateName !== 'hawaii'
        );
      })
    };

    statesLayer = L.geoJSON(lower48, {
      style: {
        color: '#858585',
        weight: 1.2,
        opacity: 1,
        fillColor: '#303030',
        fillOpacity: 1
      },
      interactive: false
    });

    statesLayer.addTo(map);

    map.invalidateSize();

    if (mode === 'overview') {
      mapOverview();
    }

    console.log(
      'UNO TV: US state boundaries loaded.'
    );

  } catch (error) {
    console.error(
      'US states map failed to load:',
      error
    );

    text('status', 'US MAP UNAVAILABLE');

    const fallback = $('map-fallback');

    if (fallback) {
      fallback.hidden = false;
      fallback.textContent =
        'US state map unavailable. Alumni profiles continue rotating.';
    }
  }
}

/* =====================================================
   09. BUILD ALUMNI MARKERS
   ===================================================== */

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

/* =====================================================
   10. HIGHLIGHT ACTIVE LOCATION
   ===================================================== */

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

/* =====================================================
   11. UNITED STATES OVERVIEW
   ===================================================== */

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

/* =====================================================
   12. CINEMATIC REVEAL CONTROL
   ===================================================== */

function resetReveal() {
  const panel = document.querySelector('.profile');

  if (panel) {
    panel.classList.remove('is-revealing');
  }

  const nameElement = $('name');

  if (nameElement) {
    nameElement.classList.remove('fade');
  }
}

function triggerReveal() {
  const panel = document.querySelector('.profile');

  if (!panel) return;

  panel.classList.remove('is-revealing');

  // Restart CSS animations
  void panel.offsetWidth;

  panel.classList.add('is-revealing');
}

/* =====================================================
   13. EMPTY DISPLAY STATE
   ===================================================== */

function showEmpty() {
  resetReveal();

  text('profile-kicker', 'UNO TV ALUMNI NETWORK');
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

/* =====================================================
   14. ALUMNI HEADSHOTS
   ===================================================== */

function portrait(url) {
  const element = $('portrait');

  if (!element) return;

  element.classList.remove('has-photo');
  element.style.backgroundImage = '';

  element.dataset.request = url || '';

  if (!/^https:\/\//i.test(url || '')) {
    return;
  }

  const image = new Image();

  image.onload = () => {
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

  image.onerror = () => {
    console.warn(
      'Headshot could not be loaded:',
      url
    );
  };

  image.src = url;
}

/* =====================================================
   15. ALUMNI SPOTLIGHT
   ===================================================== */

function profile(a) {
  resetReveal();

  text('profile-kicker', 'ALUMNI SPOTLIGHT');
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
  highlightMarker(a);

  // Cinematic zoom to alumni city
  if (map) {
    map.flyTo(
      [a.latitude, a.longitude],
      SPOTLIGHT_ZOOM,
      {
        duration: SPOTLIGHT_DURATION,
        easeLinearity: 0.15,
        noMoveStart: true
      }
    );
  }
}

/* =====================================================
   16. OVERVIEW SCREEN
   ===================================================== */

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

/* =====================================================
   17. CONTINUOUS ALUMNI ROTATION
   ===================================================== */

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

  profile(queue[index]);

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

/* =====================================================
   18. ROTATION TIMER
   ===================================================== */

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

/* =====================================================
   19. PROGRESS BAR ANIMATION
   ===================================================== */

function animate(time) {
  const progress = $('progress-fill');

  if (progress && duration > 0) {
    const percent = Math.min(
      100,
      Math.max(
        0,
        (time - startTime) / duration * 100
      )
    );

    progress.style.width = percent + '%';
  }

  requestAnimationFrame(animate);
}

/* =====================================================
   20. AUTOMATIC DATA REFRESH
   ===================================================== */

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

/* =====================================================
   21. APPLICATION STARTUP
   ===================================================== */

async function startApp() {
  initMap();

  await loadData();

  overview();

  startDataRefresh();

  requestAnimationFrame(animate);

  console.log(
    'UNO TV US Alumni Map — Cinematic City Zoom started.'
  );
}

startApp();
