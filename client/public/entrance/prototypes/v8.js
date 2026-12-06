/* ══════════════════════════════════════════════════════════════════
   BA·DIAN V8 · 断月台 — 电影感入口
   纯前端实时 3D（Three.js 由 menu-bundle.js 提供），无外部图片依赖。
   场景：悬于夜空的断月台，一座残破门楼，一轮低垂的月，一名吹箫的人。
   ══════════════════════════════════════════════════════════════════ */
(async function () {
  'use strict';

  const BA = window.BA;
  const GLB = window.BA_GLB;
  if (!GLB || !GLB.THREE) { document.getElementById('boot').textContent = '资源加载失败'; return; }
  const THREE = GLB.THREE;
  const createCharacterAsset = BA && BA.createCharacterAsset;

  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const now = () => performance.now() / 1000;

  const isMobile = matchMedia('(max-width: 820px)').matches;
  const reducedMedia = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedMedia.matches;

  /* ── 角色资料（与 shared 注册表一致的真实规则文案） ─────────────── */
  const CHAMPS = {
    chuixiao: { name: '吹箫哥', title: '远 音 · 吹 奏 者', role: '远程 · 只攻异房间', stats: ['血 3', '攻 1'], frame: [1.0, 1.0],
      passive: '无被动 · 专精远程',
      skill: '【远音】只能远程攻击异房间目标，伤害 1；无需瞄准，直接选人开吹。贴身近战一概打不出来。',
      trait: '手位抱箫、常驻唇边竹箫（随头动）。远程出手为凝气吹奏（微后仰）。',
      quote: '「离这么近干嘛，我吹的又不是贴脸曲。」' },
    gojo: { name: '五条悟', title: '无 量 · 领 域 主', role: '双命 · 领域掌控者', stats: ['血 3', '2 条命', '近 3'], frame: [1.22, 1.05],
      passive: '双命 · 首次致死满血复活',
      skill: '【无量】【领域展开】首次致死消耗一条命并满血复活。近战 3 伤；远程需瞄准 2 伤。领域展开后远程免瞄准、平局算五条悟胜。',
      trait: '高大体型、双命机制；领域展开后远程免瞄准。存在领域对冲（多名领域持有者效果抵消）。',
      quote: '「平局？在我领域里，平局也算我赢。」' },
    bagun: { name: '拔棍', title: '棍 出 · 破 隐 者', role: '近战 · 无视闪避', stats: ['血 3', '攻 1'], frame: [1.0, 1.28],
      passive: '拔棍后 · 攻击无视闪避',
      skill: '【拔棍/收棍】切换拔棍状态。未拔棍时攻击无法造成伤害；拔棍状态下攻击无视躲避（含隐身、躲藏），造成直伤。',
      trait: '长棍道具。需要先用「拔棍」行动进入状态，才能打出伤害；专克隐身躲藏。',
      quote: '「棍不出鞘，如何分高下？」' },
    laodaye: { name: '老大爷', title: '领 域 · 对 冲 者', role: '近战 · 领域强化', stats: ['血 3', '近 3', '远 2'], frame: [1.06, 1.06],
      passive: '领域展开 · 平局算胜',
      skill: '【领域展开】【领域强化】领域展开后平局算老大爷胜；领域内近战 5 伤、远程 3 伤。与五条悟等领域对冲。',
      trait: '斗笠造型。领域强化开关控制领域内高伤；后展开的领域覆盖先展开者。',
      quote: '「姜还是老的辣，年轻人。」' },
    mabaoguo: { name: '马保国', title: '太 极 · 五 连 鞭', role: '反伤 · 闪电五连鞭', stats: ['血 4', '攻 1'], frame: [1.04, 1.1],
      passive: '混元形意太极 · 反伤',
      skill: '【太极反弹】受到伤害时判定，赢则原伤反弹给来源。【闪电五连鞭】5 场判定按胜次扣敌 20/40/60/80/100% 血。【不讲武德】被击杀后 5 局判定赢 3 局带走对面。',
      trait: '太极盘道具。反伤与延迟爆发兼具；大伊万爆/肉山坐不触发反弹。',
      quote: '「年轻人，不讲武德！」' },
    wuliuqi: { name: '伍六七', title: '三 段 · 剪 击 者', role: '范围 · 三段斩击', stats: ['血 3', '攻 1'], frame: [1.0, 1.12],
      passive: '三段 AOE · 独立结算',
      skill: '【三段斩击】攻击为 3 段 AOE：每段对攻击时所在房间所有玩家造成 1 伤；释放房间固定，段间独立结算。',
      trait: '剪刀道具。范围压制，目标在攻击时所在房间内全部受击（默认不含自己）。',
      quote: '「我剪的，是命运的线。」' },
    'ivan-girl': { name: '大伊万', title: '投 掷 · 毁 灭 者', role: '投掷 · 延迟毁灭', stats: ['血 2', '攻 0'], frame: [0.92, 1.2],
      passive: '延迟引爆 · 不触发反弹',
      skill: '【投掷大伊万】掷一颗大伊万至任意房间（含自己）。投掷后第一个分出胜负的回合末爆炸，毁灭目标房间内存活者（含躲藏/隐身）；平局回合顺延。',
      trait: '炸弹道具。伤害极高且不触发反弹类被动；可同归于尽。',
      quote: '「大伊万，扔进你的房间！」' },
    'hero-today': { name: '今日勇者', title: '运 势 · 一 掷 者', role: '运势 · 一掷定命', stats: ['血 3', '攻 2'], frame: [0.98, 1.04],
      passive: '全局仅一次 · 运势转换',
      skill: '【抽取今日运势】掷 0-9：0/1 暴毙；2/3→血1攻1；4/5→血3攻1；6→血4攻2；7→血5攻3；8→血6攻4；9→血6攻6。全局仅一次。',
      trait: '骰子道具。高风险高回报的面板转换，不限回合。',
      quote: '「今天的运气，全押在这一掷。」' },
    dajianke: { name: '大贱客', title: '磁 引 · 嘲 讽 者', role: '吸引 · 精神攻击', stats: ['血 3', '攻 1'], frame: [1.0, 1.14],
      passive: '在场 · 吸引全场伤害',
      skill: '【磁场吸引】在场时自动吸引全场非精神伤害（不转移附加效果）。【辱骂】精神攻击无视距离与躲藏，同一目标累计 3 次直接精神致死。',
      trait: '磁环道具。伤害转移只转数值不转效果；精神伤害不转移。',
      quote: '「都冲我来，骂你三次你就没了。」' },
    dapihuai: { name: '大屁孩', title: '判 定 · 暴 走 者', role: '判定 · 暴走自爆', stats: ['血 3', '攻 1'], frame: [0.74, 0.9],
      passive: '判定历史 · 跨回合记忆',
      skill: '【判定记忆】连续三次判定出现三种不同结果 → 暴走：随机一名玩家受精神攻击；连续三次相同 → 自爆。历史跨回合记忆。',
      trait: '矮小体型、呆毛发型的造型差异角色。判定连锁触发暴走或自爆。',
      quote: '「哇啊啊啊，我要暴走啦！」' },
    default: { name: '无业游民', title: '平 凡 · 无 被 动', role: '无被动 · 默认棋子', stats: ['血 2', '攻 1'], frame: [1.0, 0.96],
      passive: '无被动 · 默认角色',
      skill: '无被动（未选上角色者默认此角色）。血量 2，攻击 1。',
      trait: '标准身形、无专属道具。靠基础猜拳与走位活下去。',
      quote: '「我只是路过打酱油的。」' },
  };
  const ORDER = ['chuixiao', 'gojo', 'bagun', 'laodaye', 'mabaoguo', 'wuliuqi', 'ivan-girl', 'hero-today', 'dajianke', 'dapihuai', 'default'];

  /* ── 渲染器 / 场景 / 相机 ───────────────────────────────────────── */
  const canvas = $('stage');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 2 : 1.7));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x081019, 0.0075);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 700);

  /* ── 纹理工具 ──────────────────────────────────────────────────── */
  function softTexture(size, stops) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([p, col]) => grd.addColorStop(p, col));
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function moonTexture() {
    const S = 512;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.clearRect(0, 0, S, S);
    const R = S * 0.48;
    const grd = g.createRadialGradient(S * 0.44, S * 0.42, R * 0.1, S / 2, S / 2, R);
    grd.addColorStop(0, '#f6f0df');
    grd.addColorStop(0.55, '#e9e1cd');
    grd.addColorStop(0.9, '#d6cdb8');
    grd.addColorStop(1, '#b9b2a2');
    g.beginPath();
    g.arc(S / 2, S / 2, R, 0, Math.PI * 2);
    g.fillStyle = grd;
    g.fill();
    g.save();
    g.beginPath();
    g.arc(S / 2, S / 2, R, 0, Math.PI * 2);
    g.clip();
    g.globalAlpha = 1;
    [[0.34, 0.36, 0.19], [0.55, 0.3, 0.14], [0.63, 0.52, 0.22], [0.42, 0.62, 0.16], [0.5, 0.72, 0.11], [0.7, 0.68, 0.09], [0.3, 0.55, 0.09]]
      .forEach(([x, y, r]) => {
        const mg = g.createRadialGradient(x * S, y * S, 0, x * S, y * S, r * S);
        mg.addColorStop(0, 'rgba(132,138,150,.17)');
        mg.addColorStop(0.55, 'rgba(132,138,150,.11)');
        mg.addColorStop(1, 'rgba(132,138,150,0)');
        g.fillStyle = mg;
        g.beginPath();
        g.arc(x * S, y * S, r * S, 0, Math.PI * 2);
        g.fill();
      });
    g.globalAlpha = 0.07;
    g.fillStyle = '#6a7280';
    for (let i = 0; i < 22; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const rr = (0.06 + ((i * 37) % 31) / 31 * 0.36) * S;
      g.beginPath();
      g.arc(S / 2 + Math.cos(a) * rr, S / 2 + Math.sin(a) * rr, (1.6 + (i % 5)) * 1.4, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    g.beginPath();
    g.arc(S / 2, S / 2, R * 0.995, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255, 236, 198, .5)';
    g.lineWidth = 2;
    g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  function bannerTexture() {
    const W = 256, H = 512;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#0f141c';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(200,164,100,.35)';
    g.lineWidth = 3;
    g.strokeRect(14, 14, W - 28, H - 28);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 7; i++) {
      const y = H * (0.15 + i * 0.12);
      g.beginPath();
      g.moveTo(W - 6, y);
      g.lineTo(W - 18 - (i % 3) * 7, y + 9);
      g.lineTo(W - 4, y + 18);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(200,164,100,.82)';
    g.font = '300 132px "Songti SC","SimSun",serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('典', W / 2, H * 0.42);
    g.font = '300 18px "Songti SC","SimSun",serif';
    g.fillStyle = 'rgba(200,164,100,.55)';
    g.fillText('B A  ·  D I A N', W / 2, H * 0.66);
    g.strokeStyle = 'rgba(200,164,100,.25)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(W * 0.28, H * 0.74);
    g.lineTo(W * 0.72, H * 0.74);
    g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function plaqueTexture() {
    const W = 512, H = 192;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1b1f26');
    bg.addColorStop(0.5, '#121620');
    bg.addColorStop(1, '#0b0e14');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(200,164,100,.55)';
    g.lineWidth = 4;
    g.strokeRect(10, 10, W - 20, H - 20);
    g.strokeStyle = 'rgba(200,164,100,.18)';
    g.lineWidth = 1;
    g.strokeRect(20, 20, W - 40, H - 40);
    g.fillStyle = 'rgba(214,178,112,.92)';
    g.font = '300 92px "Songti SC","SimSun",serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(200,150,60,.45)';
    g.shadowBlur = 16;
    g.fillText('断  月  台', W / 2, H / 2 + 4);
    g.shadowBlur = 0;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function fogTexture() {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const g = c.getContext('2d');
    g.clearRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) {
      const x = ((i * 73) % 100) / 100 * S;
      const y = ((i * 41) % 100) / 100 * S;
      const r = S * (0.12 + ((i * 17) % 20) / 100);
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(168,196,214,.18)');
      grd.addColorStop(1, 'rgba(168,196,214,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, S, S);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  // 石面：细颗粒 + 深浅斑驳 + 裂纹，作为 map / bumpMap，避免大色块塑料感
  function stoneTexture() {
    const S = 512;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.fillStyle = '#8a9099';
    g.fillRect(0, 0, S, S);
    const img = g.getImageData(0, 0, S, S);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 26;
      d[i] = clamp(d[i] + n, 0, 255);
      d[i + 1] = clamp(d[i + 1] + n, 0, 255);
      d[i + 2] = clamp(d[i + 2] + n * 1.1, 0, 255);
    }
    g.putImageData(img, 0, 0);
    // 大块深浅斑
    for (let i = 0; i < 46; i++) {
      const x = Math.random() * S, y = Math.random() * S;
      const r = 24 + Math.random() * 90;
      const light = Math.random() > 0.5;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, light ? 'rgba(176,182,192,.16)' : 'rgba(28,32,40,.18)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // 裂纹
    g.strokeStyle = 'rgba(22,26,33,.5)';
    for (let i = 0; i < 14; i++) {
      let x = Math.random() * S, y = Math.random() * S;
      g.lineWidth = 0.6 + Math.random() * 1.4;
      g.beginPath();
      g.moveTo(x, y);
      const steps = 5 + Math.floor(Math.random() * 8);
      for (let k = 0; k < steps; k++) {
        x += (Math.random() - 0.5) * 46;
        y += (Math.random() - 0.5) * 46;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    t.anisotropy = 4;
    return t;
  }

  const TEX = {
    dot: softTexture(64, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,244,220,.75)'], [0.6, 'rgba(255,220,160,.16)'], [1, 'rgba(255,200,120,0)']]),
    halo: softTexture(256, [[0, 'rgba(226,236,255,.85)'], [0.32, 'rgba(170,196,232,.28)'], [0.62, 'rgba(120,156,200,.07)'], [1, 'rgba(90,120,170,0)']]),
    warmHalo: softTexture(128, [[0, 'rgba(255,206,140,.9)'], [0.4, 'rgba(255,150,70,.22)'], [1, 'rgba(255,110,40,0)']]),
    moon: moonTexture(),
    banner: bannerTexture(),
    plaque: plaqueTexture(),
    fog: fogTexture(),
    stone: stoneTexture(),
  };

  /* ── 天空 ──────────────────────────────────────────────────────── */
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x03060b) },
      uMid: { value: new THREE.Color(0x0a1622) },
      uLow: { value: new THREE.Color(0x122232) },
      uMoonDir: { value: new THREE.Vector3(0.05, 0.16, -1).normalize() },
      uMoonColor: { value: new THREE.Color(0x8ea9c9) },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uLow;
      uniform vec3 uMoonDir; uniform vec3 uMoonColor;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uLow, uMid, smoothstep(0.36, 0.56, h));
        col = mix(col, uTop, smoothstep(0.56, 0.92, h));
        float m = max(dot(d, normalize(uMoonDir)), 0.0);
        col += uMoonColor * (pow(m, 6.0) * 0.10 + pow(m, 34.0) * 0.10);
        float band = smoothstep(0.42, 0.5, h) * (1.0 - smoothstep(0.5, 0.58, h));
        col += vec3(0.012, 0.02, 0.028) * band;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), skyMat);
  scene.add(sky);

  // 星
  let starMat = null;
  (function stars() {
    const N = 1100;
    const pos = new Float32Array(N * 3);
    const size = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const u = Math.random(), v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 300 + Math.random() * 120;
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      pos[i * 3 + 1] = Math.cos(phi) * r * 0.62 + 40;
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
      size[i] = Math.random() < 0.92 ? 0.7 + Math.random() * 0.7 : 1.6 + Math.random() * 1.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
      uniforms: { uPR: { value: renderer.getPixelRatio() }, uTime: { value: 0 } },
      vertexShader: /* glsl */`
        attribute float aSize; uniform float uPR; uniform float uTime;
        varying float vTw;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uPR * 1.4;
          vTw = 0.55 + 0.45 * sin(uTime * 0.7 + position.x * 0.11 + position.z * 0.07);
        }`,
      fragmentShader: /* glsl */`
        varying float vTw;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(0.82, 0.87, 0.96, a * vTw * 0.75);
        }`,
    });
    const p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    scene.add(p);
    starMat = mat;
  })();

  // 月
  const moon = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: TEX.moon, transparent: true, depthWrite: false, fog: false, toneMapped: false })
  );
  moon.scale.setScalar(30);
  moon.position.set(1.9, 20.5, -132);
  scene.add(moon);
  const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: TEX.halo, color: 0x9fb9d8, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
  }));
  moonHalo.scale.setScalar(150);
  moonHalo.position.copy(moon.position).add(new THREE.Vector3(0, 0, -2));
  scene.add(moonHalo);
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: TEX.halo, color: 0xdce9ff, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
  }));
  moonGlow.scale.setScalar(64);
  moonGlow.position.copy(moon.position).add(new THREE.Vector3(0, 0, -1));
  scene.add(moonGlow);

  // 薄云（停用：平面边缘会读成横向灰糊块）
  const cloudGroup = new THREE.Group();
  scene.add(cloudGroup);
  for (let i = 0; i < 0; i++) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(70 + i * 18, 7 + i * 1.6),
      new THREE.MeshBasicMaterial({ map: TEX.fog, transparent: true, opacity: 0.16, depthWrite: false, color: 0x93a9c0, blending: THREE.AdditiveBlending, fog: false })
    );
    m.position.set(2 + (i - 2) * 12, 10 + i * 2.4, -118 - i * 4);
    m.userData.baseX = m.position.x;
    m.userData.spd = 0.18 + i * 0.07;
    cloudGroup.add(m);
  }

  // 远景浮岛剪影（停用：远距平板会读成飞碟与黑色楔形）
  (function farIslands() {
    return;
    const g = new THREE.Group();
    const rock = new THREE.MeshStandardMaterial({ color: 0x0a121b, roughness: 1, metalness: 0, flatShading: true });
    const rock2 = new THREE.MeshStandardMaterial({ color: 0x0c1620, roughness: 1, metalness: 0, flatShading: true });
    const spots = [
      [-78, -16, -150, 16, 54], [62, -22, -170, 22, 72], [-128, -28, -190, 26, 90],
      [118, -30, -210, 30, 100], [-30, -40, -240, 34, 120], [160, -45, -260, 40, 140],
    ];
    spots.forEach((s, i) => {
      const [x, y, z, r, h] = s;
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6, 1), i % 2 ? rock : rock2);
      m.position.set(x, y - h / 2, z);
      m.rotation.y = i * 0.7;
      g.add(m);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.7, 3, 6), rock2);
      cap.position.set(x, y, z);
      cap.rotation.y = i * 0.7;
      g.add(cap);

    });
    scene.add(g);
  })();

  // 月下飞鸟
  const birds = [];
  (function makeBirds() {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 32;
    const g = c.getContext('2d');
    g.strokeStyle = 'rgba(8,12,18,.9)';
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(6, 22); g.quadraticCurveTo(20, 6, 32, 20); g.quadraticCurveTo(44, 6, 58, 22);
    g.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
      s.scale.set(3.2, 1.6, 1);
      s.position.set(-60 + i * 7, 12 + i * 0.9, -96 - i * 3);
      s.userData = { x0: s.position.x, y0: s.position.y, spd: 1.0 + i * 0.06, ph: i * 1.7 };
      scene.add(s);
      birds.push(s);
    }
  })();

  /* ── 灯光 ──────────────────────────────────────────────────────── */
  scene.add(new THREE.HemisphereLight(0x6f8cab, 0x080b10, 0.5));

  // 主光：前左高位，负责形体与投影（投影朝后右，不压菜单）
  const keyLight = new THREE.DirectionalLight(0xdbe6f8, 2.35);
  keyLight.position.set(-11.5, 7.5, 9);
  keyLight.target.position.set(1.2, 0.9, -1.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 64;
  keyLight.shadow.camera.left = -15;
  keyLight.shadow.camera.right = 15;
  keyLight.shadow.camera.top = 16;
  keyLight.shadow.camera.bottom = -9;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.024;
  keyLight.shadow.radius = 3;
  scene.add(keyLight, keyLight.target);

  // 月眼背光：从巨月方向压过来，勾人物与门楼轮廓
  const moonRim = new THREE.DirectionalLight(0xb9cff2, 2.5);
  moonRim.position.set(5, 13, -30);
  moonRim.target.position.set(1.4, 1.1, 0);
  scene.add(moonRim, moonRim.target);

  const fill = new THREE.DirectionalLight(0x8fb0d2, 0.42);
  fill.position.set(1, 4.5, 12);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffb070, 0.8);
  rim.position.set(9, 2.5, -5);
  scene.add(rim);

  // 人物近身补光：压到很低，让人物读作剪影，只留轮廓与一点面部结构
  const charFill = new THREE.PointLight(0xc9dcf7, 0.5, 5.4, 2);
  charFill.position.set(-0.4, 1.7, 3.2);
  scene.add(charFill);
  const charWarm = new THREE.PointLight(0xffa266, 1.0, 4.2, 2);
  charWarm.position.set(3.4, 1.5, -0.6);
  scene.add(charWarm);
  // 背光：从人物背后打，勾出肩线与发冠轮廓
  const charRim = new THREE.PointLight(0xc4d9f8, 9.5, 5.5, 2);
  charRim.position.set(1.5, 2.05, -1.9);
  scene.add(charRim);

  const brazierLights = [];
  const brazierFlames = [];
  [[-3.2, 1.25, -3.4], [5.6, 1.25, -7.8]].forEach(([x, y, z], i) => {
    const l = new THREE.PointLight(0xff8a44, 8, 15, 2);
    l.position.set(x, y, z);
    scene.add(l);
    brazierLights.push({ light: l, base: 8, ph: i * 2.1 });
  });

  /* ── 断月台 ────────────────────────────────────────────────────── */
  const altar = new THREE.Group();
  scene.add(altar);
  const stone = (color, rough) => new THREE.MeshStandardMaterial({
    color,
    map: TEX.stone,
    bumpMap: TEX.stone,
    bumpScale: 0.02,
    roughness: rough || 0.93,
    metalness: 0.03,
    flatShading: true
  });
  const M = {
    top: stone(0x6a7482),
    deck: stone(0x5f6a78),
    base: stone(0x474f5c),
    edge: stone(0x79838f),
    dark: stone(0x2f3540),
    gold: new THREE.MeshBasicMaterial({ color: 0xc8a464, transparent: true, opacity: 0.44, toneMapped: false }),
    goldDim: new THREE.MeshBasicMaterial({ color: 0x9a7d4c, transparent: true, opacity: 0.26, toneMapped: false }),
  };

  const R = 12.4;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 1.01, 0.5, 12), M.top);
  top.position.y = -0.25;
  top.receiveShadow = true;
  altar.add(top);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.995, R * 0.99, 0.35, 12), M.deck);
  deck.position.y = -0.172;
  deck.receiveShadow = true;
  altar.add(deck);
  const rimMesh = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.015, R * 1.0, 0.55, 12), M.edge);
  rimMesh.position.y = -0.62;
  rimMesh.castShadow = true;
  altar.add(rimMesh);
  // 浮岛底座：一整块倒锥岩体，避免多层圆柱形成黑色楔形台阶
  const under = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.99, R * 0.18, 11, 14, 3), M.dark);
  under.position.y = -0.9 - 5.5;
  under.rotation.y = 0.21;
  altar.add(under);
  const underLip = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.0, R * 0.9, 1.5, 14), M.base);
  underLip.position.y = -1.62;
  underLip.rotation.y = 0.21;
  altar.add(underLip);

  function goldRing(radius, width, y, mat) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(radius, width, 3, 128), mat || M.gold);
    t.rotation.x = -Math.PI / 2;
    t.position.y = y;
    altar.add(t);
    return t;
  }
  goldRing(R * 0.965, 0.018, 0.055, M.goldDim);
  goldRing(R * 0.74, 0.016, 0.06);
  goldRing(R * 0.365, 0.014, 0.06, M.goldDim);
  const spokeGeo = new THREE.BoxGeometry(0.05, 0.012, R * 0.355);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const s = new THREE.Mesh(spokeGeo, M.goldDim);
    s.position.set(Math.sin(a) * R * 0.55, 0.058, Math.cos(a) * R * 0.55);
    s.rotation.y = a;
    altar.add(s);
  }
  const seal = new THREE.Group();
  seal.position.y = 0.06;
  altar.add(seal);
  [1.25, 2.05, 2.6].forEach((r, i) => {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, i === 1 ? 0.012 : 0.008, 2, 96), i === 1 ? M.gold : M.goldDim);
    t.rotation.x = -Math.PI / 2;
    seal.add(t);
  });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.008, i % 2 ? 0.42 : 0.66), M.gold);
    tick.position.set(Math.sin(a) * 1.72, 0.002, Math.cos(a) * 1.72);
    tick.rotation.y = a;
    seal.add(tick);
  }

  (function brokenEdge() {
    for (let i = 0; i < 9; i++) {
      const a = 3.35 + i * 0.11;
      if (i % 4 === 2) continue;
      const len = 0.9 + (i % 3) * 0.5;
      const b = new THREE.Mesh(new THREE.BoxGeometry(len, 0.5 + (i % 3) * 0.22, 0.55), i % 2 ? M.edge : M.base);
      b.position.set(Math.sin(a) * (R + 0.18), -0.4 + (i % 3) * 0.16, Math.cos(a) * (R + 0.18));
      b.rotation.set(0.15 * (i % 2), a, 0.3 - (i % 4) * 0.18);
      b.castShadow = true;
      altar.add(b);
    }
  })();

  (function columns() {
    const camAngles = [0.62, 1.22, 1.72, 2.36, 3.0, 3.62, 4.3, 5.0, 5.6];
    camAngles.forEach((a, i) => {
      if (i === 0 || i === 1 || i === 3 || i === 4) return; // 正后方与右侧近景留空，别挡人物与月亮
      const h = [3.4, 2.4, 4.2, 1.9, 1.15, 2.8, 4.0, 1.7, 3.2][i];
      const r = 0.42 + (i % 3) * 0.06;
      const g = new THREE.Group();
      g.position.set(Math.sin(a) * (R - 0.7), 0, Math.cos(a) * (R - 0.7));
      g.rotation.y = a;
      // 每根柱子轻微歪斜，避免像等距栅栏
      g.rotation.z = (i % 2 ? 1 : -1) * (0.015 + (i % 4) * 0.012);
      g.rotation.x = (((i * 7) % 5) - 2) * 0.011;
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.34, 1.25), M.edge);
      base.position.y = 0.17;
      g.add(base);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r, h, 8), i % 2 ? M.deck : M.top);
      shaft.position.y = h / 2 + 0.2;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      g.add(shaft);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r * 1.06, 0.14, 8), M.goldDim);
      band.position.y = 0.55;
      g.add(band);
      // 断柱：只留斜切的断口，不做柱头，避免像脚手架
      const cut = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.88, r * 0.94, 0.34, 8), M.base);
      cut.position.set(0, h + 0.16, 0);
      cut.rotation.z = 0.1 + (i % 3) * 0.03;
      cut.castShadow = true;
      g.add(cut);
      altar.add(g);
    });
  })();

  /* ── 门楼（残破的牌坊） ─────────────────────────────────────────── */
  const gate = new THREE.Group();
  gate.position.set(9.3, 0, -25);
  gate.scale.setScalar(0.98);
  gate.rotation.y = -0.34;
  scene.add(gate);

  // 门楼立在断崖石柱上，避免看起来悬空
  const gateRock = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 1.2, 11, 7), stone(0x3a424e, 0.96));
  gateRock.position.y = -5.45;
  gateRock.rotation.y = 0.4;
  gate.add(gateRock);
  const G = { w: 3.3, h: 5.4 };
  [[-1, 1], [1, -1]].forEach(([sx]) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.95, G.h, 0.95), M.top);
    pillar.position.set(sx * G.w, G.h / 2, 0);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    gate.add(pillar);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.5), M.edge);
    foot.position.set(sx * G.w, 0.25, 0);
    gate.add(foot);
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.12, 1.02), M.goldDim);
    band.position.set(sx * G.w, 1.15, 0);
    gate.add(band);
    const band2 = band.clone();
    band2.position.y = G.h - 0.55;
    gate.add(band2);
  });
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.5, 0.95), M.top);
  lintel.position.set(0, G.h - 0.05, 0);
  lintel.castShadow = true;
  gate.add(lintel);
  const lintelGold = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.06, 0.97), M.gold);
  lintelGold.position.set(0, G.h - 0.34, 0);
  gate.add(lintelGold);
  const sub = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.26, 0.72), M.deck);
  sub.position.set(0, 4.16, 0);
  sub.castShadow = true;
  gate.add(sub);

  // 匾额「断月台」
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 0.9),
    new THREE.MeshBasicMaterial({ map: TEX.plaque, transparent: true, toneMapped: false })
  );
  plaque.position.set(0, 4.72, 0.49);
  gate.add(plaque);

  // 匾额上方的四坡残顶（低矮，不做长飞檐）
  const roof = new THREE.Group();
  roof.position.set(0, G.h + 0.16, 0);
  gate.add(roof);
  const roofMat = stone(0x2b323c, 0.9);
  const capRoof = new THREE.Mesh(new THREE.ConeGeometry(3.35, 0.86, 4, 1), roofMat);
  capRoof.rotation.y = Math.PI / 4;
  capRoof.position.y = 0.3;
  capRoof.scale.z = 0.62;
  capRoof.castShadow = true;
  roof.add(capRoof);
  const eave = new THREE.Mesh(new THREE.BoxGeometry(5.05, 0.12, 2.05), M.edge);
  eave.position.y = 0.02;
  eave.castShadow = true;
  roof.add(eave);

  // 挂幡（布面自发光一点，远看仍有形）
  const banners = [];
  [-1.95, 2.05].forEach((x, i) => {
    const geo = new THREE.PlaneGeometry(0.9, 2.9, 5, 12);
    const mat = new THREE.MeshStandardMaterial({
      map: TEX.banner, transparent: true, side: THREE.DoubleSide,
      roughness: 1, metalness: 0, color: 0xcfc6b2,
      emissive: 0x4e3c1c, emissiveIntensity: 0.6,
      depthWrite: false,
    });
    const b = new THREE.Mesh(geo, mat);
    b.position.set(x, 4.02 - 1.45, 0.46);
    gate.add(b);
    b.userData.base = geo.attributes.position.array.slice();
    b.userData.ph = i * 2.3;
    banners.push(b);
  });

  // 石炉火光
  [[-3.2, -3.4], [5.6, -7.8]].forEach(([x, z], i) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(i === 0 ? 1 : 0.58);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.42, 0.42, 10), M.edge);
    bowl.position.y = 0.95;
    bowl.castShadow = true;
    g.add(bowl);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 0.8, 7), M.deck);
    stem.position.y = 0.4;
    g.add(stem);
    const fire = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.warmHalo, color: 0xffb15c, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    fire.scale.set(2.0, 3.1, 1);
    fire.position.y = 1.55;
    g.add(fire);
    scene.add(g);
    brazierFlames.push({ sprite: fire, ph: i * 1.9 });
  });

  /* ── 雾层 ──────────────────────────────────────────────────────── */
  const fogLayers = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 26),
      new THREE.MeshBasicMaterial({ map: TEX.fog, transparent: true, opacity: 0.1 - i * 0.015, depthWrite: false, color: 0x9db4c8, blending: THREE.AdditiveBlending })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0.25 + i * 0.5, -2 - i * 3);
    m.userData.ph = i * 1.7;
    scene.add(m);
    fogLayers.push(m);
  }
  const fogBack = new THREE.Mesh(
    new THREE.PlaneGeometry(190, 74),
    new THREE.MeshBasicMaterial({ map: TEX.fog, transparent: true, opacity: 0.18, depthWrite: false, color: 0x8fa8c0, blending: THREE.AdditiveBlending, fog: false })
  );
  fogBack.position.set(2, 6, -46);
  scene.add(fogBack);



  /* ── 粒子：灰烬 + 尘埃 ─────────────────────────────────────────── */
  function makeParticles(count, opts) {
    const pos = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const phaseArr = new Float32Array(count);
    const speed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * opts.spread;
      pos[i * 3] = Math.cos(a) * r + (opts.cx || 0);
      pos[i * 3 + 1] = Math.random() * opts.height + opts.y0;
      pos[i * 3 + 2] = Math.sin(a) * r + (opts.cz || 0);
      size[i] = opts.size[0] + Math.random() * (opts.size[1] - opts.size[0]);
      phaseArr[i] = Math.random() * 6.283;
      speed[i] = opts.speed[0] + Math.random() * (opts.speed[1] - opts.speed[0]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phaseArr, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: {
        uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() },
        uColor: { value: new THREE.Color(opts.color) },
        uOpacity: { value: opts.opacity }, uH: { value: opts.height }, uY0: { value: opts.y0 },
      },
      vertexShader: /* glsl */`
        attribute float aSize; attribute float aPhase; attribute float aSpeed;
        uniform float uTime, uPR, uH, uY0;
        varying float vA;
        void main() {
          vec3 p = position;
          float y = mod(p.y - uY0 + uTime * aSpeed, uH) + uY0;
          p.y = y;
          p.x += sin(uTime * 0.32 + aPhase) * 0.65;
          p.z += cos(uTime * 0.26 + aPhase * 1.3) * 0.55;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uPR * (26.0 / max(1.0, -mv.z));
          float life = (y - uY0) / uH;
          vA = smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.62, 1.0, life));
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uOpacity;
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.08, d);
          gl_FragColor = vec4(uColor, a * vA * uOpacity);
        }`,
    });
    const p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    scene.add(p);
    return p;
  }
  const embers = makeParticles(260, { spread: 17, cx: 0, cz: -3, height: 13, y0: 0.1, size: [0.9, 2.2], speed: [0.18, 0.55], color: 0xffb15a, opacity: 0.75 });
  const dust = makeParticles(420, { spread: 24, cx: 0, cz: -6, height: 16, y0: -1, size: [0.6, 1.5], speed: [0.03, 0.12], color: 0xa9c2da, opacity: 0.32 });

  const floaters = new THREE.Group();
  scene.add(floaters);
  for (let i = 0; i < 14; i++) {
    const s = 0.1 + Math.random() * 0.5;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), i % 3 ? M.base : M.edge);
    const a = Math.random() * Math.PI * 2;
    const r = 15 + Math.random() * 12;
    m.position.set(Math.cos(a) * r, -6 + Math.random() * 14, Math.sin(a) * r - 8);
    // 别让碎石飘到月亮正前方，破坏画面
    if (Math.abs(m.position.x - 1.9) < 7 && m.position.y > 0.4) {
      m.position.x += m.position.x >= 1.9 ? 9 : -9;
    }
    m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    m.userData = { y0: m.position.y, ph: Math.random() * 6.28, amp: 0.2 + Math.random() * 0.5, spin: (Math.random() - 0.5) * 0.08 };
    floaters.add(m);
  }

  /* ── 角色（与对局同一套 GLB 资产；无 GLB 的角色走程序化兜底） ───── */
  const MODEL_DIR = '../assets/models/';
  const GLB_CHARS = {
    chuixiao: { file: 'chuixiao.glb', height: 2.12 },
    gojo: { file: 'gojo.glb', height: 1.94 },
    bagun: { file: 'bagun.glb', height: 2.2 },
    laodaye: { file: 'laodaye.glb', height: 2.02 },
    wuliuqi: { file: 'wuliuqi.glb', height: 2.06 },
    'ivan-girl': { file: 'ivan-girl.glb', height: 1.68 },
    dajianke: { file: 'dajianke.glb', height: 2.16 },
    nobody: { file: 'nobody.glb', height: 1.92 },
  };
  const gltfCache = new Map();
  async function preloadGLB() {
    const loader = new GLB.GLTFLoader();
    loader.setMeshoptDecoder(GLB.MeshoptDecoder);
    const ids = Object.keys(GLB_CHARS);
    await Promise.all(ids.map(async (id) => {
      try {
        const gltf = await loader.loadAsync(MODEL_DIR + GLB_CHARS[id].file);
        gltfCache.set(id, gltf);
      } catch (e) { console.warn('[entrance] GLB 加载失败：', id, e); }
    }));
  }
  await preloadGLB();

  function makeGLBRig(id) {
    const gltf = gltfCache.get(id);
    const spec = GLB_CHARS[id];
    const root = new THREE.Group();
    const inner = GLB.cloneSkeleton(gltf.scene);
    inner.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inner);
    const rawH = Math.max(0.001, box.max.y - box.min.y);
    const s = spec.height / rawH;
    inner.scale.multiplyScalar(s);
    inner.position.y -= box.min.y * s;
    inner.position.x -= ((box.min.x + box.max.x) / 2) * s;
    inner.position.z -= ((box.min.z + box.max.z) / 2) * s;
    root.add(inner);
    inner.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => { if (m) m.shadowSide = THREE.FrontSide; });
    });
    const mixer = new THREE.AnimationMixer(inner);
    const idleClip = gltf.animations.find((c) => /idle/i.test(c.name)) || gltf.animations[0];
    let idleAction = null;
    if (idleClip) {
      idleAction = mixer.clipAction(idleClip);
      idleAction.play();
    }
    return { root, inner, mixer, idleAction };
  }

  const rigCache = new Map();
  function getRig(id) {
    if (rigCache.has(id)) return rigCache.get(id);
    let c;
    if (gltfCache.has(id)) {
      const g = makeGLBRig(id);
      scene.add(g.root);
      c = {
        id, glb: true, root: g.root, inner: g.inner, mixer: g.mixer, idleAction: g.idleAction, glbY0: g.inner.position.y,
        rig: { idle() {}, materials() { return []; } },
        phase: Math.random() * 6.28, respondT: -1, drag: 0, dragTarget: 0, baseYaw: 0,
      };
    } else {
      let asset;
      try { asset = createCharacterAsset(id); } catch (e) { asset = createCharacterAsset('default'); }
      const rig = asset.rig;
      rig.root.traverse((o) => {
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
      });
      try { window.BAHair && window.BAHair.apply(rig, id); } catch (e) { /* 发型增强层可选 */ }
      rig.resetPose();
      scene.add(rig.root);
      c = {
        id, glb: false, rig, asset, root: rig.root,
        phase: Math.random() * 6.28, respondT: -1, drag: 0, dragTarget: 0, baseYaw: 0,
      };
    }
    rigCache.set(id, c);
    return c;
  }

  const MENU_CHAR = { x: 1.14, z: -0.8 };
  const SELECT_CHAR = { x: 0.55, z: 1.0 };
  const hero = getRig('chuixiao');
  hero.root.position.set(MENU_CHAR.x, 0.03, MENU_CHAR.z);
  hero.baseYaw = 3.16;
  hero.root.rotation.y = hero.baseYaw;
  setMood(hero, true);

  const contact = new THREE.Mesh(
    new THREE.CircleGeometry(0.52, 32),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false })
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.011;
  scene.add(contact);

  let focus = hero;
  let phase = 'boot';
  let selection = 'chuixiao';

  function applyCharBase(c, spot, yaw) {
    c.root.position.set(spot.x, 0.03, spot.z);
    c.baseYaw = yaw;
    c.root.rotation.y = yaw + c.drag;
  }

  // 主菜单把角色压暗成剪影，选角页恢复原色（GLB 带贴图，压到 .42 仍留材质层次）
  function setMood(c, dark) {
    const k = dark ? (c.glb ? 0.3 : 0.22) : 0.92;
    c.root.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        if (!m || !m.color) return;
        if (!m.userData.__baseColor) m.userData.__baseColor = m.color.clone();
        m.color.copy(m.userData.__baseColor).multiplyScalar(k);
      });
    });
    // 人物光随状态切换：菜单读剪影+冷边光，选角页给足结构光
    charFill.intensity = dark ? 0.08 : 0.18;
    charWarm.intensity = dark ? 0.26 : 0.85;
    charRim.intensity = dark ? 9 : 4.5;
    placeCharLights(c, dark);
  }

  // 三点光贴着角色走：背后冷边光勾轮廓，侧前暖光提结构，正面极弱补光
  function placeCharLights(c, dark) {
    const yaw = c.root.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const px = c.root.position.x, pz = c.root.position.z;
    charRim.position.set(px - fx * (dark ? 1.5 : 1.25), 2.0, pz - fz * (dark ? 1.5 : 1.25));
    charRim.distance = dark ? 4.4 : 5.2;
    charWarm.position.set(px + fx * 1.5 + fz * 1.5, 1.45, pz + fz * 1.5 - fx * 1.5);
    charFill.position.set(px + fx * 2.1 - fz * 1.4, 1.75, pz + fz * 2.1 + fx * 1.4);
  }

  function updateContact() {
    contact.position.x = focus.root.position.x;
    contact.position.z = focus.root.position.z;
  }

  /* ── 相机运镜 ──────────────────────────────────────────────────── */
  const VIEWS = {
    intro: isMobile
      ? { pos: [1.2, 4.2, 27], look: [1.2, 5.4, -12], fov: 52 }
      : { pos: [1.1, 2.6, 21], look: [1.15, 3.2, -10], fov: 40 },
    menu: isMobile
      ? { pos: [1.35, 1.25, 8.0], look: [2.3, 1.6, -12.0], fov: 34 }
      : { pos: [1.02, 1.0, 5.44], look: [2.45, 1.85, -12.8], fov: 31 },
    select: isMobile
      ? { pos: [0.75, 1.75, 10.6], look: [-0.9, 1.1, -11.0], fov: 37 }
      : { pos: [1.08, 1.15, 6.33], look: [-0.95, 1.12, -11.0], fov: 31 },
    selectGojo: isMobile
      ? { pos: [0.55, 2.16, 8.8], look: [0.55, 1.34, 0.4], fov: 37 }
      : { pos: [0.55, 1.8, 7.8], look: [0.55, 1.24, 0.5], fov: 31 },
  };

  const cam = {
    pos: new THREE.Vector3(...VIEWS.intro.pos),
    look: new THREE.Vector3(...VIEWS.intro.look),
    fov: VIEWS.intro.fov,
    tw: null,
    px: 0, py: 0, tpx: 0, tpy: 0,
  };
  let camBase = { pos: cam.pos.clone(), look: cam.look.clone(), fov: cam.fov };

  function camTo(view, dur) {
    if (reduced || dur === 0) {
      cam.pos.set(...view.pos);
      cam.look.set(...view.look);
      cam.fov = view.fov;
      cam.tw = null;
      camBase = { pos: cam.pos.clone(), look: cam.look.clone(), fov: cam.fov };
      return;
    }
    cam.tw = {
      p0: cam.pos.clone(), l0: cam.look.clone(), f0: cam.fov,
      p1: new THREE.Vector3(...view.pos), l1: new THREE.Vector3(...view.look), f1: view.fov,
      t: now(), dur,
    };
  }

  function updateCamera(t) {
    if (cam.tw) {
      const k = clamp((t - cam.tw.t) / cam.tw.dur, 0, 1);
      const e = easeIO(k);
      cam.pos.lerpVectors(cam.tw.p0, cam.tw.p1, e);
      cam.look.lerpVectors(cam.tw.l0, cam.tw.l1, e);
      cam.fov = lerp(cam.tw.f0, cam.tw.f1, e);
      if (k >= 1) {
        camBase = { pos: cam.tw.p1.clone(), look: cam.tw.l1.clone(), fov: cam.tw.f1 };
        cam.tw = null;
      }
    } else if (camBase) {
      cam.pos.copy(camBase.pos);
      cam.look.copy(camBase.look);
      cam.fov = camBase.fov;
    }
    cam.tpx = pointer.x * (isMobile ? 0 : 0.34);
    cam.tpy = -pointer.y * (isMobile ? 0 : 0.16);
    cam.px = lerp(cam.px, cam.tpx, 0.045);
    cam.py = lerp(cam.py, cam.tpy, 0.045);
    const drift = reduced ? 0 : Math.sin(t * 0.073) * 0.12;
    camera.position.set(cam.pos.x + cam.px + drift, cam.pos.y + cam.py + (reduced ? 0 : Math.sin(t * 0.121) * 0.035), cam.pos.z);
    camera.fov = cam.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(cam.look.x + cam.px * 0.6, cam.look.y + cam.py * 0.5 + (reduced ? 0 : Math.sin(t * 0.09) * 0.02), cam.look.z);
    sky.position.copy(camera.position);
  }

  /* ── 指针视差 ──────────────────────────────────────────────────── */
  const pointer = { x: 0, y: 0 };
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pointer.x = (e.clientX / window.innerWidth - 0.5) * 2;
    pointer.y = (e.clientY / window.innerHeight - 0.5) * 2;
  }, { passive: true });

  /* ── 角色动画 ──────────────────────────────────────────────────── */
  function poseFlute(c, t) {
    const J = (n) => c.root.getObjectByName(n);
    const body = J('body'), head = J('head'), aL = J('armL'), aR = J('armR'), eL = J('elbowL'), eR = J('elbowR');
    if (body) body.rotation.z += 0.02 * Math.sin(t * 0.7);
    if (head) head.rotation.y += 0.06 * Math.sin(t * 0.41);
    if (aL) { aL.rotation.z += 0.14; aL.rotation.x -= 0.1; }
    if (aR) { aR.rotation.z -= 0.14; aR.rotation.x -= 0.1; }
    if (eL) eL.rotation.x += 0.1;
    if (eR) eR.rotation.x += 0.1;
  }

  function poseRespond(c, local, t) {
    const k = reduced ? 0.4 : 1;
    let s;
    if (local < 0.16) s = smooth(local / 0.16) * 0.6;
    else if (local < 0.7) s = 0.6 + 0.4 * smooth((local - 0.16) / 0.54);
    else s = 1 - smooth((local - 0.7) / 0.3);
    s *= k;
    const J = (n) => c.root.getObjectByName(n);
    const head = J('head'), body = J('body'), eL = J('elbowL'), eR = J('elbowR'), aL = J('armL'), aR = J('armR');
    if (head) { head.rotation.x -= 0.16 * s; head.rotation.y += 0.3 * s; }
    if (body) body.rotation.x -= 0.06 * s;
    if (eL) eL.rotation.x -= 0.34 * s;
    if (eR) eR.rotation.x -= 0.34 * s;
    if (aL) aL.rotation.z += 0.08 * s;
    if (aR) aR.rotation.z -= 0.08 * s;
  }

  function animateChar(c, t, dt) {
    if (!c.root.visible) return;
    if (c.glb) {
      // GLB 自带骨骼动画（idle 循环），再叠一点呼吸与重心游移
      c.mixer.update(dt);
      if (c.respondT >= 0 && t - c.respondT > 2.4) c.respondT = -1;
      c.inner.position.y = c.glbY0 + Math.sin(t * 0.9 + c.phase) * 0.006;
    } else {
      c.rig.idle(t * 0.55, c.phase);
      if (c.id === 'chuixiao') poseFlute(c, t);
      if (c.respondT >= 0) {
        const local = t - c.respondT;
        if (local > 2.4) c.respondT = -1;
        else poseRespond(c, local, t);
      }
    }
    c.drag = lerp(c.drag, c.dragTarget || 0, 0.12);
    c.root.rotation.y = c.baseYaw + c.drag + (c.respondT >= 0 ? Math.sin(t * 2.2) * 0.01 : 0);
  }

  /* ── 场景每帧 ──────────────────────────────────────────────────── */
  function updateWorld(t) {
    if (starMat) starMat.uniforms.uTime.value = t;
    moon.quaternion.copy(camera.quaternion);
    moonHalo.quaternion.copy(camera.quaternion);
    moonGlow.quaternion.copy(camera.quaternion);
    cloudGroup.children.forEach((m, i) => {
      m.position.x = m.userData.baseX + Math.sin(t * 0.02 + i) * 5 + ((t * m.userData.spd) % 30) - 15;
      m.material.opacity = 0.12 + 0.06 * Math.sin(t * 0.13 + i);
    });
    birds.forEach((b) => {
      const u = b.userData;
      b.position.x = u.x0 + ((t * u.spd) % 120);
      b.position.y = u.y0 + Math.sin(t * 0.7 + u.ph) * 0.4;
      if (b.position.x > 70) b.position.x = -70;
    });
    brazierFlames.forEach((f, i) => {
      const n = 0.86 + 0.1 * Math.sin(t * 7.1 + f.ph) + 0.06 * Math.sin(t * 13.3 + i);
      f.sprite.scale.set(2.2 * n, 3.4 * (0.9 + 0.16 * Math.sin(t * 5.7 + f.ph)), 1);
      f.sprite.material.opacity = 0.8 + 0.16 * Math.sin(t * 9 + f.ph);
    });
    brazierLights.forEach((b, i) => {
      b.light.intensity = b.base * (0.82 + 0.13 * Math.sin(t * 8.3 + b.ph) + 0.05 * Math.sin(t * 17.1 + i));
    });
    fogLayers.forEach((m, i) => {
      m.position.x = Math.sin(t * 0.03 + m.userData.ph) * 3;
      m.rotation.z = t * 0.006 * (i % 2 ? 1 : -1);
    });
    floaters.children.forEach((m) => {
      m.position.y = m.userData.y0 + Math.sin(t * 0.4 + m.userData.ph) * m.userData.amp;
      m.rotation.y += m.userData.spin * 0.01;
      m.rotation.x += m.userData.spin * 0.006;
    });
    embers.material.uniforms.uTime.value = t;
    dust.material.uniforms.uTime.value = t;
    banners.forEach((b) => {
      const pos = b.geometry.attributes.position;
      const base = b.userData.base;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3], y = base[i * 3 + 1];
        const hang = clamp((2.4 - y) / 4.8, 0, 1);
        pos.setZ(i, Math.sin(y * 1.6 + t * 1.7 + b.userData.ph) * 0.18 * hang + Math.sin(x * 2 + t * 1.1) * 0.05 * hang);
        pos.setX(i, x + Math.sin(y * 1.2 + t * 1.3 + b.userData.ph) * 0.1 * hang);
      }
      pos.needsUpdate = true;
      b.geometry.computeVertexNormals();
    });
  }

  /* ── 音频（纯 WebAudio，无外部文件） ──────────────────────────── */
  const Sound = (function () {
    let ctx = null, master = null, started = false, muted = localStorage.getItem('badian-muted') !== '0';
    function ensure() {
      if (ctx) return ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      return ctx;
    }
    function noiseBuffer(sec) {
      const len = Math.floor(ctx.sampleRate * sec);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2 + w * 0.55;
      }
      return buf;
    }
    function build() {
      if (started) return;
      started = true;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(6);
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.4;
      const g = ctx.createGain(); g.gain.value = 0.16;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.07;
      lfo.connect(lfoGain); lfoGain.connect(g.gain);
      src.connect(lp); lp.connect(g); g.connect(master);
      src.start(); lfo.start();
      const dg = ctx.createGain(); dg.gain.value = 0.035; dg.connect(master);
      [48, 72.2, 96.4].forEach((f, i) => {
        const o = ctx.createOscillator();
        o.type = i === 1 ? 'triangle' : 'sine';
        o.frequency.value = f;
        const og = ctx.createGain();
        og.gain.value = i === 0 ? 0.6 : i === 1 ? 0.28 : 0.12;
        o.connect(og); og.connect(dg); o.start();
      });
    }
    function fade() {
      if (!ctx) return;
      const target = muted ? 0 : 0.55;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(target, ctx.currentTime, 0.8);
    }
    function arm() {
      if (!ensure()) return;
      if (ctx.state === 'suspended') ctx.resume();
      build();
      fade();
    }
    function toggle() {
      muted = !muted;
      localStorage.setItem('badian-muted', muted ? '1' : '0');
      if (!muted) arm();
      else if (ctx) fade();
      updateSoundBtn();
      return muted;
    }
    function blip(kind) {
      if (!ctx || muted) return;
      const t0 = ctx.currentTime;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const f = kind === 'confirm' ? 523.25 : kind === 'hover' ? 1046.5 : 392;
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t0);
      o.frequency.exponentialRampToValueAtTime(f * 0.5, t0 + 0.35);
      g.gain.setValueAtTime(kind === 'hover' ? 0.02 : 0.055, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (kind === 'confirm' ? 0.9 : 0.4));
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + 1);
      if (kind === 'confirm') {
        const o2 = ctx.createOscillator(); const g2 = ctx.createGain();
        o2.type = 'triangle'; o2.frequency.value = 261.6;
        g2.gain.setValueAtTime(0.05, t0); g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.2);
        o2.connect(g2); g2.connect(master); o2.start(t0); o2.stop(t0 + 1.3);
      }
    }
    return { arm, toggle, blip, isMuted: () => muted };
  })();

  function updateSoundBtn() {
    const btn = $('soundBtn');
    btn.setAttribute('aria-pressed', String(!Sound.isMuted()));
    btn.querySelector('.tool-txt').textContent = Sound.isMuted() ? '静音' : '声音';
  }
  updateSoundBtn();
  $('soundBtn').addEventListener('click', () => { Sound.toggle(); Sound.blip('hover'); });

  /* ── UI 流程 ───────────────────────────────────────────────────── */
  const ui = {
    menu: $('menu'), select: $('select'), how: $('how'),
    subtitle: $('subtitle'), card: $('card'), skip: $('skipIntro'),
    transition: $('gateTransition'), toast: $('enterToast'),
  };
  let introDone = false;
  let subTimer = 0;

  function showSub(cn, en, hold) {
    ui.subtitle.querySelector('.sub-cn').textContent = cn;
    ui.subtitle.querySelector('.sub-en').textContent = en || '';
    ui.subtitle.classList.toggle('show', !!cn);
    clearTimeout(subTimer);
    if (hold) subTimer = setTimeout(() => ui.subtitle.classList.remove('show'), hold);
  }

  function setPhase(p) {
    phase = p;
    ui.menu.classList.toggle('on', p === 'menu');
    ui.select.classList.toggle('on', p === 'select');
    $('app').classList.toggle('cinema', p === 'intro');
    ui.skip.classList.toggle('show', p === 'intro');
  }

  function startIntro() {
    ui.card.classList.add('show');
    setTimeout(() => ui.card.classList.remove('show'), 3000);
    setPhase('intro');
    if (reduced) { finishIntro(true); return; }
    camTo(VIEWS.intro, 0);
    camTo(VIEWS.menu, 7.2);
    setTimeout(() => { if (phase === 'intro') finishIntro(false); }, 6100);
  }

  function finishIntro(skipped) {
    if (introDone) return;
    introDone = true;
    ui.skip.classList.remove('show');
    ui.card.classList.remove('show');
    if (skipped) camTo(VIEWS.menu, 0.9);
    setTimeout(() => {
      setPhase('menu');
      showSub('断 月 台 · 夜 弈', 'THE TERRACE OF THE BROKEN MOON', 3200);
    }, skipped ? 500 : 300);
  }

  function clearRigsExcept(c) {
    rigCache.forEach((x) => { if (x !== c) x.root.visible = false; });
  }

  function enterSelect() {
    setPhase('select');
    Sound.blip('click');
    const c = getRig(selection);
    clearRigsExcept(c);
    c.root.visible = true;
    c.drag = 0; c.dragTarget = 0;
    applyCharBase(c, SELECT_CHAR, 0.12);
    setMood(c, false);
    focus = c;
    updateContact();
    updateRoster();
    updatePanel();
    camTo(selection === 'gojo' ? VIEWS.selectGojo : VIEWS.select, 1.6);
    showSub('选 择 出 战 角 色', 'CHOOSE YOUR CHAMPION', 2400);
    if (c !== hero) hero.root.visible = false;
  }

  function backToMenu() {
    Sound.blip('click');
    setPhase('menu');
    rigCache.forEach((c) => { if (c !== hero) c.root.visible = false; });
    hero.root.visible = true;
    setMood(hero, true);
    focus = hero;
    applyCharBase(hero, MENU_CHAR, 2.85);
    hero.drag = 0; hero.dragTarget = 0;
    updateContact();
    camTo(VIEWS.menu, 1.3);
    showSub('', '', 0);
  }

  function selectChar(id) {
    if (!CHAMPS[id]) return;
    if (id === selection && focus && focus.id === id) return;
    selection = id;
    const c = getRig(id);
    clearRigsExcept(c);
    c.root.visible = true;
    c.drag = 0; c.dragTarget = 0;
    applyCharBase(c, SELECT_CHAR, 0.12);
    setMood(c, false);
    focus = c;
    updateContact();
    updatePanel();
    updateRoster();
    Sound.blip('hover');
    camTo(id === 'gojo' ? VIEWS.selectGojo : VIEWS.select, 0.9);
  }

  function updatePanel() {
    const d = CHAMPS[selection];
    const i = ORDER.indexOf(selection);
    $('selIdx').textContent = 'CHAMPION ' + String(i + 1).padStart(2, '0') + ' / 11';
    $('selName').textContent = d.name;
    $('selTitle').textContent = d.title;
    $('selRole').textContent = d.role;
    $('selStats').innerHTML = d.stats.map((s) => '<b>' + s + '</b>').join('');
    $('selPassive').textContent = d.passive;
    $('selSkill').textContent = d.skill;
    $('selTrait').textContent = d.trait;
    $('selQuote').textContent = d.quote;
  }

  function updateRoster() {
    const box = $('roster');
    if (!box.children.length) {
      ORDER.forEach((id, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp';
        b.setAttribute('role', 'option');
        b.dataset.id = id;
        b.innerHTML = '<span class="rp-index">' + String(i + 1).padStart(2, '0') + '</span>' +
          '<span class="rp-name">' + CHAMPS[id].name + '</span><span class="rp-tick"></span>';
        b.addEventListener('click', () => selectChar(id));
        b.addEventListener('pointerenter', () => Sound.blip('hover'));
        box.appendChild(b);
      });
    }
    [...box.children].forEach((b) => {
      const on = b.dataset.id === selection;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
  }

  function respond(c) {
    if (!c) return;
    c.respondT = now();
    showSub(CHAMPS[c.id].quote, '', 3200);
  }

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const dragState = { on: false, last: 0 };
  let downAt = null;
  canvas.addEventListener('pointerdown', (e) => {
    downAt = { x: e.clientX, y: e.clientY };
    if (phase === 'select') { dragState.on = true; dragState.last = e.clientX; }
    Sound.arm();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (phase === 'select' && dragState.on && focus) {
      const dx = e.clientX - dragState.last;
      dragState.last = e.clientX;
      focus.drag += dx * 0.006;
      focus.dragTarget = focus.drag;
    }
  });
  window.addEventListener('pointerup', (e) => {
    dragState.on = false;
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    downAt = null;
    if (moved > 10) return;
    if (phase !== 'menu' && phase !== 'select') return;
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(ndc, camera);
    const target = phase === 'select' ? focus : hero;
    if (target && ray.intersectObject(target.root, true).length) respond(target);
  });

  $('createBtn').addEventListener('click', () => { Sound.arm(); enterSelect(); });
  $('joinBtn').addEventListener('click', () => { Sound.arm(); enterSelect(); });
  $('howBtn').addEventListener('click', () => { Sound.arm(); ui.how.classList.add('on'); Sound.blip('click'); });
  $('howClose').addEventListener('click', () => { ui.how.classList.remove('on'); Sound.blip('click'); });
  ui.how.addEventListener('click', (e) => { if (e.target === ui.how) ui.how.classList.remove('on'); });
  $('backMenu').addEventListener('click', backToMenu);
  $('skipIntro').addEventListener('click', () => { Sound.arm(); finishIntro(true); });
  $('confirmBtn').addEventListener('click', () => { Sound.arm(); Sound.blip('confirm'); });
  $('soundBtn').addEventListener('pointerenter', () => Sound.blip('hover'));

  window.addEventListener('keydown', (e) => {
    Sound.arm();
    if (e.key === 'Escape') {
      if (ui.how.classList.contains('on')) ui.how.classList.remove('on');
      else if (phase === 'select') backToMenu();
      else if (phase === 'intro') finishIntro(true);
    }
    if (phase === 'select' && (e.key === 'ArrowDown' || e.key === 'ArrowRight')) {
      selectChar(ORDER[(ORDER.indexOf(selection) + 1) % ORDER.length]);
      e.preventDefault();
    }
    if (phase === 'select' && (e.key === 'ArrowUp' || e.key === 'ArrowLeft')) {
      selectChar(ORDER[(ORDER.indexOf(selection) - 1 + ORDER.length) % ORDER.length]);
      e.preventDefault();
    }
  });

  // 宿主桥：沿用 v5 的接口，并给宿主提供更细的过渡控制
  window.__flow = {
    state: () => ({ sel: selection, phase }),
    setBusy: (on) => ui.toast.classList.toggle('on', !!on),
    clearTransition: () => ui.transition.classList.remove('on'),
    playTransition: () => ui.transition.classList.add('on'),
  };

  /* ── 窗口尺寸 ──────────────────────────────────────────────────── */
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    VIEWS.menu = w <= 820
      ? { pos: [1.35, 1.25, 8.0], look: [2.3, 1.6, -12.0], fov: 34 }
      : { pos: [1.02, 1.0, 5.44], look: [2.45, 1.85, -12.8], fov: 31 };
  }
  window.addEventListener('resize', resize);
  resize();

  /* ── 主循环 ────────────────────────────────────────────────────── */
  let lastT = now();
  function frame() {
    const t = now();
    const dt = Math.min(0.05, Math.max(0, t - lastT));
    lastT = t;
    updateCamera(t);
    updateWorld(t);
    animateChar(focus, t, dt);
    if (hero !== focus && hero.root.visible) animateChar(hero, t, dt);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  setPhase('boot');
  requestAnimationFrame(frame);
  updateContact();
  setTimeout(() => {
    $('boot').classList.add('done');
    setTimeout(() => {
      $('boot').style.display = 'none';
      startIntro();
    }, 700);
  }, 900);

  window.addEventListener('pointerdown', () => Sound.arm(), { once: true });

  window.__v8 = {
    view: () => ({ pos: camera.position.toArray(), look: cam.look.toArray(), fov: camera.fov }),
    phase: () => phase,
    sel: () => selection,
    renderer,
    // 调试：量当前焦点角色在屏幕上的包围盒（用身高+体宽采样，避开蒙皮包围盒不准的问题）
    box: () => {
      const c = focus || hero;
      const h = c.glb ? (GLB_CHARS[c.id] || {}).height || 1.9 : 1.85;
      const rad = c.glb ? 0.46 : 0.34;
      const px = c.root.position.x, pz = c.root.position.z;
      const pts = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const x = px + Math.cos(a) * rad, z = pz + Math.sin(a) * rad;
        pts.push([x, 0, z], [x, h, z], [x, h * 0.55, z]);
      }
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      pts.forEach(([x, y, z]) => {
        const v = new THREE.Vector3(x, y, z).project(camera);
        const sx = (v.x * 0.5 + 0.5) * innerWidth;
        const sy = (-v.y * 0.5 + 0.5) * innerHeight;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx);
        y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      });
      return { x0: Math.round(x0), y0: Math.round(y0), x1: Math.round(x1), y1: Math.round(y1),
        w: Math.round(x1 - x0), h: Math.round(y1 - y0), W: innerWidth, H: innerHeight };
    },
    anchor: () => {
      const c = focus || hero;
      const h = c.glb ? (GLB_CHARS[c.id] || {}).height || 1.9 : 1.85;
      return { x: c.root.position.x, z: c.root.position.z, mid: h * 0.5, h };
    },
    camSet: (pos, look, fov) => {
      camBase = {
        pos: new THREE.Vector3(pos[0], pos[1], pos[2]),
        look: new THREE.Vector3(look[0], look[1], look[2]),
        fov: fov || camBase.fov,
      };
      cam.tw = null;
      cam.pos.copy(camBase.pos);
      cam.look.copy(camBase.look);
      cam.fov = camBase.fov;
    },
  };
})();


























