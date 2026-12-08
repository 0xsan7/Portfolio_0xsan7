import { apiBase, directContact, email, tracks } from './community-config.js';

export function ordinalSuffix(value) {
  const n = Math.abs(value);
  if (n % 100 >= 11 && n % 100 <= 13) return 'th';
  return ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th';
}

// Monotone cubic interpolation keeps the two series smooth without overshooting.
export function chartPath(values, width = 720, height = 190, maximum = Math.max(1, ...values)) {
  if (!values.length) return '';
  const points = values.map((v, i) => [i * width / Math.max(1, values.length - 1), height - 6 - Math.max(0, v) / maximum * (height - 18)]);
  const slopes = points.slice(1).map((p, i) => (p[1] - points[i][1]) / (p[0] - points[i][0]));
  const tangents = points.map((_, i) => {
    if (!i) return slopes[0] || 0;
    if (i === points.length - 1) return slopes[i - 1] || 0;
    return slopes[i - 1] * slopes[i] <= 0 ? 0 : 2 / (1 / slopes[i - 1] + 1 / slopes[i]);
  });
  return points.map((p, i) => {
    if (!i) return `M${p.join(',')}`;
    const previous = points[i - 1], dx = (p[0] - previous[0]) / 3;
    return `C${previous[0] + dx},${previous[1] + tangents[i - 1] * dx} ${p[0] - dx},${p[1] - tangents[i] * dx} ${p.join(',')}`;
  }).join(' ');
}

if (typeof document !== 'undefined') initCommunity();

