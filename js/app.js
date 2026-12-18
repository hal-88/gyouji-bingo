// 行事予定ビンゴ：画面の切りかえ・ルール・待ち時間・抽選
(() => {
  const CFG = window.BINGO_CONFIG;
  // 出やすさ＝年に何回あったか（count）。書いていない行事は、あった月の数
  const EVENTS = window.BINGO_EVENTS.map(e => ({ ...e, count: e.count || e.months.length }));
  // カードのまん中のマスの行事（events.js の first: true）。1球目でかならず出る、にじ色の玉
  const FIRST = EVENTS.find(e => e.first);
  const NIJI = 'niji', NIJI_COLORS = ['#ff857c', '#ffb979', '#ffe479', '#82dc9c', '#80d4ff', '#7782d9', '#cb8aec'];   // 字が読みやすいように少しうすい7色（12/14 ゆぐ）
  const NIJI_KOI = ['#ff3324', '#ff8a1f', '#ffd21f', '#2fc45a', '#2bb8ff', '#1c2fbf', '#a83ce0'];   // 紙ふぶき用のこい7色（うすい放射線の上でも見えるように）
  const STORE = 'gyouji-bingo-v1';
  const $ = s => document.querySelector(s);

  // ---------- 設定の文字を入れる ----------
  document.querySelectorAll('[data-cfg]').forEach(el => { el.textContent = CFG[el.dataset.cfg] || ''; });
  document.title = `${CFG.title}｜${CFG.school}`;

  const fmtMonths = ms => ms.join('・') + '月';
  const rand = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // ---------- 画面の切りかえ ----------
  const SCREENS = ['top', 'rules', 'wait', 'draw'];
  let current = '';
  function show(name) {
    if (!SCREENS.includes(name)) name = 'top';
    current = name;
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + name));
    document.querySelectorAll('.menu [data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === name));
    if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
    if (name === 'wait') Wait.layout();
    if (name === 'draw') Draw.refit();
  }
  document.addEventListener('click', e => {
    const go = e.target.closest('[data-go]');
    if (go) show(go.dataset.go);
    const btn = e.target.closest('button');
    if (btn) btn.blur();               // スペースキーでボタンが2回押されないように
  });

  // ---------- マウスを止めると操作ボタンをかくす ----------
  let idleTimer;
  function wake() {
    document.body.classList.remove('idle', 'hide-cursor');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => document.body.classList.add('idle', 'hide-cursor'), 2500);
  }
  document.addEventListener('mousemove', wake);
  document.addEventListener('pointerdown', wake);
  wake();

  // ---------- 音（ファイルなし・その場で作る） ----------
  const Sound = (() => {
    let ctx, noise, on = true;
    const ac = () => {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    };
    function hit(freq = 1800, vol = .35, len = .06) {
      if (!on) return;
      const c = ac(), t = c.currentTime;
      const src = c.createBufferSource(); src.buffer = noise;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 1.2;
      const g = c.createGain();
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
      src.connect(bp).connect(g).connect(c.destination);
      src.start(t); src.stop(t + len + .02);
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'triangle'; o.frequency.value = 820;
      og.gain.setValueAtTime(vol * .5, t); og.gain.exponentialRampToValueAtTime(.001, t + .04);
      o.connect(og).connect(c.destination); o.start(t); o.stop(t + .05);
    }
    function fanfare() {
      if (!on) return;
      const c = ac(), t = c.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'triangle'; o.frequency.value = f;
        const s = t + i * .07;
        g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(.18, s + .02);
        g.gain.exponentialRampToValueAtTime(.001, s + 1.6);
        o.connect(g).connect(c.destination); o.start(s); o.stop(s + 1.7);
      });
      // 出たしゅんかんの「ドン」（低い太鼓）
      const k = c.createOscillator(), kg = c.createGain();
      k.type = 'sine'; k.frequency.setValueAtTime(160, t); k.frequency.exponentialRampToValueAtTime(48, t + .22);
      kg.gain.setValueAtTime(.55, t); kg.gain.exponentialRampToValueAtTime(.001, t + .32);
      k.connect(kg).connect(c.destination); k.start(t); k.stop(t + .34);
      const src = c.createBufferSource(); src.buffer = noise;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5000;
      const g = c.createGain();
      g.gain.setValueAtTime(.3, t); g.gain.exponentialRampToValueAtTime(.001, t + 1.2);
      src.connect(hp).connect(g).connect(c.destination); src.start(t); src.stop(t + 1.3);
    }
    // 玉がマシンに入る「ポン」（入るたびに少しずつ高くなる）
    function pon(i = 0) {
      if (!on) return;
      const c = ac(), t = c.currentTime, f = 392 * Math.pow(2, (i % 13) / 12);
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.7, t + .07);
      g.gain.setValueAtTime(.2, t); g.gain.exponentialRampToValueAtTime(.001, t + .13);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + .14);
    }
    return {
      hit, fanfare, pon,
      toggle() { on = !on; return on; },
      unlock() { ac(); },
    };
  })();
  $('#sound-btn').addEventListener('click', e => { e.target.textContent = Sound.toggle() ? '音 ON' : '音 OFF'; });
  $('#full-btn').addEventListener('click', toggleFull);
  function toggleFull() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  }

  // ---------- ルール ----------
  const Rules = (() => {
    // 5×5 のカードの形（ならべ方の例。本番はチームの自由）：1＝左上の横長、2＝右上のたて長、3＝左下のたて長、4＝右下の横長、0＝まん中のフリー
    const CARD = [1, 1, 1, 2, 2, 1, 1, 1, 2, 2, 3, 3, 0, 2, 2, 3, 3, 4, 4, 4, 3, 3, 4, 4, 4];
    // まん中のマス：「忘年会」（1球目で出るので、3枚目の絵ではまだ〇なし・4枚目で〇）
    const CENTER = FIRST ? FIRST.name : 'フリー';
    const FREE = `<div class="free hit">${CENTER}</div>`, FREE0 = FIRST ? `<div class="free">${CENTER}</div>` : FREE;
    // 2×3 の紙の絵：2マスだけ、はじめから行事が書いてある（年1回と年2〜3回が1つずつ）
    const cells6 = (at, at2) => Array.from({ length: 6 }, (_, i) => i === at || i === at2 ? '<div class="pre">書いて<br>ある</div>' : '<div>？</div>').join('');
    const slides = [
      {
        step: 'その1', h: '4人で<br>1チームになろう',
        p: `全部で <strong>${CFG.teams}チーム</strong>。<br>チームで力を合わせてビンゴをめざします。`,
        pic: '<div class="pic-team"><i></i><i></i><i></i><i></i></div>',
      },
      {
        step: 'その2', h: '2×3の紙に<br>行事を書こう',
        p: '1人1枚。<strong>行事</strong>が2つ書いてあります。<br><strong>4月〜12月</strong>の行事を思い出して、<br>あと4つ書こう。<br>同じ行事が入らないように相談してね。',
        pic: `<div class="pic-two"><div><div class="sheet tilt"><div class="paper paper-yoko">${cells6(4, 0)}</div></div><b>横長</b></div><div><div class="sheet"><div class="paper paper-tate">${cells6(1, 4)}</div></div><b>たて長</b></div></div>`,
      },
      {
        step: 'その3', h: '4枚を台紙に<br>貼ったら完成',
        p: '4人の紙を <strong>パズルみたいに</strong> 貼ると、<br>5×5の <strong>ビンゴカード</strong> のできあがり。<br>紙の入れ方は <strong>チームの自由</strong>。<br>' + (FIRST ? `まん中のマスは <strong>${CENTER}</strong>。` :   // 1球目に出ることは言わない（12/14 ゆぐ）
 'まん中は、はじめから〇の <strong>フリー</strong>。'),
        pic: `<div class="sheet"><div class="paper paper-55">${CARD.map(q => q ? `<div class="q${q}"></div>` : FREE0).join('')}</div></div>`,
      },
      {
        step: 'その4', h: '画面に出た行事に<br>〇をつけよう',
        p: '<strong>何回もあった行事ほど出やすい</strong>！<br>（毎月ある行事は出やすく、<br>1回だけの行事はレア）<br>1回出た行事は、もう出ません。',
        pic: `<div class="sheet"><div class="paper paper-55">${CARD.map((q, i) => q ? `<div class="${[1, 8, 15, 19, 22].includes(i) ? 'hit' : ''}"></div>` : FREE).join('')}</div></div>`,
      },
      {
        step: 'その5', h: 'そろったら<br>「ビンゴ！」',
        p: 'たて・よこ・ななめ、<br>1列そろったら大きな声で！<br>書き方がちょっとちがっても、<br><strong>司会がOKならOK</strong>。',
        pic: '<div class="pic-bingo"><div class="big-word">ビンゴ！</div></div>',
      },
    ];
    const box = $('.rule-slides');
    box.innerHTML = slides.map(s => `
      <div class="rule-slide">
        <div class="rule-text"><span class="rule-step">${s.step}</span><h2>${s.h}</h2><p>${s.p}</p></div>
        <div class="rule-pic">${s.pic}</div>
      </div>`).join('');
    let i = 0;
    function go(n) {
      i = Math.max(0, Math.min(slides.length - 1, n));
      box.querySelectorAll('.rule-slide').forEach((el, k) => el.classList.toggle('show', k === i));
      $('#rule-no').textContent = `${i + 1}／${slides.length}`;
      $('#rule-prev').disabled = i === 0;
      $('#rule-next').textContent = i === slides.length - 1 ? '待ち時間へ' : 'つぎへ';
    }
    $('#rule-prev').addEventListener('click', () => go(i - 1));
    $('#rule-next').addEventListener('click', () => { if (i === slides.length - 1) show('wait'); else go(i + 1); });
    go(0);
    return { next: () => $('#rule-next').click(), prev: () => go(i - 1) };
  })();

  // ---------- 待ち時間（行事がずらーっと流れる） ----------
  const Wait = (() => {
    const LANES = 3, FACTOR = [1, .78, 1.18];
    const lanesBox = $('.wait-lanes'), curtain = $('.wait-curtain');
    let playing = false, level = 3, offsets = [0, 0, 0], blockH = [0, 0, 0], last = 0, built = false;

    function build() {
      const list = shuffle(EVENTS.filter(e => !e.first));   // まん中の「忘年会」は流さない（マスに書かないように）
      const lanes = Array.from({ length: LANES }, () => []);
      list.forEach((e, k) => lanes[k % LANES].push(e));
      lanesBox.innerHTML = lanes.map(items => {
        const block = `<div class="lane-block">${items.map(e =>
          `<div class="lane-item"><b>${e.name}</b></div>`).join('')}</div>`;
        return `<div class="lane"><div class="lane-inner">${block.repeat(3)}</div></div>`;
      }).join('');
      built = true;
    }
    // 長い名前（10〜11文字）は「…」で切らずに、1行に入るところまで字を小さくする
    function fitNames() {
      const items = [...lanesBox.querySelectorAll('.lane-item b')];
      items.forEach(b => { b.style.fontSize = ''; });
      const sizes = items.map(b => {
        const cs = getComputedStyle(b), pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
        const room = b.clientWidth - pad, need = b.scrollWidth - pad;
        return need > room && room > 0 ? parseFloat(cs.fontSize) * room / need * .97 : 0;
      });
      items.forEach((b, k) => { if (sizes[k]) b.style.fontSize = sizes[k] + 'px'; });
    }
    function layout() {
      if (!built) build();
      fitNames();
      lanesBox.querySelectorAll('.lane-inner').forEach((inner, k) => {
        blockH[k] = inner.firstElementChild.offsetHeight;
        offsets[k] = (k * blockH[k] / 3) % (blockH[k] || 1);   // 3列がそろわないように少しずらす
        inner.style.transform = `translateY(${-offsets[k]}px)`;
      });
    }
    function frame(t) {
      if (!playing) return;
      const dt = Math.min(.05, (t - last) / 1000); last = t;
      const v = innerHeight * .028 * level;                   // 1秒に進むはやさ
      lanesBox.querySelectorAll('.lane-inner').forEach((inner, k) => {
        if (!blockH[k]) return;
        offsets[k] = (offsets[k] + v * FACTOR[k] * dt) % blockH[k];
        inner.style.transform = `translateY(${-offsets[k]}px)`;
      });
      requestAnimationFrame(frame);
    }
    function setPlaying(p) {
      playing = p;
      $('#wait-play').textContent = p ? '止める' : '流す';
      if (p) { curtain.classList.add('off'); last = performance.now(); requestAnimationFrame(frame); }
    }
    function setLevel(n) { level = Math.max(1, Math.min(5, n)); $('#wait-speed').textContent = 'はやさ ' + level; }
    function hide() { setPlaying(false); curtain.classList.remove('off'); }

    $('#wait-play').addEventListener('click', () => setPlaying(!playing));
    $('#wait-slow').addEventListener('click', () => setLevel(level - 1));
    $('#wait-fast').addEventListener('click', () => setLevel(level + 1));
    $('#wait-hide').addEventListener('click', hide);
    addEventListener('resize', () => { if (current === 'wait') layout(); });
    if (document.fonts) document.fonts.ready.then(() => { if (current === 'wait') layout(); });   // 文字（フォント）が届いてから合わせ直す
    return { layout, toggle: () => setPlaying(!playing), faster: () => setLevel(level + 1), slower: () => setLevel(level - 1), hide };
  })();

  // ---------- ビンゴマシン（かごの中で玉がころがる。絵は canvas にかく） ----------
  // 長さの単位は u（画面の幅の1%）。かごを正面から見た形で、ハンドルを回すと玉が持ち上がって落ちる
  const Machine = (() => {
    const cv = $('#machine'), cx = cv.getContext('2d');
    const W = 44, H = 40, CX = 22, CY = 17, R = 13.2, G = 420;
    const KON = '#1c2fbf', SHU = '#ff3324', KI = '#ffd21f';
    const RAIL = [[21, 32.4], [7.6, 35], [4.6, 35], [4.6, 33.2]]; // 出口のレールと受け皿
    const W0 = 5, W1 = 16, SPIN = 3;   // 回す速さ（はじめ→おわり）と時間。3秒でちょうど5周する
    const SLIP = .8, GRIP = 12, HOLD = .62;   // 玉の回り方：かごの何倍の速さか・ついていく強さ・外へはりつかない強さ
    let balls = [], r = 1.2, ang = -.6, omega = 0, out = null, turning = false, spinT0 = 0, prog = 0, sig = '';
    let raf = 0, last = 0, awakeUntil = 0, lastClick = 0, silent = false;

    const radiusFor = n => Math.min(1.45, R * Math.sqrt(.34 / Math.max(n, 1)));
    function click(v) {
      if (silent) return;
      const now = performance.now();
      if (now - lastClick < 42) return;
      lastClick = now;
      Sound.hit(1500 + Math.random() * 1500, Math.min(.2, v / 170), .03);
    }
    function step(dt) {
      if (!turning) omega += (0 - omega) * Math.min(1, dt * 4);   // 止めるときはすーっとおそくなる
      ang += omega * dt;
      // かべが玉を運ぶ速さ。速すぎると玉がかべにはりつくので、落ちてくる速さでおさえる
      // 玉はかごの針金に運ばれて、かごと同じ向きに回る（かごの SLIP 倍の速さ。少しおくれてついていく）。
      // おそいうちは横まで持ち上がって落ちる。速くなると上をこえて、かごをぐるぐる回る
      const we = omega * SLIP, carry = we * R, moving = Math.abs(omega) > .3;
      for (const b of balls) {
        b.vy += G * dt;
        if (moving) {
          const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d, tx = -ny, ty = nx;
          let vt = b.vx * tx + b.vy * ty;
          const add = (we * d - vt) * Math.min(1, dt * GRIP);
          b.vx += add * tx; b.vy += add * ty; vt += add;
          // 回る玉が外へはりつきっぱなしにならないように、内がわへ引く（本物より弱い遠心力にする）
          const pull = HOLD * vt * vt / d * dt;
          b.vx -= nx * pull; b.vy -= ny * pull;
        }
        b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.vx / r * dt;
      }
      for (let it = 0; it < 2; it++) {
        for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
          const a = balls[i], b = balls[j], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, m = 2 * r;
          if (d2 >= m * m || d2 === 0) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, ov = (m - d) / 2;
          a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv < 0) {
            const p = -1.25 * rv / 2;
            a.vx -= p * nx; a.vy -= p * ny; b.vx += p * nx; b.vy += p * ny;
            if (rv < -16) click(-rv);
          }
        }
        for (const b of balls) {
          const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy), lim = R - r - .3;
          if (d <= lim) continue;
          const nx = dx / d, ny = dy / d;
          b.x = CX + nx * lim; b.y = CY + ny * lim;
          const vn = b.vx * nx + b.vy * ny;
          if (vn > 0) { b.vx -= 1.3 * vn * nx; b.vy -= 1.3 * vn * ny; if (vn > 16) click(vn); }
          const tx = -ny, ty = nx, vt = b.vx * tx + b.vy * ty, k = Math.min(1, dt * 9);
          b.vx += (carry - vt) * k * tx; b.vy += (carry - vt) * k * ty;
        }
      }
    }
    // 出口から出た玉：かごの下 → レールをころがる → 受け皿で止まる
    function railY(x) { return (x > 7.6 ? 32.4 + (21 - x) * (2.6 / 13.4) : 35) - (r + .45) * 1.02; }
    const trayX = () => 4.6 + .45 + r + .1;
    function moveOut(dt) {
      out.t = Math.min(1, out.t + dt / .6);
      const px = out.x;
      if (out.t < .22) {
        const e = (out.t / .22) ** 2;
        out.x = out.x0 + (20.6 - out.x0) * e; out.y = out.y0 + (railY(20.6) - out.y0) * e;
      } else {
        const e = ((out.t - .22) / .78) ** 1.7;
        out.x = 20.6 + (trayX() - 20.6) * e; out.y = railY(out.x);
      }
      out.rot += (out.x - px) / r;
    }

    const disc = (x, y, rad, c) => { cx.fillStyle = c; cx.beginPath(); cx.arc(x, y, rad, 0, 7); cx.fill(); };
    const ring = (x, y, rad, c, w) => { cx.strokeStyle = c; cx.lineWidth = w; cx.beginPath(); cx.arc(x, y, rad, 0, 7); cx.stroke(); };
    const line = (pts, c, w) => { cx.strokeStyle = c; cx.lineWidth = w; cx.beginPath(); pts.forEach(([x, y], i) => i ? cx.lineTo(x, y) : cx.moveTo(x, y)); cx.stroke(); };
    function drawBall(b) {
      if (b.c === NIJI) {   // にじ色の玉：7色に切り分けたビーチボールの形（ころがると回って見える）
        const n = NIJI_COLORS.length, step = Math.PI * 2 / n;
        disc(b.x, b.y, r, KON);
        NIJI_COLORS.forEach((c, i) => {
          cx.fillStyle = c; cx.beginPath(); cx.moveTo(b.x, b.y);
          cx.arc(b.x, b.y, r - .16, b.rot + i * step, b.rot + (i + 1) * step + .03); cx.fill();
        });
        disc(b.x, b.y, r * .3, '#fff');
        return;
      }
      disc(b.x, b.y, r, KON); disc(b.x, b.y, r - .16, b.c);
      // ビンゴ玉の白い丸じるし（ころがると回って見える）
      disc(b.x + Math.cos(b.rot) * r * .3, b.y + Math.sin(b.rot) * r * .3, r * .42, b.c === '#ffffff' ? KON : '#fff');
    }
    function draw() {
      const w = Math.round(cv.clientWidth * devicePixelRatio);
      if (!w) return;
      if (cv.width !== w) { cv.width = w; cv.height = Math.round(w * H / W); }
      const k = cv.width / W;
      cx.setTransform(k, 0, 0, k, 0, 0); cx.clearRect(0, 0, W, H);
      cx.lineCap = 'round'; cx.lineJoin = 'round';
      // 台（A の形の足と土台）
      line([[CX, CY], [10.5, 36]], KON, 1.5); line([[CX, CY], [33.5, 36]], KON, 1.5); line([[8.4, 36.2], [35.6, 36.2]], KON, 1.7);
      // かご：青いベタのかげ → 白い中 → 玉 → 前の針金
      disc(CX + 1.1, CY + 1.4, R + .75, KON); disc(CX, CY, R + .75, '#fff');
      balls.forEach(drawBall);
      cx.strokeStyle = KON; cx.lineWidth = .15; cx.beginPath();
      for (let i = 0; i < 8; i++) {   // 針金は8本（多いと、速く回したとき止まって見える）
        const a = ang + i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
        cx.moveTo(CX + c * 1.8, CY + s * 1.8); cx.lineTo(CX + c * R, CY + s * R);
      }
      cx.stroke();
      ring(CX, CY, R * .38, KON, .15); ring(CX, CY, R * .7, KON, .15); ring(CX, CY, R + .3, KON, .9);
      // じくとハンドル（赤いにぎり）
      const hx = CX + Math.cos(ang) * 6.4, hy = CY + Math.sin(ang) * 6.4;
      line([[CX, CY], [hx, hy]], '#fff', 2); line([[CX, CY], [hx, hy]], KON, 1.2);
      disc(CX, CY, 2, KON); disc(CX, CY, .8, '#fff');
      disc(hx, hy, 1.9, KON); disc(hx, hy, 1.5, '#fff'); disc(hx, hy, 1.1, SHU);
      // 出口のレールと受け皿
      line(RAIL, KON, .9);
      if (out) drawBall(out);
    }
    function frame(t) {
      raf = 0;
      const dt = Math.min(.034, Math.max(.001, (t - last) / 1000)); last = t;
      if (turning) { prog = Math.min(1, (t - spinT0) / (SPIN * 1000)); omega = W0 + (W1 - W0) * prog; }
      step(dt / 2); step(dt / 2);
      if (out && out.t < 1) moveOut(dt);
      draw();
      if (t < awakeUntil || turning) raf = requestAnimationFrame(frame);
    }
    function wake(ms) {
      awakeUntil = Math.max(awakeUntil, performance.now() + ms);
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    }
    function newBall(c, top) {
      const a = Math.random() * 6.28, d = Math.random() * (R - r - 1);
      return top
        ? { x: CX + (Math.random() - .5) * 3, y: CY - R + r + 1.4, vx: (Math.random() - .5) * 16, vy: 26, rot: a, c }
        : { x: CX + Math.cos(a) * d, y: CY + Math.abs(Math.sin(a)) * d * .9, vx: 0, vy: 0, rot: a, c };
    }
    return {
      // 玉を colors（色のならび）のとおりにそろえる（かくれている間に作り直す。先に計算して、底に落ちついた形で出す）
      setBalls(colors) {
        const s = colors.slice().sort().join();
        if (s === sig && balls.length === colors.length && !out) { draw(); return; }
        sig = s; out = null; r = radiusFor(colors.length);
        balls = colors.map(c => newBall(c, false));
        silent = true; const o = omega, tn = turning; omega = 0; turning = false; prog = 0;
        for (let i = 0; i < 360; i++) step(1 / 120);
        balls.forEach(b => { b.vx = b.vy = 0; });
        omega = o; turning = tn; silent = false;
        draw();
      },
      // 玉を入れる演出用：からにして、玉の大きさだけ決めておく
      empty(n) { balls = []; out = null; sig = ''; r = radiusFor(n); draw(); },
      add(c) { balls.push(newBall(c, true)); sig = ''; wake(2600); },
      count: () => balls.length,
      radius: () => r,
      // だんだん速く回す（SPIN 秒で5周）／止める
      spin(on) { turning = on; if (on) { spinT0 = performance.now(); prog = 0; } wake(on ? SPIN * 1000 + 400 : 2600); },
      spinMs: SPIN * 1000,
      // 色 c の玉を1つ出口から出す（その色でいちばん下にある玉）
      release(c) {
        if (!balls.length) return;
        const same = balls.filter(b => b.c === c), pool = same.length ? same : balls;
        const b = pool.reduce((m, x) => (x.y > m.y ? x : m));
        balls.splice(balls.indexOf(b), 1); sig = '';
        out = { x: CX, y: CY + R - r - .3, x0: CX, y0: CY + R - r - .3, rot: b.rot, c, t: 0 };
        wake(2600);
      },
      hideOut() { out = null; draw(); },
      redraw: draw,
    };
  })();

  // ---------- 抽選 ----------
  const Draw = (() => {
    const nameEl = $('#draw-name'), monthsEl = $('#draw-months'), stage = $('#draw-stage'), ball = $('#draw-ball');
    const MONTHS = [4, 5, 6, 7, 8, 9, 10, 11, 12];
    const scr = $('#screen-draw');
    let focusTimer;
    const byName = Object.fromEntries(EVENTS.map(e => [e.name, e]));
    // 玉の色は出やすさ（年に何回あったか）で決める：年1回＝赤、年2〜3回＝水色、年4回以上＝白
    // まん中のマスの行事（忘年会）だけ、にじ色
    const tierColor = e => (e.first ? NIJI : e.count >= 4 ? '#ffffff' : e.count >= 2 ? '#2bb8ff' : '#ff3324');
    // 大きな玉に色をつける（にじ色は CSS の [data-niji] がかく）
    const paint = c => { ball.style.background = c === NIJI ? '' : c; ball.toggleAttribute('data-niji', c === NIJI); };
    const leftColors = () => shuffle(EVENTS.filter(e => !drawn.includes(e.name)).map(tierColor));
    // loaded：玉をマシンに入れ終わったか（入れる演出は最初の1回だけ）
    let drawn = [], loaded = false, spinning = false, loading = false, loadRun = 0;
    try { const s = JSON.parse(localStorage.getItem(STORE)) || {}; drawn = s.drawn || []; loaded = !!s.loaded; } catch { drawn = []; }
    drawn = drawn.filter(n => byName[n]);
    if (drawn.length) loaded = true;
    const save = () => localStorage.setItem(STORE, JSON.stringify({ drawn, loaded }));

    function fit() {
      nameEl.style.fontSize = '';
      const max = stage.clientWidth, w = nameEl.offsetWidth;   // 玉より少し広いところまで。長い名前は字を小さくする
      if (w > max) {
        const px = parseFloat(getComputedStyle(nameEl).fontSize);
        nameEl.style.fontSize = (px * max / w) + 'px';
      }
      placeMonths();
      fitTable();
    }
    // 「○月の行事」の札は、名前の下と玉のいちばん下の、ちょうどまん中に置く（名前の場所は動かさない。12/12 ゆぐ「間が等しくなるぐらいまで」）
    function placeMonths() {
      const ink = parseFloat(getComputedStyle(nameEl).fontSize) * 0.14;   // 字の下にある見えないすきま（行の高さのぶん）
      const above = monthsEl.offsetTop - (nameEl.offsetTop + nameEl.offsetHeight) + ink;
      const below = stage.clientHeight - (monthsEl.offsetTop + monthsEl.offsetHeight);
      monthsEl.style.translate = `0 ${Math.max(0, (below - above) / 2)}px`;
    }
    // 年間行事予定表が下にはみ出すときは、いちばん背の高い段から字を1段階ずつ小さくする
    const SIZES = ['', ' d2', ' d3', ' d4'];
    function fitTable() {
      const box = $('#history'), rows = [...box.children];
      const setLv = (r, lv) => { r.dataset.lv = lv; r.className = 'row' + SIZES[lv]; };
      rows.forEach(r => setLv(r, +r.dataset.base));
      for (let i = 0; i < 30 && box.scrollHeight > box.clientHeight + 1; i++) {
        const tall = rows.filter(r => +r.dataset.lv < SIZES.length - 1).sort((a, b) => b.offsetHeight - a.offsetHeight)[0];
        if (!tall) break;
        setLv(tall, +tall.dataset.lv + 1);
      }
    }
    function showName(text, cls) {
      nameEl.className = 'draw-name' + (cls ? ' ' + cls : '');
      ball.className = 'ball' + (cls ? ' ' + cls : '');
      nameEl.textContent = text;
      fit();
    }
    function showMonths(e) {
      monthsEl.textContent = e ? e.first ? 'カードのまん中に〇をつけよう' : (e.count > 1 ? `${fmtMonths(e.months)}　年${e.count}回` : `${fmtMonths(e.months)}の行事`) : '';
      placeMonths();
    }
    function render() {
      const left = EVENTS.length - drawn.length;
      $('#draw-no').textContent = `${drawn.length}球目`;
      $('#draw-left').textContent = `のこり ${left}`;
      $('#draw-badge').textContent = drawn.length ? `${drawn.length}球目` : '';
      // 年間行事予定表：出た行事を、その行事があった月の段ぜんぶに書く。いちばん新しい行事に赤ペンの丸
      const newest = drawn[drawn.length - 1];
      $('#history').innerHTML = MONTHS.map(m => {
        const list = drawn.filter(n => byName[n].months.includes(m));
        const len = list.reduce((sum, n) => sum + n.length + 1.2, 0);
        const base = len * 1.9 <= 38 ? 0 : len * 1.45 <= 74 ? 1 : 2;   // まず文字の数で大きさを決める（0＝ふつう／1＝d2／2＝d3）
        return `<div class="row${SIZES[base]}" data-base="${base}" data-lv="${base}"><b>${m}月</b><p>${list.map(n =>
          `<span${n === newest ? ' class="maru"' : ''}>${n}</span>`).join('')}</p></div>`;
      }).join('');
      fitTable();
      // 玉の色の見方：にじ色の行は、忘年会が出るまでだけ見せる
      $('#legend-niji').style.display = FIRST && !drawn.includes(FIRST.name) ? '' : 'none';
      $('#draw-go').disabled = left === 0;
      $('#draw-go').textContent = left === 0 ? 'ぜんぶ出たよ' : loading ? 'とばす' : loaded ? 'まわす' : '玉を入れる';
    }
    function showLast() {
      clearTimeout(focusTimer); scr.classList.remove('focus', 'tame', 'niji');
      const e = byName[drawn[drawn.length - 1]];
      Machine.setBalls(loaded ? leftColors() : []);
      paint(e ? tierColor(e) : '');
      // 出た行事があるときは大きな赤い玉、まだのときはビンゴマシンを見せる
      scr.classList.toggle('mc', !e);
      if (e) { showName(e.name, 'pop'); showMonths(e); }
      else { showName('', 'idle'); showMonths(null); }
    }
    // のこりの行事から、回数が多いほど出やすく1つえらぶ。ただし「忘年会」（first）がまだなら、かならずそれ（＝1球目）
    function pick() {
      const pool = EVENTS.filter(e => !drawn.includes(e.name));
      const first = pool.find(e => e.first);
      if (first) return first;
      let r = rand(pool.reduce((s, e) => s + e.count, 0));
      for (const e of pool) { if (r < e.count) return e; r -= e.count; }
      return pool[pool.length - 1];
    }
    // 出たしゅんかんの「ピカッ」と集中線（アニメーションを最初からやり直す）
    function fx(noFlash) {
      (noFlash ? ['#draw-shuchu'] : ['#draw-flash', '#draw-shuchu']).forEach(sel => { const el = $(sel); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); });
    }
    // 最初の1回：行事の名前を書いた玉を、1つずつマシンに入れる（はじめはゆっくり、だんだん速く）
    function load() {
      // にじ色の「忘年会」はいちばん最初に入れる（ゆっくり見せる3このうちの1こ目）
      const run = ++loadRun, order = FIRST ? [FIRST, ...shuffle(EVENTS.filter(e => !e.first))] : shuffle(EVENTS), total = order.length;
      const box = $('#draw-loader'), cnt = $('#load-count b');
      loading = true; render();
      clearTimeout(focusTimer); scr.classList.add('focus', 'mc', 'loading');
      Machine.empty(total); cnt.textContent = '0';
      const u = scr.clientWidth / 100;
      let i = 0, gap = 520;
      function landed(idx) {
        Machine.add(tierColor(order[idx])); Sound.pon(idx);
        cnt.textContent = Machine.count();
        if (Machine.count() >= total) finish();
      }
      function finish() {
        if (run !== loadRun) return;
        loadRun++;                               // これ以降に着いた玉は数えない
        box.innerHTML = '';
        while (Machine.count() < total) Machine.add(tierColor(order[Machine.count()]));
        cnt.textContent = total;
        loaded = true; save();
        box.classList.add('done'); Sound.fanfare();
        setTimeout(() => {
          box.classList.remove('done'); scr.classList.remove('focus', 'loading');
          loading = false; render();
        }, 1500);
      }
      skipLoad = finish;
      (function next() {
        if (run !== loadRun || i >= total) return;
        // はじめの3こはゆっくり、4〜10こ目はだんだん速く、11こ目からはさらに高速（12/14 ゆぐ）
        const idx = i++, slow = idx < 3, fast = idx >= 10, name = order[idx].name;
        const pop = slow ? 160 : fast ? 40 : 80, hold = slow ? 520 : fast ? 10 : 40, fly = slow ? 420 : fast ? 220 : 300;
        const el = document.createElement('div');
        el.className = 'lb'; el.textContent = name;
        const c = tierColor(order[idx]);
        if (c === NIJI) el.classList.add('niji');
        else { el.style.background = c; el.style.color = c === '#ff3324' ? '#fff' : 'var(--kon)'; }
        el.style.fontSize = `calc(var(--u)*${Math.min(3.4, 14.5 / name.length).toFixed(2)})`;
        box.appendChild(el);
        // 左で名前を見せてから、山なりにかごの上へ投げ入れる（横はまっすぐ、たては上がって落ちる）
        const d0 = pop + hold, end = Machine.radius() * 2 / 18;
        el.animate([{ scale: 0 }, { scale: 1.12, offset: .7 }, { scale: 1 }], { duration: pop, easing: 'ease-out' });
        el.animate([{ translate: '0 0' }, { translate: `${27 * u}px 0` }], { duration: fly, delay: d0, fill: 'forwards' });
        el.animate([
          { transform: 'translateY(0) scale(1)', easing: 'cubic-bezier(.2,.7,.5,1)' },
          { transform: `translateY(${-17 * u}px) scale(.42)`, easing: 'cubic-bezier(.5,0,.9,.6)', offset: .55 },
          { transform: `translateY(${-8.6 * u}px) scale(${end})` },
        ], { duration: fly, delay: d0, fill: 'forwards' }).onfinish = () => {
          el.remove();
          if (run === loadRun) landed(idx);
        };
        if (!slow) gap = fast ? 35 : Math.max(85, gap * .86);
        setTimeout(next, slow ? 950 : gap);
      })();
    }
    let skipLoad = null;
    function go() {
      if (loading) { if (skipLoad) skipLoad(); return; }   // 入れている間にもう一度押すと、とばす
      if (spinning || drawn.length >= EVENTS.length) return;
      Sound.unlock();
      if (!loaded) { load(); return; }
      spinning = true;
      $('#draw-go').disabled = true;
      clearTimeout(focusTimer);
      const result = pick(), big = !!result.first;   // big＝にじ色の「忘年会」。ためを長く、出たときを派手にする
      // マシンをまん中に出して、ハンドルを回す（予定表はかくす）
      showMonths(null); showName('', 'run');
      scr.classList.remove('niji'); scr.classList.add('focus', 'mc');
      // だんだん速く5周回したところで、玉が1つ出口からレールをころがって出てくる（色で出やすさが分かる）
      const T = Machine.spinMs, color = tierColor(result);
      Machine.spin(true);
      setTimeout(() => { Machine.spin(false); Machine.release(color); Sound.hit(900, .3, .05); }, T);
      setTimeout(() => {
        Sound.hit(600, .4, .09);                 // 受け皿に「コトン」
        // ため：出た玉が大きくなってまん中へ。ふるえながらふくらみ、ドラムがだんだん大きく
        Machine.hideOut(); paint(color);
        showName('？？？', 'tame'); scr.classList.add('tame');
        let n = 0;
        const roll = setInterval(() => { Sound.hit(2600, Math.min(.5, .12 + n * .014), .035); n++; }, 55);
        setTimeout(() => {
          clearInterval(roll); scr.classList.remove('tame', 'mc');
          drawn.push(result.name); save();
          showName(result.name, 'pop'); showMonths(result);
          fx(); Sound.fanfare(); Confetti.burst(big);
          if (big) {
            // にじ色の玉：紙ふぶきは巨大なのを1回だけ（12/14 ゆぐ）。うしろの放射線もにじ色で速く回り、集中線を4回おかわり、ファンファーレを3回
            scr.classList.add('niji');
            [1, 2, 3, 4].forEach(k => setTimeout(() => {
              if (!scr.classList.contains('niji')) return;
              fx(true); if (k < 3) Sound.fanfare();
            }, k * 450));
          }
          Machine.setBalls(leftColors());
          spinning = false; render();
          // 名前を見せてから、予定表にもどす（にじ色のときは長めに見せる）
          focusTimer = setTimeout(() => scr.classList.remove('focus', 'niji'), big ? 5000 : 2000);
        }, big ? 1500 : 750);
      }, T + 600);
    }
    function undo() {
      if (spinning || loading || !drawn.length) return;
      if (!confirm(`「${drawn[drawn.length - 1]}」をとり消して、ひとつ前に戻しますか？`)) return;
      drawn.pop(); save(); render(); showLast();
    }
    function reset() {
      if (spinning || loading || !loaded) return;
      if (!confirm('出た行事をぜんぶ消して、玉を入れるところからにしますか？')) return;
      drawn = []; loaded = false; save(); render(); showLast();
    }
    $('#draw-go').addEventListener('click', go);
    $('#draw-undo').addEventListener('click', undo);
    $('#draw-reset').addEventListener('click', reset);
    addEventListener('resize', () => { if (current === 'draw') fit(); });
    render(); showLast();
    if (document.fonts) document.fonts.ready.then(fit);   // 文字（フォント）が届いてから大きさを合わせ直す
    return { go, undo, refit() { fit(); Machine.redraw(); } };
  })();

  // ---------- 紙ふぶき ----------
  const Confetti = (() => {
    const cv = $('#confetti'), cx = cv.getContext('2d');
    const COLORS = ['#ff3324', '#1c2fbf', '#ffffff', '#2bb8ff', '#ff3324', '#ffffff'];   // 赤・青・白・水色
    let parts = [], running = false;
    // big＝にじ色の玉のとき：巨大な紙ふぶきを1回（7色＋白・数は4.5倍・1まいが2倍の大きさ・画面いっぱいに高く上がって、長くのこる）
    function burst(big) {
      cv.width = cv.clientWidth * devicePixelRatio; cv.height = cv.clientHeight * devicePixelRatio;
      const W = cv.width, H = cv.height;
      const cols = big ? [...NIJI_KOI, '#ffffff'] : COLORS, wide = big ? 1 : .5;
      for (let i = 0; i < (big ? 900 : 200); i++) {
        parts.push({
          x: W * (.5 - wide / 2 + Math.random() * wide), y: H * (big ? .4 + Math.random() * .25 : .45),
          vx: (Math.random() - .5) * W * (big ? .04 : .018), vy: -(Math.random() * H * (big ? .045 : .028) + H * .008),
          s: (6 + Math.random() * 8) * devicePixelRatio * (big ? 2 : 1), r: Math.random() * 6, vr: (Math.random() - .5) * .4,
          c: cols[i % cols.length], life: 1, d: big ? .004 : .006,
        });
      }
      if (!running) { running = true; requestAnimationFrame(step); }
    }
    function step() {
      const H = cv.height;
      cx.clearRect(0, 0, cv.width, H);
      parts.forEach(p => {
        p.vy += H * .0009; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life -= p.d;
        cx.save(); cx.globalAlpha = Math.max(0, p.life); cx.translate(p.x, p.y); cx.rotate(p.r);
        cx.fillStyle = p.c; cx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); cx.restore();
      });
      parts = parts.filter(p => p.life > 0 && p.y < H * 1.1);
      if (parts.length) requestAnimationFrame(step);
      else { running = false; cx.clearRect(0, 0, cv.width, H); }
    }
    return { burst };
  })();

  // ---------- キーボード ----------
  // 1〜4：画面の切りかえ / F：全画面
  // ルール：←→ / 待ち時間：スペース＝流す・止める、↑↓＝はやさ、H＝かくす / 抽選：スペース・Enter＝まわす
  document.addEventListener('keydown', e => {
    if (e.repeat) return;
    const k = e.key;
    if (['1', '2', '3', '4'].includes(k)) { show(SCREENS[+k - 1]); return; }
    if (k === 'f' || k === 'F') { toggleFull(); return; }
    if (current === 'top' && (k === 'Enter' || k === ' ')) { e.preventDefault(); show('rules'); }
    else if (current === 'rules') {
      if (k === 'ArrowRight' || k === ' ' || k === 'Enter') { e.preventDefault(); Rules.next(); }
      if (k === 'ArrowLeft') Rules.prev();
    } else if (current === 'wait') {
      if (k === ' ') { e.preventDefault(); Wait.toggle(); }
      if (k === 'ArrowUp') { e.preventDefault(); Wait.faster(); }
      if (k === 'ArrowDown') { e.preventDefault(); Wait.slower(); }
      if (k === 'h' || k === 'H') Wait.hide();
    } else if (current === 'draw') {
      if (k === ' ' || k === 'Enter') { e.preventDefault(); Draw.go(); }
    }
  });

  show(location.hash.slice(1) || 'top');
})();
