(() => {
  const LIMIT = 140;
  const TAU = Math.PI * 2;
  const random = (min, max) => min + Math.random() * (max - min);
  const particlesBySeason = {
    spring: [['butterfly', 6, '#ffd26a', '#f59bc4', '#8cd7ff', '#bcabfb'], ['berry', 6, '#ec5068', '#fd6d6c'], ['star', 13, '#fffceb', '#ffdb80', '#ffc8e3']],
    summer: [['drop', 14, '#c9f8ff', '#70dffa', '#64b4ff'], ['bubble', 8, '#d0fcff', '#eed9ff', '#9ff2de'], ['star', 6, '#fffbe2', '#d4f8ff']],
    autumn: [['leaf', 23, '#ffe377', '#fba653', '#d6654b', '#ea843b'], ['star', 6, '#fff5d6', '#ffd593']],
    winter: [['snow', 15, '#fff', '#d7fbff', '#e8d6ff'], ['puff', 8, '#f5fcff', '#d4e9ff'], ['star', 8, '#fff9d5', '#f7d8ff', '#beeaff']]
  };

  function ellipse(ctx, x, y, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fill();
  }

  function star(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, -1.2);
    ctx.quadraticCurveTo(.17, -.17, 1, 0);
    ctx.quadraticCurveTo(.17, .17, 0, 1.2);
    ctx.quadraticCurveTo(-.17, .17, -1, 0);
    ctx.quadraticCurveTo(-.17, -.17, 0, -1.2);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
  }

  function butterfly(ctx, flap) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, .24);
      ctx.bezierCurveTo(side * flap * 1.4, .9, side * flap * 1.46, -.96, side * flap * .73, -.83);
      ctx.quadraticCurveTo(side * flap * .31, -1.03, 0, -.13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#593e5c';
    ellipse(ctx, 0, -.04, .10, .54);
  }

  function berry(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, .98);
    ctx.bezierCurveTo(-2.4, -.78, -.26, -1.15, 0, -.58);
    ctx.bezierCurveTo(.26, -1.15, 2.4, -.78, 0, .98);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff6ad';
    ellipse(ctx, -.37, -.12, .09, .13);
    ellipse(ctx, .31, -.07, .09, .13);
    ellipse(ctx, .04, .44, .08, .12);
    ctx.fillStyle = '#467d48';
    ellipse(ctx, 0, -.73, .45, .15);
    ellipse(ctx, .03, -.83, .10, .26);
  }

  function leaf(ctx) {
    ctx.beginPath();
    ctx.moveTo(-.85, .64);
    ctx.quadraticCurveTo(-.92, -.75, .98, -.86);
    ctx.quadraticCurveTo(.68, .86, -.85, .64);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-.98, .84);
    ctx.lineTo(.63, -.61);
    ctx.moveTo(-.19, .17);
    ctx.lineTo(-.28, -.36);
    ctx.stroke();
  }

  function snow(ctx) {
    ctx.strokeStyle = ctx.fillStyle;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = i * TAU / 6;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      ctx.moveTo(0, 0);
      ctx.lineTo(x, y);
      ctx.moveTo(x * .46 - y * .24, y * .46 + x * .24);
      ctx.lineTo(x * .69, y * .69);
      ctx.lineTo(x * .46 + y * .24, y * .46 - x * .24);
    }
    ctx.stroke();
  }

  function draw(ctx, particle, elapsed) {
    const { kind, x, y, color, spin, angle, age, lifetime, size } = particle;
    const alpha = 1 - age / lifetime;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = Math.min(1, alpha * 2);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#50404f6e';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (kind === 'ring') {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, 3 * alpha);
      ctx.beginPath();
      ctx.arc(0, 0, 3 + size * (1 - alpha), 0, TAU);
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.rotate(angle + spin * age);
    ctx.scale(size, size);
    ctx.lineWidth = .13;
    switch (kind) {
      case 'butterfly':
        butterfly(ctx, .42 + .58 * Math.abs(Math.sin((elapsed + angle) * 13)));
        break;
      case 'berry':
        berry(ctx);
        break;
      case 'leaf':
        ctx.scale(.52 + .48 * Math.abs(Math.sin(age * 5 + angle)), 1);
        ctx.strokeStyle = '#955034';
        leaf(ctx);
        break;
      case 'drop':
        ellipse(ctx, 0, 0, .48, .94);
        ctx.fillStyle = '#fff';
        ellipse(ctx, -.17, -.28, .11, .28);
        break;
      case 'bubble':
        ctx.globalAlpha *= .48;
        ellipse(ctx, 0, 0, .94, .94);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#f8feff';
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ellipse(ctx, -.33, -.37, .22, .12);
        break;
      case 'snow':
        snow(ctx);
        break;
      case 'puff':
        ctx.globalAlpha *= .47;
        ellipse(ctx, 0, 0, .72 + age * .5, .67 + age * .45);
        ellipse(ctx, -.63, .22, .6, .52);
        ellipse(ctx, .57, .18, .45, .48);
        break;
      default:
        star(ctx);
        break;
    }
    ctx.restore();
  }

  window.createStorybookParticles = function createStorybookParticles(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return { burst() {} };
    const active = [];
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let height = 0;
    let ratio = 1;
    let frame = 0;
    let previous = 0;

    function resize() {
      const nextWidth = canvas.clientWidth;
      const nextHeight = canvas.clientHeight;
      const nextRatio = Math.min(window.devicePixelRatio || 1, 2);
      if (width === nextWidth && height === nextHeight && ratio === nextRatio) return;
      for (const item of active) {
        item.x *= nextWidth / width;
        item.y *= nextHeight / height;
      }
      width = nextWidth;
      height = nextHeight;
      ratio = nextRatio;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function render(now) {
      const dt = previous ? Math.min(.05, (now - previous) / 1000) : 1 / 60;
      previous = now;
      ctx.clearRect(0, 0, width, height);
      let alive = 0;
      for (const item of active) {
        item.age += dt;
        if (item.age >= item.lifetime) continue;
        item.vy += item.gravity * dt;
        item.x += (item.vx + Math.sin(item.age * 9 + item.angle) * item.sway) * dt;
        item.y += item.vy * dt;
        draw(ctx, item, now / 1000);
        active[alive++] = item;
      }
      active.length = alive;
      frame = alive ? requestAnimationFrame(render) : 0;
      if (!frame) previous = 0;
    }

    function burst(season, point, character = false) {
      resize();
      if (!width || !height) return;
      const x = point.x * width / 100;
      const y = point.y * height / 100;
      const amount = motion.matches ? .36 : 1;
      const unit = Math.max(.68, Math.min(1.6, height / 440));
      const groups = particlesBySeason[season];
      const add = (kind, startX, startY, palette, emphasis = false) => {
        const direction = random(-Math.PI, Math.PI);
        const wind = kind === 'leaf' || kind === 'snow';
        const speed = random(32, emphasis ? 315 : 235) * unit * amount;
        const size = random(3.3, 10.5) * unit * (kind === 'butterfly' || kind === 'leaf' || kind === 'berry' ? 1.32 : 1);
        active.push({
          kind, age: 0, x: startX, y: startY, size, angle: random(-1.1, 1.1),
          color: palette[Math.floor(Math.random() * palette.length)],
          lifetime: random(.6, wind ? 1.9 : 1.35),
          spin: random(-5, 5) * amount, sway: (wind || kind === 'butterfly') ? 54 * amount : 0,
          vx: (Math.cos(direction) * speed + (kind === 'leaf' ? 90 : 0)) * amount,
          vy: kind === 'bubble' ? -random(40, 120) * unit : Math.sin(direction) * speed - (kind === 'snow' ? 8 : 45),
          gravity: (kind === 'bubble' || kind === 'butterfly' ? -24 : wind ? 38 : 150) * unit * amount
        });
      };

      active.push({ kind: 'ring', x, y, size: (character ? 82 : 63) * unit, color: '#fff9d9', age: 0,
        lifetime: .51, vx: 0, vy: 0, angle: 0, spin: 0, gravity: 0, sway: 0 });
      for (const [kind, count, ...palette] of groups) {
        for (let i = 0; i < Math.ceil(count * amount); i++) {
          const drift = (kind === 'snow' || kind === 'leaf') && i % 4 === 0;
          add(kind, drift ? random(width * .04, width * .96) : x, drift ? random(0, height * .26) : y, palette);
        }
      }
      if (character) {
        for (let i = 0; i < Math.ceil(12 * amount); i++) add('star', x, y, ['#fffce8', '#ffe578', '#ffc9e8'], true);
      }
      if (active.length > LIMIT) active.splice(0, active.length - LIMIT);
      if (!frame) frame = requestAnimationFrame(render);
    }

    if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
    else window.addEventListener('resize', resize);
    resize();
    return { burst };
  };
})();