function initCommunity() {
  const $ = selector => document.querySelector(selector);
  const number = new Intl.NumberFormat('en-IN');
  const shortDate = day => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const status = (selector, message, error = false) => {
    const element = $(selector);
    element.textContent = message;
    element.toggleAttribute('data-error', error);
  };
  async function api(path, body) {
    const response = await fetch(apiBase.replace(/\/$/, '') + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'omit', signal: AbortSignal.timeout(12000),
    });
    let data;
    try { data = await response.json(); } catch { throw new Error('The service is temporarily unavailable. Please try again later.'); }
    if (!response.ok) throw new Error(data.error || 'Please try again later.');
    return data;
  }
  function near(selector, start) {
    const element = $(selector);
    if (!element) return;
    if (!('IntersectionObserver' in window)) { start(); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); start(); }
    }, { rootMargin: '250px' });
    observer.observe(element);
  }

  // Only load Spotify after an explicit play request. Playback events, rather
  // than button clicks, drive the record animation and play/pause labels.
  let trackIndex = 0, controller, playerLoading = false;
  const playIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 11 7-11 7Z"/></svg>';
  const pauseIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg>';
  const musicButtons = [...document.querySelectorAll('[data-music-play]')];
  function playbackState(isPlaying) {
    $('#music-player').toggleAttribute('data-playing', isPlaying);
    musicButtons.forEach(button => button.setAttribute('aria-label', `${isPlaying ? 'Pause' : 'Play'} ${tracks[trackIndex].title}`));
    $('.music-toggle').innerHTML = isPlaying ? pauseIcon : playIcon;
  }
  function setTrack(index) {
    trackIndex = index;
    const track = tracks[index];
    $('#music-title').textContent = track.title;
    $('#music-title').href = 'https://open.spotify.com/track/' + track.id;
    $('#music-artist').textContent = track.artist;
    playbackState(false);
    if (controller) controller.loadEntity('spotify:track:' + track.id);
  }
  musicButtons.forEach(button => button.addEventListener('click', () => {
    if (controller) { controller.togglePlay(); return; }
    if (playerLoading) return;
    playerLoading = true;
    $('#music-embed').hidden = false;
    status('#music-status', 'Loading the player…');
    const timeout = setTimeout(() => {
      if (!controller) status('#music-status', 'Player unavailable. You can still open the song on Spotify.', true);
    }, 12000);
    window.onSpotifyIframeApiReady = IFrameAPI => {
      IFrameAPI.createController($('#spotify-player'), { uri: 'spotify:track:' + tracks[trackIndex].id, width: '100%', height: 152 }, embed => {
        controller = embed;
        clearTimeout(timeout);
        embed.addListener('ready', () => {
          status('#music-status', 'Press play in the player below. Playback availability is managed by Spotify.');
          embed.play();
        });
        embed.addListener('playback_update', event => playbackState(!event.data.isPaused && !event.data.isBuffering));
      });
    };
    const script = document.createElement('script');
    script.src = 'https://open.spotify.com/embed/iframe-api/v1';
    script.onerror = () => {
      clearTimeout(timeout); playerLoading = false; script.remove();
      status('#music-status', 'Player unavailable. You can still open the song on Spotify.', true);
    };
    document.head.append(script);
  }));
  $('#music-next').addEventListener('click', () => setTrack((trackIndex + 1) % tracks.length));

  // A random first-party ID deduplicates browser visitors. No fingerprinting,
  // contribution counts or hard-coded values are used as traffic statistics.
  function recordVisit() {
    if (navigator.globalPrivacyControl || navigator.doNotTrack === '1') return Promise.resolve(null);
    let visitorId;
    try {
      visitorId = localStorage.getItem('portfolio-visitor-id');
      if (!/^[a-f0-9-]{36}$/i.test(visitorId || '')) {
        visitorId = crypto.randomUUID(); localStorage.setItem('portfolio-visitor-id', visitorId);
      }
    } catch { return Promise.resolve(null); }
    return api('visit', { visitorId }).then(data => {
      if (!Number.isSafeInteger(data.ordinal) || data.ordinal < 1) return null;
      const p = $('#visitor-count');
      const strong = document.createElement('strong'); strong.textContent = number.format(data.ordinal);
      const suffix = document.createElement('sup'); suffix.textContent = ordinalSuffix(data.ordinal);
      p.replaceChildren('You are the ', strong, suffix, ' visitor');
      return data;
    }).catch(() => null);
  }
  // Count a view after the page finishes loading, even when Insights is not seen.
  const visit = new Promise(resolve => {
    const trackVisit = () => resolve(recordVisit());
    if (document.readyState === 'complete') trackVisit(); else window.addEventListener('load', trackVisit, { once: true });
  });
  near('#insights', async () => {
    await visit;
    try {
      const data = await api('insights');
      $('#insights-visitors').textContent = number.format(data.visitors);
      $('#insights-views').textContent = number.format(data.views);
      for (const key of ['visitors', 'views']) {
        const current = data[key], previous = data.previous[key], element = $('#' + key + '-change');
        if (!previous) { element.textContent = current ? 'New' : ''; continue; }
        const change = (current - previous) / previous * 100;
        element.textContent = `${change < 0 ? '▼' : '▲'} ${Math.abs(change).toFixed(1)}%`;
        element.toggleAttribute('data-negative', change < 0);
      }
      const maximum = Math.max(1, ...data.days.flatMap(day => [day.views, day.visitors]));
      for (const key of ['views', 'visitors']) $('#chart-' + key).setAttribute('d', chartPath(data.days.map(day => day[key]), 720, 190, maximum));
      const dates = $('#insights-dates');
      dates.replaceChildren(...[data.days[0].date, data.days.at(-1).date].map(day => {
        const span = document.createElement('span'); span.textContent = shortDate(day); return span;
      }));
      $('#insights-table').replaceChildren(...data.days.map(day => {
        const row = document.createElement('tr');
        for (const value of [shortDate(day.date), day.visitors, day.views]) { const cell = document.createElement('td'); cell.textContent = String(value); row.append(cell); }
        return row;
      }));
      $('#insights-table-wrap').hidden = false;
      status('#insights-status', data.views ? '' : 'A new little corner. The first visits will appear here.');
    } catch { status('#insights-status', 'Insights are temporarily unavailable. Thanks for stopping by.'); }
    finally { $('#insights-card').setAttribute('aria-busy', 'false'); }
  });

  let notes = [], nextCursor = null, showAll = false;
  function renderNotes() {
    const list = $('#guestbook-notes');
    list.replaceChildren(...(showAll ? notes : notes.slice(0, 4)).map(note => {
      const item = document.createElement('li'); item.className = 'guestbook-note community-panel';
      const message = document.createElement('p'); message.textContent = note.message;
      const footer = document.createElement('footer');
      const avatar = document.createElement('span'); avatar.className = 'guestbook-avatar'; avatar.setAttribute('aria-hidden', 'true'); avatar.textContent = note.name.slice(0, 1).toUpperCase();
      const name = document.createElement('span'); name.textContent = note.name;
      const time = document.createElement('time'); time.dateTime = note.created_at; time.textContent = new Date(note.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      footer.append(avatar, name, time); item.append(message, footer); return item;
    }));
    if (!notes.length) {
      const empty = document.createElement('li'); empty.className = 'guestbook-empty'; empty.textContent = 'No notes yet. Be the first to say hello.'; list.append(empty);
    }
    list.setAttribute('aria-busy', 'false');
    $('#guestbook-more').hidden = !nextCursor && (showAll || notes.length <= 4);
  }
  async function loadNotes(cursor = '') {
    const data = await api('guestbook' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
    notes = cursor ? notes.concat(data.notes) : data.notes; nextCursor = data.nextCursor;
    renderNotes(); $('#guestbook-fields').disabled = false;
  }
  near('#guestbook', () => loadNotes().catch(() => {
    $('#guestbook-notes').setAttribute('aria-busy', 'false');
    $('#guestbook-notes').firstElementChild.textContent = 'The guestbook is taking a little break. Please come back soon.';
    status('#guestbook-status', 'Notes are temporarily unavailable. You can still say hello through the contact links below.');
  }));
  $('#guestbook-more').addEventListener('click', async event => {
    const button = event.currentTarget; button.disabled = true;
    try { if (!showAll) { showAll = true; renderNotes(); } else if (nextCursor) await loadNotes(nextCursor); }
    catch { status('#guestbook-status', 'Could not load more notes. Please try again.', true); }
    finally { button.disabled = false; }
  });
  $('#guestbook-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget, button = form.querySelector('button[type="submit"]');
    button.disabled = true; status('#guestbook-status', 'Leaving your note…');
    try {
      const note = await api('guestbook', Object.fromEntries(new FormData(form)));
      notes.unshift(note); renderNotes(); form.reset();
      status('#guestbook-status', 'Your note is here. Thanks for stopping by!');
    } catch (error) { status('#guestbook-status', error.message, true); }
    finally { button.disabled = false; }
  });
  $('#contact-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget, button = form.querySelector('button[type="submit"]');
    const fields = Object.fromEntries(new FormData(form));
    const fallback = $('#contact-email-fallback');
    fallback.href = `mailto:${email}?subject=${encodeURIComponent('Hello from ' + fields.name)}&body=${encodeURIComponent(fields.message + '\n\nFrom: ' + fields.name + '\nReply to: ' + fields.email)}`;
    if (!directContact) {
      fallback.hidden = false;
      status('#contact-status', 'Your draft is ready. Open your email app below to send it.');
      return;
    }
    button.disabled = true; fallback.hidden = true; status('#contact-status', 'Sending your message…');
    try {
      await api('contact', fields); form.reset(); status('#contact-status', 'Message sent. Thanks for reaching out!');
    } catch {
      status('#contact-status', 'Your message was not sent. Please use your email app below; your draft is ready.', true);
      fallback.hidden = false;
    } finally { button.disabled = false; }
  });
}
