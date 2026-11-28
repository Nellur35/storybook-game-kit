(() => {
  const assets = window.StorybookData.assets;
  const asset = path => assets[path] || path;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  function delay(ms, signal) {
    return new Promise(resolve => {
      if (signal?.aborted) return resolve(false);
      const timer = setTimeout(finish, ms);
      function finish() {
        clearTimeout(timer);
        signal?.removeEventListener('abort', finish);
        resolve(!signal?.aborted);
      }
      signal?.addEventListener('abort', finish, { once: true });
    });
  }

  function createSound() {
    const voice = new Audio();
    voice.volume = .88;
    const effects = new Set();
    let player;
    let context;
    let theme;
    let active = false;
    let music = true;
    let sound = true;
    let speaking = false;
    let playback;
    let effectPaths = window.StorybookData.effects;

    function sync() {
      player?.setEnabled(active && music && !document.hidden);
      player?.setDucked(speaking || effects.size > 0, speaking ? .20 : .29);
    }

    function unlock() {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!context && AudioContext) {
        context = new AudioContext();
        const gain = context.createGain();
        gain.gain.value = .57;
        gain.connect(context.destination);
        player = window.createStorybookMusic(context, gain);
        if (theme) player.setTheme(theme, 0);
      }
      if (context?.state === 'suspended') context.resume().catch(() => {});
      sync();
    }

    function stopEffects() {
      for (const audio of effects) audio.pause();
      effects.clear();
      sync();
    }

    function effect(id) {
      const path = effectPaths[id];
      if (!path || !active || !sound || document.hidden) return;
      if (effects.size >= 4) {
        const oldest = effects.values().next().value;
        oldest.pause();
        effects.delete(oldest);
      }
      const audio = new Audio(asset(path));
      audio.volume = id === 'stream' ? .31 : .46;
      const finish = () => { effects.delete(audio); sync(); };
      audio.onended = audio.onerror = finish;
      effects.add(audio);
      sync();
      audio.play().catch(finish);
    }

    function speak(sources, line, cue, signal) {
      if (signal.aborted) return Promise.resolve();
      const candidates = sound ? [...new Set(sources.filter(Boolean))] : [];
      const cues = [...(line.cues || [])].sort((a, b) => a.at - b.at);
      const pace = Math.min(8500, Math.max(950, line.text.length * 47));
      return new Promise(resolve => {
        let clock;
        let watchdog;
        let nextCue = 0;
        let audioStarted = false;
        let generation = 0;
        const advance = fraction => {
          while (nextCue < cues.length && cues[nextCue].at <= fraction) cue(cues[nextCue++]);
        };
        const clear = () => {
          clearInterval(clock);
          clearTimeout(watchdog);
          voice.onplaying = voice.onended = voice.onerror = null;
        };
        function finish() {
          if (playback !== finish) return;
          playback = undefined;
          signal.removeEventListener('abort', finish);
          clear();
          voice.pause();
          speaking = false;
          sync();
          resolve();
        }
        function visualOnly() {
          clear();
          voice.pause();
          speaking = false;
          sync();
          const start = performance.now();
          advance(0);
          clock = setInterval(() => advance((performance.now() - start) / pace), 50);
          watchdog = setTimeout(finish, pace);
        }
        function next() {
          clear();
          const path = candidates.shift();
          if (!path) return visualOnly();
          const request = ++generation;
          const fallback = () => {
            if (playback !== finish || generation !== request) return;
            if (audioStarted) finish();
            else next();
          };
          voice.onplaying = () => {
            if (audioStarted) return;
            audioStarted = true;
            speaking = true;
            sync();
            clearTimeout(watchdog);
            advance(0);
            clock = setInterval(() => {
              if (voice.duration > 0) advance(voice.currentTime / voice.duration);
            }, 45);
            watchdog = setTimeout(finish, Math.min(60000, (voice.duration || 25) * 2000 + 1800));
          };
          voice.onended = () => { advance(1); finish(); };
          voice.onerror = fallback;
          voice.src = asset(path);
          watchdog = setTimeout(fallback, 2000);
          voice.play().catch(fallback);
        }
        playback?.();
        playback = finish;
        signal.addEventListener('abort', finish, { once: true });
        next();
      });
    }

    document.addEventListener('visibilitychange', sync);
    return {
      unlock, speak, effect,
      stopEffects,
      activate(value) { active = value; if (!active) stopEffects(); sync(); },
      setTheme(next) { theme = next; player?.setTheme(next, 0); },
      setEffects(custom) { effectPaths = { ...window.StorybookData.effects, ...custom }; },
      setMusic(value) { music = value; sync(); },
      setSound(value) {
        sound = value;
        if (!sound) {
          voice.muted = true;
          speaking = false;
          stopEffects();
        } else {
          voice.muted = false;
          speaking = !voice.paused;
        }
        sync();
      }
    };
  }

  function createMotion(canvas) {
    const ctx = canvas.getContext('2d');
    const images = new Map();
    const { width, height } = canvas;
    let scene;
    let resting;
    let active;
    let span;
    let generation = 0;

    function image(path) {
      if (!images.has(path)) {
        const bitmap = new Image();
        bitmap.src = asset(path);
        const ready = bitmap.decode().catch(() => {});
        images.set(path, { bitmap, ready });
      }
      return images.get(path);
    }

    function cel(clip, index, at) {
      const atlas = image(clip.atlas).bitmap;
      if (!atlas.naturalWidth) return;
      const cols = clip.columns || 3;
      const rows = clip.rows || 2;
      const pose = clip.frames ? clip.frames[index] : clip.pose;
      const sw = atlas.naturalWidth / cols;
      const sh = atlas.naturalHeight / rows;
      const [w, h] = [clip.size[0] * width / 100, clip.size[1] * height / 100];
      const [x, y] = [at[0] * width / 100, at[1] * height / 100];
      ctx.drawImage(atlas, pose % cols * sw, Math.floor(pose / cols) * sh, sw, sh, x - w / 2, y - h * .95, w, h);
      canvas.dataset.pose = String(pose);
    }

    function draw(clip = resting, frame = 0, at, onion = false) {
      ctx.clearRect(0, 0, width, height);
      canvas.dataset.frame = clip ? String(frame) : '';
      if (!clip) return;
      if (scene?.plate) {
        const plate = image(scene.plate).bitmap;
        if (plate.naturalWidth) {
          const [x, y, w, h] = scene.plateRect || [0, 0, 100, 100];
          ctx.drawImage(plate, x * plate.naturalWidth / 100, y * plate.naturalHeight / 100,
            w * plate.naturalWidth / 100, h * plate.naturalHeight / 100,
            x * width / 100, y * height / 100, w * width / 100, h * height / 100);
        }
      }
      const point = at || clip.at || clip.from;
      if (onion && frame > 0 && clip.frames) {
        ctx.globalAlpha = .28;
        cel(clip, frame - 1, point);
        ctx.globalAlpha = 1;
      }
      cel(clip, frame, point);
    }

    async function show(next, steps = 0) {
      const now = ++generation;
      active?.();
      scene = next;
      const final = (scene.steps || []).slice(0, steps).map(step => scene.motions?.[step.motion]).filter(clip => clip?.stay).at(-1);
      resting = final ? { ...final, pose: final.frames.at(-1), frames: undefined, at: final.to || final.from } : scene.actor;
      const sources = [scene.plate, resting?.atlas, ...Object.values(scene.motions || {}).map(clip => clip.atlas)].filter(Boolean);
      span = Promise.all([image(scene.image).ready, ...sources.map(path => image(path).ready)]);
      draw();
      await span;
      if (!active && generation === now) draw();
    }

    function plan(id) {
      const clip = scene?.motions?.[id];
      return { clip, count: clip?.frames?.length || 0, fps: clip?.fps || 7 };
    }

    async function play(id, signal) {
      const now = generation;
      await span;
      if (signal.aborted || now !== generation) return;
      active?.();
      const { clip, count, fps } = plan(id);
      if (!count) return;
      return new Promise(resolve => {
        const start = performance.now();
        const length = reduced.matches ? 220 : 1000 * count / fps;
        let raf;
        function end(commit = false) {
          cancelAnimationFrame(raf);
          signal.removeEventListener('abort', stop);
          active = undefined;
          if (commit && clip.stay) resting = { ...clip, pose: clip.frames.at(-1), frames: undefined, at: clip.to || clip.from };
          draw();
          resolve();
        }
        const stop = () => end();
        active = stop;
        function paint(now) {
          const progress = Math.min(1, (now - start) / length);
          if (progress >= 1) return end(true);
          const t = reduced.matches ? .8 : progress;
          const position = clip.to && clip.from.map((value, axis) => value + (clip.to[axis] - value) * t);
          draw(clip, Math.min(count - 1, Math.floor(t * count)), position);
          raf = requestAnimationFrame(paint);
        }
        signal.addEventListener('abort', stop, { once: true });
        paint(start);
      });
    }

    async function preview(id, frame, onion) {
      const now = generation;
      await span;
      if (now !== generation) return 0;
      const { clip, count } = plan(id);
      if (!count) { draw(); return 0; }
      draw(clip, Math.min(frame, count - 1), undefined, onion);
      return count;
    }

    return { show, play, preview };
  }

  window.AdventureMedia = { asset, delay, createSound, createMotion };
})();
