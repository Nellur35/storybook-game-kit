(() => {
  const $ = id => document.getElementById(id);
  const dialog = $('editor');
  const data = window.StorybookData;
  const { asset, createMotion } = window.AdventureMedia;
  const motion = createMotion($('edit-actors'));
  const editorMarkup = [...document.body.children].filter(element => element.tagName !== 'SCRIPT').map(element => {
    const clean = element.cloneNode(true);
    if (clean.id === 'library-view') clean.querySelector('#covers').replaceChildren();
    return clean.outerHTML;
  }).join('\n');
  const mediaType = /^data:(?:image\/(?:webp|png|jpeg)|audio\/(?:mpeg|mp3|mp4|x-m4a|wav|wave|ogg|webm));base64,[a-z\d+/]+=*$/i;
  const idType = /^[a-z][a-z0-9-]{0,79}$/;
  const voiceLabels = { abba: 'אבא', ima: 'אמא', voice3: 'קול משפחתי שלישי', voice4: 'קול משפחתי רביעי', preview: 'קול הסיפור' };
  const status = text => { $('editor-status').textContent = text; };
  const templates = window.AdventureLibrary.books();
  let book;
  let drawing;
  let renderVersion = 0;

  function options(select, items, desired) {
    select.replaceChildren(...items.map(([id, label]) => new Option(label, id)));
    if ([...select.options].some(entry => entry.value === desired)) select.value = desired;
  }

  const page = () => book.scenes[Number($('edit-scene').value)];
  const spot = () => page()?.hotspots.find(point => point.id === $('edit-spot').value);
  const clip = () => book.lines[$('edit-line').value];
  const recording = () => $('edit-voice').value;

  function selectBook(next) {
    book = structuredClone(next);
    $('edit-title').value = book.title;
    options($('edit-scene'), book.scenes.map((scene, i) => [i, scene.title]));
    options($('edit-line'), Object.entries(book.lines).map(([key, beat]) => [key, beat.text.slice(0, 53)]));
    options($('edit-voice'), Object.entries(voiceLabels));
    $('edit-text').value = clip()?.text || '';
    caption();
    sceneSelected();
  }

  function lineSelected() {
    $('edit-text').value = clip()?.text || '';
    caption();
  }

  function caption() {
    const path = book.recordings?.[recording()]?.[$('edit-line').value];
    status(path ? 'יש הקלטה לקול הזה בקטע שנבחר.' : 'ממתין להקלטה לקול שנבחר.');
  }

  function sceneSelected() {
    const scene = page();
    if (!scene) return;
    $('edit-scene-image').src = asset(scene.image);
    options($('edit-spot'), scene.hotspots.map(point => [point.id, point.label]));
    $('edit-steps').value = scene.steps.map(step => step.tap).join(', ');
    $('step-options').textContent = scene.hotspots.length ? 'מזהי הנקודות בסצנה — ' + scene.hotspots.map(point => point.id).join(', ') : '';
    spotSelected();
  }

  function syncRect() {
    const point = spot();
    const mark = $('edit-mark');
    mark.hidden = !point;
    if (!point) return;
    const [left, top, width, height] = point.rect;
    Object.assign(mark.style, { left: left + '%', top: top + '%', width: width + '%', height: height + '%' });
  }

  function spotSelected() {
    const point = spot();
    $('edit-label').value = point?.label || '';
    $('edit-label').disabled = !point;
    $('edit-atlas').disabled = !point;
    options($('edit-motion'), [['', 'ללא אנימציה'], ...Object.keys(page().motions || {}).map(name => [name, name])], point?.ambient?.motion);
    $('edit-motion').disabled = !point;
    $('edit-frame').value = '0';
    syncRect();
    drawPreview();
  }

  async function drawPreview() {
    const version = ++renderVersion;
    const selected = $('edit-motion').value;
    const visible = $('edit-onion').checked && Boolean(selected);
    const canvas = $('edit-actors');
    canvas.hidden = !visible;
    $('frame-control').hidden = !visible;
    if (!visible) return;
    await motion.show(page());
    if (version !== renderVersion) return;
    const count = await motion.preview(selected, Number($('edit-frame').value), true);
    if (version === renderVersion) $('edit-frame').max = String(Math.max(0, count - 1));
  }

  function converted(file, family) {
    if (!file || file.size > 12 * 1024 * 1024) return Promise.reject(new Error('בחרו קובץ בגודל של עד 12 מ״ב.'));
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('לא הצלחנו לקרוא את הקובץ.'));
      reader.onload = () => {
        const result = String(reader.result).replace(/^data:application\/octet-stream/, file.name.endsWith('.m4a') ? 'data:audio/mp4' : 'data:audio/mpeg');
        if (!mediaType.test(result) || !result.startsWith('data:' + family + '/')) reject(new Error('הקובץ בפורמט שאינו נתמך.'));
        else resolve(result);
      };
      reader.readAsDataURL(file);
    });
  }

  function visit(value, visitString) {
    if (typeof value === 'string') visitString(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(child => visit(child, visitString));
  }

  function referenced(candidate) {
    const selected = {};
    visit(candidate, value => { if (data.assets[value]) selected[value] = data.assets[value]; });
    return selected;
  }

  function check(candidate, attached = {}) {
    if (!candidate || !idType.test(candidate.id) || typeof candidate.title !== 'string' || !candidate.title.trim() ||
        !Array.isArray(candidate.scenes) || !candidate.scenes.length || !candidate.lines || !Object.keys(candidate.lines).length) {
      throw new Error('חסרים שם, סצנות או תסריט בחבילת הסיפור.');
    }
    const lineKeys = new Set(Object.keys(candidate.lines));
    const ids = new Set();
    const media = reference => typeof reference === 'string' && Boolean(attached[reference] || data.assets[reference] || mediaType.test(reference));
    const line = key => {
      if (key && !lineKeys.has(key)) throw new Error('קטע חסר בתסריט — ' + key);
    };
    if (candidate.cover && !media(candidate.cover)) throw new Error('חסר קובץ העטיפה.');
    for (const [key, beat] of Object.entries(candidate.lines)) {
      if (!idType.test(key) || typeof beat.text !== 'string' || !beat.text.trim() ||
          (beat.cues || []).some(cue => !Number.isFinite(cue.at) || cue.at < 0 || cue.at > 1)) throw new Error('הטקסט או תזמון האנימציה אינם תקינים בקטע ' + key);
    }
    for (const scene of candidate.scenes) {
      if (!idType.test(scene.id) || ids.has(scene.id) || !media(scene.image) || !Array.isArray(scene.hotspots) || !Array.isArray(scene.steps) ||
          !Array.isArray(scene.entry) || (scene.plate && !media(scene.plate))) throw new Error('סצנה חסרה או שאחד מקובצי האיור שלה חסר.');
      ids.add(scene.id);
      [...scene.entry, ...(scene.end || []), scene.guide].forEach(line);
      const spots = new Set();
      for (const point of scene.hotspots) {
        const r = point.rect;
        if (!idType.test(point.id) || spots.has(point.id) || !point.label || !Array.isArray(r) || r.length !== 4 || !r.every(Number.isFinite) ||
            r.some(value => value < 0) || !r[2] || !r[3] || r[0] + r[2] > 100.01 || r[1] + r[3] > 100.01) throw new Error('אזור הלחיצה אינו תקין — ' + point.label);
        spots.add(point.id);
        line(point.ambient?.line);
        if (point.ambient?.motion && !scene.motions?.[point.ambient.motion]) throw new Error('חסרה אנימציה לנקודה — ' + point.label);
      }
      for (const id of scene.demo || []) if (!spots.has(id)) throw new Error('נקודה חסרה בהדגמה — ' + id);
      for (const step of scene.steps) {
        if (!spots.has(step.tap) || (step.motion && !scene.motions?.[step.motion])) throw new Error('נקודת לחיצה או אנימציה חסרה בשלב — ' + step.tap);
        line(step.line);
        line(step.hint);
      }
      for (const animation of [...Object.values(scene.motions || {}), ...(scene.actor ? [scene.actor] : [])]) {
        if (!media(animation.atlas) || !Array.isArray(animation.size) || (animation.frames && (!animation.frames.length || !animation.from))) throw new Error('חסר גיליון פריימים או מיקום לדמות.');
      }
    }
    for (const takes of Object.values(candidate.recordings || {})) {
      for (const [key, path] of Object.entries(takes)) {
        line(key);
        if (!media(path)) throw new Error('קובץ הקלטה חסר — ' + key);
      }
    }
    for (const [key, path] of Object.entries(candidate.effects || {})) {
      if (!idType.test(key) || !media(path)) throw new Error('קובץ אפקט חסר — ' + key);
    }
  }

  const report = error => status(error instanceof Error ? error.message : String(error));
  function run(action) { try { check(book); action(); } catch (error) { report(error); } }

  function download(name, mime, text) {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  $('open-editor').onclick = () => {
    if (!book) {
      options($('edit-book'), templates.map(item => [item.id, item.title]));
      selectBook(templates[0]);
    }
    dialog.showModal();
  };
  $('close-editor').onclick = () => dialog.close();
  $('edit-book').onchange = event => selectBook(templates.find(item => item.id === event.target.value));
  $('duplicate-book').onclick = () => {
    const renamed = { ...book, id: 'story-' + Date.now().toString(36), title: book.title + ' · עותק' };
    selectBook(renamed);
    $('edit-title').select();
    status('העותק פתוח לעריכה.');
  };
  $('edit-scene').onchange = sceneSelected;
  $('edit-spot').onchange = spotSelected;
  $('edit-line').onchange = lineSelected;
  $('edit-voice').onchange = caption;
  $('edit-title').oninput = event => { book.title = event.target.value.trim(); };
  $('edit-label').onchange = event => {
    const label = event.target.value.trim();
    if (!label) { event.target.value = spot().label; return; }
    spot().label = label;
    const select = $('edit-spot');
    select.selectedOptions[0].text = label;
  };
  $('edit-motion').onchange = event => {
    const point = spot();
    (point.ambient ||= {}).motion = event.target.value || undefined;
    $('edit-frame').value = '0';
    drawPreview();
  };
  $('edit-onion').onchange = drawPreview;
  $('edit-frame').oninput = drawPreview;
  $('edit-steps').onchange = event => {
    const scene = page();
    const ids = event.target.value.split(',').map(id => id.trim()).filter(Boolean);
    if (ids.some(id => !scene.hotspots.some(point => point.id === id))) {
      event.target.value = scene.steps.map(step => step.tap).join(', ');
      status('הסדר כולל מזהה שאין ברשימת הנקודות.');
      return;
    }
    scene.steps = ids.map(id => {
      const previous = scene.steps.find(step => step.tap === id);
      const { effect, motion, line } = scene.hotspots.find(point => point.id === id).ambient || {};
      return previous || { tap: id, effect, motion, line };
    });
    status('סדר הלחיצות עודכן.');
  };
  $('edit-text').onchange = event => {
    const text = event.target.value.trim();
    if (!text) return;
    const key = $('edit-line').value;
    if (text === clip().text) return;
    clip().text = text;
    for (const takes of Object.values(book.recordings || {})) delete takes[key];
    $('edit-line').selectedOptions[0].text = text.slice(0, 53);
    status('הטקסט עודכן וממתין להקלטה חדשה.');
  };

  const inputFiles = {
    'edit-image': () => {
      const scene = page();
      const draft = book;
      return result => {
        if (book !== draft) return;
        if (book.cover === scene.image) book.cover = result;
        scene.image = result;
        delete scene.plate;
        delete scene.plateRect;
        if (scene === page()) $('edit-scene-image').src = result;
        drawPreview();
        status('הרקע הוחלף. אפשר לכוונן את נקודות הלחיצה על האיור המעודכן.');
      };
    },
    'edit-atlas': () => {
      const scene = page();
      const point = spot();
      const draft = book;
      return result => {
        if (book !== draft || !point) return;
        const name = 'custom-' + point.id;
        const [x, y, w, h] = point.rect;
        (scene.motions ||= {})[name] = { atlas: result, frames: [0, 1, 2, 3, 4, 5], size: [w, h], from: [x + w / 2, y + h] };
        (point.ambient ||= {}).motion = name;
        for (const step of scene.steps) if (step.tap === point.id) step.motion = name;
        if (scene === page() && point === spot()) spotSelected();
        status('הגיליון נוסף לתגובה ולשלב. אפשר לבדוק כל פריים בתצוגה.');
      };
    },
    'edit-audio': () => {
      const draft = book;
      const track = recording();
      const key = $('edit-line').value;
      return result => {
        if (book !== draft) return;
        if (track !== 'preview') (book.voices ||= {})[track] = voiceLabels[track];
        ((book.recordings ||= {})[track] ||= {})[key] = result;
        status('ההקלטה שויכה לקטע.');
      };
    }
  };
  for (const [id, prepare] of Object.entries(inputFiles)) {
    $(id).onchange = event => {
      const apply = prepare();
      const file = event.target.files[0];
      event.target.value = '';
      if (file) converted(file, id === 'edit-audio' ? 'audio' : 'image').then(apply).catch(report);
    };
  }

  const drawingArea = $('edit-stage');
  function drawPoint(event) {
    const area = drawingArea.getBoundingClientRect();
    return [event.clientX - area.left, event.clientY - area.top].map((value, i) => Math.max(0, Math.min(100, value * 100 / (i ? area.height : area.width))));
  }
  drawingArea.addEventListener('pointerdown', event => {
    if (!spot() || !event.isPrimary || event.button !== 0) return;
    drawing = { id: event.pointerId, start: drawPoint(event), point: spot(), prior: spot().rect };
    drawingArea.setPointerCapture(event.pointerId);
  });
  drawingArea.addEventListener('pointermove', event => {
    if (drawing?.id !== event.pointerId) return;
    const [x, y] = drawPoint(event);
    const [a, b] = drawing.start;
    drawing.point.rect = [Math.min(x, a), Math.min(y, b), Math.abs(x - a), Math.abs(y - b)].map(n => Math.round(n * 100) / 100);
    syncRect();
  });
  function finishDraw(event) {
    if (drawing?.id !== event.pointerId) return;
    const { point, prior } = drawing;
    drawing = undefined;
    if (event.type === 'pointercancel' || point.rect.slice(2).some(size => size < 3)) point.rect = prior;
    syncRect();
  }
  drawingArea.addEventListener('pointerup', finishDraw);
  drawingArea.addEventListener('pointercancel', finishDraw);
  $('preview-book').onclick = () => run(() => {
    dialog.close();
    window.AdventureLibrary.preview(structuredClone(book));
  });
  $('save-book').onclick = () => run(() => download(book.id + '.json', 'application/json;charset=utf-8',
    JSON.stringify({ format: 1, book, assets: referenced(book) }, null, 2)));
  $('load-book').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 85 * 1024 * 1024) throw new Error('החבילה גדולה מ־85 מ״ב.');
      const pack = JSON.parse(await file.text());
      const attached = Object.fromEntries(Object.entries(pack.assets || {}).filter(([key, value]) =>
        /^assets\/[a-z\d/_.-]+$/i.test(key) && !key.includes('..') && mediaType.test(value) && !data.assets[key]));
      const candidate = pack.book || pack;
      check(candidate, attached);
      Object.assign(data.assets, attached);
      selectBook(candidate);
      status('חבילת הסיפור נפתחה.');
    } catch (error) { report(error); }
  };
  $('save-script').onclick = () => run(() => download(book.id + '-recording.txt', 'text/plain;charset=utf-8',
    '\uFEFF' + book.title + '\nהקלטה נפרדת לכל קטע לפי המזהה.\n\n' +
    Object.entries(book.lines).map(([key, beat], i) => `${i + 1}. ${key}\n${beat.text}`).join('\n\n')));
  $('save-html').onclick = () => run(() => {
    const keep = { ...referenced(book), ...referenced(data.effects) };
    const payload = JSON.stringify({ books: [book], assets: keep, effects: data.effects }).replaceAll('</', '<\\/');
    const scripts = [...document.scripts].filter(script => script.id !== 'library-data').map(script => script.outerHTML).join('\n');
    download(book.id + '.html', 'text/html;charset=utf-8',
      '<!doctype html><html lang="he" dir="rtl">' + document.head.outerHTML + '<body>' + editorMarkup +
      '<script id="library-data">window.StorybookData=' + payload + ';<\/script>' + scripts + '</body></html>');
  });
})();
