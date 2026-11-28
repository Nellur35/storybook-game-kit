(() => {
  const patterns = [
    [0, 2, 1, 3, 1, 2, 3, 2],
    [2, 1, 3, 2, 0, 2, 1, 3],
    [1, 3, 2, 1, 2, 0, 3, 1]
  ];
  const pitch = midi => 440 * 2 ** ((midi - 69) / 12);
  const roomLevel = .55;
  const narrationLevel = .35;

  window.createStorybookMusic = function createStorybookMusic(context, destination) {
    const bus = context.createGain();
    bus.gain.value = roomLevel;
    bus.connect(destination);
    const notes = new Map();
    let timer;
    let enabled = false;
    let theme;
    let variant = 0;
    let tickIndex = 0;
    let nextTick = 0;

    function note(midi, start, length, volume, shape) {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = shape;
      oscillator.frequency.value = pitch(midi);
      envelope.gain.setValueAtTime(.0001, start);
      envelope.gain.exponentialRampToValueAtTime(volume, start + .09);
      envelope.gain.exponentialRampToValueAtTime(volume * .58, start + length * .62);
      envelope.gain.exponentialRampToValueAtTime(volume * .24, start + length * .86);
      envelope.gain.exponentialRampToValueAtTime(.0001, start + length);
      oscillator.connect(envelope).connect(bus);
      notes.set(oscillator, envelope);
      oscillator.onended = () => {
        notes.delete(oscillator);
        oscillator.disconnect();
        envelope.disconnect();
      };
      oscillator.start(start);
      oscillator.stop(start + length + .02);
    }

    const arrangements = {
      walk: {
        meter: 4,
        play(tonic, chord, beat, start, bar) {
          note(tonic + chord[0] - 12, start, beat * .95, .125, 'sine');
          note(tonic + chord[2] - 12, start + beat * 2, beat * .8, .083, 'sine');
          const tune = bar % 2 ? [2, 1, 0, 2, 1] : [0, 1, 3, 2, 1];
          for (const [index, offset] of [.14, .67, 1.28, 2.21, 3.18].entries()) {
            const degree = tune[index];
            const key = tonic + chord[degree];
            note(key, start + beat * offset, beat * .57, .085, 'triangle');
            note(key + 12, start + beat * offset, beat * .25, .027, 'sine');
          }
        }
      },
      'music-box': {
        meter: 3,
        play(tonic, chord, beat, start, bar) {
          note(tonic + chord[0] - 12, start, beat * 2.85, .079, 'sine');
          note(tonic + chord[1], start + beat * .46, beat * 2.55, .064, 'sine');
          const melody = bar % 2 ? [[2, .83], [0, 2.02]] : [[3, .13], [1, 1.12], [2, 1.88]];
          for (const [degree, offset] of melody) {
            const key = tonic + chord[degree] + 12;
            note(key, start + beat * offset, beat * .91, .086, 'sine');
            note(key + 19, start + beat * offset, beat * .36, .034, 'sine');
          }
        }
      }
    };

    const scores = {
      harp: { meter: 6, register: 12, voice: 'sine', sparkle: 12, under: [0, 2.8, 5.1],
        lead: [[.14, 0, 1.1], [.92, 1, 1], [1.66, 2, .8], [2.52, 3, 1.3], [3.98, 2, 1.65]] },
      woodwind: { meter: 4, register: 0, voice: 'sine', sparkle: 7, under: [0],
        lead: [[.35, 3, 1.55], [2.01, 2, .86], [2.98, 1, 1]] },
      plucks: { meter: 2, register: 12, voice: 'triangle', sparkle: 12, under: [0, 1.04],
        lead: [[.12, 1, .36], [.56, 3, .39], [.98, 2, .41], [1.52, 0, .42]] },
      lullaby: { meter: 3, register: 0, voice: 'sine', sparkle: 24, under: [0],
        lead: [[.19, 2, 1.9], [1.21, 1, 1.22], [2.21, 0, .73]] },
      march: { meter: 2, register: 0, voice: 'triangle', sparkle: 7, under: [0, .92],
        lead: [[.1, 0, .4], [.52, 0, .4], [1.03, 2, .41], [1.53, 3, .38]] },
      brush: { meter: 4, register: 0, voice: 'sine', sparkle: 12, under: [0, 2.04],
        lead: [[.6, 2, 1.01], [1.77, 1, .48], [2.28, 3, .85], [3.23, 2, .62]] },
      flute: { meter: 6, register: 12, voice: 'sine', sparkle: 19, under: [0, 3.45],
        lead: [[.16, 1, .66], [.91, 0, .7], [1.69, 1, .92], [2.73, 2, .92], [3.78, 3, 1.78]] },
      hammer: { meter: 3, register: 0, voice: 'triangle', sparkle: 19, under: [0, 1.86],
        lead: [[.16, 3, .53], [.96, 2, .42], [1.5, 1, .36], [2.03, 2, .64]] }
    };

    function playScore(score, tonic, chord, beat, start, bar) {
      for (const [index, offset] of score.under.entries()) {
        const held = score.under.length === 1 ? score.meter * .92 : .94;
        const degree = index % 2 === 0 ? 0 : 2;
        note(tonic + chord[degree] - 12, start + offset * beat, beat * held, .091, 'sine');
      }
      for (const [offset, degree, length] of score.lead) {
        const alternate = bar % 2 && degree === 3 ? 2 : degree;
        const key = tonic + chord[alternate] + score.register;
        const when = start + offset * beat;
        note(key, when, beat * length, .069, score.voice);
        note(key + score.sparkle, when, beat * length * .81, .021, 'sine');
      }
    }

    function schedule() {
      if (context.state !== 'running') return;
      const beat = 60 / (theme.bpm + [0, -3, 3][variant]);
      const now = context.currentTime;
      nextTick = Math.max(nextTick, now + .025);
      // Schedule each bar as a low bass, a staggered chord and a short answer.
      if (nextTick > now + .30) return;
      const bar = tickIndex++;
      const chord = theme.chords[bar % theme.chords.length];
      const tonic = theme.tonic + [0, 0, 2][variant];
      const arrangement = arrangements[theme.arrangement];
      if (arrangement) {
        arrangement.play(tonic, chord, beat, nextTick, bar);
        nextTick += beat * arrangement.meter;
        return;
      }
      const score = scores[theme.arrangement];
      if (score) {
        playScore(score, tonic, chord, beat, nextTick, bar);
        nextTick += beat * score.meter;
        return;
      }
      const motif = patterns[variant];
      note(tonic + chord[0] - 12, nextTick, beat * 4.2, .112, 'sine');
      [1, 2, 3].forEach((degree, index) => {
        note(tonic + chord[degree], nextTick + beat * (.17 + index * .20), beat * 3.8, .067, 'sine');
      });
      const lead = motif[(bar * 2) % motif.length];
      const answer = motif[(bar * 2 + 1) % motif.length];
      note(tonic + chord[lead] + 12, nextTick + beat * 1.05, beat * 1.95, .074, 'triangle');
      if ((bar + variant) % 3 !== 1) {
        note(tonic + chord[answer] + 12, nextTick + beat * 2.55, beat * 1.55, .061, 'sine');
      }
      nextTick += beat * 4;
    }

    function halt() {
      clearInterval(timer);
      timer = undefined;
      const now = context.currentTime;
      for (const [oscillator, envelope] of notes) {
        envelope.gain.cancelScheduledValues(now);
        envelope.gain.setTargetAtTime(.0001, now, .038);
        oscillator.stop(now + .16);
      }
    }

    function start() {
      if (!enabled || !theme || timer) return;
      nextTick = context.currentTime + .12;
      schedule();
      timer = setInterval(schedule, 120);
    }

    return {
      setTheme(next, take) {
        if (theme === next && take === variant) return;
        halt();
        theme = next;
        variant = take % patterns.length;
        tickIndex = 0;
        start();
      },
      setEnabled(value) {
        if (enabled === value) return;
        enabled = value;
        if (enabled) start();
        else halt();
      },
      setDucked(value, quietLevel = narrationLevel) {
        const now = context.currentTime;
        bus.gain.cancelScheduledValues(now);
        bus.gain.setTargetAtTime(value ? quietLevel : roomLevel, now, value ? .065 : .25);
      }
    };
  };
})();
