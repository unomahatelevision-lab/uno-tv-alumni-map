
/* =========================================
   UNO TV ALUMNI MAP
   Fullscreen Lobby Display
   ========================================= */

const DATA_URL = 'alumni.json';

const DEFAULTS = {
  overviewSeconds: 8,
  spotlightSeconds: 12,
  transitionSeconds: 2,
  refreshMinutes: 15,
  shuffle: true
};

let config = { ...DEFAULTS };
let alumni = [];
let queue = [];
let index = 0;
let map = null;
let markers = [];
let activeTimer = null;
let startTime = 0;
let duration = 0;
let mode = 'overview';
let pending = null;

const $ = id => document.getElementById(id);

const text = (id, value) => {
  const element = $(id);
  if (element) element.textContent = value ?? '';
};

/* =========================================
   DATA VALIDATION
   ========================================= */

function valid(a) {
  return (
    a &&
    a.published === true &&
    typeof a.name === 'string' &&
    a.name.trim() &&
    a.latitude !== null &&
    a.longitude !== null &&
    a.latitude !== '' &&
    a.longitude !== '' &&
    Number.isFinite(Number(a.latitude)) &&
    Number.isFinite(Number(a.longitude)) &&
    Math.abs(Number(a.latitude)) <= 90 &&
    Math.abs(Number(a.longitude)) <= 180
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
    featured: !!a.featured,
    published: true,
    order: Number(a.order) || 9999
  };
}

/* =========================================
   LOAD ALUMNI DATA
   ========================================= */

async function loadData() {
  try {
    const response = await fetch(
      DATA_URL + '?v=' + Date.now(),
      { cache: 'no-store' }
    );

    if (!response.ok) {
      throw new Error('HTTP ' + response.status);
    }

    const data = await response.json();

    if (!Array.isArray(data.alumni)) {
      throw new Error('Invalid alumni array');
    }

    const next = data.alumni
      .filter(valid)
      .map(sanitize);

    const nextConfig = {
      ...DEFAULTS,
      ...data.settings
    };

    if (next.length) {
      pending = {
        alumni: next,
        config: nextConfig
      };

      text('status', 'DATA READY');
    } else {
      text('status', 'NO PUBLISHED ALUMNI');

      if (!alumni.length) {
        showEmpty();
      }
    }

  } catch (error) {
    console.warn('Data refresh failed:', error);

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
}

/* =========================================
   ALUMNI ROTATION
   ========================================= */

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [array[i], array[j]] = [array[j], array[i]];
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

/* =========================================
   MAP INITIALIZATION
   ========================================= */

function initMap() {
  if (typeof L === 'undefined') {
    text('status', 'MAP LIBRARY UNAVAILABLE');
    return;
  }

  map = L.map('map', {
    zoomControl: false,
    scrollWheelZoom: false,
    dragging: false,
    doubleClickZoom: false,
    boxZoom: false,
    keyboard: false,
    attributionControl: true,
    zoomSnap: 0.25
  });

  L.tileLayer(
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors'
    }
  ).addTo(map);

  map.setView([39.5, -98.5], 4);
}

/* =========================================
   MAP MARKERS
   ========================================= */

function buildMarkers() {
  if (!map) return;

  markers.forEach(m => {
    map.removeLayer(m.marker);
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
        interactive: false
      }
    ).addTo(map);

    markers.push({
      id: a.id,
      marker
    });
  });
}

function highlightMarker(a) {
  markers.forEach(m => {
    const element = m.marker
      .getElement()
      ?.querySelector('.marker');

    if (element) {
      element.classList.toggle(
        'active',
        !!a && m.id === a.id
      );
    }
  });
}

function mapOverview() {
  if (map) {
    map.flyTo(
      [39.5, -98.5],
      4,
      { duration: 1.5 }
    );
  }

  highlightMarker(null);
}

/* =========================================
   EMPTY STATE
   ========================================= */

function showEmpty() {
  text('name', 'UNO TV Alumni');
  text('role', 'Add approved alumni to your Excel directory.');
  text('employer', '');
  text('location', '');
  text('highlight', '');
  text('year', '');
}

/* =========================================
   ALUMNI HEADSHOTS
   ========================================= */

function portrait(url) {
  const element = $('portrait');

  if (!element) return;

  element.classList.remove('has-photo');
  element.style.backgroundImage = '';
  element.dataset.request = url || '';

  if (!/^https:\/\//i.test(url)) {
    return;
  }

  const image = new Image();

  image.onload = () => {
    if (element.dataset.request === url) {
      element.style.backgroundImage =
        `linear-gradient(
          0deg,
          rgba(10,20,35,.1),
          rgba(10,20,35,.1)
        ),url(${JSON.stringify(url)})`;

      element.classList.add('has-photo');
    }
  };

  image.src = url;
}

/* =========================================
   ALUMNI SPOTLIGHT
   ========================================= */

function profile(a) {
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

  const nameElement = $('name');

  if (nameElement) {
    nameElement.classList.remove('fade');
    void nameElement.offsetWidth;
    nameElement.classList.add('fade');
  }

  highlightMarker(a);

  if (map) {
    map.flyTo(
      [a.latitude, a.longitude],
      a.country === 'USA' ? 5 : 4,
      { duration: 1.4 }
    );
  }
}

/* =========================================
   OVERVIEW AND ROTATION
   ========================================= */

function overview() {
  mode = 'overview';

  applyPending();
  buildQueue();
  mapOverview();

  text('profile-kicker', 'UNO TV ALUMNI NETWORK');
  text('name', 'From Omaha to Everywhere');
  text('year', '');

  text(
    'role',
    `${alumni.length} alumni locations and stories`
  );

  text('employer', '');
  text('location', '');
  text('highlight', '');
  text('counter', 'NATIONAL OVERVIEW');

  portrait('');

  schedule(
    Math.max(
      2,
      Number(config.overviewSeconds) || 8
    ),
    next
  );
}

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

/* =========================================
   TIMING AND PROGRESS BAR
   ========================================= */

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

/* =========================================
   START APPLICATION
   ========================================= */

(async () => {
  initMap();

  await loadData();

  overview();

  setInterval(
    loadData,
    Math.max(
      1,
      Number(config.refreshMinutes) || 15
    ) * 60000
  );

  requestAnimationFrame(animate);
})();
