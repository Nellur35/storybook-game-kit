(() => {
  const data = window.StorybookData;
  const { asset, delay, createSound, createMotion } = window.AdventureMedia;
  const { holdToActivate, keepScreenAwake } = window.StorybookControls;
  const $ = id => document.getElementById(id);
  const reader = $('reader');
  const stage = $('stage');
  const library = $('library-view');
  const sound = createSound();
  const motion = createMotion($('actors'));
  const particles = window.createStorybookParticles($('particles'));
  const keepAwake = keepScreenAwake();
  const guard = $('exit-dialog');
  const storageKey = 'storybook-kit-v1';
  const books = new Map(data.books.map(book => [book.id, book]));
  const palette = { wind: 'autumn', flowers: 'spring', notes: 'winter', stream: 'summer', bell: 'winter' };
  const symbols = { wind: ['🍂', '🍁', '🍃'], flowers: ['🌸', '🌼', '🌿'], notes: ['♪', '♬', '✧'], snow: ['❄', '✧', '✦'], beach: ['🏖️', '🫧', '🌊'] };
  let store;
  try { store = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch { store = {}; }
  store.progress ||= {};
  store.preferences ||= {};
  let session;
  let controller;
  let gateSession;
  let hiddenSession;

  function save() {
    if (session && !session.preview) {
      const { book, index, entry, step, ending } = session;
      store.progress[book.id] = { index, entry, step, ending };
    }
    try { localStorage.setItem(storageKey, JSON.stringify(store)); } catch { /* Keep progress for this tab. */ }
  }

  function renderLibrary() {
    $('covers').replaceChildren(...Array.from(books.values()).map(book => {
      const card = document.createElement('article');
      card.className = 'book';
      card.style.setProperty('--book-color', book.color || '#386747');
      const button = document.createElement('button');
      button.className = 'book-button';
      button.dataset.book = book.id;
      const picture = new Image();
      picture.src = asset(book.cover || book.scenes[0].image);
      picture.alt = '';
      const title = document.createElement('span');
      title.textContent = book.title;
      const desc = document.createElement('small');
      desc.textContent = book.description || '';
      button.append(picture, title, desc);
      button.addEventListener('click', () => open(book));
      card.append(button);
      return card;
    }));
  }

  const scene = s => s.book.scenes[s.index];
  const active = (s, signal) => session === s && !signal.aborted;
  const spotAt = (s, id) => scene(s).hotspots.find(point => point.id === id);

  function pulse(s, id, effect, point) {
    const spot = spotAt(s, id);
    const coordinates = point || (spot && { x: spot.rect[0] + spot.rect[2] / 2, y: spot.rect[1] + spot.rect[3] / 2 });
    particles.burst(palette[effect] || 'spring', coordinates || { x: 50, y: 36 }, Boolean(spot));
  }

  function highlight(s, id) {
    for (const point of reader.querySelectorAll('[data-spot]')) {
      point.classList.toggle('hint', point.dataset.spot === id);
      point.classList.toggle('done', scene(s).steps.slice(0, s.step).some(step => step.tap === point.dataset.spot));
    }
  }

  function showPhase(s, nextPhase) {
    s.phase = nextPhase;
    reader.dataset.phase = nextPhase;
    reader.dataset.step = String(s.step);
    reader.dataset.scene = scene(s).id;
    $('progress').textContent = s.book.scenes.length > 1 ? `${s.index + 1} מתוך ${s.book.scenes.length}` : '';
    $('next').hidden = !['ready', 'done'].includes(nextPhase);
    $('next').textContent = nextPhase === 'done' ? 'לשחק שוב' : 'להמשיך לעמוד הבא';
    $('resume').hidden = !s.paused;
    $('guide').hidden = !scene(s).guide || (s.mode === 'story' && !s.paused) || s.step >= scene(s).steps.length;
    $('guide').disabled = ['action', 'ending', 'transition'].includes(nextPhase);
    $('mode').textContent = s.mode === 'story' ? 'מצב סיפור' : 'מצב משחק';
    $('mode').setAttribute('aria-label', s.mode === 'story' ? 'מצב סיפור, מעבר למצב משחק' : 'מצב משחק, מעבר למצב סיפור');
  }

  function showScene(s) {
    const page = scene(s);
    $('scene-image').src = asset(page.image);
    $('chapter-title').textContent = page.title;
    $('caption').textContent = '';
    $('transition').hidden = true;
    motion.show(page, s.step);
    $('hotspots').replaceChildren();
    $('choices').replaceChildren();
    for (const point of page.hotspots) {
      const hit = document.createElement('button');
      hit.type = 'button';
      hit.className = 'hotspot';
      hit.dataset.spot = point.id;
      hit.setAttribute('aria-label', point.label);
      const [left, top, width, height] = point.rect;
      Object.assign(hit.style, { left: left + '%', top: top + '%', width: width + '%', height: height + '%' });
      hit.addEventListener('click', () => touch(s, point.id));
      $('hotspots').append(hit);
      if (page.steps.some(step => step.tap === point.id)) {
        const choice = document.createElement('button');
        choice.type = 'button';
        choice.className = 'choice';
        choice.dataset.spot = point.id;
        const icon = document.createElement('span');
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = point.icon || '✧';
        choice.append(icon, document.createTextNode(point.label));
        choice.addEventListener('click', () => touch(s, point.id));
        $('choices').append(choice);
      }
    }
    highlight(s);
  }

  function voices(s) {
    const tracks = Object.entries(s.book.voices || {}).filter(([id]) => Object.keys(s.book.recordings?.[id] || {}).length).slice(0, 4);
    $('voice').replaceChildren();
    for (const [id, label] of tracks) $('voice').add(new Option(label, id));
    if (tracks.length >= 2) $('voice').add(new Option('מיקס', 'mix'));
    if (!tracks.length) $('voice').add(new Option('קול הסיפור', 'preview'));
    const saved = store.preferences.voices?.[s.book.id];
    if (Array.from($('voice').options).some(option => option.value === saved)) $('voice').value = saved;
    else if (tracks.length >= 2) $('voice').value = 'mix';
    $('voice').disabled = $('voice').options.length < 2 && !tracks.length;
    s.tracks = tracks.map(([id]) => id);
  }

  function start(worker) {
    controller?.abort();
    sound.stopEffects();
    controller = new AbortController();
    const s = session;
    const signal = controller.signal;
    return worker(s, signal).catch(error => {
      if (!active(s, signal)) return;
      console.error(error);
      $('caption').textContent = 'אפשר להמשיך בסיפור או לחזור למדף.';
      s.paused = true;
      showPhase(s, 'explore');
    });
  }

  async function line(s, key, signal, point) {
    if (!key || !active(s, signal)) return;
    const beat = s.book.lines[key];
    if (!beat) return;
    $('caption').textContent = beat.text;
    const select = $('voice').value;
    const recordings = s.book.recordings || {};
    const present = s.tracks.filter(id => recordings[id]?.[key]);
    let choice = select;
    if (select === 'mix' && present.length) {
      const keep = s.heard.get(key);
      choice = present.includes(keep) ? keep : present.find(id => id !== s.previousVoice) || present[0];
      s.heard.set(key, choice);
      s.previousVoice = choice;
    }
    const variants = [choice, ...present, 'preview'].map(id => recordings[id]?.[key]);
    await sound.speak(variants, beat, cue => {
      if (!active(s, signal)) return;
      if (cue.motion) motion.play(cue.motion, signal);
      if (cue.effect) sound.effect(cue.effect);
      if (cue.effect || !cue.motion) pulse(s, cue.atSpot || point, cue.effect);
    }, signal);
  }

  async function demonstrate(s, signal) {
    const page = scene(s);
    for (const id of page.demo || []) {
      if (!active(s, signal)) return;
      const point = spotAt(s, id);
      highlight(s, id);
      sound.effect(point.ambient?.effect);
      pulse(s, id, point.ambient?.effect);
      if (point.ambient?.motion) motion.play(point.ambient.motion, signal);
      await delay(620, signal);
    }
    if (active(s, signal)) highlight(s, page.steps[s.step]?.tap);
  }

  async function explain(s, signal) {
    showPhase(s, 'guide');
    await line(s, scene(s).guide, signal);
    if (active(s, signal)) await demonstrate(s, signal);
    if (active(s, signal)) s.guideSeen = true;
  }

  async function perform(s, step, signal) {
    showPhase(s, 'action');
    highlight(s, step.tap);
    pulse(s, step.tap, step.effect);
    sound.effect(step.effect);
    if (step.motion) await motion.play(step.motion, signal);
    if (!active(s, signal)) return;
    s.step++;
    save();
    showPhase(s, 'action');
    await line(s, step.line, signal, step.tap);
    if (!step.line) await delay(410, signal);
    if (active(s, signal)) highlight(s, scene(s).steps[s.step]?.tap);
  }

  async function turning(s, signal) {
    const style = scene(s).transition;
    if (!style) return;
    showPhase(s, 'transition');
    const layer = $('transition');
    const glyphs = symbols[style] || symbols.flowers;
    layer.replaceChildren(...Array.from({ length: 12 }, (_, i) => {
      const icon = document.createElement('span');
      icon.textContent = glyphs[i % glyphs.length];
      icon.style.setProperty('--x', (i * 29 % 93) + '%');
      icon.style.setProperty('--y', (i * 17 % 79 + 8) + '%');
      icon.style.setProperty('--delay', (i % 4 * 55) + 'ms');
      icon.style.setProperty('--size', (22 + i * 7 % 26) + 'px');
      return icon;
    }));
    layer.hidden = false;
    sound.effect(style === 'notes' ? 'bell' : 'wind');
    await delay(matchMedia('(prefers-reduced-motion: reduce)').matches ? 180 : 840, signal);
    layer.hidden = true;
  }

  function changePage(s, index) {
    Object.assign(s, { index, entry: 0, step: 0, ending: 0, guideSeen: false, paused: false });
    save();
    showScene(s);
  }

  async function drive(s, signal) {
    while (active(s, signal)) {
      const page = scene(s);
      if (s.entry < page.entry.length) showPhase(s, 'intro');
      while (s.entry < page.entry.length && active(s, signal)) {
        await line(s, page.entry[s.entry], signal);
        if (!active(s, signal)) return;
        s.entry++;
        save();
      }
      if (s.step < page.steps.length && s.mode === 'play') {
        if (!s.guideSeen && !s.step) await explain(s, signal);
        if (active(s, signal)) {
          highlight(s, page.steps[s.step].tap);
          showPhase(s, 'explore');
        }
        return;
      }
      while (s.step < page.steps.length && active(s, signal)) {
        if (!await delay(850, signal)) return;
        await perform(s, page.steps[s.step], signal);
      }
      if (!active(s, signal)) return;
      for (const endings = page.end || []; s.ending < endings.length && active(s, signal);) {
        showPhase(s, 'ending');
        await line(s, endings[s.ending], signal);
        if (!active(s, signal)) return;
        s.ending++;
        save();
      }
      if (s.index + 1 === s.book.scenes.length) { showPhase(s, 'done'); return; }
      showPhase(s, 'ready');
      if (s.mode === 'play' || !await delay(1050, signal)) return;
      await turning(s, signal);
      if (active(s, signal)) changePage(s, s.index + 1);
    }
  }

  function open(book, preview = false) {
    sound.unlock();
    sound.setTheme(book.theme);
    sound.setEffects(book.effects);
    library.hidden = true;
    reader.hidden = false;
    document.documentElement.style.setProperty('--accent', book.color || '#386747');
    const saved = !preview && store.progress[book.id];
    const index = Math.min(Math.max(0, Number(saved?.index) || 0), book.scenes.length - 1);
    const page = book.scenes[index];
    session = {
      book, preview, index, paused: false, guideSeen: false, heard: new Map(),
      mode: store.preferences.mode === 'story' ? 'story' : 'play',
      entry: Math.max(0, Math.min(Number(saved?.entry) || 0, page.entry.length)),
      step: Math.max(0, Math.min(Number(saved?.step) || 0, page.steps.length)),
      ending: Math.max(0, Math.min(Number(saved?.ending) || 0, page.end?.length || 0))
    };
    sound.activate(true);
    keepAwake(true);
    voices(session);
    showScene(session);
    start(drive);
    window.scrollTo(0, 0);
  }

  function touch(s, id, coordinates) {
    if (s !== session || guard.open || document.hidden || s.phase === 'transition') return;
    const point = spotAt(s, id);
    const expected = scene(s).steps[s.step];
    const ambient = point?.ambient || {};
    if (['intro', 'guide', 'action', 'ending'].includes(s.phase) && s.mode === 'play') {
      pulse(s, id, ambient.effect, coordinates);
      return;
    }
    const interrupted = s.mode === 'story' && !s.paused && s.phase !== 'done';
    if (s.phase === 'action' || s.phase === 'transition') {
      pulse(s, id, ambient.effect, coordinates);
      return;
    }
    if (interrupted) {
      s.paused = true;
      showPhase(s, 'explore');
    }
    if (!interrupted && expected?.tap === id && id) {
      start(async (current, signal) => {
        await perform(current, expected, signal);
        if (active(current, signal) && !current.paused) await drive(current, signal);
        else if (active(current, signal)) showPhase(current, 'explore');
      });
      return;
    }
    pulse(s, id, ambient.effect, coordinates);
    if (!point && !interrupted) return;
    start(async (current, signal) => {
      const premature = expected && id && scene(current).steps.slice(current.step + 1).some(step => step.tap === id);
      if (premature) {
        highlight(current, expected.tap);
        sound.effect(ambient.effect);
        await line(current, expected.hint, signal);
      } else {
        sound.effect(ambient.effect);
        if (ambient.motion) motion.play(ambient.motion, signal);
        await line(current, ambient.line, signal, id);
      }
    });
  }

  function home() {
    if (!session) return;
    const id = session.book.id;
    save();
    session = undefined;
    gateSession = undefined;
    controller?.abort();
    if (guard.open) guard.close();
    sound.activate(false);
    keepAwake(false);
    reader.hidden = true;
    library.hidden = false;
    $('covers').querySelector(`[data-book="${id}"]`)?.focus();
  }

  function handleBack() {
    if ($('editor').open) { $('editor').close(); return true; }
    if (!session) return false;
    if (guard.open) { guard.close(); return true; }
    gateSession = session;
    controller?.abort();
    sound.activate(false);
    guard.showModal();
    $('continue-reading').focus();
    return true;
  }

  window.AdventureNavigation = { handleAndroidBack: handleBack };
  holdToActivate($('back'), { activate: home, keyboard: handleBack });
  holdToActivate($('confirm-exit'), { activate: home, keyboard: home });
  $('continue-reading').onclick = () => guard.close();
  guard.addEventListener('close', () => {
    if (guard.open || !session || gateSession !== session) return;
    gateSession = undefined;
    sound.activate(true);
    motion.show(scene(session), session.step);
    if (session.paused) showPhase(session, 'explore');
    else start(drive);
  });
  $('resume').onclick = () => {
    session.paused = false;
    start(drive);
  };
  $('mode').onclick = () => {
    session.mode = session.mode === 'story' ? 'play' : 'story';
    store.preferences.mode = session.mode;
    session.paused = false;
    save();
    motion.show(scene(session), session.step);
    start(drive);
  };
  $('guide').onclick = () => start(async (s, signal) => {
    await explain(s, signal);
    if (active(s, signal)) showPhase(s, 'explore');
  });
  $('next').onclick = () => {
    if (session.phase === 'done') {
      controller?.abort();
      changePage(session, 0);
      start(drive);
    } else if (session.phase === 'ready') {
      start(async (s, signal) => {
        await turning(s, signal);
        if (!active(s, signal)) return;
        changePage(s, s.index + 1);
        await drive(s, signal);
      });
    }
  };
  $('voice').onchange = () => {
    (store.preferences.voices ||= {})[session.book.id] = $('voice').value;
    save();
  };
  for (const [id, setter] of [['music', sound.setMusic], ['sound', sound.setSound]]) {
    const button = $(id);
    const selected = store.preferences[id] !== false;
    button.setAttribute('aria-pressed', String(selected));
    setter(selected);
    button.onclick = () => {
      sound.unlock();
      const value = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(value));
      store.preferences[id] = value;
      setter(value);
      save();
    };
  }
  stage.addEventListener('click', event => {
    if (!session || event.target.closest('button')) return;
    const rect = stage.getBoundingClientRect();
    touch(session, undefined, {
      x: (event.clientX - rect.left) * 100 / rect.width,
      y: (event.clientY - rect.top) * 100 / rect.height
    });
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (handleBack()) event.preventDefault();
      return;
    }
    if (!session || guard.open || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.target.closest?.('button, select, input, textarea')) return;
    if ([' ', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(event.key)) {
      event.preventDefault();
      touch(session);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!session || guard.open) return;
    if (document.hidden) {
      hiddenSession = session;
      controller?.abort();
      sound.activate(false);
    } else if (hiddenSession === session) {
      hiddenSession = undefined;
      sound.activate(true);
      motion.show(scene(session), session.step);
      if (!session.paused) start(drive);
      else showPhase(session, 'explore');
    }
  });
  renderLibrary();
  if (window.StorybookNativePlayer) $('open-editor').hidden = true;
  window.AdventureLibrary = { books: () => [...books.values()], preview: book => open(book, true) };
})();
