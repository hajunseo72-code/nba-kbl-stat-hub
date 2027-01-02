// 감독 모드 엔진: 화면과 상관없는 계산만 한다. 화면은 gm-ui.js에 있다.
// 선수 능력치 <-> 경기 중 확률은 RT 표 하나로 서로 바꾼다. 능력치가 오르면 실제 경기 기록도 같이 바뀐다.
(function (root) {
  'use strict';
  // 리그 설정. NBA와 KBL이 같은 엔진을 쓴다. K가 참이면 KBL 규칙으로 돈다
  const make = (LG) => {
    const KBL = LG == 'kbl';
    // 쿼터 길이(분), 전체 분, 퇴장 파울, 정식 선수 한도, 여름 한도, 시즌 경기 수
    const QL = KBL ? 10 : 12,
      QS = QL * 60,
      GM0 = QL * 4,
      TM = GM0 * 5,
      FO = KBL ? 5 : 6,
      RMAX = KBL ? 22 : 15,
      SMAX = KBL ? 24 : 20,
      GN = KBL ? 54 : 82;
    const R = Math.random,
      clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
      rint = (a, b) => a + Math.floor(R() * (b - a + 1)),
      pickOf = (a) => a[Math.floor(R() * a.length)];
    const gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(6.2832 * R());
    const wpick = (a, w) => {
      let s = 0;
      const W = a.map((x) => {
        const v = Math.max(0, w(x));
        s += v;
        return v;
      });
      let r = R() * s;
      for (let i = 0; i < a.length; i++) {
        r -= W[i];
        if (r <= 0) return a[i];
      }
      return a[a.length - 1];
    };
    const key = (s) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[.'’]/g, '')
        .replace(/-/g, ' ')
        .replace(/\b(jr|sr|ii|iii|iv)\b/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    const hash = (s) => {
      let h = 2166136261;
      for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
      return ((h >>> 0) % 10000) / 10000;
    };
    const TEAMS = (
      KBL
        ? 'KGC SAM SK KOGAS LG SONO DB KCC KT MOB'
        : 'BOS PHI MIA ATL DET ORL NYK CLE CHI IND TOR CHA BKN WAS MIL SAS LAL HOU MIN MEM DAL DEN POR OKC GSW PHX UTA NOP LAC SAC'
    ).split(' ');
    // 금액: KBL도 엔진 안에서는 캡을 NBA와 같은 165로 놓고 계산하고, 보여 줄 때만 억원으로 바꾼다
    const FD = 164.961 * 0.48,
      W1 = (v, p) => (KBL && p?.fx ? `${Math.round((v / FD) * 100)}만 달러` : mny(v));
    const WON = 164.961 / 30,
      mny = (v, d = 1) =>
        KBL ? `${(v / WON).toFixed(Math.abs(v) / WON < 1 ? 2 : d)}억원` : `$${v.toFixed(d)}M`,
      CFS = KBL ? ['E'] : ['E', 'W'];
    // 외국인(fx)과 아시아쿼터(aq)는 샐러리캡과 국내 선수 정원에서 뺀다
    const nc = (p) => p.tw || p.fx || p.aq,
      fxLim = (q) => (KBL && (q == 2 || q == 3) ? 2 : 1),
      fxN = (L) => L.reduce((a, p) => a + (p.fx ? 1 : 0), 0);
    const PC = new WeakMap(),
      PL = (g) => {
        let c = PC.get(g);
        if (!c || c.q != g.seq) {
          c = { q: g.seq, a: Object.values(g.P) };
          PC.set(g, c);
        }
        return c.a;
      }; // 선수 목록. 새로 만들면 seq가 바뀌고, 지우면 비운다
    const conf = (t) => (KBL || TEAMS.indexOf(t) < 15 ? 'E' : 'W');
    const addDay = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10),
      dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

    // 능력치 이름: [30점일 때의 값, 99점일 때의 값]
    const RT = {
      use: [8, 31],
      ins: [0.42, 0.645],
      thr: [0.285, 0.425],
      t3: [0, 0.82],
      ft: [0.52, 0.92],
      ftr: [0.02, 0.52],
      pas: [0.5, 10.5],
      hnd: [0.195, 0.075],
      reb: [2.5, 14.5],
      stl: [0.4, 2.3],
      blk: [0.05, 2.9],
    };
    const AT = ['use', 'ins', 'thr', 't3', 'ft', 'ftr', 'pas', 'hnd', 'reb', 'stl', 'blk', 'def', 'sta'];
    const AN = {
      use: '공격 비중',
      ins: '골밑·중거리',
      thr: '3점슛',
      t3: '3점 시도 성향',
      ft: '자유투',
      ftr: '파울 유도',
      pas: '패스',
      hnd: '볼 간수',
      reb: '리바운드',
      stl: '스틸',
      blk: '블록',
      def: '수비',
      sta: '체력',
    };
    const toA = (k, v) => clamp(Math.round(30 + ((v - RT[k][0]) / (RT[k][1] - RT[k][0])) * 69), 20, 99),
      toR = (k, a) => Math.max(k == 'hnd' ? 0.05 : 0, RT[k][0] + ((a - 30) / 69) * (RT[k][1] - RT[k][0]));
    const ppp = (a) => {
      const t = toR('hnd', a.hnd),
        f = toR('ftr', a.ftr),
        s = toR('t3', a.t3),
        g = (1 - t) / (1 + 0.44 * f);
      return g * (s * 3 * toR('thr', a.thr) + (1 - s) * 2 * toR('ins', a.ins) + f * toR('ft', a.ft));
    };
    const KNK = [
      [0.26, 57],
      [0.77, 61],
      [1.07, 64],
      [1.52, 68],
      [2.54, 72],
      [3.83, 75],
      [4.73, 78],
      [6.32, 81],
      [8.38, 84],
      [9.81, 87],
      [10.64, 89],
      [11.69, 91],
      [13.33, 94],
      [17, 97],
      [27, 99],
    ];
    // 36분 기준 기여도(점). 리그 분포로 맞춘 구간표 KN으로 종합 능력치를 만든다
    const rawOf = (a) =>
      toR('use', a.use) * (ppp(a) - 0.86) * 1.3 +
      toR('pas', a.pas) * 0.5 +
      toR('reb', a.reb) * 0.1 +
      toR('stl', a.stl) * 0.5 +
      toR('blk', a.blk) * 0.3 +
      (a.def - 60) * 0.14 +
      (a.sta - 62) * 0.05;
    const KN = KBL
      ? KNK
      : [
          [0, 56],
          [1.6, 61],
          [2.9, 65],
          [4.1, 68],
          [5.2, 71],
          [5.9, 73],
          [6.6, 75],
          [7.5, 77],
          [8.3, 79],
          [9.3, 82],
          [10.3, 84],
          [11.8, 88],
          [12.9, 90],
          [15.5, 94],
          [20.5, 97],
          [27, 99],
        ];
    const ovr = (p) => {
      const v = rawOf(p.a);
      if (v <= KN[0][0]) return Math.max(40, Math.round(56 + v * 3));
      for (let i = 1; i < KN.length; i++)
        if (v <= KN[i][0]) {
          const [a, b] = KN[i - 1],
            [c, d] = KN[i];
          return Math.round(b + ((v - a) / (c - a)) * (d - b));
        }
      return 99;
    };

    const ageOn = (p, d) => {
      const y = +d.slice(0, 4) - +p.b.slice(0, 4);
      return y - (d.slice(5) < p.b.slice(5) ? 1 : 0);
    };
    const isG = (p) => p.ps.includes('G'),
      isF = (p) => p.ps.includes('F'),
      isC = (p) => p.ps.includes('C'),
      isBig = (p) => isC(p) || p.cm >= (KBL ? 200 : 207);
    const SN = [
      'gp',
      'gs',
      'min',
      'pts',
      'fgm',
      'fga',
      'tpm',
      'tpa',
      'ftm',
      'fta',
      'orb',
      'reb',
      'ast',
      'stl',
      'blk',
      'to',
      'pf',
    ];
    const newS = () => SN.map(() => 0),
      SI = Object.fromEntries(SN.map((k, i) => [k, i]));

    const CAP0 = KBL
      ? { floor: 0, cap: 164.961, tax: 164.961, a1: 181.457, a2: 197.953, mle: 0, tmle: 0, min: 2.3 }
      : {
          floor: 148.465,
          cap: 164.961,
          tax: 200.428,
          a1: 209.015,
          a2: 221.686,
          mle: 15.044,
          tmle: 6.06,
          min: 2.3,
        };
    const capFor = (n) => {
      if (!n) return { ...CAP0 };
      const g = KBL ? 1.03 ** n : (176 / 164.961) * 1.05 ** (n - 1),
        o = {};
      for (const k in CAP0) o[k] = CAP0[k] * g;
      return o;
    };
    // 시장 연봉(백만 달러, 1년차 캡 기준)
    const MS = KBL
      ? [
          [57, 2.3],
          [64, 2.6],
          [68, 4],
          [72, 7],
          [75, 11],
          [78, 18],
          [80, 25],
          [83, 33],
          [86, 40],
          [89, 46],
          [92, 54],
          [99, 60],
        ]
      : [
          [60, 2.3],
          [68, 2.6],
          [71, 4],
          [74, 8],
          [77, 13],
          [80, 20],
          [83, 29],
          [86, 38],
          [89, 47],
          [92, 54],
          [99, 60],
        ];
    const lerp = (K, x) => {
      if (x <= K[0][0]) return K[0][1];
      for (let i = 1; i < K.length; i++)
        if (x <= K[i][0]) {
          const [a, b] = K[i - 1],
            [c, d] = K[i];
          return b + ((x - a) / (c - a)) * (d - b);
        }
      return K[K.length - 1][1];
    };

    // ---------- 이름값 ----------
    // 수상 경력으로 쌓은 점수(fp)와 지금 실력을 합쳐 0~1로 본다. 이름값이 높으면 노쇠가 느리고 시장 가치가 덜 떨어진다
    const FW = {
      MVP: 12,
      FMVP: 6,
      NBA1: 5,
      NBA2: 3.5,
      NBA3: 2.5,
      AS: 2.2,
      DPOY: 4,
      DEF1: 1.5,
      DEF2: 0.8,
      ROY: 2,
      CH: 1.5,
      CFMVP: 1.5,
      CPOY: 1,
      SMOY: 1,
      ASMVP: 1,
      MIP: 1,
      ROOK1: 0.7,
    };
    const awP = (s) =>
      +(s || '')
        .split(';')
        .reduce((a, x) => {
          const [k, y] = x.split(':');
          return a + (FW[k] || 0) * (y ? y.split(',').length : 0);
        }, 0)
        .toFixed(1);
    const fame = (p) =>
      1 - Math.exp(-((p.fp || 0) + Math.max(0, p.o - 80) * 0.8 + (p.pk && p.pk < 4 ? 2 : 0)) / 30);
    const ageF = (p, a) => {
      const k = a >= 35 ? 0.6 : a >= 33 ? 0.78 : 1;
      return (k + (1 - k) * fame(p) * 0.65) * (1 + 0.12 * fame(p));
    };
    // 통산 기록: [경기, 득점, 리바운드, 어시스트, 스틸, 블록]. 이번 시즌 전까지의 합이다
    const CI = [0, 3, 11, 12, 13, 14],
      crOf = (h) =>
        (h || '')
          .split(';')
          .filter(Boolean)
          .reduce(
            (a, l) => {
              const v = l.split(',');
              if (+v[0] < 2027) [2, 15, 11, 12, 13, 14].forEach((k, i) => (a[i] += +v[k] || 0));
              return a;
            },
            [0, 0, 0, 0, 0, 0],
          );
    const car = (p) => CI.map((k, i) => (p.cr?.[i] || 0) + p.s[k]);
    function setFame(g, rows) {
      const m = new Map(
        rows.map((l) => {
          const x = l.split('|');
          return [key(x[0]), x];
        }),
      );
      for (const p of Object.values(g.P)) {
        const x = p.fic ? null : m.get(key(p.n));
        if (p.fp == null) p.fp = awP(x?.[3]);
        if (!p.cr) p.cr = crOf(x?.[4]);
      }
    }
    const FL = (p) => {
      const f = fame(p);
      return f >= 0.85
        ? '전설'
        : f >= 0.62
          ? '슈퍼스타'
          : f >= 0.38
            ? '스타'
            : f >= 0.18
              ? '알려진 선수'
              : '평범';
    };

    // ---------- 새 게임 ----------
    // src: {SP,ST,games,players,sal,inj,prof,draft} 모두 허브가 쓰는 원본 줄 모양 그대로
    function create(src, me, mode, name) {
      if (KBL) return createK(src, me, mode, name);
      const g = {
        v: 1,
        me,
        mode,
        name: name || '감독',
        yr: 0,
        sy: 2027,
        date: '',
        ph: 'season',
        P: {},
        T: {},
        S: [],
        rec: {},
        msg: [],
        tr: { foc: 'bal', int: 1, ind: {} },
        tac: { pace: 0, off: 'bal', def: 'man', cr: 0, star: '' },
        ln: { st: [], mn: {}, auto: true },
        tru: 62,
        hist: [],
        seq: 1,
        fo: null,
        po: null,
        offers: [],
        lastDev: '',
        careerW: 0,
        careerL: 0,
        start: '',
      };
      const prof = new Map(
          src.prof.map((l) => {
            const x = l.split('|');
            return [key(x[0]), x];
          }),
        ),
        sp = new Map(
          src.SP.map((l) => {
            const x = l.split('|');
            return [key(x[0]), x];
          }),
        ),
        sal = new Map(),
        dead = {};
      for (const l of src.sal) {
        const [n, t, s, k, ...f] = l.split('|');
        const y = [+s / 1e6],
          o = [''];
        for (const v of f) {
          const m = /^(\d+)([PT]?)$/.exec(v || '');
          if (!m || !+m[1]) break;
          y.push(+m[1] / 1e6);
          o.push(m[2]);
        }
        if (k == 'D') (dead[t] ??= []).push({ n, y });
        else sal.set(key(n), { y, o, t });
      }
      const tp = {};
      for (const l of src.ST) {
        const x = l.split('|').map((v, i) => (i ? +v : v));
        tp[x[0]] = { gp: x[1], pl: (x[3] + 0.44 * x[7] + x[13]) / x[1], opp: x[16] / x[1] };
      }
      const avgPl = Object.values(tp).reduce((s, x) => s + x.pl, 0) / 30 || 100;
      for (const t of TEAMS)
        g.T[t] = {
          id: t,
          pace: clamp((tp[t]?.pl || avgPl) / avgPl, 0.95, 1.05),
          dead: (dead[t] || []).map((d) => ({ n: d.n, y: d.y.map((v) => +v.toFixed(3)) })),
          mle: 0,
          pk: [],
        };
      for (let y = 0; y < 4; y++)
        for (const t of TEAMS) for (const r of [1, 2]) g.T[t].pk.push({ y: 2027 + y, r, o: t });
      const inj = new Map();
      for (const l of src.inj || []) {
        const x = l.split('|');
        if (x[2] != 'D') inj.set(key(x[0]), x);
      }
      const LEAG = [0.545, 0.362, 0.78]; // 2점, 3점, 자유투 성공률을 끌어당길 기준
      for (const l of src.players) {
        const [n, t, no, ps, ht, wt] = l.split('|');
        if (t && !g.T[t]) continue;
        const k = key(n),
          pf = prof.get(k),
          c = sp.get(k),
          [f, i] = ht.split('-'),
          cm = Math.round(f * 30.48 + i * 2.54);
        const big = /C/.test(ps),
          grd = /^G/.test(ps),
          H = (pf?.[4] || '')
            .split(';')
            .filter(Boolean)
            .map((s) => s.split(',')),
          L = H.filter((s) => +s[0] == 2026)[0] || H.filter((s) => +s[0] == 2025)[0];
        const z = {
            m: 0,
            g: 0,
            fgm: 0,
            fga: 0,
            tpm: 0,
            tpa: 0,
            ftm: 0,
            fta: 0,
            reb: 0,
            ast: 0,
            stl: 0,
            blk: 0,
            to: 0,
          },
          add = (w, v) => {
            for (const q in v) z[q] += v[q] * w;
          };
        if (c) {
          const v = c.map(Number);
          add(1, {
            m: v[3],
            g: v[2],
            fgm: v[4],
            fga: v[5],
            tpm: v[6],
            tpa: v[7],
            ftm: v[8],
            fta: v[9],
            reb: v[10] + v[11],
            ast: v[12],
            stl: v[13],
            blk: v[14],
            to: v[15],
          });
        }
        if (L) {
          const v = L.map(Number);
          add(c ? 0.45 : 0.7, {
            m: v[4],
            g: v[2],
            fgm: v[5],
            fga: v[6],
            tpm: v[7],
            tpa: v[8],
            ftm: v[9],
            fta: v[10],
            reb: v[11],
            ast: v[12],
            stl: v[13],
            blk: v[14],
            to: v[4] * (0.035 + (0.16 * v[12]) / Math.max(1, v[4])),
          });
        }
        // 표본이 적은 선수는 후보 선수 평균 쪽으로 당긴다
        const B = big
            ? { fga: 9, tpa: 2, fta: 2.6, reb: 9.5, ast: 1.7, stl: 0.8, blk: 1.3, to: 1.6 }
            : grd
              ? { fga: 11.5, tpa: 5.6, fta: 1.9, reb: 4, ast: 4, stl: 1.15, blk: 0.35, to: 1.9 }
              : { fga: 10.5, tpa: 5, fta: 1.9, reb: 5.6, ast: 2, stl: 1, blk: 0.6, to: 1.4 },
          W = 300,
          r = (q) => ((z[q] / 1 + (B[q] / 36) * W) / (z.m + W)) * 36;
        const fga = r('fga'),
          tpa = r('tpa'),
          fta = r('fta'),
          to = r('to'),
          use = fga + 0.44 * fta + to,
          p2 = (z.fgm - z.tpm + LEAG[0] * (big ? 1.06 : 0.94) * 90) / (z.fga - z.tpa + 90),
          p3 = (z.tpm + (big ? 0.335 : 0.35) * 130) / (z.tpa + 130),
          pf3 = (z.ftm + LEAG[2] * (big ? 0.9 : 1) * 35) / (z.fta + 35);
        const mpg = z.g ? z.m / z.g : 8,
          aw = pf?.[3] || '',
          dfA = (aw.match(/(DPOY|DEF1|DEF2):([0-9,]+)/g) || []).reduce((s, x) => {
            const ys = x
              .split(':')[1]
              .split(',')
              .map(Number)
              .filter((y) => y >= 2024);
            return s + ys.length * (x[0] == 'D' && x[1] == 'P' ? 5 : x[3] == '1' ? 4 : 3);
          }, 0);
        const td = t && tp[t] ? (112.5 - tp[t].opp / (tp[t].pl / avgPl)) * 0.9 : 0;
        const a = {
          use: toA('use', use),
          ins: toA('ins', p2),
          thr: toA('thr', p3),
          t3: clamp(Math.round((tpa / fga / 0.82) * 99), 0, 99),
          ft: toA('ft', pf3),
          ftr: toA('ftr', fta / fga),
          pas: toA('pas', r('ast')),
          hnd: toA('hnd', to / use),
          reb: toA('reb', r('reb')),
          stl: toA('stl', r('stl')),
          blk: toA('blk', r('blk')),
          def: clamp(
            Math.round(
              47 +
                r('stl') * 6 +
                r('blk') * 6.5 +
                (mpg - 16) * 0.42 -
                (use - 15) * 0.35 +
                td +
                Math.min(14, dfA) +
                (cm - 198) * 0.12,
            ),
            30,
            98,
          ),
          sta: clamp(Math.round(40 + mpg * 1.5), 40, 97),
        };
        // 3점 시도 성향은 능력치 눈금과 다르게 0~99를 그대로 쓴다
        a.t3 = clamp(Math.round(30 + (tpa / fga / 0.82) * 69), 30, 99);
        const sl = sal.get(k),
          b = pf?.[1] && /^\d{4}-/.test(pf[1]) ? pf[1] : '2001-07-01',
          dr = (pf?.[2] || '').split(',');
        const p = {
          i: 'p' + g.seq++,
          n,
          t: t || '',
          no,
          ps: ps || 'F',
          b,
          cm,
          a,
          y: H.length,
          sal: sl ? sl.y.map((v) => +v.toFixed(3)) : [t ? 0.6 : 0],
          opt: sl ? sl.o : [''],
          tw: !sl && !!t,
          e: 100,
          inj: null,
          mo: 70,
          fm: 0,
          s: newS(),
          q: newS(),
          pk: +dr[2] || 0,
          fp: awP(pf?.[3]),
          cr: crOf(pf?.[4]),
        };
        if (p.y == 0 && +dr[0] == 2026) p.rk = 1;
        if (mode == 'now' && c) {
          const v = c.map(Number),
            S = p.s;
          S[0] = v[2];
          S[1] = v[3] / Math.max(1, v[2]) >= 25 ? v[2] : 0;
          S[2] = v[3];
          S[3] = v[17];
          S[4] = v[4];
          S[5] = v[5];
          S[6] = v[6];
          S[7] = v[7];
          S[8] = v[8];
          S[9] = v[9];
          S[10] = v[10];
          S[11] = v[10] + v[11];
          S[12] = v[12];
          S[13] = v[13];
          S[14] = v[14];
          S[15] = v[15];
          S[16] = v[16];
        }
        g.P[p.i] = p;
      }
      for (const p of PL(g)) {
        p.o = ovr(p);
        setPot(p, ageOn(p, '2026-12-31'));
      }
      // 일정: 미국 동부 날짜로 나눈다. NBA컵 결승은 정규시즌 기록에 들어가지 않는다
      const gm = new Map();
      for (const l of src.games) {
        const x = l.split('|');
        if (x[5] == 'P' || x[6] == 'NBA컵 결승' || /플레이/.test(x[6] || '') || !g.T[x[1]] || !g.T[x[2]])
          continue;
        const d = new Date(Date.parse(x[0]) - 5 * 36e5).toISOString().slice(0, 10);
        gm.set(d + x[1] + x[2], {
          d,
          a: x[1],
          h: x[2],
          as: x[5] == 'F' ? +x[3] : 0,
          hs: x[5] == 'F' ? +x[4] : 0,
          f: x[5] == 'F' ? 1 : 0,
        });
      }
      g.S = [...gm.values()].sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0));
      if (mode != 'now')
        for (const x of g.S) {
          x.f = 0;
          x.as = x.hs = 0;
        }
      g.date = (g.S.find((x) => !x.f) || g.S[g.S.length - 1]).d;
      g.start = g.date;
      g.lastDev = g.date;
      if (mode == 'now')
        for (const [k, x] of inj) {
          const p = PL(g).find((p) => key(p.n) == k);
          if (!p) continue;
          let d = 10;
          const m = /^(?:(\d+)\/(\d+)|(\d+)월 (\d+)일)/.exec(x[4] || '');
          if (x[4] == '시즌 아웃') d = 230;
          else if (m) {
            const mo = +(m[1] || m[3]),
              da = +(m[2] || m[4]);
            d = Math.max(
              1,
              dayDiff(
                g.date,
                `${mo >= 7 ? 2026 : 2027}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`,
              ),
            );
          }
          p.inj = { u: addDay(g.date, d), l: x[3] || '부상' };
        }
      g.draft = src.draft.map((l, i) => prospect(l, i));
      fillFA(g, 36);
      recount(g);
      if (mode == 'now') g.w0 = { t: me, w: g.rec[me].w, l: g.rec[me].l };
      goals(g);
      autoLine(g);
      g.offers = [];
      initClub(g);
      mail(
        g,
        'boss',
        '구단주의 환영 인사',
        `${g.name} 감독님, 우리 팀에 오신 것을 환영합니다. 이번 시즌 목표는 "${g.goal.l}"입니다. 선수단과 전술부터 확인해 주세요.`,
      );
      return g;
    }
    // KBL 새 게임. src: {k:{st,sal,by}, roster, games, inj, draft}
    // 능력치는 이번 시즌 모든 경기의 박스스코어로 계산한다. 공개되지 않은 보수, 계약 기간, 나이는 추정한다
    function createK(src, me, mode, name) {
      const g = {
        v: 1,
        lg: 'kbl',
        me,
        mode,
        name: name || '감독',
        yr: 0,
        sy: 2027,
        date: '',
        ph: 'season',
        P: {},
        T: {},
        S: [],
        rec: {},
        msg: [],
        tr: { foc: 'bal', int: 1, ind: {} },
        tac: { pace: 0, off: 'bal', def: 'man', cr: 0, star: '' },
        ln: { st: [], mn: {}, auto: true },
        tru: 62,
        hist: [],
        seq: 1,
        fo: null,
        po: null,
        offers: [],
        lastDev: '',
        careerW: 0,
        careerL: 0,
        start: '',
      };
      const st = new Map(
          src.k.st.map((l) => {
            const [i, ...v] = l.split('|');
            return [i, v.map(Number)];
          }),
        ),
        F = src.games.map((l) => l.split('|')).filter((x) => x[6] == 'F'),
        op = {},
        gp = {};
      for (const x of F) {
        op[x[2]] = (op[x[2]] || 0) + +x[5];
        op[x[3]] = (op[x[3]] || 0) + +x[4];
        gp[x[2]] = (gp[x[2]] || 0) + 1;
        gp[x[3]] = (gp[x[3]] || 0) + 1;
      }
      for (const t of TEAMS) {
        g.T[t] = { id: t, pace: 1, dead: [], mle: 0, pk: [] };
        for (let y = 0; y < 3; y++) for (const r of [1, 2]) g.T[t].pk.push({ y: 2027 + y, r, o: t });
      }
      const seen = new Set(),
        add = (n, t, no, ps, cm, dr, kd) => {
          const id = n + '~' + t;
          if (seen.has(id)) return;
          seen.add(id);
          const v =
              st.get(id) ||
              [...st].find(
                ([k]) =>
                  k.startsWith(n + '~') &&
                  !src.roster.some((r) => r.startsWith(n + '|' + k.split('~')[1] + '|')),
              )?.[1] ||
              newS(),
            fx = kd == '외국',
            aq = kd == '아시아쿼터',
            P = ps.includes('센') ? 'C' : ps.includes('가') ? 'G' : 'F',
            m = v[2],
            W = fx ? 160 : 220;
          const B = fx
              ? { fga: 17, tpa: 4, fta: 5, reb: 11, ast: 2.8, stl: 1.1, blk: 1, to: 2.6 }
              : P == 'C'
                ? { fga: 7.5, tpa: 1.2, fta: 1.8, reb: 6.4, ast: 1.3, stl: 0.7, blk: 0.7, to: 1.3 }
                : P == 'G'
                  ? { fga: 9.5, tpa: 5, fta: 1.5, reb: 3.1, ast: 3.4, stl: 1.1, blk: 0.15, to: 1.6 }
                  : { fga: 8.8, tpa: 4.6, fta: 1.4, reb: 4.2, ast: 1.5, stl: 0.9, blk: 0.3, to: 1.2 },
            rr = (q, x) => ((x + (B[q] / 36) * W) / (m + W)) * 36;
          const fga = rr('fga', v[5]),
            tpa = rr('tpa', v[7]),
            fta = rr('fta', v[9]),
            to = rr('to', v[15]),
            use = fga + 0.44 * fta + to,
            p2 = (v[4] - v[6] + (fx ? 0.54 : 0.5) * 70) / (v[5] - v[7] + 70),
            p3 = (v[6] + (P == 'C' ? 0.29 : 0.325) * 70) / (v[7] + 70),
            pf = (v[8] + (fx ? 0.7 : 0.73) * 22) / (v[9] + 22),
            mpg = v[0] ? m / v[0] : 5,
            stl = rr('stl', v[13]),
            blk = rr('blk', v[14]),
            td = gp[t] ? (84 - op[t] / gp[t]) * 0.8 : 0;
          const a = {
            use: toA('use', use),
            ins: toA('ins', p2),
            thr: toA('thr', p3),
            t3: clamp(Math.round(30 + (tpa / fga / 0.82) * 69), 30, 99),
            ft: toA('ft', pf),
            ftr: toA('ftr', fta / fga),
            pas: toA('pas', rr('ast', v[12])),
            hnd: toA('hnd', to / use),
            reb: toA('reb', rr('reb', v[11])),
            stl: toA('stl', stl),
            blk: toA('blk', blk),
            def: clamp(
              Math.round(49 + stl * 6 + blk * 6 + (Math.min(mpg, 34) - 15) * 0.5 + td + (cm - 193) * 0.14),
              32,
              96,
            ),
            sta: clamp(Math.round(42 + mpg * 1.5), 42, 97),
          };
          const dy = +(/^\d{4}/.exec(dr || '') || [])[0] || 0,
            h = hash(n + 'by'),
            y0 = src.k.by[id] || src.k.by[n] || (dy ? dy - 22 - (h < 0.25 ? 1 : 0) : fx ? 1996 : 1999),
            p = {
              i: 'p' + g.seq++,
              n,
              t,
              no: String(no || ''),
              ps: P,
              b: `${y0}-${String(1 + Math.floor(h * 12)).padStart(2, '0')}-15`,
              cm,
              a,
              y: dy ? 2026 - dy : 3,
              sal: [0],
              opt: [''],
              tw: false,
              e: 100,
              inj: null,
              mo: 70,
              fm: 0,
              s: newS(),
              q: newS(),
              pk: +(/(\d+)순위/.exec(dr || '') || [])[1] || 0,
              fp: 0,
              cr: [0, 0, 0, 0, 0, 0],
            };
          if (fx) p.fx = 1;
          if (aq) p.aq = 1;
          const ag = 2026 - y0;
          p.ms = fx || aq || ag >= 28 || hash(n + 'ms') < (ag >= 26 ? 0.6 : 0.25) ? 1 : 0;
          if (dy == 2026) p.rk = 1;
          if (mode == 'now' && v[0]) p.s = v.map((x, i) => (i == 2 ? Math.round(x) : x));
          g.P[p.i] = p;
        };
      for (const l of src.roster) {
        const [n, t, no, ps, ht, , dr, kd] = l.split('|');
        if (g.T[t]) add(n, t, no, ps, parseInt(ht) || 190, dr, kd);
      }
      for (const p of PL(g)) {
        p.o = ovr(p);
        const a = ageOn(p, '2026-12-31');
        setPot(p, a);
        if (p.fx || (p.aq && a > 26)) p.pt = p.o;
      }
      // 보수: 발표된 금액을 쓰고, 나머지는 구단 총액에 맞춰 실력 순으로 나눈다
      for (const t of TEAMS) {
        const L = roster(g, t),
          S = src.k.sal[t],
          kn = {};
        for (const x of S.p.split(',')) {
          const [n, v] = x.split(':');
          kn[n] = +v * WON;
        }
        const D = L.filter((p) => !nc(p)),
          un = D.filter((p) => !kn[p.n]),
          left = S.u * WON - D.reduce((s, p) => s + (kn[p.n] || 0), 0),
          w = un.map((p) => lerp(MS, p.o) ** 0.85 + 0.3),
          sw = w.reduce((a, b) => a + b, 0);
        un.forEach(
          (p, i) =>
            (kn[p.n] =
              p.rk && p.pk
                ? p.pk <= 10
                  ? 6
                  : 2.5
                : clamp((left * w[i]) / sw, 2.3, Math.max(4, lerp(MS, p.o) * 1.15))),
        );
        const yr = (p, m) => (p.rk ? 3 : 1 + Math.floor(hash(p.n + 'yr') * m)),
          set = (p, v, n) => {
            p.sal = Array.from({ length: n }, (_, i) => +(v * (1 + 0.04 * i)).toFixed(3));
            p.opt = p.sal.map(() => '');
          };
        for (const p of D) set(p, kn[p.n], yr(p, 3));
        const X = L.filter((p) => p.fx),
          fs = X.map((p) => lerp(MS, p.o) * 0.95),
          sm = fs.reduce((a, b) => a + b, 0);
        X.forEach((p, i) => set(p, Math.min(FD * 0.7, fs[i] * Math.min(1, FD / sm)), 1));
        for (const p of L.filter((p) => p.aq))
          set(p, clamp(lerp(MS, p.o) * 0.55, 2.5, CAP0.cap / 6), 1 + Math.floor(hash(p.n + 'yr') * 2));
      }
      g.S = src.games
        .map((l) => l.split('|'))
        .filter((x) => g.T[x[2]] && g.T[x[3]])
        .map((x) => ({
          d: x[0],
          h: x[2],
          a: x[3],
          hs: x[6] == 'F' ? +x[4] : 0,
          as: x[6] == 'F' ? +x[5] : 0,
          f: x[6] == 'F' ? 1 : 0,
        }))
        .sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0));
      if (mode != 'now')
        for (const x of g.S) {
          x.f = 0;
          x.hs = x.as = 0;
        }
      g.date = (g.S.find((x) => !x.f) || g.S[g.S.length - 1]).d;
      g.start = g.date;
      g.lastDev = g.date;
      if (mode == 'now')
        for (const l of src.inj || []) {
          const [n, t, w, x] = l.split('|'),
            p = PL(g).find((p) => p.n == n && p.t == t);
          if (!p) continue;
          const wk = /(\d+)주/.exec(x || ''),
            out = /시즌 ?아웃/.test(w + x);
          p.inj = {
            u: addDay(g.date, out ? 200 : wk ? wk[1] * 5 : /감기|독감/.test(w) ? 3 : 12),
            l: (w || '부상').replace('으로 결장', ''),
          };
        }
      g.draft = Array.from({ length: 30 }, (_, i) => genClass(g)[i]);
      fillFA(g, 24);
      recount(g);
      if (mode == 'now') g.w0 = { t: me, w: g.rec[me].w, l: g.rec[me].l };
      goals(g);
      autoLine(g);
      g.offers = [];
      initClub(g);
      mail(
        g,
        'boss',
        '구단주의 환영 인사',
        `${g.name} 감독님, 우리 팀에 오신 것을 환영합니다. 이번 시즌 목표는 "${g.goal.l}"입니다. 선수단과 전술부터 확인해 주세요.`,
      );
      return g;
    }

    function setPot(p, age) {
      const h = hash(p.n),
        hi = p.pk && p.pk <= 5 ? 1.5 : p.pk && p.pk <= 14 ? 0.8 : 0;
      p.pt =
        age >= 27
          ? p.o
          : Math.max(
              p.o,
              Math.min(
                p.o >= 90 ? 99 : age <= 21 ? 97 : 95,
                Math.round(p.o + (27 - age) * (0.9 + hi * 0.5 + h) * (p.o >= 84 ? 0.62 : 1)),
              ),
            );
    }

    // 유망주: 대학·해외 기록과 예상 순위로 능력치를 만든다
    function prospect(l, i) {
      const [n, pos, sch, ht, wt, cl, age, pts, reb, ast, blk, stl] = l.trim().split('|'),
        [f, x] = (ht || '6-6').split('-'),
        big = /^C/.test(pos),
        G = /^[PS]G/.test(pos);
      return {
        n,
        ps: big ? 'C' : G ? 'G' : 'F',
        pos,
        sch,
        cm: Math.round(f * 30.48 + x * 2.54),
        age: +age || 20,
        r: i + 1,
        pts: +pts || 12,
        reb: +reb || 5,
        ast: +ast || 2,
        blk: +blk || 0.4,
        stl: +stl || 1,
        k: 0,
      };
    }
    const FN =
        'Marcus Jalen Tyrese Devon Malik Isaiah Trey Darnell Cameron Xavier Jordan Elijah Andre Quincy Terrence Micah Dante Jamal Kendrick Rashad Luka Mateo Nikola Ivan Emmanuel Kofi Amadou Pierre Hugo Oscar Theo Julian Caleb Mason Noah Ethan Logan Aiden Miles Desmond'.split(
          ' ',
        ),
      LN =
        'Whitfield Okafor Barlow Prescott Langston Mercer Holloway Draper Vaughn Ellison Kincaid Redmond Sayles Norwood Bellamy Crawley Dumont Traylor Petrov Kovac Novak Diallo Ndour Mbaye Laurent Moreau Silva Costa Ferreira Hartwell Winslow Ashby Coleridge Tatlock Brockman Yates Rutledge Hargrove Stokesbury Lindqvist Halvorsen'.split(
          ' ',
        );
    const KS = '김 이 박 최 정 강 조 윤 장 임 한 오 서 신 권 황 안 송 류 홍'.split(' '),
      KF =
        '도윤 시우 준서 하준 지호 현우 민재 건우 우진 선우 태윤 승현 재민 동현 성민 준혁 지훈 영재 상현 태훈 원석 찬영 규민 승우 정훈 민혁 은성 호진 기현 세훈 주원 한결 윤재 태양 수혁 강민'.split(
          ' ',
        ),
      KX =
        '마커스 제일런 디본 말릭 트레이 다넬 캐머런 조던 안드레 단테 저말 켄드릭 라샤드 마테오 이반 엠마누엘 피에르 케일럽 메이슨 로건'.split(
          ' ',
        ),
      KL =
        '윗필드 오카포 바로우 랭스턴 머서 할로웨이 본 엘리슨 레드먼드 노우드 벨라미 크롤리 트레일러 페트로프 노박 디알로 로랑 실바 하트웰 예이츠'.split(
          ' ',
        ),
      KA = '제이 마르코 리코 켄지 안젤로 파울로 료타 미겔'.split(' '),
      KB = '산토스 레예스 크루즈 나카무라 델라크루즈 바티스타 모리 멘도사'.split(' ');
    function fakeK(g, k) {
      for (let i = 0; i < 60; i++) {
        const n =
          k == 'fx'
            ? pickOf(KX) + ' ' + pickOf(KL)
            : k == 'aq'
              ? pickOf(KA) + ' ' + pickOf(KB)
              : pickOf(KS) + pickOf(KF);
        if (!PL(g).some((p) => p.n == n) && !(g.draft || []).some((p) => p.n == n)) return n;
      }
      return pickOf(KS) + pickOf(KF) + rint(2, 9);
    }
    function fakeName(g) {
      if (KBL) return fakeK(g);
      for (let i = 0; i < 40; i++) {
        const n = pickOf(FN) + ' ' + pickOf(LN);
        if (!PL(g).some((p) => p.n == n) && !(g.draft || []).some((p) => p.n == n)) return n;
      }
      return pickOf(FN) + ' ' + pickOf(LN) + ' Jr.';
    }
    function genClass(g) {
      if (KBL)
        return Array.from({ length: 30 }, (_, i) => {
          const ps = pickOf(['G', 'G', 'F', 'F', 'C']),
            z = 1 - i / 34;
          return {
            n: fakeName(g),
            ps,
            pos: { G: '가드', F: '포워드', C: '센터' }[ps],
            sch: pickOf(
              '고려대 연세대 중앙대 성균관대 한양대 경희대 건국대 동국대 단국대 상명대 고교 졸업'.split(' '),
            ),
            cm: Math.round((ps == 'G' ? 184 : ps == 'F' ? 195 : 203) + gauss() * 3.5),
            age: +(20 + R() * 2.9).toFixed(1),
            r: i + 1,
            pts: +(8 + z * 9 + gauss() * 2.5).toFixed(1),
            reb: +((ps == 'C' ? 9 : ps == 'F' ? 6.5 : 3.6) + gauss()).toFixed(1),
            ast: +Math.max(0.5, (ps == 'G' ? 4.6 : 1.8) + gauss() * 1.1).toFixed(1),
            blk: +Math.max(0, (ps == 'C' ? 1.3 : 0.4) + gauss() * 0.3).toFixed(1),
            stl: +Math.max(0.2, 1.3 + gauss() * 0.4).toFixed(1),
            k: 0,
            fic: 1,
          };
        });
      return Array.from({ length: 60 }, (_, i) => {
        const ps = pickOf(['G', 'G', 'F', 'F', 'C']),
          z = 1 - i / 90;
        return {
          n: fakeName(g),
          ps,
          pos: ps == 'G' ? pickOf(['PG', 'SG']) : ps == 'F' ? pickOf(['SF', 'PF']) : 'C',
          sch: pickOf(['대학 1학년', '대학 2학년', '대학 3학년', '대학 4학년', '해외 리그']),
          cm: Math.round((ps == 'G' ? 192 : ps == 'F' ? 204 : 212) + gauss() * 4),
          age: +(18.6 + R() * 3.8).toFixed(1),
          r: i + 1,
          pts: +(10 + z * 9 + gauss() * 3).toFixed(1),
          reb: +((ps == 'C' ? 8 : ps == 'F' ? 6 : 4) + gauss()).toFixed(1),
          ast: +Math.max(0.5, (ps == 'G' ? 4.5 : 2) + gauss() * 1.3).toFixed(1),
          blk: +Math.max(0, (ps == 'C' ? 2 : 0.6) + gauss() * 0.4).toFixed(1),
          stl: +Math.max(0.2, 1.2 + gauss() * 0.4).toFixed(1),
          k: 0,
          fic: 1,
        };
      });
    }
    function baseAttr(ps, q) {
      const a =
        ps == 'C'
          ? {
              use: 50,
              ins: 70,
              thr: 42,
              t3: 38,
              ft: 56,
              ftr: 62,
              pas: 36,
              hnd: 52,
              reb: 74,
              stl: 44,
              blk: 68,
              def: 60,
              sta: 64,
            }
          : ps == 'G'
            ? {
                use: 58,
                ins: 52,
                thr: 58,
                t3: 72,
                ft: 72,
                ftr: 46,
                pas: 58,
                hnd: 54,
                reb: 40,
                stl: 58,
                blk: 30,
                def: 55,
                sta: 66,
              }
            : {
                use: 53,
                ins: 59,
                thr: 56,
                t3: 66,
                ft: 66,
                ftr: 48,
                pas: 42,
                hnd: 56,
                reb: 54,
                stl: 52,
                blk: 42,
                def: 58,
                sta: 65,
              };
      for (const k in a) a[k] = clamp(Math.round(a[k] + gauss() * 5), 25, 92);
      const p = { a };
      let o = ovr(p);
      for (let i = 0; i < 160 && o != q; i++) {
        const k = pickOf(['use', 'ins', 'thr', 'pas', 'hnd', 'reb', 'def', 'stl', 'ft', 'blk']);
        a[k] = clamp(a[k] + (o < q ? 1 : -1), 22, 96);
        o = ovr(p);
      }
      return a;
    }
    function hidden(d) {
      if (d.o) return d;
      if (KBL) {
        const h = hash(d.n + 'x'),
          h2 = hash(d.n + 'y');
        d.o = clamp(Math.round(73 - d.r * 0.35 - Math.sqrt(d.r) * 0.5 + (h - 0.5) * 6), 58, 79);
        d.pt = clamp(Math.round(85.5 - Math.sqrt(d.r) * 2.9 + (h2 - 0.5) * 11), d.o + 1, 93);
        return d;
      }
      const h = hash(d.n + 'x'),
        h2 = hash(d.n + 'y');
      d.o = clamp(Math.round(76.5 - d.r * 0.2 - Math.sqrt(d.r) * 0.55 + (h - 0.5) * 6), 60, 79);
      d.pt = clamp(Math.round(92.5 - Math.sqrt(d.r) * 2.4 + (h2 - 0.5) * 12), d.o + 1, 98);
      return d;
    }
    function rookie(g, d, t, pk) {
      hidden(d);
      const sc = KBL
          ? pk <= 10
            ? lerp(
                [
                  [1, 6.6],
                  [4, 6.6],
                  [8, 4.4],
                  [10, 3.8],
                ],
                pk,
              )
            : 2.3
          : pk <= 30
            ? (lerp(
                [
                  [1, 13.8],
                  [5, 9.2],
                  [10, 6.3],
                  [20, 3.9],
                  [30, 2.9],
                ],
                pk,
              ) *
                capFor(g.yr + 1).cap) /
              CAP0.cap
            : capFor(g.yr + 1).min,
        ys = KBL ? (pk <= 10 ? 3 : 2) : pk <= 30 ? 4 : 2,
        a = baseAttr(d.ps, d.o);
      const adj = (k, v) => (a[k] = clamp(Math.round((a[k] + v) / 2), 22, 92));
      adj('pas', 30 + d.ast * 9);
      adj('reb', 30 + d.reb * 4.6);
      adj('blk', 28 + d.blk * 17);
      const by = g.sy - Math.floor(d.age),
        p = {
          i: 'p' + g.seq++,
          n: d.n,
          t,
          no: String(rint(0, 55)),
          ps: d.ps,
          b: `${by}-${String(rint(1, 12)).padStart(2, '0')}-${String(rint(1, 28)).padStart(2, '0')}`,
          cm: d.cm,
          a,
          y: 0,
          rk: 1,
          sal: Array.from({ length: ys }, (_, i) => +(sc * (1 + 0.05 * i)).toFixed(3)),
          opt: Array(ys).fill(''),
          tw: false,
          e: 100,
          inj: null,
          mo: 75,
          fm: 0,
          s: newS(),
          q: newS(),
          pk,
          fic: d.fic,
        };
      let n = 0;
      p.o = ovr(p);
      while (p.o != d.o && n++ < 120) {
        const k = pickOf(['use', 'ins', 'thr', 'hnd', 'def', 'ft']);
        a[k] = clamp(a[k] + (p.o < d.o ? 1 : -1), 22, 95);
        p.o = ovr(p);
      }
      p.pt = Math.max(p.o, d.pt);
      g.P[p.i] = p;
      return p;
    }
    // KBL 자유계약 풀: 국내 선수, 대체 외국인, 아시아쿼터를 따로 채운다
    function fillK(g, n) {
      const mk = (k, o, age) => {
          const ps = k == 'fx' ? pickOf(['C', 'C', 'F', 'F']) : pickOf(['G', 'G', 'F', 'F', 'C']),
            p = {
              i: 'p' + g.seq++,
              n: fakeK(g, k),
              t: '',
              no: String(rint(0, 55)),
              ps,
              b: `${+g.sy - 1 - age}-${String(rint(1, 12)).padStart(2, '0')}-15`,
              cm: Math.round(
                (k == 'fx' ? (ps == 'C' ? 208 : 202) : ps == 'G' ? 184 : ps == 'F' ? 194 : 201) + gauss() * 3,
              ),
              a: baseAttr(ps, o),
              y: Math.max(1, age - 22),
              sal: [0],
              opt: [''],
              tw: false,
              e: 100,
              inj: null,
              mo: 65,
              fm: 0,
              s: newS(),
              q: newS(),
              pk: 0,
              fic: 1,
              ms: 1,
            };
          if (k) p[k] = 1;
          p.o = ovr(p);
          p.pt = Math.max(p.o, p.o + Math.max(0, 26 - age) + rint(0, 2));
          g.P[p.i] = p;
        },
        c = (f) => PL(g).filter((p) => !p.t && f(p)).length;
      for (let i = c((p) => !nc(p)); i < n; i++) mk('', rint(57, 67), rint(23, 32));
      for (let i = c((p) => p.fx); i < 10; i++) mk('fx', rint(82, 94), rint(24, 33));
      for (let i = c((p) => p.aq); i < 5; i++) mk('aq', rint(68, 80), rint(22, 28));
    }
    function fillFA(g, n) {
      if (KBL) return fillK(g, Math.min(n, 26));
      const have = PL(g).filter((p) => !p.t).length;
      for (let i = have; i < n; i++) {
        const ps = pickOf(['G', 'G', 'F', 'F', 'C']),
          age = rint(22, 33),
          o = rint(60, 69),
          p = {
            i: 'p' + g.seq++,
            n: fakeName(g),
            t: '',
            no: String(rint(0, 55)),
            ps,
            b: `${+g.sy - 1 - age}-${String(rint(1, 12)).padStart(2, '0')}-15`,
            cm: Math.round((ps == 'G' ? 192 : ps == 'F' ? 204 : 211) + gauss() * 3),
            a: baseAttr(ps, o),
            y: Math.max(1, age - 22),
            sal: [0],
            opt: [''],
            tw: false,
            e: 100,
            inj: null,
            mo: 65,
            fm: 0,
            s: newS(),
            q: newS(),
            pk: 0,
            fic: 1,
          };
        p.o = ovr(p);
        p.pt = Math.max(p.o, p.o + Math.max(0, 26 - age) + rint(0, 2));
        g.P[p.i] = p;
      }
    }

    // ---------- 조회 ----------
    const roster = (g, t) =>
        PL(g)
          .filter((p) => p.t == t)
          .sort((a, b) => b.o - a.o),
      healthy = (g, p) => (!p.inj || p.inj.u <= g.date) && !p.gl;
    function recount(g) {
      const r = {};
      for (const t of TEAMS) r[t] = { w: 0, l: 0, hw: 0, hl: 0, pf: 0, pa: 0, cw: 0, cl: 0, st: 0, l10: [] };
      for (const x of g.S)
        if (x.f && !x.po) {
          const hw = x.hs > x.as,
            H = r[x.h],
            A = r[x.a];
          H.pf += x.hs;
          H.pa += x.as;
          A.pf += x.as;
          A.pa += x.hs;
          const same = conf(x.h) == conf(x.a);
          for (const [q, w, ho] of [
            [H, hw, 1],
            [A, !hw, 0],
          ]) {
            w ? q.w++ : q.l++;
            if (ho) w ? q.hw++ : q.hl++;
            if (same) w ? q.cw++ : q.cl++;
            q.st = w ? Math.max(1, q.st + 1) : Math.min(-1, q.st - 1);
            q.l10.push(w ? 1 : 0);
            if (q.l10.length > 10) q.l10.shift();
          }
        }
      g.rec = r;
    }
    const pctOf = (r) => (r.w + r.l ? r.w / (r.w + r.l) : 0);
    const table = (g, c) =>
      TEAMS.filter((t) => !c || conf(t) == c).sort(
        (a, b) =>
          pctOf(g.rec[b]) - pctOf(g.rec[a]) ||
          pctOf({ w: g.rec[b].cw, l: g.rec[b].cl }) - pctOf({ w: g.rec[a].cw, l: g.rec[a].cl }) ||
          g.rec[b].pf - g.rec[b].pa - (g.rec[a].pf - g.rec[a].pa),
      );
    // 출전 시간 배분을 반영한 팀 전력(100번 공격당 점수 차에 가깝다)
    function power(g, t, all) {
      const R0 = roster(g, t)
          .filter((p) => all || healthy(g, p))
          .slice(0, 10),
        M = [35, 34, 32, 30, 27, 22, 20, 17, 13, 10];
      let s = 0;
      if (KBL) {
        const f = R0.filter((p) => p.fx);
        if (f[1]) M[R0.indexOf(f[1])] *= 0.72;
      }
      R0.forEach((p, i) => (s += ((rawOf(p.a) - 6) * M[i]) / 36));
      return s;
    }
    const winP = (g, h, a) => {
      const d = (power(g, h) - power(g, a)) * 0.5 + 2;
      return 1 / (1 + Math.exp(-d / (KBL ? 7.2 : 7.9)));
    };
    function goals(g) {
      const L = [...TEAMS].sort((a, b) => power(g, b, 1) - power(g, a, 1)),
        r = L.indexOf(g.me) + 1;
      if (KBL) {
        g.goal =
          r <= 2
            ? { k: 5, l: '우승에 도전하기' }
            : r <= 4
              ? { k: 3, l: '4강 플레이오프 진출' }
              : r <= 7
                ? { k: 2, l: '플레이오프 진출' }
                : { k: 0, l: '젊은 선수를 키우며 지난해보다 나아지기' };
        g.goal.r = r;
        return;
      }
      g.goal =
        r <= 4
          ? { k: 5, l: '우승에 도전하기' }
          : r <= 9
            ? { k: 3, l: '플레이오프 2라운드 진출' }
            : r <= 15
              ? { k: 2, l: '플레이오프 진출' }
              : r <= 21
                ? { k: 1, l: '플레이인 토너먼트 진출' }
                : { k: 0, l: '젊은 선수를 키우며 지난해보다 나아지기' };
      g.goal.r = r;
    }
    const pay = (g, t) =>
      roster(g, t).reduce((s, p) => s + (nc(p) || p.mil ? 0 : p.sal[0] || 0), 0) +
      g.T[t].dead.reduce((s, d) => s + (d.y[0] || 0), 0);
    const std = (g, t) => roster(g, t).filter((p) => !nc(p)).length,
      fxPay = (g, t, x) =>
        roster(g, t).reduce(
          (s, p) => s + (p.fx && p != x ? (g.ph == 'off' ? p.sal[1] : p.sal[0]) || 0 : 0),
          0,
        ),
      quota = (g, t, p) => {
        const k = p.fx ? 'fx' : 'aq';
        return (
          roster(g, t).filter((q) => q[k] && q != p && (g.ph != 'off' || q.sal[1] > 0)).length <
          (p.fx ? 2 : 1)
        );
      };
    function taxBill(g, v) {
      const C = capFor(g.yr);
      let o = v - C.tax,
        s = 0;
      if (o <= 0) return 0;
      if (KBL) return o * (o <= C.cap * 0.1 ? 0.3 : o <= C.cap * 0.2 ? 0.4 : 0.5);
      const st = (6.06 * C.cap) / CAP0.cap,
        rt = [1, 1.25, 3.5, 4.75];
      for (let i = 0; o > 0; i++) {
        const q = Math.min(st, o);
        s += q * (rt[i] ?? 4.75 + 0.5 * (i - 3));
        o -= q;
      }
      return s;
    }
    function mail(g, k, t, x, act) {
      g.msg.unshift({ i: g.seq++, d: g.date, k, t, x, act, nw: 1 });
      if (g.msg.length > 70) g.msg.length = 70;
    }

    // ---------- 라인업 ----------
    function pickFive(L, m = 1) {
      const f = [],
        ok = (p) => !p.fx || fxN(f) < m,
        use = (c, n) => {
          for (const p of L) {
            if (n <= 0) break;
            if (!f.includes(p) && ok(p) && c(p)) {
              f.push(p);
              n--;
            }
          }
        };
      use(isBig, 1);
      use(isG, 1);
      for (const p of L) {
        if (f.length >= 5) break;
        if (f.includes(p) || !ok(p)) continue;
        if (isC(p) && !isF(p) && f.filter(isC).length >= 2) continue;
        if (isG(p) && !isF(p) && f.filter((x) => isG(x) && !isF(x)).length >= 3) continue;
        f.push(p);
      }
      for (const p of L) if (f.length < 5 && !f.includes(p) && ok(p)) f.push(p);
      return f;
    }
    function autoPlan(g, t) {
      const L = roster(g, t).filter((p) => healthy(g, p)),
        st = pickFive(L).sort((a, b) => b.o - a.o),
        be = L.filter((p) => !st.includes(p)),
        M = [36, 35, 33, 32, 29],
        B = [23, 19, 15, 11, 7],
        mn = {};
      if (KBL) {
        const X = L.filter((p) => p.fx).slice(0, 2),
          D = L.filter((p) => !p.fx),
          DM = [34, 32, 28, 21, 12, 9, 5, 3];
        if (X[0]) mn[X[0].i] = X[1] ? 33 : 37;
        if (X[1]) mn[X[1].i] = 25;
        const S0 = st.filter((p) => !p.fx);
        [...S0, ...D.filter((p) => !S0.includes(p))].slice(0, 8).forEach((p, i) => (mn[p.i] = DM[i]));
        for (const i in mn) if (g.P[i].e < 72) mn[i] = Math.round(mn[i] * 0.88);
        return { st: st.map((p) => p.i), mn: norm240(mn) };
      }
      st.forEach((p, i) => (mn[p.i] = M[i]));
      be.slice(0, 5).forEach((p, i) => (mn[p.i] = B[i]));
      if (be.length && !be.slice(0, 5).some(isBig)) {
        const q = be.find(isBig);
        if (q) {
          const last = be[Math.min(4, be.length - 1)];
          delete mn[last.i];
          mn[q.i] = B[Math.min(4, be.length - 1)] + 3;
        }
      }
      for (const i in mn) {
        const p = g.P[i];
        if (p.e < 72) mn[i] = Math.round(mn[i] * 0.88);
      }
      return { st: st.map((p) => p.i), mn: norm240(mn) };
    }
    function norm240(mn) {
      const K = Object.keys(mn),
        s = K.reduce((a, k) => a + mn[k], 0);
      if (!s) return mn;
      const o = {};
      let t = 0;
      for (const k of K) {
        o[k] = Math.min(GM0 - 6, Math.round((mn[k] * TM) / s));
        t += o[k];
      }
      for (let i = 0; t != TM && i < 400; i++) {
        const k = K[i % K.length],
          d = t < TM ? 1 : -1;
        if (o[k] + d >= 1 && o[k] + d <= GM0 - 4) {
          o[k] += d;
          t += d;
        }
      }
      return o;
    }
    function autoLine(g) {
      const p = autoPlan(g, g.me);
      g.ln.st = p.st;
      g.ln.mn = p.mn;
    }
    // 시간대별 명단: 48분을 1분씩 나눈 48칸. 칸마다 뛸 선수를 정한다
    const SLN = GM0,
      slotOf = (q, c) =>
        q > 4 ? SLN - 1 : Math.min(SLN - 1, (q - 1) * QL + Math.min(QL - 1, Math.floor((QS - c) / 60)));
    // 6분짜리 8칸으로 저장된 예전 명단을 1분 단위로 늘린다
    function fixSl(g) {
      const a = g.ln.sl;
      if (a && a.length != SLN)
        g.ln.sl = Array.from({ length: SLN }, (_, k) => [...(a[Math.floor((k * a.length) / SLN)] || [])]);
      return g.ln.sl;
    }
    function autoSlots(g, plan) {
      const ok = (i) => g.P[i]?.t == g.me && healthy(g, g.P[i]),
        useCustom =
          plan && plan.st?.length && plan.mn && Object.keys(plan.mn).length >= 5
            ? plan
            : !g.ln.auto && g.ln.st?.length && g.ln.mn && Object.keys(g.ln.mn).length >= 5
              ? { st: g.ln.st, mn: g.ln.mn }
              : null,
        au = autoPlan(g, g.me),
        a = useCustom
          ? (() => {
              const mn = {};
              for (const i in useCustom.mn) if (ok(i) && useCustom.mn[i] > 0) mn[i] = useCustom.mn[i];
              let st = useCustom.st.filter(ok);
              for (const i of [...au.st, ...Object.keys(au.mn)])
                if (st.length < 5 && !st.includes(i) && ok(i) && !(KBL && g.P[i].fx && fxN(st.map((x) => g.P[x])) >= 1))
                  st.push(i);
              for (const i of st) mn[i] ??= 20;
              return Object.keys(mn).length >= 5 && st.length == 5 ? { st, mn: norm240(mn) } : au;
            })()
          : au,
        P = g.P,
        K = Object.keys(a.mn),
        big = (i) => isBig(P[i]),
        gd = (i) => isG(P[i]),
        ctr = (i) => isC(P[i]) && !isF(P[i]),
        fxi = (f) => f.reduce((a, i) => a + (P[i].fx ? 1 : 0), 0),
        good = (f) => f.some(big) && f.some(gd) && f.filter(ctr).length < (KBL ? 3 : 2),
        LX = KBL,
        okK = good(K) || (K.some(big) && K.some(gd));
      const st = [...a.st],
        cl = pickFive(K.map((i) => P[i]).sort((x, y) => y.o - x.o)).map((p) => p.i),
        fix = (k) =>
          LX
            ? k < 5 || (k >= 20 && k < 24)
              ? st
              : k >= 36
                ? cl
                : null
            : k < 6 || (k >= 24 && k < 29)
              ? st
              : k >= 43
                ? cl
                : null,
        sl = [],
        pl = {},
        run = {},
        rest = {};
      for (const i of K) (pl[i] = 0), (run[i] = 0), (rest[i] = 9);
      let fl = 0,
        ch = 0;
      for (let k = 0; k < SLN; k++) if (!fix(k)) fl++;
      const fut = (i, k) => {
        let n = 0;
        for (let j = k; j < SLN; j++) if (fix(j)?.includes(i)) n++;
        return n;
      };
      for (let k = 0; k < SLN; k++) {
        let f = fix(k);
        if (f) f = [...f];
        else {
          f = [...sl[k - 1]];
          let nf = 0;
          while (k + nf < SLN && !fix(k + nf)) nf++;
          const u = (i) => {
            const on = f.includes(i),
              soon = fix(k + nf)?.includes(i);
            return (
              (a.mn[i] - pl[i] - fut(i, k)) / Math.max(1, fl) -
              (on && run[i] >= 10 ? 0.5 + (run[i] - 10) * 0.2 : 0) -
              (soon && nf <= 4 ? 0.45 : 0) +
              (!on && rest[i] >= 8 ? 0.1 : 0)
            );
          };
          const fl0 = fxLim(Math.floor(k / QL) + 1);
          if (k - ch >= 2 || k % QL == 0)
            for (let n = 0; n < (LX && k % QL == 0 ? 3 : 2); n++) {
              let b = null;
              const bad = LX && fxi(f) > fl0,
                more = LX && !bad && fxi(f) < fl0 && k % QL == 0 && fl0 == 2;
              for (const o of f)
                if (run[o] >= 4 || bad || more)
                  for (const i of K)
                    if (!f.includes(i) && (rest[i] >= 3 || bad || more)) {
                      const h = f.map((x) => (x == o ? i : x));
                      if (LX && fxi(h) > Math.max(fl0, bad ? fxi(f) - 1 : 0)) continue;
                      const d =
                        u(i) - u(o) + (bad && fxi(h) < fxi(f) ? 9 : 0) + (more && fxi(h) > fxi(f) ? 9 : 0);
                      if (d > 0.12 && (!b || d > b.d) && (!okK || good(h) || !good(f))) b = { d, h };
                    }
              if (!b) break;
              f = b.h;
              ch = k;
            }
          fl--;
        }
        sl.push(f);
        for (const i of K)
          if (f.includes(i)) {
            pl[i]++;
            run[i]++;
            rest[i] = 0;
          } else {
            rest[i]++;
            run[i] = 0;
          }
        if (k % (QL * 2) == QL * 2 - 1) for (const i of K) (run[i] = 0), (rest[i] = 9);
      }
      return sl;
    } // 선발과 막판 5명은 고정하고 그 사이를 목표 시간에 맞춰 한두 명씩 바꾼다
    const slotMin = (sl) => {
      const m = {};
      for (const f of sl) for (const i of f) m[i] = (m[i] || 0) + 1;
      return m;
    };
    function myPlan(g) {
      if (g.ln.slot && g.ln.sl) {
        fixSl(g);
        const ok = (i) => g.P[i]?.t == g.me && healthy(g, g.P[i]),
          sl = g.ln.sl.map((f) => {
            const h = f.filter(ok);
            if (KBL) {
              const m = fxLim(Math.floor(g.ln.sl.indexOf(f) / QL) + 1);
              if (h.length > 5 || fxN(h.map((i) => g.P[i])) > m) {
                const r = [];
                for (const i of h.sort((a, b) => g.P[b].o - g.P[a].o))
                  if (r.length < 5 && (!g.P[i].fx || fxN(r.map((i) => g.P[i])) < m)) r.push(i);
                return r;
              }
              return h;
            }
            return h.length > 5 ? h.sort((a, b) => g.P[b].o - g.P[a].o).slice(0, 5) : h;
          }),
          L = roster(g, g.me).filter((p) => healthy(g, p)),
          st = [...sl[0]];
        if (!st.some((i) => isBig(g.P[i]))) {
          const b = L.find((p) => isBig(p) && !st.includes(p.i));
          if (b && st.length < 5) st.push(b.i);
        }
        for (const p of L)
          if (st.length < 5 && !st.includes(p.i) && !(p.fx && fxN(st.map((i) => g.P[i])) >= 1)) st.push(p.i);
        return { st, mn: slotMin(sl), sl };
      }
      if (g.ln.auto) {
        autoLine(g);
        return { st: g.ln.st, mn: g.ln.mn };
      }
      const ok = (i) => g.P[i]?.t == g.me && healthy(g, g.P[i]),
        mn = {};
      for (const i in g.ln.mn) if (ok(i) && g.ln.mn[i] > 0) mn[i] = g.ln.mn[i];
      const au = autoPlan(g, g.me);
      let st = g.ln.st.filter(ok);
      if (KBL && fxN(st.map((i) => g.P[i])) > 1) {
        const b = st.filter((i) => g.P[i].fx).sort((a, b) => g.P[b].o - g.P[a].o)[0];
        st = st.filter((i) => !g.P[i].fx || i == b);
      }
      for (const i of [
        ...au.st,
        ...roster(g, g.me)
          .filter((p) => healthy(g, p))
          .map((p) => p.i),
      ])
        if (st.length < 5 && !st.includes(i) && !(g.P[i].fx && fxN(st.map((i) => g.P[i])) >= 1)) st.push(i);
      for (const i of st) mn[i] ??= 22;
      for (const i of Object.keys(au.mn)) if (Object.keys(mn).length < 8) mn[i] ??= 10;
      return { st, mn: norm240(mn) };
    }

    // ---------- 경기 ----------
    const TAC = {
      pace: { '-1': '느리게', 0: '보통', 1: '빠르게' },
      off: {
        bal: ['균형', '상황에 맞게 고르게 공격합니다.'],
        three: ['3점 위주', '3점을 많이 던집니다. 슈터가 많을 때 좋고, 안 들어가면 크게 흔들립니다.'],
        paint: ['골밑 공략', '골밑과 파울을 노립니다. 빅맨과 돌파가 강할 때 좋습니다.'],
        star: ['에이스 몰아주기', '중심 선수에게 공을 더 줍니다. 그 선수가 빨리 지칩니다.'],
        move: ['볼 무브먼트', '패스로 좋은 슛을 만듭니다. 패스가 약하면 턴오버가 늘어납니다.'],
      },
      def: {
        man: ['대인 수비', '기본 수비입니다.'],
        drop: ['드롭', '빅맨이 골밑을 지킵니다. 골밑은 막지만 3점을 더 내줍니다.'],
        switch: [
          '스위치',
          '모두가 바꿔 막습니다. 수비가 고른 팀은 3점을 줄이고, 느린 빅맨이 많으면 골밑이 열립니다.',
        ],
        zone: ['지역 방어', '골밑을 좁힙니다. 체력은 아끼지만 3점과 리바운드를 내줍니다.'],
        press: ['전면 압박', '턴오버를 노립니다. 체력이 크게 떨어지고 뚫리면 쉬운 득점을 줍니다.'],
      },
      cr: {
        '-1': ['빠른 백코트', '공격 리바운드를 포기하고 속공을 막습니다.'],
        0: ['보통', ''],
        1: ['적극 가담', '공격 리바운드를 노리지만 속공을 더 허용합니다.'],
      },
    };
    const DT = { pace: 0, off: 'bal', def: 'man', cr: 0, star: '' };
    function aiTac(g, t) {
      const L = roster(g, t)
          .filter((p) => healthy(g, p))
          .slice(0, 8),
        av = (k) => L.reduce((s, p) => s + p.a[k], 0) / L.length,
        big = L.find(isBig),
        o = { ...DT };
      if (av('t3') > 72 && av('thr') > 60) o.off = 'three';
      else if (av('pas') > 55) o.off = 'move';
      else if (big && big.a.ins > 75 && big.a.use > 62) o.off = 'paint';
      if (L[0] && L[0].o - L[1]?.o >= 6) {
        o.off = 'star';
      }
      o.star = L[0]?.i || '';
      if (big && big.a.blk > 78) o.def = 'drop';
      else if (av('def') > 66) o.def = 'switch';
      return o;
    }
    const last = (p) => {
      const a = p.n.replace(/ (Jr\.?|Sr\.?|I{2,3}|IV)$/, '').split(' ');
      return a.length > 1 ? a.slice(1).join(' ') : a[0];
    };

    // ---------- 라인업 궁합 ----------
    // 다섯 명의 조합을 본다. o는 공격, d는 수비 보정이고 리그 평균 조합이 0에 가깝다
    const shooter = (p) => p.a.thr >= (KBL ? 55 : 56) && p.a.t3 >= (KBL ? 58 : 55),
      FT = KBL
        ? { p0: 50, p1: 68, us: 58, b0: 39, b1: 56, cm: 190, dn: 66, ho: 54 }
        : { p0: 58, p1: 78, us: 66, b0: 50, b1: 70, cm: 196, dn: 68, ho: 54 };
    function fitOf(L, fam = 0.6) {
      const sh = L.filter(shooter).length,
        pas = Math.max(...L.map((p) => p.a.pas)),
        us = L.filter((p) => p.a.use >= FT.us).length,
        blk = Math.max(...L.map((p) => p.a.blk)),
        cm = L.reduce((a, p) => a + p.cm, 0) / L.length,
        dn = L.filter((p) => p.a.def >= FT.dn).length,
        hole = L.filter((p) => p.a.def < FT.ho).length,
        it = [];
      let o = 0,
        d = 0;
      const ad = (v, t, k) => {
        if (k == 'd') d += v;
        else o += v;
        if (t) it.push([v > 0 ? 1 : 0, t]);
      };
      if (sh <= 1) ad(sh ? -0.011 : -0.017, `슈터가 ${sh ? '한 명뿐이라' : '없어'} 골밑이 막힙니다`);
      else if (sh == 2) ad(-0.004, '슈터가 2명이라 공간이 조금 좁습니다');
      else if (sh == 3) ad(0.002);
      else ad(sh == 4 ? 0.008 : 0.011, `슈터 ${sh}명이 공간을 넓혀 줍니다`);
      if (pas < FT.p0) ad(-0.008, '공을 나눠 줄 선수가 없습니다');
      else if (pas >= FT.p1) ad(0.006, `${last(L.find((p) => p.a.pas == pas))}의 패스가 공격을 이끕니다`);
      if (!us) ad(-0.007, '스스로 득점을 만들 선수가 없습니다');
      else if (us >= 4) ad(-0.007, '공을 오래 쥐는 선수가 너무 많습니다');
      if (blk < FT.b0) ad(-0.008, '골밑을 지킬 선수가 없습니다', 'd');
      else if (blk >= FT.b1) ad(0.006, `${last(L.find((p) => p.a.blk == blk))} 선수가 골밑을 지킵니다`, 'd');
      if (cm < FT.cm) ad(-0.006, '키가 작아 수비에서 밀립니다', 'd');
      if (dn >= 3) ad(0.005, `좋은 수비수가 ${dn}명입니다`, 'd');
      if (hole >= 2) ad(-0.005, '상대가 노릴 수비 약점이 많습니다', 'd');
      const f = (fam - 0.6) * 0.016;
      o += f;
      d += f * 0.6;
      if (fam < 0.3) it.push([0, '함께 뛴 시간이 짧아 호흡이 맞지 않습니다']);
      else if (fam >= 0.75) it.push([1, '오래 함께 뛰어 호흡이 좋습니다']);
      const n = o + d;
      return {
        o,
        d,
        n,
        fam,
        it,
        g: n >= 0.014 ? 'A+' : n >= 0.007 ? 'A' : n >= 0 ? 'B' : n >= -0.01 ? 'C' : 'D',
      };
    }
    const dk = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
    // 두 선수가 함께 뛴 분. 진행 중인 시즌에서 시작하면 지금까지 뛴 시간으로 추정한다
    function duoOf(g) {
      if (g.duo && g.duoT == g.me) return g.duo;
      const L = roster(g, g.me),
        G = Math.max(1, ...L.map((p) => p.s[0])),
        D = {};
      for (let i = 0; i < L.length; i++)
        for (let j = i + 1; j < L.length; j++) {
          const v = G > 8 ? (L[i].s[2] * L[j].s[2]) / (GM0 * G) : 420;
          if (v > 20) D[dk(L[i].i, L[j].i)] = Math.round(v);
        }
      g.duo = D;
      g.duoT = g.me;
      return D;
    }
    const famOf = (g, ids) => {
      const D = duoOf(g);
      let s = 0,
        n = 0;
      for (let i = 0; i < ids.length; i++)
        for (let j = i + 1; j < ids.length; j++) {
          s += 1 - Math.exp(-(D[dk(ids[i], ids[j])] || 0) / 600);
          n++;
        }
      return n ? s / n : 0;
    };
    const fit = (g, ids) =>
      fitOf(
        ids.map((i) => g.P[i]),
        g.P[ids[0]].t == g.me ? famOf(g, ids) : 0.6,
      );
    function best5(g, n = 3) {
      const L = roster(g, g.me)
          .filter((p) => healthy(g, p))
          .slice(0, 11),
        o = [],
        c = (k, a) => {
          if (a.length == 5) {
            if (!a.some(isBig) || !a.some(isG) || fxN(a) > 1) return;
            const f = fit(
              g,
              a.map((p) => p.i),
            );
            o.push({ ids: a.map((p) => p.i), f, v: a.reduce((s, p) => s + rawOf(p.a), 0) + f.n * 130 });
            return;
          }
          for (let i = k; i < L.length; i++) c(i + 1, [...a, L[i]]);
        };
      c(0, []);
      return o.sort((a, b) => b.v - a.v).slice(0, n);
    }

    // ---------- 상대 분석과 맞춤 수비 ----------
    const aceOf = (g, t) =>
      roster(g, t)
        .filter((p) => healthy(g, p))
        .slice(0, 8)
        .sort((a, b) => b.o * 0.6 + b.a.use * 0.5 - a.o * 0.6 - a.a.use * 0.5)[0];
    // 에이스를 맡길 수비수와 더블팀을 코치 생각대로 정한다
    function autoMp(g, t, op) {
      const z = aceOf(g, op);
      if (!z) return null;
      const L = roster(g, t)
          .filter((p) => healthy(g, p))
          .slice(0, 8),
        q = [...L].sort((a, b) => mdOf(b, z) - mdOf(a, z))[0],
        O = roster(g, op).filter((p) => healthy(g, p)),
        gap = z.o - (O.filter((p) => p != z)[1]?.o || 60);
      return { ace: z.i, by: q?.i || '', dbl: gap >= 12 && z.a.use >= 72 ? 1 : 0 };
    }
    const mdOf = (q, z) =>
      clamp(
        (q.a.def - 62) * 0.0016 -
          Math.max(0, z.cm - q.cm - 8) * 0.0016 -
          Math.max(0, q.cm - z.cm - 11) * 0.0016,
        -0.03,
        0.03,
      );
    function myMp(g, op) {
      const m = g.mp,
        a = autoMp(g, g.me, op);
      if (!m || !m.man || !a) return a;
      const ok = (i, t) => g.P[i]?.t == t && healthy(g, g.P[i]);
      return {
        ace: ok(m.ace, op) ? m.ace : a.ace,
        by: ok(m.by, g.me) ? m.by : m.by === '' ? '' : a.by,
        dbl: m.dbl,
      };
    }
    const CDEF = { three: 'switch', paint: 'drop', move: 'press' },
      COFF = { zone: 'three', drop: 'three', switch: 'paint', press: 'move' };
    // 플레이오프에서 진 팀은 다음 경기에 우리 전술에 맞춰 바꿔 온다
    const lostTo = (g, x, t) => {
      const s = x.sk && g.po?.s.find((q) => q.c + q.r + q.k == x.sk);
      return s && s.n > 1 ? s.w[s.h == t ? 1 : 0] : 0;
    };
    function aiPlan(g, t, x) {
      const op = x.h == t ? x.a : x.h,
        tac = aiTac(g, t),
        mp = autoMp(g, t, op);
      let ad = 0;
      if (op == g.me && x.po && (ad = lostTo(g, x, t))) {
        if (CDEF[g.tac.off]) tac.def = CDEF[g.tac.off];
        if (COFF[g.tac.def]) tac.off = COFF[g.tac.def];
        if (mp)
          mp.dbl = Math.min(
            2,
            Math.max(mp.dbl, g.tac.off == 'star' || ad >= 2 ? 1 : 0) +
              (g.tac.off == 'star' && ad >= 2 ? 1 : 0),
          );
      }
      return { tac, mp, ad };
    }
    const SK = {
      t3: '3점 공격',
      ins: '골밑 공격',
      pas: '패스',
      hnd: '공 지키기',
      reb: '리바운드',
      stl: '가로채기',
      blk: '골밑 수비',
      def: '전체 수비',
      ben: '벤치',
    };
    function scoutT(g, t) {
      const w = [6, 6, 5, 5, 4, 3, 2, 2],
        v = (q) => {
          const L = roster(g, q)
              .filter((p) => healthy(g, p))
              .slice(0, 8),
            W = w.slice(0, L.length).reduce((a, b) => a + b, 0),
            o = {};
          for (const k in SK)
            if (k != 'ben')
              o[k] =
                L.reduce((a, p, i) => a + (k == 't3' ? (p.a.t3 * p.a.thr) ** 0.5 : p.a[k]) * w[i], 0) / W;
          o.ben = L.slice(5).reduce((a, p) => a + p.o, 0) / 3;
          return o;
        },
        A = Object.fromEntries(TEAMS.map((q) => [q, v(q)])),
        rk = {};
      for (const k in SK) rk[k] = TEAMS.filter((q) => A[q][k] > A[t][k]).length + 1;
      return rk;
    }
    // 지금 전술과 명단으로 여러 번 겨뤄 본다
    function trySim(g, x, n = 120) {
      const i = x.h == g.me ? 0 : 1;
      let w = 0,
        d = 0,
        a = 0,
        ac = 0;
      for (let k = 0; k < n; k++) {
        const M = new Match(g, x);
        M.sim();
        const m = M.sc[i] - M.sc[1 - i];
        if (m > 0) w++;
        d += m;
        a += M.sc[1 - i];
        const z = M.side[i].mp && M.side[1 - i].L.find((z) => z.i == M.side[i].mp.ace);
        ac += z ? z.s[3] : 0;
      }
      return { w: w / n, d: d / n, a: a / n, ac: ac / n, n };
    }

    // 공격 한 번의 평균 시간과 슛 성공률 기준은 리그 실제 득점에 맞췄다
    const DT0 = KBL ? 15.0 : 13.9,
      AD0 = KBL ? 0.008 : -0.01;
    class Match {
      constructor(g, x, o = {}) {
        this.g = g;
        this.x = x;
        this.h = x.h;
        this.a = x.a;
        this.q = 1;
        this.c = QS;
        this.sc = [0, 0];
        this.qs = [[0], [0]];
        this.over = false;
        this.pos = R() < 0.5 ? 0 : 1;
        this.first = this.pos;
        this.txt = o.txt || false;
        this.ev = null;
        this.run = [0, 0];
        this.buff = [0, 0];
        this.bt = [0, 0];
        this.chk = 0;
        this.neu = !!o.neu;
        this.log = [];
        this.to = KBL ? [5, 5] : [7, 7];
        this.call = '';
        this.poss = [0, 0];
        this.side = [x.h, x.a].map((t, i) => {
          const me = t == g.me && !o.aiMe,
            pl = t == g.me ? myPlan(g) : autoPlan(g, t),
            L = Object.keys(pl.mn).map((k) => g.P[k]);
          for (const k of pl.st) if (!pl.mn[k]) L.push(g.P[k]);
          if (t == g.me) for (const p of roster(g, t)) if (healthy(g, p) && !L.includes(p)) L.push(p);
          const Z = L.map((p) => ({
            p,
            i: p.i,
            m: 0,
            tm: pl.mn[p.i] || 0,
            st: pl.st.includes(p.i),
            on: pl.st.includes(p.i),
            e: p.e,
            f: 0,
            pm: 0,
            s: newS(),
            out: false,
            r: rates(p),
          }));
          const op = i ? x.h : x.a,
            ap = t == g.me ? { tac: { ...g.tac }, mp: myMp(g, op), ad: 0 } : aiPlan(g, t, x);
          return {
            t,
            me,
            L: Z,
            tac: ap.tac,
            mp: ap.mp,
            adp: ap.ad,
            fv: {},
            pc: g.T[t].pace,
            man: false,
            sl: pl.sl || null,
            fr: t == g.me ? (g.ln.fr ?? 1) : 1,
          };
        });
        for (const s of this.side) {
          let n = s.L.filter((z) => z.on).length;
          for (const z of s.L) {
            if (n >= 5) break;
            if (!z.on && !(z.p.fx && s.L.filter((y) => y.on && y.p.fx).length >= 1)) {
              z.on = true;
              n++;
            }
          }
          for (const z of s.L) {
            if (n >= 5) break;
            if (!z.on) {
              z.on = true;
              n++;
            }
          }
          for (const z of s.L) if (z.on) z.s[1] = 1;
        }
        this.po = !!x.po;
        const q = x.h == g.me ? 0 : x.a == g.me ? 1 : -1;
        this.cb = [0, 0];
        if (q >= 0)
          this.cb[q] = (g.club.stf.coach.lv - 2) * 0.0035 + (q == 0 ? (g.club.fac.arena - 2) * 0.0015 : 0);
      }
      on(i) {
        const s = this.side[i];
        return s._o || (s._o = s.L.filter((z) => z.on));
      }
      dirty(i) {
        const s = this.side[i];
        s._o = s._f = s._k = null;
      }
      ft(i) {
        const s = this.side[i];
        if (!s._f) {
          const L = this.on(i);
          s._f = fitOf(
            L.map((z) => z.p),
            s.t == this.g.me
              ? famOf(
                  this.g,
                  L.map((z) => z.i),
                )
              : 0.6,
          );
          s._k = L.map((z) => z.i)
            .sort()
            .join('.');
        }
        return s._f;
      }
      // 시간에 맞춰 교체한다. 목표 출전 시간, 체력, 파울, 점수 차를 함께 본다
      // 파울 관리: 쿼터마다 정한 개수에 이르면 벤치로 부른다. 0 신경 쓰지 않음, 1 보통, 2 엄격
      trouble(s, z) {
        if (!s.fr || z.f >= FO) return false;
        if (this.q >= 4) return s.fr == 2 && z.f >= FO - 1 && this.q == 4 && this.c > 240;
        if (KBL) return z.f >= Math.min(4, s.fr == 2 ? Math.max(2, this.q) : this.q + 1);
        return z.f >= Math.min(5, this.q + (s.fr == 2 ? 1 : 2));
      }
      // 시간대별 명단대로 내보내되 파울, 체력, 부상, 퇴장으로 못 뛰는 자리는 벤치에서 채운다
      slotRotate(i) {
        const s = this.side[i],
          el = this.el(),
          W = s.sl[slotOf(this.q, this.c)] || [],
          A = s.L.filter((z) => !z.out && z.f < FO),
          held = (z) => (z.hu > el ? z.hd : 0),
          tired = (z) => z.e < (z.on ? 34 : 46) && !(this.q >= 4 && this.c < 300);
        for (const z of s.L) z.why = '';
        const fl = fxLim(this.q),
          fo = (f) => (KBL ? f.filter((z) => z.p.fx).length : 0),
          f = [];
        for (const z of A) if (held(z) > 0 && !(z.p.fx && fo(f) >= fl)) f.push(z);
        for (const k of W) {
          const z = A.find((x) => x.i == k);
          if (!z || f.includes(z) || f.length >= 5 || held(z) < 0 || (z.p.fx && fo(f) >= fl)) continue;
          if (this.trouble(s, z)) {
            z.why = `파울 ${z.f}개`;
            continue;
          }
          if (tired(z)) {
            z.why = '체력 저하';
            continue;
          }
          z.why = '';
          f.push(z);
        }
        const sc = (z) => {
          let v =
            z.p.o * 0.5 +
            (z.on ? 2 : 0) +
            (z.e - 80) * 0.12 -
            (this.trouble(s, z) ? 40 : 0) -
            (held(z) < 0 ? 60 : 0) +
            (W.includes(z.i) ? -4 : 0);
          if (!f.some((q) => isBig(q.p)) && isBig(z.p)) v += 16;
          if (!f.some((q) => isG(q.p)) && isG(z.p)) v += 16;
          if (isC(z.p) && !isF(z.p) && f.some((q) => isC(q.p) && !isF(q.p))) v -= 14;
          return v;
        };
        while (f.length < 5) {
          const B = A.filter((z) => !f.includes(z) && !(z.p.fx && fo(f) >= fl)).sort((a, b) => sc(b) - sc(a));
          if (!B.length) break;
          f.push(B[0]);
        }
        return f;
      }
      rotate(i, force) {
        const s = this.side[i];
        if (s.man && !force) {
          const O = this.on(i);
          if (O.length >= 5 && !(KBL && O.filter((z) => z.p.fx).length > fxLim(this.q))) return [];
        }
        if (s.sl) {
          const f = this.slotRotate(i),
            inn = f.filter((z) => !z.on),
            out = s.L.filter((z) => z.on && !f.includes(z));
          for (const z of inn) z.on = true;
          for (const z of out) z.on = false;
          if (inn.length) this.dirty(i);
          return inn.length ? [inn, out] : [];
        }
        const el = (Math.min(this.q, 4) - 1) * QL + (this.q > 4 ? QL : 0) + (QS - Math.min(this.c, QS)) / 60,
          df = Math.abs(this.sc[0] - this.sc[1]),
          late = this.q >= 4 && this.c <= 330,
          gb = this.q == 4 && this.c < 400 && df >= (this.c > 200 ? 24 : 17),
          op = (this.q == 1 || this.q == 3) && this.c > QS * 0.58;
        const A = s.L.filter((z) => !z.out && z.f < FO),
          fl = fxLim(this.q),
          fo = (f) => (KBL ? f.filter((z) => z.p.fx).length : 0);
        for (const z of A) {
          let v = (z.tm / GM0) * (el + 2.5) - z.m + (z.on ? 1 : 0);
          if (op && z.st) v += 6;
          if (late && df <= 14) v += (z.p.o - 76) * 0.45;
          if (gb) v -= (z.p.o - 72) * 0.6;
          if (z.hu > el) v += z.hd;
          if (z.m > z.tm + 4) v -= (z.m - z.tm - 4) * 0.9;
          if (z.e < 50) v -= (50 - z.e) * 0.14;
          if (this.trouble(s, z)) {
            v -= s.me ? 12 : 3;
            z.why = `파울 ${z.f}개`;
          } else z.why = '';
          z.v = v;
        }
        A.sort((x, y) => y.v - x.v);
        const f = [],
          big = A.find((z) => isBig(z.p)),
          gd = A.find((z) => isG(z.p) && !(z.p.fx && big?.p.fx));
        if (big) f.push(big);
        if (gd && gd != big) f.push(gd);
        for (const z of A) {
          if (f.length >= 5) break;
          if (f.includes(z) || (z.p.fx && fo(f) >= fl)) continue;
          if (
            isC(z.p) &&
            !isF(z.p) &&
            f.filter((q) => isC(q.p) && !isF(q.p)).length >= (KBL ? 2 : 1) &&
            A.length > 6
          )
            continue;
          f.push(z);
        }
        for (const z of A) if (f.length < 5 && !f.includes(z) && !(z.p.fx && fo(f) >= fl)) f.push(z);
        const inn = f.filter((z) => !z.on),
          out = s.L.filter((z) => z.on && !f.includes(z));
        for (const z of inn) z.on = true;
        for (const z of out) z.on = false;
        if (inn.length) this.dirty(i);
        return inn.length ? [inn, out] : [];
      }
      el() {
        return (Math.min(this.q, 4) - 1) * QL + (this.q > 4 ? QL : 0) + (QS - Math.min(this.c, QS)) / 60;
      }
      swap(i, a, b) {
        const s = this.side[i],
          x = s.L.find((z) => z.i == a),
          y = s.L.find((z) => z.i == b);
        if (!x || !y || !x.on || y.on || y.out || y.f >= FO) return false;
        if (KBL && y.p.fx && !x.p.fx && this.on(i).filter((z) => z.p.fx).length >= fxLim(this.q)) return 'fx';
        x.on = false;
        y.on = true;
        const el = this.el();
        x.hu = y.hu = el + 5;
        x.hd = -14;
        y.hd = 14;
        this.dirty(i);
        return true;
      }
      timeout(i) {
        if (this.to[i] <= 0) return false;
        this.to[i]--;
        for (const s of this.side) for (const z of s.L) z.e = Math.min(100, z.e + (z.on ? 4 : 3));
        this.run = [0, 0];
        this.buff[i] += 0.018;
        this.bt[i] = 4;
        return true;
      }
      talk(i, k) {
        const d = this.sc[i] - this.sc[1 - i];
        let v = 0,
          m = '';
        if (k == 'up') {
          v = d >= -6 ? 0.012 : 0.004;
          m = v > 0.01 ? '선수들의 표정이 밝아졌습니다.' : '분위기가 조금 살아났습니다.';
        } else if (k == 'mad') {
          if (d <= -5) v = R() < 0.68 ? 0.024 : -0.01;
          else v = R() < 0.25 ? 0.008 : -0.014;
          m = v > 0 ? '선수들이 이를 악물고 코트로 나갑니다.' : '선수들이 위축된 모습입니다.';
          for (const z of this.side[i].L) z.p.mo = clamp(z.p.mo + (v > 0 ? 0 : -3), 5, 99);
        } else {
          v = 0.008;
          m = '선수들이 차분하게 작전판을 확인합니다.';
        }
        this.buff[i] += v;
        this.bt[i] = 45;
        return { v, m };
      }
      // 한 번의 공격. 득점, 리바운드, 턴오버까지 기록하고 화면에 보여 줄 일을 돌려준다
      step() {
        if (this.over) return null;
        const g = this.g,
          o = this.pos,
          d = 1 - o,
          Os = this.side[o],
          Ds = this.side[d],
          subs = [];
        const all = --this.chk <= 0;
        if (all) this.chk = 5;
        for (const i of [0, 1]) {
          const s = this.side[i],
            k = s.sl ? slotOf(this.q, this.c) : 0;
          if (all || s.rq || (s.sl && s.sk != k)) {
            s.rq = 0;
            s.sk = k;
            const r = this.rotate(i);
            if (r.length) subs.push([i, ...r]);
          }
        }
        const A = this.on(o),
          B = this.on(d),
          T = Os.tac,
          U = Ds.tac;
        this.poss[o]++;
        const mar = this.sc[o] - this.sc[d],
          end = this.q >= 4,
          cl = end && this.c <= 35 && Math.abs(mar) <= 4,
          C = this.call && Os.me ? this.call : '',
          mp = Ds.mp;
        if (Os.me) this.call = '';
        // 시간
        let dt = (DT0 + gauss() * 4.5) / (Os.pc * (1 + T.pace * 0.06));
        if (U.def == 'press') dt *= 0.96;
        if (this.oreb) dt *= 0.62;
        if (end && this.c < 130 && mar < -3) dt *= 0.6;
        if (end && this.c < 130 && mar > 3) dt = Math.max(dt, 16);
        if (C) dt = Math.max(4, this.c - 2.5);
        dt = clamp(dt, 3, 24);
        const foulUp = end && this.c < 30 && mar > 0 && mar <= 9 && this.c > 1.5;
        if (foulUp) dt = rint(2, 5);
        if (this.c - dt < 1.2 || (this.c <= 24 && !foulUp && !(mar < -3))) dt = this.c - (R() < 0.5 ? 0 : 1);
        dt = Math.min(dt, this.c);
        const spend = this.c;
        this.c = Math.max(0, this.c - dt);
        this.time(dt);
        const e = { k: '', o, q: this.q, clk: spend, c: this.c, subs, pts: 0 };
        const wt = (z) =>
          z.r.use ** (KBL ? 1.12 : 1.06) *
          (T.off == 'star' && z.i == T.star ? 1.42 : 1) *
          (T.off == 'paint' && isBig(z.p) ? 1.18 : 1) *
          (T.off == 'move' ? 1 + (65 - z.p.a.use) * 0.004 : 1) *
          (C == 'iso' && z.i == (T.star || A.reduce((a, b) => (a.p.o > b.p.o ? a : b)).i)
            ? 25
            : C == 'three'
              ? z.p.a.thr ** 3 / 2e5
              : C == 'drive'
                ? (z.p.a.ins + z.p.a.ftr) ** 2 / 1e4
                : 1) *
          (cl ? (z.p.o / 78) ** 5 : 1) *
          (mp && mp.dbl && z.i == mp.ace ? (mp.dbl > 1 ? 0.68 : 0.86) : 1);
        const z = wpick(A, wt),
          r = z.r,
          sumU = A.reduce((s, x) => s + x.r.use, 0),
          pas = A.reduce((s, x) => s + x.p.a.pas, 0) / 5,
          def = B.reduce((s, x) => s + x.p.a.def, 0) / 5,
          rim = Math.max(...B.map((x) => x.p.a.blk)),
          spc = A.reduce((s, x) => s + (x.p.a.t3 * x.p.a.thr) ** 0.5, 0) / 5,
          slow = B.filter((x) => isC(x.p)).length;
        e.by = z.i;
        if (foulUp) {
          e.k = 'ft';
          e.fk = '파울 작전';
          this.foul(
            d,
            wpick(B, (x) => FO - x.f),
          );
          this.fts(o, z, 2, e);
          return this.fin(e, o, d);
        }
        // 효율 보정
        let ad =
          AD0 +
          (sumU - 85) * 0.0011 +
          (pas - 52) * 0.0006 +
          (spc - 52) * 0.0007 +
          (z.e - 82) * 0.0013 +
          z.p.fm * 0.012 +
          (z.p.mo - 68) * 0.00035 +
          this.buff[o] -
          this.buff[d] * 0.6 +
          this.cb[o] -
          this.cb[d] * 0.6 +
          (this.neu ? 0 : o == 0 ? 0.008 : -0.008) +
          clamp(this.run[o], -8, 8) * 0.0005 -
          clamp(mar, -28, 28) * 0.0029;
        if (T.off == 'star' && z.i == T.star) ad -= 0.008;
        if (T.off == 'star') ad += 0.004;
        if (T.off == 'move') ad += (pas - 50) * 0.0008 + 0.003;
        if (this.po) ad -= 0.004;
        ad += this.ft(o).o - this.ft(d).d + 0.004;
        const gd = mp && z.i == mp.ace ? B.find((x) => x.i == mp.by) : null;
        if (gd) {
          ad -= mdOf(gd.p, z.p);
          gd.e = Math.max(15, gd.e - 0.22);
        }
        if (mp && mp.dbl)
          ad +=
            z.i == mp.ace
              ? mp.dbl > 1
                ? -0.03
                : -0.013
              : mp.dbl > 1
                ? 0.012 + (pas - 52) * 0.0005
                : 0.005 + (pas - 52) * 0.0002;
        let pt = 0.006 + r.hnd * (1 + (B.reduce((s, x) => s + x.p.a.stl, 0) / 5 - 55) * 0.006);
        if (U.def == 'press') pt += 0.032 - (A.reduce((s, x) => s + x.p.a.hnd, 0) / 5 - 50) * 0.0006;
        if (T.off == 'move') pt += 0.008 - (pas - 50) * 0.0006;
        if (T.pace > 0) pt += 0.005;
        if (C) pt *= 0.5;
        if (R() < pt) {
          z.s[15]++;
          e.k = 'to';
          if (R() < 0.55) {
            const s = wpick(B, (x) => x.r.stl);
            s.s[13]++;
            e.st = s.i;
          }
          this.pos = d;
          this.oreb = false;
          this.runs(d, 1);
          return this.fin(e, o, d);
        }
        if (R() < (KBL ? 0.145 : 0.085)) {
          const f = wpick(B, (x) => FO + 2 - x.f);
          this.foul(d, f);
          e.nf = f.i;
        } // 공격권을 바꾸지 않는 파울
        let ft =
          ((0.94 * r.ftr * 0.5) / (1 + r.ftr * 0.5)) *
          (T.off == 'paint' ? 1.2 : T.off == 'three' ? 0.86 : 1) *
          (U.def == 'zone' ? 0.88 : 1) *
          (C == 'drive' ? 1.5 : 1);
        if (R() < ft) {
          e.k = 'ft';
          const f = wpick(B, (x) => (isBig(x.p) ? 1.4 : 1) * (FO + 1 - x.f) * (x == gd ? 2.2 : 1));
          this.foul(d, f);
          e.fb = f.i;
          this.fts(o, z, 2, e);
          return this.fin(e, o, d);
        }
        let s3 =
          r.t3 * 1.16 +
          (T.off == 'three' ? 0.1 : T.off == 'paint' ? -0.1 : 0) +
          (U.def == 'zone' ? 0.05 : U.def == 'drop' ? 0.03 : U.def == 'switch' ? -0.03 : 0);
        if (r.t3 < 0.05) s3 = Math.min(s3, 0.05);
        if (C == 'three' || (end && this.c < 20 && mar <= -3)) s3 = 0.95;
        if (C == 'drive') s3 = 0.02;
        if (end && this.c < 4 && mar == -3) s3 = 1;
        const three = R() < s3;
        let pr = three ? r.thr : r.ins;
        pr += ad * (three ? 0.85 : 1) - (def - 58) * (three ? 0.0017 : 0.0024);
        if (!three) pr -= (rim - 62) * 0.0009;
        if (U.def == 'drop') pr += three ? 0.014 : -0.016 - (rim - 65) * 0.0006;
        if (U.def == 'switch')
          pr += three ? -0.014 - (def - 60) * 0.0006 : (slow > 1 ? 0.022 : 0.006) - (def - 60) * 0.0004;
        if (U.def == 'zone') pr += three ? 0.016 + (spc - 52) * 0.0006 : -0.026;
        if (U.def == 'press') pr += three ? 0.004 : 0.03;
        if (T.off == 'three' && three) pr -= 0.006;
        if (T.off == 'paint' && !three) pr -= 0.004;
        if (T.cr > 0 && !three && 0) pr += 0;
        if (U.cr > 0) pr += 0.007;
        if (U.cr < 0) pr -= 0.006;
        if (T.pace > 0 && !three) pr += 0.006;
        if (C) pr -= 0.03;
        if (this.c == 0 && spend < 5) pr -= 0.12;
        pr = clamp(pr, 0.12, 0.82);
        z.s[5]++;
        if (three) z.s[7]++;
        e.z = three ? pickOf(['c3', 'w3', 'w3', 't3']) : isBig(z.p) || R() < 0.58 ? 'rim' : 'mid';
        if (R() < pr) {
          const pv = three ? 3 : 2;
          z.s[4]++;
          if (three) z.s[6]++;
          e.k = 'make';
          e.pts = pv;
          if (R() < (three ? 0.84 : 0.52) * (T.off == 'move' ? 1.12 : T.off == 'star' ? 0.9 : 1)) {
            const q = wpick(
              A.filter((x) => x != z),
              (x) => x.r.pas ** 1.15,
            );
            q.s[12]++;
            e.as = q.i;
          }
          this.score(o, z, pv);
          if (!three && R() < 0.055) {
            e.and = 1;
            const f = wpick(B, (x) => FO + 1 - x.f);
            this.foul(d, f);
            z.s[9]++;
            if (R() < r.ft) {
              z.s[8]++;
              this.score(o, z, 1);
              e.pts++;
              e.a1 = 1;
            }
          }
          this.pos = d;
          this.oreb = false;
          return this.fin(e, o, d);
        }
        e.k = 'miss';
        if (!three && R() < clamp(0.085 + B.reduce((s, x) => s + x.r.blk, 0) * 0.032, 0.05, 0.4)) {
          const b = wpick(B, (x) => x.r.blk + 0.02);
          b.s[14]++;
          e.bk = b.i;
        }
        this.board(o, d, e);
        return this.fin(e, o, d);
      }
      board(o, d, e) {
        const A = this.on(o),
          B = this.on(d),
          T = this.side[o].tac,
          U = this.side[d].tac,
          ra = A.reduce((s, x) => s + x.r.reb, 0),
          rb = B.reduce((s, x) => s + x.r.reb, 0);
        let p =
          0.272 * (ra / rb) ** 0.8 * (1 + T.cr * 0.16) * (U.def == 'zone' ? 1.12 : 1) * (U.cr > 0 ? 1 : 1);
        if (this.c <= 0) p = 0;
        if (R() < p) {
          const x = wpick(A, (y) => y.r.reb ** 1.5);
          x.s[10]++;
          x.s[11]++;
          e.rb = x.i;
          e.or = 1;
          this.oreb = true;
          this.pos = o;
        } else {
          const x = wpick(B, (y) => y.r.reb ** 1.15);
          if (this.c > 0 || R() < 0.5) {
            x.s[11]++;
            e.rb = x.i;
          }
          this.oreb = false;
          this.pos = d;
        }
      }
      fts(o, z, n, e) {
        let m = 0;
        for (let i = 0; i < n; i++) {
          z.s[9]++;
          if (R() < z.r.ft + (z.e - 85) * 0.0008) {
            z.s[8]++;
            this.score(o, z, 1);
            m++;
          }
        }
        e.pts = m;
        e.fn = n;
        this.pos = 1 - o;
        this.oreb = false;
      }
      score(o, z, n) {
        z.s[3] += n;
        this.sc[o] += n;
        for (const i of [0, 1]) {
          const s = this.side[i];
          if (s.t == this.g.me) {
            this.ft(i);
            const v = (s.fv[s._k] ??= [0, 0, 0]);
            v[i == o ? 1 : 2] += n;
          }
        }
        this.qs[o][this.q - 1] += n;
        for (const x of this.on(o)) x.pm += n;
        for (const x of this.on(1 - o)) x.pm -= n;
        this.runs(o, n);
      }
      runs(o, n) {
        this.run[o] = Math.max(0, this.run[o]) + n;
        this.run[1 - o] = Math.min(0, this.run[1 - o]) - n * 0.5;
      }
      foul(d, f) {
        f.f++;
        f.s[16]++;
        if (this.side[d].me) this.side[d].rq = 1;
        if (f.f >= FO) {
          f.on = false;
          f.out = true;
          f.fo = 1;
          this.dirty(d);
          const m = this.side[d].man;
          this.side[d].man = false;
          this.rotate(d);
          this.side[d].man = m;
          if (this.on(d).length < 5) {
            f.on = true;
            f.out = false;
            this.dirty(d);
          }
        }
      }
      time(dt) {
        for (const i of [0, 1]) {
          const s = this.side[i];
          if (s.t == this.g.me) {
            this.ft(i);
            (s.fv[s._k] ??= [0, 0, 0])[0] += dt / 60;
          }
        }
        for (const i of [0, 1]) {
          const s = this.side[i],
            k =
              0.0148 *
              (1 + s.tac.pace * 0.1) *
              (s.tac.def == 'press' ? 1.32 : s.tac.def == 'zone' ? 0.9 : 1) *
              (s.tac.cr > 0 ? 1.06 : 1);
          for (const z of s.L)
            if (z.on) {
              z.m += dt / 60;
              z.e = Math.max(
                15,
                z.e -
                  dt * k * (1.5 - z.p.a.sta / 135) * (s.tac.off == 'star' && z.i == s.tac.star ? 1.14 : 1),
              );
            } else z.e = Math.min(100, z.e + dt * 0.011);
        }
        for (const i of [0, 1]) if (this.bt[i] > 0 && --this.bt[i] == 0) this.buff[i] = 0;
      }
      fin(e, o, d) {
        e.sc = [...this.sc];
        // 경기 중 부상
        if (R() < 0.00022 * (1 + (this.side[0].tac.def == 'press' ? 0.2 : 0))) {
          const i = R() < 0.5 ? 0 : 1,
            z = wpick(this.on(i), (x) => 115 - x.e);
          z.out = true;
          z.on = false;
          z.hurt = hurt();
          this.dirty(i);
          const m = this.side[i].man;
          this.side[i].man = false;
          this.rotate(i);
          this.side[i].man = m;
          if (this.on(i).length < 5) {
            z.on = true;
            z.out = false;
            z.hurt = null;
            this.dirty(i);
          } else e.inj = [z.i, z.hurt.l, i];
        }
        // 상대 감독의 작전 타임
        for (const i of [0, 1])
          if (!this.side[i].me && this.run[1 - i] >= 9 && this.to[i] > 0 && R() < 0.5) {
            this.timeout(i);
            e.tmo = i;
          }
        if (this.c <= 0) {
          e.qe = 1;
          if (this.q >= 4 && this.sc[0] != this.sc[1]) {
            this.over = true;
            e.over = 1;
          } else {
            this.q++;
            this.c = this.q > 4 ? 300 : QS;
            this.qs[0].push(0);
            this.qs[1].push(0);
            for (const s of this.side) for (const z of s.L) z.e = Math.min(100, z.e + (this.q == 3 ? 9 : 3));
            this.pos = this.q == 2 || this.q == 3 ? 1 - this.first : this.first;
            this.oreb = false;
            this.chk = 0;
            this.run = [0, 0];
          }
        }
        this.ev = e;
        return e;
      }
      sim() {
        let n = 0;
        while (!this.over && n++ < 700) this.step();
        return this;
      }
      clutch(i) {
        return (
          !this.over &&
          this.q >= 4 &&
          this.pos == i &&
          this.c <= 26 &&
          this.c > 2 &&
          Math.abs(this.sc[0] - this.sc[1]) <= 3
        );
      }
    }
    const rates = (p) => {
      const o = {};
      for (const k in RT) o[k] = toR(k, p.a[k]);
      o.use = Math.max(4, o.use);
      o.pas = Math.max(0.3, o.pas);
      o.reb = Math.max(1.2, o.reb);
      o.stl = Math.max(0.15, o.stl);
      o.blk = Math.max(0.02, o.blk);
      return o;
    };
    const HURT = [
      ['발목 염좌', 3, 14, 30],
      ['무릎 통증', 2, 10, 22],
      ['햄스트링 부상', 10, 28, 14],
      ['허리 통증', 2, 9, 14],
      ['손가락 부상', 4, 18, 10],
      ['종아리 부상', 8, 24, 10],
      ['어깨 부상', 7, 35, 7],
      ['발 골절', 40, 80, 3],
      ['무릎 인대 부상', 30, 75, 4],
      ['아킬레스건 파열', 240, 320, 0.7],
      ['무릎 전방십자인대 파열', 230, 320, 0.9],
    ];
    function hurt() {
      const h = wpick(HURT, (x) => x[3]);
      return { l: h[0], d: rint(h[1], h[2]) };
    }

    // 경기 결과를 시즌 기록에 넣는다
    function commit(g, M) {
      const x = M.x;
      x.f = 1;
      x.hs = M.sc[0];
      x.as = M.sc[1];
      if (M.q > 4) x.ot = M.q - 4;
      const po = !!x.po;
      for (const i of [0, 1]) {
        const s = M.side[i],
          won = M.sc[i] > M.sc[1 - i];
        for (const z of s.L) {
          const p = z.p;
          if (z.m > 0) {
            z.s[0] = 1;
            z.s[2] = Math.round(z.m);
            const t = po ? p.q : p.s;
            for (let k = 0; k < SN.length; k++) t[k] += z.s[k];
          }
          p.e = Math.round(z.e);
          p.fm = clamp(p.fm * 0.78 + gauss() * 0.34, -1.4, 1.4);
          if (z.hurt) {
            if (p.t == g.me)
              z.hurt.d = Math.max(
                1,
                Math.round(z.hurt.d * (1 - (g.club.stf.med.lv - 2) * 0.07 - (g.club.fac.lab - 2) * 0.05)),
              );
            p.inj = { u: addDay(g.date, z.hurt.d), l: z.hurt.l };
          }
        }
        moral(g, s.t, M, i, won);
      }
      if (x.h == g.me || x.a == g.me) {
        const i = x.h == g.me ? 0 : 1,
          won = M.sc[i] > M.sc[1 - i],
          e = M.wp ?? 0.5,
          ex = i ? 1 - e : e;
        g.tru = clamp(g.tru + (won ? (1 - ex) * (po ? 5 : 2.6) : -ex * (po ? 4.5 : 2.9)), 0, 100);
        won ? g.careerW++ : g.careerL++;
        gate(g, x, won);
        taskOn(g, x, M, won);
        promise(g, M, i);
        const D = duoOf(g),
          F = (g.fv ??= {});
        for (const k in M.side[i].fv) {
          const v = M.side[i].fv[k],
            q = k.split('.'),
            f = (F[k] ??= [0, 0, 0]);
          for (let n = 0; n < 3; n++) f[n] = +(f[n] + v[n]).toFixed(1);
          for (let a = 0; a < q.length; a++)
            for (let b = a + 1; b < q.length; b++) {
              const c = dk(q[a], q[b]);
              D[c] = +((D[c] || 0) + v[0]).toFixed(1);
            }
        }
        const K = Object.keys(F);
        if (K.length > 260) for (const k of K.sort((a, b) => F[b][0] - F[a][0]).slice(120)) delete F[k];
        for (const z of M.side[i].L)
          if (z.hurt)
            mail(
              g,
              'inj',
              `${last(z.p)} 부상`,
              `${z.p.n} 선수가 ${z.hurt.l}으로 약 ${z.hurt.d >= 14 ? Math.round(z.hurt.d / 7) + '주' : z.hurt.d + '일'} 동안 뛸 수 없습니다.`,
            );
        g.lastBox = box(M);
        if (!po) recount(g);
      }
    }
    const EXPM = KBL
      ? [29, 27, 26, 24, 22, 18, 13, 9, 5, 0, 0, 0]
      : [33, 32, 30, 28, 25, 21, 18, 14, 10, 4, 0, 0];
    function moral(g, t, M, i, won) {
      const L = roster(g, t).filter((p) => healthy(g, p)),
        mi = new Map(M.side[i].L.map((z) => [z.i, z.m]));
      L.forEach((p, k) => {
        const d = (mi.get(p.i) || 0) - (EXPM[k] || 0);
        p.mo = clamp(p.mo + (70 - p.mo) * 0.03 + (won ? 0.7 : -0.55) + clamp(d * 0.06, -1.1, 0.7), 5, 99);
      });
    }
    const box = (M) => ({
      h: M.h,
      a: M.a,
      d: M.x.d,
      sc: [...M.sc],
      qs: M.qs.map((q) => [...q]),
      po: M.x.po || '',
      L: M.side.map((s) =>
        s.L.filter((z) => z.m > 0)
          .sort((a, b) => b.st - a.st || b.m - a.m)
          .map((z) => ({
            i: z.i,
            n: z.p.n,
            ps: z.p.ps,
            st: z.st,
            s: [...z.s],
            pm: z.pm,
            m: Math.round(z.m),
          })),
      ),
    });

    // ---------- 날짜 진행 ----------
    const myGame = (g) => g.S.find((x) => x.d == g.date && !x.f && (x.h == g.me || x.a == g.me));
    function playAI(g, x) {
      const M = new Match(g, x);
      M.wp = winP(g, x.h, x.a);
      M.sim();
      commit(g, M);
      return M;
    }
    function endDay(g) {
      // 내 경기를 치른 뒤 그날의 다른 경기를 모두 진행하고 다음 날로
      for (const x of g.S) if (x.d == g.date && !x.f) playAI(g, x);
      recount(g);
      const int = g.tr.int;
      for (const p of PL(g)) {
        const my = p.t == g.me;
        p.e = Math.min(
          100,
          p.e +
            9 +
            p.a.sta * 0.09 +
            (my ? (g.club.stf.med.lv - 2) * 0.8 + (g.club.fac.lab - 2) * 0.7 : 0) +
            (my ? (g.tr.foc == 'rest' ? 5 : 0) - (int - 1) * 3 : 0),
        );
        if (p.inj && p.inj.u <= addDay(g.date, 1)) {
          if (my)
            mail(
              g,
              'inj',
              `${last(p)} 복귀`,
              p.mil
                ? `${p.n} 선수가 상무에서 전역해 팀에 돌아왔습니다.`
                : `${p.n} 선수가 부상에서 돌아왔습니다. 다음 경기부터 뛸 수 있습니다.`,
            );
          if (p.mil) delete p.mil;
          p.inj = null;
          p.e = 88;
        }
      }
      if (g.ph == 'playoffs') poNext(g);
      books(g);
      if (g.ph == 'season') cupNext(g);
      g.date = addDay(g.date, 1);
      if (g.ph == 'season') daily(g);
      if (dayDiff(g.lastDev, g.date) >= 30) {
        g.lastDev = g.date;
        develop(g, 1 / 9);
      }
      if (g.ph == 'season' && !g.S.some((x) => !x.f && !x.po)) startPO(g);
      if (g.tru <= 0 && !g.fired) {
        g.fired = 1;
        mail(
          g,
          'boss',
          '감독 해임 통보',
          '구단주가 더 이상 기다릴 수 없다고 결정했습니다. 다른 구단의 제안을 살펴보세요.',
        );
      }
    }
    const DEADLINE = (g) => (KBL ? `${g.sy}-01-31` : `${g.sy}-02-11`);
    function daily(g) {
      events(g);
      market2(g);
      press(g);
      if (g.date == addDay(DEADLINE(g), -7))
        mail(
          g,
          'boss',
          '트레이드 마감 일주일 전',
          `트레이드는 ${+DEADLINE(g).slice(5, 7)}월 ${+DEADLINE(g).slice(8)}일까지 할 수 있습니다.`,
        );
      const L = roster(g, g.me); // 불만
      if (R() < 0.12) {
        const k = [...L]
          .slice(0, 9)
          .filter((p) => p.mo < 36 && !g.msg.some((m) => m.act?.p == p.i && dayDiff(m.d, g.date) < 20));
        if (k.length) {
          const p = pickOf(k);
          mail(
            g,
            'talk',
            `${last(p)}의 불만`,
            `${p.n} 선수가 지금 역할에 만족하지 못한다며 면담을 요청했습니다.`,
            { t: 'talk', p: p.i },
          );
        }
      }
      if (R() < 0.045) extAsk(g);
      if (g.date <= DEADLINE(g)) {
        if (R() < 0.11) aiOffer(g);
        if (R() < 0.1) aiTrade(g);
      }
      g.offers = g.offers.filter(
        (o) =>
          o.u >= g.date &&
          o.gi.every((i) => g.P[i]?.t == o.t) &&
          o.ge.every((i) => g.P[i]?.t == g.me) &&
          o.pk.every((k) => g.T[o.t].pk.some((q) => pkId(q) == k)),
      );
      if (g.date >= g.club.tu) newTasks(g);
      if (g.date.slice(8) == '15') newCand(g);
      if (R() < 0.15) for (const t of TEAMS) if (t != g.me) keepRoster(g, t);
      keepMine(g);
      if (g.date.slice(8) == '01') {
        const r = g.rec[g.me],
          t = table(g, conf(g.me)).indexOf(g.me) + 1;
        mail(
          g,
          'boss',
          '구단주 월간 평가',
          `현재 ${r.w}승 ${r.l}패, ${KBL ? '' : '컨퍼런스 '}${t}위입니다. ${g.tru >= 70 ? '구단주는 아주 만족하고 있습니다.' : g.tru >= 45 ? '구단주는 지금까지의 결과를 받아들이고 있습니다.' : g.tru >= 25 ? '구단주가 걱정하기 시작했습니다. 승리가 필요합니다.' : '구단주의 인내심이 바닥나고 있습니다. 곧 결단을 내릴 수 있습니다.'}`,
        );
      }
    }
    function keepRoster(g, t) {
      if (KBL) {
        const L = roster(g, t),
          X = L.filter((p) => p.fx && healthy(g, p));
        if (L.filter((p) => p.fx).length < 2) {
          const f = PL(g)
            .filter((p) => !p.t && p.fx)
            .sort((a, b) => b.o - a.o)[0];
          if (f) signK(g, f, t, Math.min(room(g, t, 0, f), ask(g, f)), 1);
        }
        while (roster(g, t).filter((p) => healthy(g, p)).length < 10 && std(g, t) < RMAX) {
          const f = PL(g)
            .filter((p) => !p.t && !nc(p))
            .sort((a, b) => b.o - a.o)[0];
          if (!f) break;
          signK(g, f, t, 2.3, 1);
        }
        fillFA(g, 18);
        return;
      }
      let n = 0;
      while (roster(g, t).filter((p) => healthy(g, p)).length < 10 && n++ < 5) {
        const f = PL(g)
          .filter((p) => !p.t && healthy(g, p))
          .sort((a, b) => b.o - a.o)[0];
        if (!f) break;
        if (roster(g, t).length >= 18) {
          const c = roster(g, t)
            .filter((p) => p.tw || p.o < 68)
            .pop();
          if (!c) break;
          drop(g, c);
        }
        f.t = t;
        f.sal = [capFor(g.yr).min * 0.6];
        f.opt = [''];
        f.tw = std(g, t) >= 15;
      }
      fillFA(g, 24);
    }
    const signK = (g, p, t, v, y) => {
      p.t = t;
      p.sal = Array.from({ length: y }, (_, i) => +(v * (1 + 0.05 * i)).toFixed(3));
      p.opt = p.sal.map(() => '');
      p.tw = false;
    };
    const DL = KBL ? 'D리그' : 'G리그';
    function keepMine(g) {
      if (roster(g, g.me).filter((p) => healthy(g, p)).length < 9) {
        const c = roster(g, g.me).filter((p) => p.gl && (!p.inj || p.inj.u <= g.date));
        if (c.length) {
          for (const p of c) delete p.gl;
          mail(
            g,
            'dev',
            DL + ' 선수 복귀',
            `뛸 선수가 모자라 ${c.map((p) => p.n).join(', ')} 선수를 불러올렸습니다.`,
          );
        }
      }
      if (roster(g, g.me).filter((p) => healthy(g, p)).length < 8) {
        const f = PL(g)
          .filter((p) => !p.t && !p.fx && !p.aq && healthy(g, p))
          .sort((a, b) => b.o - a.o)[0];
        if (f) {
          f.t = g.me;
          f.sal = [capFor(g.yr).min * 0.5];
          f.opt = [''];
          f.tw = !KBL;
          mail(
            g,
            'deal',
            '긴급 영입',
            `뛸 수 있는 선수가 부족해 구단이 ${f.n} 선수와 단기 계약을 맺었습니다.`,
          );
        }
      }
    }
    function drop(g, p) {
      const t = g.T[p.t];
      if (!nc(p) && p.sal[0] > 0) {
        const y = p.sal.filter((v, i) => !p.opt[i] || !i).map((v) => +v.toFixed(3));
        t.dead.push({ n: p.n, y });
      }
      p.t = '';
      p.sal = [0];
      p.opt = [''];
      p.tw = false;
      p.mo = 60;
      delete p.gl;
      delete p.td;
    }

    // ---------- 성장 ----------
    const FOC = {
      bal: ['균형 훈련', null],
      off: ['공격 훈련', ['ins', 'use', 'ft', 'ftr', 'hnd']],
      thr: ['슈팅 훈련', ['thr', 't3', 'ft']],
      def: ['수비 훈련', ['def', 'stl', 'blk', 'reb']],
      pas: ['연계 훈련', ['pas', 'hnd']],
      con: ['체력 훈련', ['sta', 'reb', 'def']],
      rest: ['회복 위주', null],
    };
    const DK = ['use', 'ins', 'thr', 'ft', 'pas', 'hnd', 'reb', 'def', 'stl', 'blk', 'sta'];
    // 나이가 들면 체력과 수비, 운동 능력이 먼저 떨어지고 패스와 슛은 오래 간다. 숫자는 떨어질 비중
    const OLD = {
      sta: 3,
      def: 2.6,
      blk: 2,
      stl: 1.8,
      ins: 1.7,
      use: 1.5,
      reb: 1.2,
      ftr: 1,
      hnd: 0.7,
      pas: 0.3,
      thr: 0.22,
      ft: 0.08,
    };
    const pickOld = (p) => {
      const K = Object.keys(OLD).filter((k) => p.a[k] > 30),
        t = K.reduce((a, k) => a + OLD[k], 0);
      let x = R() * t;
      for (const k of K) if ((x -= OLD[k]) <= 0) return k;
      return 'sta';
    };
    function grow(p, dv, ks, old) {
      if (Math.abs(dv) < 0.04) return;
      p.gx = (p.gx || 0) + dv;
      let n = 0;
      while (Math.abs(p.gx) >= 1 && n++ < 80) {
        const s = Math.sign(p.gx),
          b = p.o;
        let k = 0;
        while (p.o == b && k++ < 30) {
          const q = old && s < 0 ? pickOld(p) : ks && s > 0 && R() < 0.65 ? pickOf(ks) : pickOf(DK);
          p.a[q] = clamp(p.a[q] + s, 22, 99);
          p.o = ovr(p);
        }
        p.gx -= p.o - b || s;
      }
      p.pt = Math.max(p.pt, p.o);
    }
    function develop(g, f, quiet) {
      const up = [],
        dn = [];
      for (const p of PL(g)) {
        const a = ageOn(p, g.date),
          my = p.t == g.me,
          mn = p.gl && my ? 34 : p.s[0] ? p.s[2] / p.s[0] : 0,
          gap = Math.max(0, p.pt - p.o),
          b = p.o;
        let d;
        if (a <= 27) {
          p.pt = Math.max(
            p.o,
            Math.min(99, p.pt - (0.9 + (mn < 12 ? 0.9 : 0)) * f + gauss() * 1.3 * Math.sqrt(f)),
          );
          d =
            gap * (a <= 21 ? 0.3 : a <= 24 ? 0.27 : 0.22) * f * (0.5 + Math.min(mn, 30) / 40) +
            gauss() * 0.3 * Math.sqrt(f);
        } else if (a <= 29) d = gauss() * 0.5 * Math.sqrt(f);
        else
          d =
            -(a <= 31 ? 0.6 : a <= 33 ? 1.5 : a <= 35 ? 2.4 : 3.4) * (1 - 0.5 * fame(p)) * f +
            gauss() * 0.4 * Math.sqrt(f);
        if (my) {
          const it = g.tr.int;
          d +=
            (a <= 30 ? 0.5 : 0.3) * (it - 0.6) * f * (g.tr.foc == 'rest' ? 0 : 1) +
            ((g.club.stf.dev.lv - 2) * 0.35 + (g.club.fac.gym - 2) * 0.3) * f * (a <= 30 ? 1 : 0.5);
          d = d > 0 ? d * (1 + (it - 1) * 0.25) : d;
          if (g.tr.ind[p.i]) d += 0.35 * f * 2;
          if (p.gl && a <= 25 && gap > 2) d += 0.9 * f;
        }
        const ks = my ? (g.tr.ind[p.i] ? [g.tr.ind[p.i]] : FOC[g.tr.foc]?.[1]) : null;
        if (ks && my)
          for (const k of ks)
            if (R() < f * (0.9 + g.tr.int * 0.5) && a < 34) {
              p.a[k] = clamp(p.a[k] + 1, 22, 99);
            }
        p.o = ovr(p);
        grow(p, d, ks, a >= 30);
        if (a >= 26 && p.pt > p.o) p.pt = Math.max(p.o, p.pt - (p.pt - p.o) * 0.35 * f - 0.1);
        if (a >= 29) p.pt = p.o;
        if (my && p.o > b) up.push(`${last(p)} ${b}→${p.o}`);
        if (my && p.o < b) dn.push(`${last(p)} ${b}→${p.o}`);
        if (my && g.tr.int >= 2 && !p.inj && R() < 0.02) {
          const h = hurt();
          p.inj = { u: addDay(g.date, Math.min(h.d, 20)), l: h.l };
        }
      }
      if (!quiet && (up.length || dn.length))
        mail(
          g,
          'dev',
          '훈련 보고서',
          `${up.length ? '능력이 오른 선수: ' + up.join(', ') + '. ' : ''}${dn.length ? '능력이 떨어진 선수: ' + dn.join(', ') + '.' : ''}`,
        );
    }

    // ---------- 시즌 이벤트 ----------
    const ev = (g) => (g.ev && g.ev.y == g.sy ? g.ev : (g.ev = { y: g.sy, mon: [], as: null, cup: null }));
    // 수상은 이름값과 선수 이력에 함께 남긴다
    function honor(g, p, k) {
      if (!p) return;
      p.fp = +((p.fp || 0) + (FW[k] ?? ({ POM: 0.5, CUP: 1, AR: 0.7 }[k] || 0))).toFixed(1);
      p.aws ??= {};
      (p.aws[k] ??= []).push(g.sy);
    }
    const HN = KBL
      ? {
          MVP: '국내 선수 MVP',
          FMVP: '챔피언결정전 MVP',
          NBA1: '베스트 5',
          NBA2: '외국 선수 MVP',
          AS: '올스타',
          DPOY: '최우수 수비상',
          DEF1: '수비 5걸',
          ROY: '신인상',
          CH: '우승',
          SMOY: '식스맨상',
          ASMVP: '올스타전 MVP',
          POM: '이달의 선수',
          AR: '신인 5걸',
        }
      : {
          MVP: '정규시즌 MVP',
          FMVP: '파이널 MVP',
          NBA1: '올NBA 퍼스트 팀',
          NBA2: '올NBA 세컨드 팀',
          NBA3: '올NBA 서드 팀',
          AS: '올스타',
          DPOY: '올해의 수비수',
          DEF1: '올디펜시브 팀',
          ROY: '신인왕',
          CH: '우승',
          SMOY: '올해의 식스맨',
          ASMVP: '올스타전 MVP',
          POM: '이달의 선수',
          CUP: 'NBA컵 MVP',
          AR: '올루키 팀',
        };
    const snap = (g) => {
      g.ms = {
        w: [g.rec[g.me].w, g.rec[g.me].l],
        p: Object.fromEntries(
          PL(g)
            .filter((p) => p.t && p.o >= 74)
            .map((p) => [p.i, CI.map((k) => p.s[k])]),
        ),
      };
    };
    function month(g) {
      const E = ev(g),
        m = +addDay(g.date, -1).slice(5, 7);
      if (g.ms) {
        const V = { E: [], W: [] };
        for (const p of PL(g)) {
          const a = g.ms.p[p.i];
          if (!a || !p.t) continue;
          const d = CI.map((k, i) => p.s[k] - a[i]);
          if (d[0] < 7) continue;
          V[KBL ? (p.fx ? 'W' : 'E') : conf(p.t)].push([
            p,
            (d[1] + d[2] * 0.8 + d[3] * 1.1 + d[4] * 1.5 + d[5] * 1.5) / d[0] + pctOf(g.rec[p.t]) * 12,
            d,
          ]);
        }
        const o = { m };
        for (const c of ['E', 'W']) {
          const b = V[c].sort((x, y) => y[1] - x[1])[0];
          if (!b) continue;
          const [p, , d] = b;
          honor(g, p, 'POM');
          o[c] = {
            i: p.i,
            n: p.n,
            t: p.t,
            x: `${(d[1] / d[0]).toFixed(1)}점 ${(d[2] / d[0]).toFixed(1)}리바운드 ${(d[3] / d[0]).toFixed(1)}어시스트`,
          };
          if (p.t == g.me) p.mo = clamp(p.mo + 8, 5, 99);
        }
        const w = g.rec[g.me].w - g.ms.w[0],
          l = g.rec[g.me].l - g.ms.w[1];
        if (w + l >= 9 && w / (w + l) >= 0.72) {
          o.co = `${w}승 ${l}패`;
          g.tru = clamp(g.tru + 3, 0, 100);
        }
        if (o.E || o.W) {
          E.mon.push(o);
          mail(
            g,
            'news',
            `${m}월의 선수`,
            `${KBL ? '국내' : '동부'} ${o.E?.n || '없음'}, ${KBL ? '외국인' : '서부'} ${o.W?.n || '없음'}.${o.co ? ` 감독님은 ${o.co}로 이달의 감독에 뽑혔습니다.` : ''}`,
          );
        }
      }
      snap(g);
    }
    // NBA컵: 12월 첫 주까지의 성적으로 콘퍼런스마다 네 팀이 올라간다
    const freeDay = (g, d, a, b) => {
      for (let i = 0; i < 9; i++) {
        const x = addDay(d, i);
        if (!g.S.some((q) => q.d == x && !q.f && [q.h, q.a].some((t) => t == a || t == b))) return x;
      }
      return d;
    };
    const CR = ['8강', '4강', '결승'];
    function cupAdd(g, r, h, a, d, c) {
      g.S.push({ d: freeDay(g, d, h, a), h, a, hs: 0, as: 0, f: 0, po: `NBA컵 ${CR[r]}`, cup: 1 });
      g.S.sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0));
      ev(g).cup.g.push({ r, h, a, c, w: '' });
    }
    function cupStart(g) {
      const E = ev(g);
      E.cup = { r: 0, g: [], win: '' };
      for (const c of ['E', 'W']) {
        const s = table(g, c).slice(0, 4);
        cupAdd(g, 0, s[0], s[3], addDay(g.date, 1), c);
        cupAdd(g, 0, s[1], s[2], addDay(g.date, 1), c);
      }
      const my = E.cup.g.find((x) => x.h == g.me || x.a == g.me);
      mail(
        g,
        'news',
        'NBA컵 8강 대진 확정',
        my
          ? `우리 팀이 NBA컵 8강에 올랐습니다. 상대는 ${my.h == g.me ? my.a : my.h}입니다. 우승하면 운영 자금 $10M을 받습니다.`
          : '우리 팀은 이번 NBA컵 8강에 들지 못했습니다.',
      );
    }
    function cupNext(g) {
      const C = g.ev?.cup;
      if (!C || C.win || g.ev.y != g.sy) return;
      for (const q of C.g)
        if (!q.w) {
          const x = g.S.find((x) => x.cup && x.f && x.h == q.h && x.a == q.a && x.po.endsWith(CR[q.r]));
          if (x) {
            q.w = x.hs > x.as ? x.h : x.a;
            q.s = `${x.hs}-${x.as}`;
          }
        }
      const L = C.g.filter((q) => q.r == C.r);
      if (!L.every((q) => q.w)) return;
      if (C.r == 0) {
        C.r = 1;
        for (const c of ['E', 'W']) {
          const W = L.filter((q) => q.c == c).map((q) => q.w);
          cupAdd(g, 1, W[0], W[1], addDay(g.date, 2), c);
        }
      } else if (C.r == 1) {
        C.r = 2;
        cupAdd(g, 2, L[0].w, L[1].w, addDay(g.date, 2), 'F');
      } else {
        C.win = L[0].w;
        const b = roster(g, C.win)
          .filter((p) => p.q[0])
          .sort((a, b) => gsc(b.q) - gsc(a.q))[0];
        honor(g, b, 'CUP');
        C.mvp = b && { i: b.i, n: b.n };
        const me = C.win == g.me,
          fin = L[0].h == g.me || L[0].a == g.me;
        if (me) {
          g.club.cash += 10;
          g.club.inc += 10;
          g.tru = clamp(g.tru + 7, 0, 100);
          for (const p of roster(g, g.me)) p.mo = clamp(p.mo + 8, 5, 99);
        } else if (fin) g.club.cash += 4;
        mail(
          g,
          'news',
          'NBA컵 결승',
          `${C.win}이(가) NBA컵에서 우승했습니다. MVP는 ${b?.n || '-'}입니다.${me ? ' 운영 자금 $10M을 받았습니다.' : fin ? ' 준우승 상금 $4M을 받았습니다.' : ''}`,
        );
      }
    }
    // 올스타: 휴식기 열흘 전에 뽑고 휴식기 첫 주말에 연다
    const asScore = (g, p) => gsc(p.s) + pctOf(g.rec[p.t]) * 6 + fame(p) * 3.5;
    function asPick(g) {
      const E = ev(g),
        A = {};
      if (KBL) {
        const L = PL(g)
          .filter((p) => p.t && p.s[0] >= 8)
          .sort((a, b) => asScore(g, b) - asScore(g, a))
          .slice(0, 24);
        A.E = [];
        A.W = [];
        L.forEach((p, i) => A[i % 4 == 0 || i % 4 == 3 ? 'E' : 'W'].push(p.i));
        for (const p of L) honor(g, p, 'AS');
      } else
        for (const c of ['E', 'W']) {
          const mx = Math.max(...TEAMS.map((t) => g.rec[t].w + g.rec[t].l));
          const L = PL(g)
              .filter((p) => p.t && conf(p.t) == c && p.s[0] >= mx * 0.5)
              .sort((a, b) => asScore(g, b) - asScore(g, a)),
            big = L.filter((p) => !isG(p) || isF(p)).slice(0, 3),
            gd = L.filter((p) => isG(p) && !big.includes(p)).slice(0, 2),
            st = [...gd, ...big];
          A[c] = [...st, ...L.filter((p) => !st.includes(p)).slice(0, 7)].map((p) => p.i);
          for (const i of A[c]) honor(g, g.P[i], 'AS');
        }
      const top = (c) =>
        [...TEAMS].filter((t) => conf(t) == c).sort((a, b) => pctOf(g.rec[b]) - pctOf(g.rec[a]))[0];
      const T2 = table(g).slice(0, 2);
      E.as = { ...A, co: KBL ? { E: T2[0], W: T2[1] } : { E: top('E'), W: top('W') }, r: null };
      const my = [...A.E, ...A.W].map((i) => g.P[i]).filter((p) => p.t == g.me),
        co = E.as.co.E == g.me || E.as.co.W == g.me;
      for (const p of my) p.mo = clamp(p.mo + 10, 5, 99);
      if (co) g.tru = clamp(g.tru + 3, 0, 100);
      mail(
        g,
        'news',
        '올스타 명단 발표',
        `${my.length ? `우리 팀에서는 ${my.map((p) => p.n).join(', ')} 선수가 뽑혔습니다.` : '우리 팀에서는 뽑힌 선수가 없습니다.'}${co ? (KBL ? ' 상위 두 팀 감독으로 올스타전 지휘도 맡습니다.' : ' 콘퍼런스 1위 팀 감독으로 올스타전 지휘도 맡습니다.') : ''}`,
        { t: 'go', v: 'lg:ev' },
      );
    }
    function asPlay(g) {
      const E = ev(g),
        A = E.as;
      if (!A || A.r) return;
      const P = (c) => A[c].map((i) => g.P[i]).filter((p) => p && (!p.inj || p.inj.u <= g.date)),
        mk = (L, tot) => {
          const w = L.map((p, i) => (i < 5 ? 1.5 : 1) * (0.5 + p.a.use / 60) * (0.6 + R() * 0.9)),
            s = w.reduce((a, b) => a + b, 0);
          return L.map((p, i) => ({ i: p.i, n: p.n, t: p.t, v: Math.round((w[i] / s) * tot) }));
        },
        pw = (c) => P(c).reduce((a, p) => a + p.o, 0) / Math.max(1, P(c).length),
        d = Math.round((pw('E') - pw('W')) * 1.2 + gauss() * 9) || 1,
        b = KBL ? rint(118, 142) : rint(158, 182),
        sc = { E: b + Math.ceil(d / 2), W: b - Math.floor(d / 2) };
      if (sc.E == sc.W) sc.E++;
      const L = { E: mk(P('E'), sc.E), W: mk(P('W'), sc.W) };
      for (const c of ['E', 'W']) {
        L[c][0].v += sc[c] - L[c].reduce((a, x) => a + x.v, 0);
        L[c].sort((a, b) => b.v - a.v);
      }
      const wn = sc.E > sc.W ? 'E' : 'W',
        mv = L[wn][0];
      honor(g, g.P[mv.i], 'ASMVP');
      // 3점 콘테스트와 덩크 콘테스트
      const go = (L, f) => {
          const a = L.map((p) => ({ i: p.i, n: p.n, t: p.t, a: f(p), b: 0 })).sort((x, y) => y.a - x.a);
          for (const x of a.slice(0, 3)) x.b = f(g.P[x.i]);
          return a.sort((x, y) => y.b - x.b || y.a - x.a);
        },
        on = PL(g).filter((p) => p.t && healthy(g, p) && p.s[0] > 10),
        tp = go(
          [...on].sort((a, b) => b.a.thr * 0.7 + b.a.t3 * 0.5 - a.a.thr * 0.7 - a.a.t3 * 0.5).slice(0, 8),
          (p) => clamp(Math.round(7 + p.a.thr * 0.16 + gauss() * 3.4), 8, 30),
        ),
        dk = go(
          [...on]
            .filter((p) => ageOn(p, g.date) <= (KBL ? 34 : 26) && p.cm <= 211)
            .sort(
              (a, b) =>
                b.a.ins +
                b.a.blk * 0.6 +
                hash(b.n + g.sy) * 50 -
                a.a.ins -
                a.a.blk * 0.6 -
                hash(a.n + g.sy) * 50,
            )
            .slice(0, 4),
          (p) => Math.round(clamp(84 + p.a.ins * 0.1 + gauss() * 4, 76, 100)),
        );
      A.r = { sc, mv, top: { E: L.E.slice(0, 4), W: L.W.slice(0, 4) }, tp, dk };
      for (const x of [tp[0], dk[0]]) {
        const p = g.P[x.i];
        p.mo = clamp(p.mo + 6, 5, 99);
      }
      mail(
        g,
        'news',
        '올스타전 결과',
        `${KBL ? '1팀' : '동부'} ${sc.E}, ${KBL ? '2팀' : '서부'} ${sc.W}. MVP는 ${mv.v}점을 넣은 ${mv.n}입니다. 3점 콘테스트는 ${tp[0].n}, 덩크 콘테스트는 ${dk[0].n} 선수가 우승했습니다.`,
        { t: 'go', v: 'lg:ev' },
      );
    }
    function events(g) {
      const d = g.date,
        y = g.sy,
        E = ev(g);
      if (!g.ms) snap(g);
      else if (d.slice(8) == '01' && !['10-01', '11-01'].includes(d.slice(5))) month(g);
      if (!KBL && !E.cup && d >= `${y - 1}-12-05` && d <= `${y - 1}-12-09` && g.start < `${y - 1}-12-01`)
        cupStart(g);
      cupNext(g);
      if (!E.as && d >= (KBL ? `${y}-01-06` : `${y}-02-05`) && d <= (KBL ? `${y}-01-20` : `${y}-02-16`))
        asPick(g);
      if (E.as && !E.as.r && d >= (KBL ? `${y}-01-16` : `${y}-02-14`) && !g.S.some((x) => x.d == d && !x.f))
        asPlay(g);
    }

    // ---------- 시장 소식, 관심 목록 ----------
    const rumor = (g, i) => (g.rum || []).find((r) => r.i == i && r.u >= g.date);
    function market2(g) {
      g.rum = (g.rum || []).filter((r) => r.u >= g.date && g.P[r.i]?.t == r.t);
      if (g.date <= DEADLINE(g)) {
        if (R() < 0.07) {
          const t = pickOf(TEAMS.filter((t) => t != g.me)),
            L = roster(g, t).filter(
              (p) =>
                !nc(p) && p.o >= 72 && p.o < 90 && !p.rk && !rumor(g, p.i) && dayDiff(g.start, g.date) > 20,
            ),
            p = pickOf(L);
          if (p && g.rum.length < 9) {
            const tr = R() < 0.72;
            g.rum.push({ i: p.i, t, u: addDay(g.date, rint(10, 20)), k: 'r', ok: tr ? 1 : 0 });
            mail(
              g,
              'news',
              '트레이드 소문',
              pickOf([
                `${t}이(가) ${p.n} 선수를 트레이드 시장에 내놨다는 이야기가 돕니다.`,
                `${t} 구단이 ${p.n} 선수의 이적 가능성을 여러 팀에 물었다고 합니다.`,
              ]),
              { t: 'ap', p: p.i },
            );
          }
        }
        if (R() < 0.035) {
          const L = PL(g).filter(
              (p) =>
                p.t &&
                p.t != g.me &&
                p.o >= (KBL ? 78 : 80) &&
                !nc(p) &&
                !p.rk &&
                pctOf(g.rec[p.t]) < 0.43 &&
                g.rec[p.t].w + g.rec[p.t].l > 18 &&
                !rumor(g, p.i),
            ),
            p = pickOf(L);
          if (p) {
            g.rum.push({ i: p.i, t: p.t, u: addDay(g.date, 35), k: 'd', ok: 2 });
            mail(
              g,
              'news',
              `${last(p)}, 이적 요구`,
              `${p.n} 선수가 ${p.t} 구단에 트레이드를 요구했습니다. 평소보다 싼 값에 데려올 수 있습니다.`,
              { t: 'ap', p: p.i },
            );
          }
        }
        // 우리 선수의 이적 요구
        for (const p of roster(g, g.me))
          if (!p.td && !nc(p) && p.mo < 24 && p.o >= 72 && R() < 0.12) {
            p.td = g.date;
            mail(
              g,
              'talk',
              `${last(p)}의 이적 요구`,
              `${p.n} 선수가 트레이드를 공식 요구했습니다. 그대로 두면 동료들의 분위기까지 나빠집니다. 기분이 나아지면 요구를 거둡니다.`,
              { t: 'talk', p: p.i },
            );
          }
      }
      for (const p of roster(g, g.me))
        if (p.td) {
          if (p.mo >= 56 || g.ph != 'season') {
            delete p.td;
            if (g.ph == 'season')
              mail(g, 'talk', `${last(p)}, 이적 요구 철회`, `${p.n} 선수가 팀에 남겠다고 했습니다.`);
          } else if (R() < 0.25) for (const q of roster(g, g.me)) if (q != p) q.mo = clamp(q.mo - 0.7, 5, 99);
        }
      watch(g);
    }
    const wst = (g, p) => [p.t, p.inj && p.inj.u > g.date ? 1 : 0, rumor(g, p.i)?.k || '', p.o];
    function watch(g) {
      const W = g.wl;
      if (!W) return;
      for (const i in W) {
        const p = g.P[i];
        if (!p || p.t == g.me) {
          delete W[i];
          continue;
        }
        const a = W[i],
          b = wst(g, p);
        if (a.join() == b.join()) continue;
        const m =
          a[0] != b[0]
            ? b[0]
              ? `${b[0]} 구단으로 옮겼습니다.`
              : '자유계약 선수가 됐습니다.'
            : a[2] != b[2] && b[2]
              ? b[2] == 'd'
                ? '소속 팀에 이적을 요구했습니다.'
                : '트레이드 소문이 나왔습니다.'
              : a[1] != b[1]
                ? b[1]
                  ? '부상을 당했습니다.'
                  : '부상에서 돌아왔습니다.'
                : Math.abs(a[3] - b[3]) >= 2
                  ? `능력치가 달라졌습니다(${a[3]} → ${b[3]}).`
                  : '';
        if (m || a[3] == b[3]) W[i] = b;
        if (m)
          mail(
            g,
            'news',
            '관심 선수 소식',
            `${p.n} 선수가 ${m}`.replace('선수가 능력치가', '선수의 능력치가'),
            { t: 'ap', p: i },
          );
      }
    }
    const toWl = (g, i) => {
      g.wl ??= {};
      if (g.wl[i]) delete g.wl[i];
      else g.wl[i] = wst(g, g.P[i]);
    };

    // ---------- 기자회견 ----------
    const PQ = {
      win: [
        'win',
        (g) => `요즘 ${g.rec[g.me].st}연승입니다. 이 기세를 어떻게 보십니까?`,
        [
          ['선수들 덕분입니다.', '모두의 기분이 좋아집니다.', { mo: 2 }],
          [
            '우승까지 갈 수 있습니다.',
            '구단주가 기대합니다. 선수들의 부담도 커집니다.',
            { tru: 3, mo: -1, fm: 0.15 },
          ],
          ['아직 갈 길이 멉니다.', '집중력이 오릅니다.', { fm: 0.25 }],
        ],
      ],
      lose: [
        'lose',
        (g) => `${-g.rec[g.me].st}연패에 빠졌습니다. 무엇이 문제입니까?`,
        [
          ['제가 책임지겠습니다.', '선수들이 고마워하지만 구단주 신뢰가 떨어집니다.', { mo: 3.5, tru: -2 }],
          ['수비 집중력이 부족합니다.', '기분은 떨어지고 집중력은 오릅니다.', { mo: -2, fm: 0.35 }],
          ['일정이 힘들었을 뿐입니다.', '큰 변화가 없습니다.', { mo: 0.8 }],
        ],
      ],
      star: [
        'star',
        (g, p) => `${p.n} 선수의 활약이 대단합니다. 어떻게 평가하십니까?`,
        [
          ['리그 최고의 선수입니다.', '그 선수의 기분이 크게 좋아집니다.', { p: 10, mo: -0.6 }],
          [
            '팀 전체가 만든 결과입니다.',
            '모두의 기분이 좋아지고 그 선수는 조금 서운해합니다.',
            { p: -3, mo: 1.6 },
          ],
          ['더 잘할 수 있습니다.', '집중력이 오릅니다.', { pf: 0.5, p: -2 }],
        ],
      ],
      sad: [
        'sad',
        (g, p) => `${p.n} 선수가 불만이 있다는 말이 있습니다. 사실입니까?`,
        [
          ['우리에게 꼭 필요한 선수입니다.', '그 선수의 기분이 좋아집니다.', { p: 11 }],
          ['개인보다 팀이 먼저입니다.', '그 선수는 실망하고 동료들은 지지합니다.', { p: -8, mo: 1.4 }],
          ['답하지 않겠습니다.', '그대로입니다.', {}],
        ],
      ],
      dl: [
        'dl',
        () => '트레이드 마감이 다가옵니다. 움직일 계획이 있습니까?',
        [
          ['지금 선수들을 믿습니다.', '모두의 기분이 좋아집니다.', { mo: 2.5 }],
          ['보강할 기회를 찾고 있습니다.', '구단주는 반기지만 선수들은 불안해합니다.', { tru: 3, mo: -1.8 }],
          ['모든 가능성을 열어 두겠습니다.', '큰 변화가 없습니다.', { tru: 1 }],
        ],
      ],
      kid: [
        'kid',
        (g, p) => `젊은 ${p.n} 선수에게 기대가 큽니다. 계획을 말씀해 주십시오.`,
        [
          ['앞으로 더 많이 뛰게 하겠습니다.', '그 선수의 기분이 크게 좋아집니다.', { p: 9 }],
          ['천천히 키우겠습니다.', '큰 변화가 없습니다.', { p: 1 }],
          ['자리는 스스로 얻는 것입니다.', '집중력이 오르고 기분은 떨어집니다.', { p: -4, pf: 0.5 }],
        ],
      ],
      po: [
        'po',
        () => '플레이오프가 시작됩니다. 각오를 말씀해 주십시오.',
        [
          ['목표는 우승입니다.', '구단주 신뢰와 집중력이 오릅니다.', { tru: 3, fm: 0.2 }],
          ['한 경기씩 준비하겠습니다.', '선수들이 편안해합니다.', { mo: 2 }],
          ['상대가 더 강합니다.', '부담은 줄지만 구단주가 실망합니다.', { mo: 1, fm: 0.25, tru: -3 }],
        ],
      ],
    };
    function press(g) {
      if (g.prs && dayDiff(g.prs.d, g.date) > 6) g.prs = null;
      if (g.prs || (g.pl && dayDiff(g.pl, g.date) < 8)) return;
      const L = roster(g, g.me)
          .filter((p) => healthy(g, p))
          .slice(0, 10),
        st = g.rec[g.me].st,
        o = [];
      if (st >= 4) o.push(['win']);
      if (st <= -3) o.push(['lose']);
      const s = L.find((p) => p.mo < 42);
      if (s) o.push(['sad', s.i]);
      if (g.date >= addDay(DEADLINE(g), -8) && g.date < DEADLINE(g)) o.push(['dl']);
      if (R() < 0.07 && L[0]) o.push(['star', [...L].sort((a, b) => gsc(b.s) - gsc(a.s))[0].i]);
      const k = L.find((p) => ageOn(p, g.date) <= 23);
      if (k && R() < 0.05) o.push(['kid', k.i]);
      if (!o.length || R() < 0.5) return;
      const [q, p] = pickOf(o);
      g.prs = { d: g.date, q, p: p || '' };
      g.pl = g.date;
    }
    const pressQ = (g) => {
      const P = g.prs;
      if (!P) return null;
      const p = P.p ? g.P[P.p] : null;
      if (P.p && p?.t != g.me) return null;
      const Q = PQ[P.q];
      return { q: Q[1](g, p), a: Q[2].map(([t, d]) => [t, d]) };
    };
    function answer(g, n) {
      const P = g.prs,
        x = PQ[P.q][2][n][2],
        p = g.P[P.p],
        all = roster(g, g.me);
      if (x.mo) for (const q of all) q.mo = clamp(q.mo + x.mo, 5, 99);
      if (x.fm) for (const q of all) q.fm = clamp(q.fm + x.fm, -1.4, 1.4);
      if (x.tru) g.tru = clamp(g.tru + x.tru, 1, 100);
      if (x.p && p) p.mo = clamp(p.mo + x.p, 5, 99);
      if (x.pf && p) p.fm = clamp(p.fm + x.pf, -1.4, 1.4);
      g.prs = null;
    }
    // ---------- 이력 ----------
    // 시즌이 끝나면 통산 기록에 더하고, 우리 선수와 스타의 시즌 기록을 남긴다
    function career(g) {
      const MS2 = KBL
        ? [
            [1, [1000, 3000, 5000, 10000], '득점'],
            [2, [1000, 3000, 5000], '리바운드'],
            [3, [1000, 2000, 4000], '어시스트'],
          ]
        : [
            [1, [10000, 20000, 30000, 40000], '득점'],
            [2, [10000, 15000], '리바운드'],
            [3, [5000, 10000], '어시스트'],
          ];
      for (const p of PL(g)) {
        if (!p.s[0]) continue;
        const a = p.cr || [0, 0, 0, 0, 0, 0],
          b = car(p);
        if (p.t)
          for (const [k, M, l] of MS2)
            for (const m of M)
              if (a[k] < m && b[k] >= m && (p.t == g.me || m >= (KBL ? 5000 : 20000)))
                mail(g, 'news', '통산 기록', `${p.n} 선수가 통산 ${m.toLocaleString()}${l}을 넘었습니다.`);
        if (p.t == g.me) {
          p.ym = (p.ym || 0) + 1;
        }
        if (p.t == g.me || p.o >= 80) {
          (p.lg ??= []).push([
            g.sy,
            p.t,
            p.s[0],
            ...[3, 11, 12].map((k) => +(p.s[k] / p.s[0]).toFixed(1)),
            p.o,
          ]);
          if (p.lg.length > 12) p.lg.shift();
        }
        p.cr = b;
      }
    }
    // 은퇴: 명예의 전당과 영구결번 후보
    function farewell(g, p) {
      const c = p.cr || [0, 0, 0, 0, 0, 0],
        rec = {
          n: p.n,
          y: g.sy - 1,
          no: p.no,
          t: p.t || p.lg?.at(-1)?.[1] || '',
          c,
          ym: p.ym || 0,
          aw: Object.entries(p.aws || {}).map(([k, y]) => [k, y.length]),
          fp: p.fp || 0,
        };
      if (rec.fp >= (KBL ? 30 : 45) || c[1] >= (KBL ? 8000 : 22000)) {
        (g.hof ??= []).unshift(rec);
        mail(
          g,
          'news',
          '명예의 전당 헌액',
          `${p.n} 선수가 은퇴하며 명예의 전당에 이름을 올립니다. 통산 ${c[1].toLocaleString()}점.`,
        );
      }
      if ((p.t == g.me || p.ex0 == g.me) && rec.ym >= 3 && (rec.fp >= 12 || rec.ym >= 6)) {
        (g.numc ??= []).push(rec);
        mail(
          g,
          'news',
          '영구결번 후보',
          `${p.n} 선수는 우리 팀에서 ${rec.ym}시즌을 뛰었습니다. 구단 메뉴에서 등번호 ${p.no}번을 영구결번으로 지정할 수 있습니다.`,
          { t: 'go', v: 'tab:club' },
        );
      }
    }

    // ---------- 트레이드 ----------
    const RC = new WeakMap(),
      rankLow = (g) => {
        let c = RC.get(g);
        if (!c || c.d != g.date + g.ph) {
          const w = Object.fromEntries(TEAMS.map((t) => [t, power(g, t, 1)]));
          c = { d: g.date + g.ph, l: [...TEAMS].sort((a, b) => w[a] - w[b]) };
          RC.set(g, c);
        }
        return c.l;
      }; // 전력이 약한 순서. 하루에 한 번만 계산한다
    const pkId = (q) => `${q.y}-${q.r}-${q.o}`;
    function pickVal(g, q) {
      if (q.r == 2) return 1.6;
      if (KBL) {
        const r = rankLow(g).indexOf(q.o),
          n = q.y - g.sy,
          v = lerp(
            [
              [0, 15],
              [3, 13],
              [5, 9],
              [9, 5],
            ],
            r,
          );
        return n <= 0 ? v : n == 1 ? v * 0.6 + 3.5 : v * 0.35 + 5;
      }
      const r = rankLow(g).indexOf(q.o),
        n = q.y - g.sy;
      const v = lerp(
        [
          [0, 26],
          [5, 19],
          [12, 12],
          [20, 8],
          [29, 5],
        ],
        r,
      );
      return n <= 0 ? v : n == 1 ? v * 0.6 + 5.4 : v * 0.35 + 8;
    }
    function val(g, p, reb) {
      const C = capFor(g.yr).cap / CAP0.cap,
        a = ageOn(p, g.date),
        n = Math.max(1, Math.min(3, p.sal.filter((v, i) => v > 0).length)),
        W = [1, 0.8, 0.62];
      let v = 0;
      for (let i = 0; i < Math.max(n, 1); i++) {
        const o = clamp(
            a + i <= 26
              ? p.o + (p.pt - p.o) * 0.33 * i
              : a + i >= 32
                ? p.o - 1.6 * i * (1 - 0.5 * fame(p))
                : p.o,
            50,
            99,
          ),
          s = lerp(MS, o) * C * 1.28 * (1 + 0.1 * fame(p)) + (o >= 88 ? (o - 87) * 5 : 0);
        v += (s - (p.tw ? 0.5 : p.sal[i] || 0) * 0.94) * W[i] * (i || !reb ? 1 : 0.75);
      }
      if (n == 1 && p.o >= 74) v += (lerp(MS, p.o) - 5) * 0.22;
      if (a <= 23) v += (p.pt - p.o) * 0.9;
      if (a >= 34) v -= 5 * (1 - 0.6 * fame(p));
      if (p.inj && p.inj.u > addDay(g.date, 40)) v *= 0.6;
      if (reb && a >= 30) v *= 0.85;
      return Math.max(-30, v);
    }
    const rebuild = (g, t) => pctOf(g.rec[t]) < 0.4 && g.rec[t].w + g.rec[t].l > 15;
    const worth = (g, ps, pks, reb) => {
      const L = ps.map((p) => val(g, p, reb)).sort((a, b) => b - a);
      let s = 0;
      L.forEach((v, i) => (s += v > 0 ? v * (i == 0 ? 1 : i == 1 ? 0.86 : 0.68) : v));
      return s + pks.reduce((a, q) => a + pickVal(g, q) * (reb ? 1.25 : 0.95), 0);
    };
    // KBL 트레이드: 국내 선수만, 거래 뒤 총액은 캡의 120%까지. 외국인과 아시아쿼터는 영입과 방출로만 바꾼다
    function legalK(g, t, out, inn) {
      const C = capFor(g.yr),
        b = pay(g, t),
        sm = (a) => a.reduce((s, p) => s + (nc(p) || p.mil ? 0 : p.sal[0] || 0), 0),
        o = sm(out),
        i = sm(inn),
        af = b - o + i,
        w = [],
        mx = Math.max(C.a2 - b + o, o);
      if ([...out, ...inn].some((p) => p.fx || p.aq))
        w.push('외국인과 아시아쿼터 선수는 트레이드할 수 없습니다');
      if ([...out, ...inn].some((p) => p.mil)) w.push('군 복무 중인 선수는 트레이드할 수 없습니다');
      if (i > mx + 0.001) w.push(`거래 뒤 보수 총액이 샐러리캡의 120%를 ${mny(i - mx)} 넘습니다`);
      const n = std(g, t) - out.length + inn.length;
      if (n > RMAX && g.ph != 'off') w.push(`국내 선수가 ${n}명이 됩니다(최대 ${RMAX}명)`);
      if (n < 10) w.push('남는 국내 선수가 너무 적습니다');
      return { w, o, i, af, mx };
    }
    // 두 팀 트레이드가 연봉 규칙에 맞는지 (허브의 모의 트레이드와 같은 기준)
    function legal(g, t, out, inn) {
      if (KBL) return legalK(g, t, out, inn);
      const C = capFor(g.yr),
        b = pay(g, t),
        sm = (a) => a.reduce((s, p) => s + (p.tw ? 0 : p.sal[0] || 0), 0),
        o = sm(out),
        i = sm(inn),
        af = b - o + i,
        w = [],
        k = C.cap / CAP0.cap;
      let mx;
      if (af <= C.cap) mx = Infinity;
      else if (af > C.a1) mx = o;
      else {
        mx = Math.max(
          Math.min(2 * o + 0.25, o + 9.096 * k),
          1.25 * o + 0.25,
          b < C.cap ? C.cap - b + o + 0.25 : 0,
        );
        if (!o && b >= C.cap) mx = 0;
      }
      if (i > mx + 0.001) w.push(`받는 연봉이 한도보다 ${(i - mx).toFixed(1)}M 많습니다`);
      if (af > C.a2 && i > 0 && out.filter((p) => !p.tw && p.sal[0] > 0).length > 1) {
        const L = inn.map((p) => p.sal[0]).sort((x, y) => y - x),
          Q = out.map((p) => (p.tw ? 0 : p.sal[0])),
          go = (n) => {
            if (n == L.length) return true;
            for (let j = 0; j < Q.length; j++)
              if (Q[j] >= L[n]) {
                Q[j] -= L[n];
                if (go(n + 1)) return true;
                Q[j] += L[n];
              }
            return false;
          };
        if (!go(0)) w.push('2차 에이프런을 넘는 팀은 여러 선수의 연봉을 합칠 수 없습니다');
      }
      const n = std(g, t) - out.filter((p) => !p.tw).length + inn.filter((p) => !p.tw).length;
      if (n > 15 && g.ph != 'off') w.push(`정식 계약 선수가 ${n}명이 됩니다(최대 15명)`);
      if (roster(g, t).length - out.length + inn.length < 8) w.push('남는 선수가 너무 적습니다');
      return { w, o, i, af, mx };
    }
    // 내가 주는 것(ge, gp)과 받는 것(gi, pi)을 상대 구단이 평가한다
    // 내놨다는 소문이 사실이거나 이적을 요구한 선수는 싸게 판다
    const disc = (g, gi) =>
      gi.length
        ? gi.reduce((a, i) => a * (rumor(g, i)?.ok == 2 ? 0.76 : rumor(g, i)?.ok == 1 ? 0.87 : 1), 1)
        : 1;
    function judge(g, t, ge, gi, gp, pi) {
      const A = ge.map((i) => g.P[i]),
        B = gi.map((i) => g.P[i]),
        PA = g.T[g.me].pk.filter((q) => gp.includes(pkId(q))),
        PB = g.T[t].pk.filter((q) => pi.includes(pkId(q)));
      if ((!A.length && !PA.length) || (!B.length && !PB.length))
        return { ok: false, why: ['양쪽에서 선수나 지명권을 하나 이상 골라 주세요.'], r: 0 };
      const why = [],
        me = legal(g, g.me, A, B),
        th = legal(g, t, B, A);
      if (me.w.length) why.push('우리 팀: ' + me.w.join(', ') + '.');
      if (th.w.length) why.push('상대 팀: ' + th.w.join(', ') + '.');
      if ((g.ph == 'season' && g.date > DEADLINE(g)) || g.ph == 'playoffs')
        why.push('트레이드 마감이 지났습니다.');
      const rb = rebuild(g, t),
        get = worth(g, A, PA, rb),
        giv = worth(g, B, PB, rb),
        star = Math.max(0, ...B.map((p) => p.o)),
        need = giv * (star >= 90 ? 1.16 : star >= 84 ? 1.08 : 1.03) * disc(g, gi) + 1,
        r = get - need;
      return { ok: !why.length && r >= 0, why, r, get, need, me, th, lg: !why.length };
    }
    function doTrade(g, t, ge, gi, gp, pi) {
      for (const i of ge) {
        const p = g.P[i];
        p.t = t;
        p.mo = 70;
        delete p.gl;
        delete p.td;
        delete g.tr.ind[i];
      }
      for (const i of gi) {
        const p = g.P[i];
        p.t = g.me;
        p.mo = 74;
        delete p.td;
        p.ym = 0;
      }
      const mv = (a, b, K) => {
        const q = g.T[a].pk.filter((x) => K.includes(pkId(x)));
        g.T[a].pk = g.T[a].pk.filter((x) => !K.includes(pkId(x)));
        g.T[b].pk.push(...q);
      };
      mv(g.me, t, gp);
      mv(t, g.me, pi);
      const nm = (a) => a.map((i) => g.P[i].n).join(', ');
      mail(
        g,
        'deal',
        '트레이드 성사',
        `${nm(ge) || '지명권'}${gp.length && ge.length ? ` 외 지명권 ${gp.length}장` : ''}을 보내고 ${nm(gi) || '지명권'}${pi.length && gi.length ? ` 외 지명권 ${pi.length}장` : ''}을 받았습니다.`,
      );
      trimAI(g, t);
      if (!g.P[g.tac.star] || g.P[g.tac.star].t != g.me) g.tac.star = '';
      autoLine(g);
    }
    const trimAI = (g, t) => {
      while (std(g, t) > RMAX) {
        const c = roster(g, t)
          .filter((p) => !nc(p))
          .sort((a, b) => val(g, a) - val(g, b) || a.o - b.o)[0];
        drop(g, c);
      }
      while (!KBL && roster(g, t).length > 19) {
        const c = roster(g, t)
          .filter((p) => p.tw)
          .pop();
        if (!c) break;
        drop(g, c);
      }
    };
    // 상대가 원하는 만큼 내 자원을 하나 더 골라 준다
    function balance(g, t, ge, gi, gp, pi) {
      const J = judge(g, t, ge, gi, gp, pi);
      if (J.ok) return null;
      let best = null;
      const tr = (a, b) => {
        const q = judge(g, t, a, gi, b, pi);
        if (q.ok && (!best || q.r < best.r)) best = { r: q.r, ge: a, gp: b };
      };
      const M = roster(g, g.me).filter((p) => !ge.includes(p.i) && !p.fx && !p.aq),
        K = g.T[g.me].pk.map(pkId).filter((k) => !gp.includes(k));
      for (const k of K) tr(ge, [...gp, k]);
      for (const p of M) tr([...ge, p.i], gp);
      if (!best)
        for (const p of M) for (const k of K.filter((x) => x.includes('-1-'))) tr([...ge, p.i], [...gp, k]);
      if (!best) for (const p of M) for (const q of M) if (p.i < q.i) tr([...ge, p.i, q.i], gp);
      if (!best) {
        const F = K.filter((x) => x.includes('-1-'));
        for (let i = 0; i < F.length; i++)
          for (let j = i + 1; j < F.length; j++) {
            tr(ge, [...gp, F[i], F[j]]);
            for (let k = j + 1; k < F.length; k++) tr(ge, [...gp, F[i], F[j], F[k]]);
          }
      }
      return best;
    }
    function aiOffer(g) {
      const M = roster(g, g.me).filter((p) => !nc(p)),
        c = pickOf(M.slice(1, 11));
      if (!c) return;
      const t = pickOf(TEAMS.filter((x) => x != g.me)),
        rb = rebuild(g, t),
        V = val(g, c, rb);
      if (V < 4) return;
      let b = null;
      const L = roster(g, t).filter((p) => !nc(p)),
        K = g.T[t].pk.map(pkId);
      const tr = (gi, pi) => {
        const J = judge(g, t, [c.i], gi, [], pi);
        if (!J.lg || J.r < -V * 0.06) return;
        const mine = worth(
          g,
          gi.map((i) => g.P[i]),
          g.T[t].pk.filter((q) => pi.includes(pkId(q))),
          false,
        );
        if (!b || mine > b.v) b = { v: mine, gi, pi };
      };
      for (const p of L) {
        tr([p.i], []);
        for (const k of K) tr([p.i], [k]);
      }
      for (let i = 0; i < 50; i++) {
        const a = pickOf(L),
          d = pickOf(L);
        if (a != d) tr([a.i, d.i], R() < 0.4 ? [pickOf(K)] : []);
      }
      if (!b || b.v < val(g, c) * 0.72) return;
      const o = { i: g.seq++, t, ge: [c.i], gi: b.gi, pk: b.pi, u: addDay(g.date, 7) };
      g.offers.push(o);
      mail(
        g,
        'deal',
        '트레이드 제안 도착',
        `${t}이(가) ${c.n} 선수를 원합니다. 이적 화면에서 제안을 확인하세요.`,
        { t: 'offer', o: o.i },
      );
    }
    function aiTrade(g) {
      for (let n = 0; n < 14; n++) {
        const [a, b] = [pickOf(TEAMS), pickOf(TEAMS)];
        if (a == b || a == g.me || b == g.me) continue;
        const x = pickOf(roster(g, a).slice(1, 10)),
          y = pickOf(roster(g, b).slice(1, 10));
        if (!x || !y || nc(x) || nc(y) || Math.max(x.o, y.o) > 87) continue;
        if (legal(g, a, [x], [y]).w.length || legal(g, b, [y], [x]).w.length) continue;
        const va = val(g, x, rebuild(g, a)),
          vb = val(g, y, rebuild(g, b));
        if (Math.abs(va - vb) > Math.max(3, Math.abs(va) * 0.16)) continue;
        x.t = b;
        y.t = a;
        mail(g, 'news', '리그 트레이드', `${a}의 ${x.n} 선수와 ${b}의 ${y.n} 선수가 팀을 맞바꿨습니다.`);
        return;
      }
    }

    // ---------- 자유계약 ----------
    const ask = (g, p) => {
      const C = capFor(g.ph == 'off' ? g.yr + 1 : g.yr),
        a = ageOn(p, g.date);
      let v = Math.min(
        C.cap * 0.35,
        ((lerp(MS, p.o + (a <= 24 ? Math.min(4, (p.pt - p.o) * 0.4) : 0)) * C.cap) / CAP0.cap) * ageF(p, a),
      );
      if (g.ph != 'off') v *= p.o >= 76 ? 0.55 : 0.45;
      return Math.max(C.min, +v.toFixed(2));
    };
    // 외국인 두 명의 보수 합계 한도(캡 대비). 100만 달러를 원화로 바꾼 값이고 한 명은 그 70%까지
    const FXM = 0.48;
    // 지금 제안할 수 있는 최대 연봉
    function room(g, t, own, p) {
      if (KBL) {
        const C = capFor(g.ph == 'off' ? g.yr + 1 : g.yr);
        if (p && p.fx)
          return quota(g, t, p)
            ? Math.max(C.min, Math.min(C.cap * FXM * 0.7, C.cap * FXM - fxPay(g, t, p)))
            : 0;
        if (p && p.aq) return quota(g, t, p) ? C.cap / 6 : 0;
        const b = g.ph == 'off' ? payN(g, t) : pay(g, t);
        return Math.min(C.cap * 0.3, Math.max(C.min, (own ? C.a2 : C.a1) - b));
      }
      const C = capFor(g.ph == 'off' ? g.yr + 1 : g.yr),
        b = g.ph == 'off' ? payN(g, t) : pay(g, t);
      if (own) return C.cap * 0.35;
      const sp = C.cap - b;
      if (sp > C.mle) return sp;
      if (b > C.a2) return C.min;
      const u = g.T[t].mle,
        m = Math.max(Math.min(C.mle - u, C.a1 - b), Math.min(C.tmle - u, C.a2 - b));
      return Math.max(C.min, sp, m);
    }
    const payN = (g, t) =>
      roster(g, t).reduce((s, p) => s + (nc(p) ? 0 : p.sal[1] || 0), 0) +
      g.T[t].dead.reduce((s, d) => s + (d.y[1] || 0), 0);
    function sign(g, p, t, v, y) {
      const C = capFor(g.ph == 'off' ? g.yr + 1 : g.yr),
        b = g.ph == 'off' ? payN(g, t) : pay(g, t);
      if (!KBL && v > C.min * 1.01 && b + v > C.cap && p.ex != t) g.T[t].mle += v;
      const S = Array.from({ length: y }, (_, i) => +(v * (1 + 0.05 * i)).toFixed(3));
      p.t = t;
      p.tw = false;
      p.sal = g.ph == 'off' ? [0, ...S] : S;
      p.opt = p.sal.map(() => '');
      p.mo = 76;
      delete p.ex;
    }
    // ---------- 연봉 협상 ----------
    // kind: fa 시즌 중 자유계약, off 여름 자유계약, re 재계약, ext 시즌 중 연장
    const PRI = {
        money: ['돈', '연봉을 가장 중요하게 봅니다.'],
        win: ['우승', '이길 수 있는 팀인지를 먼저 봅니다.'],
        role: ['출전 시간', '맡게 될 역할을 가장 중요하게 봅니다.'],
        sec: ['안정', '긴 기간을 보장받고 싶어 합니다.'],
      },
      RO = ['벤치 자원', '로테이션', '주전'];
    const fairV = (g, p, k, nx = 1) => {
      if (k != 'ext') return ask(g, p);
      const c = capFor(g.yr + nx),
        a = ageOn(p, g.date);
      return Math.max(
        c.min,
        +Math.min(
          c.cap * 0.35,
          ((lerp(MS, p.o + (a <= 24 ? Math.min(4, (p.pt - p.o) * 0.4) : 0)) * c.cap) / CAP0.cap) * ageF(p, a),
        ).toFixed(2),
      );
    };
    // 연장 계약: 이번 시즌 뒤로 몇 년 남았는지, 지금 협상할 수 있는지
    const leftY = (g, p) => p.sal.length - (g.ph == 'off' ? 1 : 0);
    function extWhy(g, p) {
      if (p.t != g.me || p.tw) return '투웨이 계약은 연장할 수 없습니다';
      if (p.fx) return '외국인 선수는 시즌이 끝난 뒤 재계약합니다';
      if (p.mil) return '군 복무 중입니다';
      const l = leftY(g, p);
      if (l < 1) return '계약이 끝나 재계약 대상입니다';
      if (l > 2) return `계약이 ${l}년 남았습니다`;
      if (p.np && p.np.s == g.sy + g.ph && p.np.v <= 0)
        return '협상이 결렬됐습니다. 시기가 바뀌면 다시 할 수 있습니다';
      return '';
    }
    // 예상 시장가치: 계약이 시작될 해부터 5년, 나이에 따른 성장과 노쇠를 반영한다. 비슷한 선수의 계약도 함께 찾는다
    function market(g, p) {
      const a = ageOn(p, g.date),
        n = Math.max(1, p.sal.length),
        off = g.ph == 'off' ? 1 : 0,
        V = (o, y, ag) => {
          const c = capFor(g.yr + y);
          return Math.max(c.min, Math.min(c.cap * 0.35, ((lerp(MS, o) * c.cap) / CAP0.cap) * ageF(p, ag)));
        },
        at = (y) => {
          const d = Math.max(0, y - off * 0.5),
            up = Math.max(0, Math.min(d, 27 - a)),
            dn = Math.max(0, a + d - Math.max(31, a));
          return p.o + (p.pt - p.o) * (1 - 0.68 ** up) - dn * 1.3 * (1 - 0.5 * fame(p));
        };
      const ys = Array.from({ length: 5 }, (_, i) => {
          const y = n + i,
            o = at(y);
          return { y: g.sy + y, o: Math.round(o), v: +V(o, y, a + y).toFixed(1) };
        }),
        base = fairV(g, p, 'ext', n),
        cmp = PL(g)
          .filter(
            (q) =>
              q != p &&
              q.t &&
              !q.tw &&
              !q.rk &&
              !!q.fx == !!p.fx &&
              !!q.aq == !!p.aq &&
              q.sal[off] > 0 &&
              Math.abs(q.o - p.o) <= 3 &&
              q.y >= 4,
          )
          .sort(
            (x, y) =>
              Math.abs(x.o - p.o) * 2 +
              Math.abs(ageOn(x, g.date) - a) * 0.5 -
              Math.abs(y.o - p.o) * 2 -
              Math.abs(ageOn(y, g.date) - a) * 0.5,
          )
          .slice(0, 4)
          .map((q) => ({ i: q.i, v: q.sal[off], l: q.sal.length - off }));
      const rt = base / ys[0].v;
      for (const q of ys) {
        q.v = +Math.max(
          capFor(q.y - g.sy + g.yr).min,
          Math.min(capFor(q.y - g.sy + g.yr).cap * 0.35, q.v * rt),
        ).toFixed(1);
      }
      return {
        v: base,
        lo: Math.max(capFor(g.yr + n).min, base * 0.92),
        hi: Math.min(capFor(g.yr + n).cap * 0.35, base * 1.1),
        now: +V(p.o, off, a).toFixed(1),
        ys,
        cmp,
      };
    }
    // 대리인이 먼저 연장 계약을 제안한다
    function extAsk(g) {
      const L = roster(g, g.me).filter(
        (p) =>
          !extWhy(g, p) &&
          leftY(g, p) == 1 &&
          p.o >= 68 &&
          p.mo >= 48 &&
          !(p.xa && dayDiff(p.xa, g.date) < 45),
      );
      if (!L.length) return;
      const p = pickOf(L),
        N = negStart(g, p.i, 'ext');
      p.xa = g.date;
      mail(
        g,
        'deal',
        `${last(p)} 측의 연장 계약 제안`,
        `${p.n} 선수의 대리인이 ${N.y0}년, 연 ${W1(N.ak, p)}, ${RO[N.r0]} 역할로 계약을 연장하자고 제안했습니다. 예상 시장가치는 연 ${W1(market(g, p).v, p)}입니다.`,
        { t: 'ext', p: p.i },
      );
    }
    const roleOf = (g, p) => {
      const n = roster(g, g.me).filter((q) => q != p && q.o > p.o).length;
      return n < 5 ? 2 : n < 9 ? 1 : 0;
    };
    function terms(g, N, o) {
      const p = g.P[N.i],
        rc = g.g82 && g.ph == 'off' ? g.g82[g.me] : g.rec[g.me],
        w = (rc.w + rc.l >= 10 ? pctOf(rc) : 0.5) - 0.5,
        d = o.y - N.y0,
        x = {};
      x.role = (o.r - N.r0) * 0.055 * (N.pri == 'role' ? 2 : 1);
      x.year = N.pri == 'sec' ? (d >= 0 ? 0.025 * d : 0.06 * d) : -0.02 * Math.abs(d);
      x.op = o.y > 1 ? (o.op == 'P' ? 0.035 : o.op == 'T' ? -0.05 : 0) : 0;
      x.win = w * 0.16 * (N.pri == 'win' ? 2.4 : 1);
      x.bon = Math.min(0.16, ((o.b || 0) / Math.max(1, o.v * o.y)) * (N.pri == 'money' ? 1.5 : 1));
      x.own = N.k == 're' || N.k == 'ext' ? 0.02 + (p.mo - 65) * 0.0025 : 0;
      return x;
    }
    const sumT = (x) => Object.values(x).reduce((a, b) => a + b, 0);
    const maxV = (g, k, p) => room(g, g.me, k == 're' || k == 'ext', p);
    function negStart(g, i, k) {
      const p = g.P[i],
        a = ageOn(p, g.date),
        h = hash(p.n + 'pri'),
        N = { i, k, nx: k == 'ext' ? p.sal.length : k == 'fa' ? 0 : 1, r0: roleOf(g, p), rd: 0, log: [] };
      N.pri = a >= 32 && h < 0.5 ? 'win' : h < 0.36 ? 'money' : h < 0.56 ? 'win' : h < 0.8 ? 'role' : 'sec';
      N.base = fairV(g, p, k, N.nx);
      N.y0 = k == 'fa' || p.fx ? 1 : a >= 35 ? 1 : a >= 32 ? 2 : a <= 24 ? 4 : 3;
      if (k == 'off' && g.fo.rd >= 3)
        N.base = Math.max(capFor(g.yr + 1).min, +(N.base * (g.fo.rd >= 4 ? 0.84 : 0.92)).toFixed(2));
      N.rv =
        k == 're' || k == 'ext'
          ? 0
          : TEAMS.filter(
              (t) =>
                t != g.me &&
                room(g, t, 0, p) >= N.base * 0.92 &&
                p.o >= 68 &&
                (nc(p) || std(g, t) < (k == 'off' ? 99 : RMAX)),
            ).length;
      N.th =
        1 +
        (hash(p.n + 'th') - 0.5) * 0.05 +
        Math.min(0.04, N.rv * 0.004) +
        (k == 'ext' && leftY(g, p) > 1 ? 0.03 : 0);
      N.pat = p.np && p.np.s == g.sy + g.ph ? p.np.v : 100;
      const df = { v: N.base, y: N.y0, r: N.r0, op: '', b: 0 };
      N.ak = +Math.max(
        capFor(0).min,
        (N.th - sumT(terms(g, N, df))) * N.base * (1.07 + hash(p.n + 'hi') * 0.09),
      ).toFixed(1);
      const mx = maxV(g, k, p);
      N.f = { v: +Math.min(mx, N.base).toFixed(1), y: N.y0, r: N.r0, op: '', b: 0 };
      N.log.push([
        'a',
        `${last(p)} 선수는 ${RO[N.r0]} 역할로 ${N.y0}년, 연 ${W1(N.ak, p)}을 원합니다. ${{ money: '조건만 맞으면 오래 끌 생각은 없습니다.', win: '이길 수 있는 팀인지도 중요하게 보고 있습니다.', role: '코트에서 뛸 시간이 보장돼야 합니다.', sec: '가능하면 긴 계약을 바랍니다.' }[N.pri]}`,
      ]);
      return N;
    }
    function negOffer(g, N, o) {
      const p = g.P[N.i],
        C = capFor(g.yr + N.nx),
        er = (t) => ({ st: 'err', t });
      if (!p) return er('협상할 수 없는 선수입니다.');
      if (
        (N.k == 'fa' && (p.t || g.ph == 'off')) ||
        (N.k == 'off' && p.t) ||
        ((N.k == 're' || N.k == 'ext') && p.t != g.me)
      )
        return er('협상할 수 없는 상태입니다.');
      if (N.k == 'ext' && extWhy(g, p)) return er(extWhy(g, p) + '.');
      if (KBL && (p.fx || p.aq)) {
        if (N.k != 'ext' && !quota(g, g.me, p))
          return er(
            p.fx
              ? '외국인 선수는 2명까지 보유할 수 있습니다. 먼저 한 명을 내보내세요.'
              : '아시아쿼터 선수는 1명만 보유할 수 있습니다. 먼저 지금 선수를 내보내세요.',
          );
        if (p.fx && o.y > 1) return er('외국인 선수와는 1년 계약만 할 수 있습니다.');
      } else {
        if (N.k == 'fa' && std(g, g.me) >= RMAX)
          return er(
            `${KBL ? '국내 선수' : '정식 계약 선수'}가 이미 ${RMAX}명입니다. 먼저 한 명을 내보내세요.`,
          );
        if ((N.k == 'off' || N.k == 're') && nextN(g) >= SMAX)
          return er(`여름에는 ${SMAX}명까지만 계약할 수 있습니다.`);
      }
      if (!(o.v >= C.min - 0.06)) return er(`최저 연봉은 ${W1(C.min)}입니다.`);
      o.v = Math.max(o.v, C.min);
      if (o.v > maxV(g, N.k, p) + 0.06)
        return er(`지금 줄 수 있는 최대 연봉은 ${W1(maxV(g, N.k, p), p)}입니다.`);
      o = { ...o, b: 0 };
      N.rd++;
      const T = terms(g, N, o),
        s = o.v / N.base + sumT(T),
        gap = N.th - s;
      N.log.push([
        'm',
        `${o.y}년, 연 ${W1(o.v, p)}, ${RO[o.r]}${o.op && o.y > 1 ? (o.op == 'P' ? ', 선수 옵션' : ', 팀 옵션') : ''}을 제안합니다.`,
      ]);
      if (gap <= 0) {
        if (N.k == 'off' && p.o >= 77 && g.fo.rd <= 2 && s < N.th + 0.05 && N.rv > 0) {
          g.fo.of[p.i] = { ...o, s: s / N.th, k: 'off' };
          N.log.push(['a', '좋은 조건입니다. 다만 다른 구단의 이야기도 듣고 내일 답을 드리겠습니다.']);
          return { st: 'wait', t: '긍정적으로 검토하기로 했습니다. 하루를 진행하면 결과가 나옵니다.' };
        }
        close_(g, p, N.k, o);
        N.log.push(['a', '좋습니다. 그 조건으로 계약하겠습니다.']);
        return { st: 'deal', t: `${p.n} 선수와 계약했습니다.` };
      }
      N.pat -= gap > 0.25 ? 45 : gap > 0.12 ? 26 : 13;
      p.np = { s: g.sy + g.ph, v: N.pat };
      const nv = o.v + gap * N.base;
      if (N.pat <= 0) {
        if (N.k == 're') {
          release(p);
          g.fo.exp = g.fo.exp.filter((x) => x.i != p.i);
        }
        if (N.k == 'off') g.fo.of[p.i] = { no: '협상을 중단했습니다' };
        N.log.push(['a', '더 이야기할 것이 없습니다. 협상은 여기까지 하겠습니다.']);
        return {
          st: 'walk',
          t: `${last(p)} 쪽이 협상을 끝냈습니다.${N.k == 're' ? ' 자유계약 시장으로 나갑니다.' : ''}`,
        };
      }
      N.ak = +Math.min(N.ak, Math.max(nv * 1.005, (N.ak + nv) / 2)).toFixed(1);
      const bad = Object.entries(T)
          .filter(([k]) => k != 'own' && k != 'bon')
          .sort((a, b) => a[1] - b[1])[0],
        h =
          bad[1] < -0.03
            ? {
                role: `${RO[N.r0]} 자리를 약속해 주시면 금액은 조정할 수 있습니다.`,
                year: `기간은 ${N.y0}년이 좋겠습니다.`,
                op: '구단만 고를 수 있는 옵션은 부담스럽습니다.',
                win: '지금 팀 성적을 생각하면 그만한 보상이 필요합니다.',
              }[bad[0]]
            : {
                money: '연봉을 조금 더 올려 주시는 것도 방법입니다.',
                win: '조금만 더 성의를 보여 주세요.',
                role: '역할을 더 크게 약속해 주셔도 좋습니다.',
                sec: '기간을 늘려 주시면 연봉은 양보할 수 있습니다.',
              }[N.pri];
      N.log.push([
        'a',
        `${gap > 0.25 ? '그 조건이면 대화하기 어렵습니다.' : gap > 0.12 ? '기대한 조건과 차이가 있습니다.' : '거의 다 왔습니다.'} 지금 조건이라면 연 ${W1(Math.max(N.ak, +nv.toFixed(1)), p)}은 돼야 합니다. ${h}`,
      ]);
      return { st: 'counter', t: '' };
    }
    // 합의한 조건으로 계약서를 쓴다
    function close_(g, p, k, o) {
      if (k == 'ext') {
        p.sal = [...p.sal, ...Array.from({ length: o.y }, (_, i) => +(o.v * (1 + 0.05 * i)).toFixed(3))];
        p.mo = clamp(p.mo + 10, 5, 99);
      } else sign(g, p, g.me, o.v, o.y);
      p.opt = p.sal.map(() => '');
      if (o.y > 1 && o.op) p.opt[p.sal.length - 1] = o.op;
      if (o.b > 0) {
        g.club.cash -= o.b;
        g.club.exp += o.b;
      }
      p.pr = { r: o.r, n: 0, m: 0 };
      delete p.np;
      if (g.fo) {
        g.fo.exp = (g.fo.exp || []).filter((x) => x.i != p.i);
        if (g.fo.of) delete g.fo.of[p.i];
      }
      mail(
        g,
        'deal',
        { fa: '자유계약 영입', off: '자유계약 영입', re: '재계약', ext: '연장 계약' }[k],
        `${p.n} 선수와 ${o.y}년, 연 ${W1(o.v, p)}에 계약했습니다. 약속한 역할은 ${RO[o.r]}입니다.`,
      );
      if (g.ln.auto && k == 'fa') autoLine(g);
    }
    // 약속한 역할을 15경기 동안 지켰는지 본다
    function promise(g, M, i) {
      for (const p of roster(g, g.me)) {
        if (!p.pr || !healthy(g, p)) continue;
        const z = M.side[i].L.find((x) => x.i == p.i);
        p.pr.n++;
        p.pr.m += z ? z.m : 0;
        if (p.pr.n >= 15) {
          const a = p.pr.m / p.pr.n,
            nd = [0, 13, 24][p.pr.r];
          if (a < nd) {
            p.mo = clamp(p.mo - 24, 5, 99);
            mail(
              g,
              'talk',
              `${last(p)}에게 한 약속`,
              `${p.n} 선수는 계약할 때 ${RO[p.pr.r]} 역할을 약속받았지만 15경기 평균 ${a.toFixed(0)}분만 뛰었습니다. 크게 실망했습니다.`,
              { t: 'talk', p: p.i },
            );
          } else p.mo = clamp(p.mo + 5, 5, 99);
          delete p.pr;
        }
      }
    }

    // ---------- 플레이오프 ----------
    const RN = KBL
      ? ['', '6강 플레이오프', '4강 플레이오프', '', '챔피언결정전']
      : ['플레이인', '1라운드', '컨퍼런스 준결승', '컨퍼런스 결승', '파이널'];
    function startPO(g) {
      g.ph = 'playoffs';
      const mk = (c) => {
          const s = table(g, c);
          return s;
        },
        E = mk('E'),
        W = mk('W');
      g.po = { r: KBL ? 1 : 0, seed: { E, W }, s: [], done: [] };
      const PX = KBL ? 5 : 9;
      for (const p of PL(g)) p.q = newS();
      for (const p of roster(g, g.me)) delete p.gl;
      g.prs = { d: g.date, q: 'po', p: '' };
      if (E.indexOf(g.me) > PX || W.indexOf(g.me) > PX) g.prs = null;
      if (KBL) {
        g.po.b = { E: E.slice(0, 6), W: [] };
        g.po.s.push(
          { c: 'E', r: 1, k: '0', h: E[3], a: E[4], w: [0, 0], n: 5 },
          { c: 'E', r: 1, k: '1', h: E[2], a: E[5], w: [0, 0], n: 5 },
        );
      } else
        for (const c of ['E', 'W']) {
          const s = g.po.seed[c];
          g.po.s.push(
            { c, r: 0, k: 'A', h: s[6], a: s[7], w: [0, 0], n: 1 },
            { c, r: 0, k: 'B', h: s[8], a: s[9], w: [0, 0], n: 1 },
          );
        }
      const my = g.po.seed[conf(g.me)].indexOf(g.me) + 1;
      mail(
        g,
        'boss',
        '정규시즌 종료',
        `${g.rec[g.me].w}승 ${g.rec[g.me].l}패, ${KBL ? '' : '컨퍼런스 '}${my}위로 정규시즌을 마쳤습니다. ${KBL ? (my <= 2 ? '4강 플레이오프에 직행했습니다.' : my <= 6 ? '6강 플레이오프에 나갑니다.' : '이번 시즌은 여기까지입니다.') : my <= 6 ? '플레이오프에 직행했습니다.' : my <= 10 ? '플레이인 토너먼트를 치릅니다.' : '이번 시즌은 여기까지입니다.'}`,
      );
      g.g82 = Object.fromEntries(TEAMS.map((t) => [t, { ...g.rec[t] }]));
      g.date = addDay(g.date, 2);
      awards(g);
      poSched(g);
    }
    const HP = [0, 0, 1, 1, 0, 1, 0],
      need = (n) => (n == 1 ? 1 : n == 5 ? 3 : 4);
    function poSched(g) {
      for (const s of g.po.s) {
        if (s.x || Math.max(...s.w) >= need(s.n)) continue;
        const n = s.w[0] + s.w[1],
          fl = s.n > 1 && HP[n],
          d = g.date;
        if (g.S.some((x) => x.po && !x.f && (x.h == s.h || x.a == s.h))) continue;
        const last = g.S.filter((x) => x.po && x.f && [x.h, x.a].includes(s.h)).pop(),
          dd = last && dayDiff(last.d, d) < 2 ? addDay(last.d, 2) : d;
        g.S.push({
          d: dd,
          h: fl ? s.a : s.h,
          a: fl ? s.h : s.a,
          hs: 0,
          as: 0,
          f: 0,
          po: `${RN[s.r]}${s.n > 1 ? ` ${n + 1}차전` : ''}`,
          sk: s.c + s.r + s.k,
        });
      }
    }
    function poNext(g) {
      const P = g.po;
      for (const x of g.S)
        if (x.po && x.f && !x.cn) {
          x.cn = 1;
          const s = P.s.find((q) => q.c + q.r + q.k == x.sk);
          if (!s) continue;
          const wt = x.hs > x.as ? x.h : x.a;
          s.w[wt == s.h ? 0 : 1]++;
          if (Math.max(...s.w) >= need(s.n)) s.win = s.w[0] > s.w[1] ? s.h : s.a;
        }
      const cur = P.s.filter((s) => s.r == P.r);
      if (KBL) {
        if (cur.length && cur.every((s) => s.win)) {
          const B = P.b.E,
            rk = (t) => B.indexOf(t);
          if (P.r == 1) {
            const a = cur.find((s) => s.k == '0').win,
              b = cur.find((s) => s.k == '1').win;
            P.s.push(
              { c: 'E', r: 2, k: '0', h: B[0], a, w: [0, 0], n: 5 },
              { c: 'E', r: 2, k: '1', h: B[1], a: b, w: [0, 0], n: 5 },
            );
            P.r = 2;
          } else if (P.r == 2) {
            let [a, b] = cur.map((s) => s.win);
            if (rk(a) > rk(b)) [a, b] = [b, a];
            P.s.push({ c: 'F', r: 4, k: '0', h: a, a: b, w: [0, 0], n: 7 });
            P.r = 4;
          } else {
            P.champ = cur[0].win;
            finish(g);
            return;
          }
        }
      } else if (P.r == 0) {
        for (const c of ['E', 'W']) {
          const A = cur.find((s) => s.c == c && s.k == 'A'),
            B = cur.find((s) => s.c == c && s.k == 'B');
          if (A.win && B.win && !cur.some((s) => s.c == c && s.k == 'C'))
            P.s.push({ c, r: 0, k: 'C', h: A.win == A.h ? A.a : A.h, a: B.win, w: [0, 0], n: 1 });
        }
        const C = P.s.filter((s) => s.r == 0 && s.k == 'C');
        if (C.length == 2 && C.every((s) => s.win)) {
          P.r = 1;
          for (const c of ['E', 'W']) {
            const s = P.seed[c],
              s7 = cur.find((x) => x.c == c && x.k == 'A').win,
              s8 = C.find((x) => x.c == c).win;
            P.b ??= {};
            P.b[c] = [...s.slice(0, 6), s7, s8];
            [
              [0, 7],
              [3, 4],
              [2, 5],
              [1, 6],
            ].forEach(([a, b], i) =>
              P.s.push({ c, r: 1, k: String(i), h: P.b[c][a], a: P.b[c][b], w: [0, 0], n: 7 }),
            );
          }
        }
      } else if (cur.length && cur.every((s) => s.win)) {
        const rk = (t) => P.b[conf(t)].indexOf(t);
        if (P.r < 3) {
          for (const c of ['E', 'W']) {
            const L = cur.filter((s) => s.c == c).sort((a, b) => a.k - b.k);
            for (let i = 0; i < L.length; i += 2) {
              let [a, b] = [L[i].win, L[i + 1].win];
              if (rk(a) > rk(b)) [a, b] = [b, a];
              P.s.push({ c, r: P.r + 1, k: String(i / 2), h: a, a: b, w: [0, 0], n: 7 });
            }
          }
          P.r++;
        } else if (P.r == 3) {
          let [a, b] = cur.map((s) => s.win);
          if (pctOf(g.g82[a]) < pctOf(g.g82[b])) [a, b] = [b, a];
          P.s.push({ c: 'F', r: 4, k: '0', h: a, a: b, w: [0, 0], n: 7 });
          P.r = 4;
        } else {
          P.champ = cur[0].win;
          finish(g);
          return;
        }
      }
      const nd = g.date;
      g.date = addDay(nd, 1);
      poSched(g);
      g.date = nd;
    }
    const gsc = (s) =>
      s[0]
        ? (s[3] +
            0.4 * s[4] -
            0.7 * s[5] -
            0.4 * (s[9] - s[8]) +
            0.5 * s[11] +
            0.7 * s[12] +
            s[13] +
            0.7 * s[14] -
            0.4 * s[16] -
            s[15]) /
          s[0]
        : 0;
    function awards(g) {
      const A = PL(g).filter((p) => p.t && p.s[0] >= (KBL ? 32 : 50)),
        top = (f, c = () => 1) => A.filter(c).sort((a, b) => f(b) - f(a))[0],
        W = (p) => pctOf(g.rec[p.t]);
      const sm = (p) => ({
        i: p.i,
        n: p.n,
        t: p.t,
        x: `${(p.s[3] / p.s[0]).toFixed(1)}점 ${(p.s[11] / p.s[0]).toFixed(1)}리바운드 ${(p.s[12] / p.s[0]).toFixed(1)}어시스트`,
      });
      const dv = (p) => p.a.def * 0.5 + (p.s[13] / p.s[0]) * 9 + (p.s[14] / p.s[0]) * 8 + W(p) * 14,
        mv = (p) => gsc(p.s) + W(p) * 16,
        L = [];
      const ad = (k, p) => p && L.push({ k, ...sm(p) });
      if (KBL) {
        ad(
          '국내 선수 MVP',
          top(mv, (p) => !p.fx),
        );
        ad(
          '외국 선수 MVP',
          top(mv, (p) => p.fx),
        );
        ad(
          '최우수 수비상',
          top(dv, (p) => !p.fx),
        );
        ad(
          '신인상',
          top(
            (p) => gsc(p.s),
            (p) => p.rk,
          ) ||
            PL(g)
              .filter((p) => p.t && p.rk && p.s[0] >= 15)
              .sort((a, b) => gsc(b.s) - gsc(a.s))[0],
        );
        ad(
          '식스맨상',
          top(
            (p) => gsc(p.s),
            (p) => !p.fx && p.s[1] < p.s[0] * 0.4,
          ),
        );
      } else {
        ad('정규시즌 MVP', top(mv));
        ad('올해의 수비수', top(dv));
        ad(
          '신인왕',
          top(
            (p) => gsc(p.s),
            (p) => p.rk,
          ),
        );
        ad(
          '올해의 식스맨',
          top(
            (p) => gsc(p.s),
            (p) => p.s[1] < p.s[0] * 0.4,
          ),
        );
      }
      const KX = {
        '정규시즌 MVP': 'MVP',
        '올해의 수비수': 'DPOY',
        신인왕: 'ROY',
        '올해의 식스맨': 'SMOY',
        '국내 선수 MVP': 'MVP',
        '외국 선수 MVP': 'NBA2',
        '최우수 수비상': 'DPOY',
        신인상: 'ROY',
        식스맨상: 'SMOY',
      };
      for (const x of L) honor(g, g.P[x.i], KX[x.k]);
      const B = [...A].sort((a, b) => mv(b) - mv(a)),
        Df = [...A].sort((a, b) => dv(b) - dv(a)).slice(0, 5),
        Rk = PL(g)
          .filter((p) => p.t && p.rk && p.s[0] >= (KBL ? 15 : 35))
          .sort((a, b) => gsc(b.s) - gsc(a.s))
          .slice(0, 5),
        n = (KBL ? [0] : [0, 5, 10]).map((k, i) =>
          B.slice(k, k + 5).map((p) => {
            honor(g, p, 'NBA' + (i + 1));
            return sm(p);
          }),
        );
      for (const p of Df) honor(g, p, 'DEF1');
      for (const p of Rk) honor(g, p, 'AR');
      const pr = [...TEAMS].sort((a, b) => power(g, b, 1) - power(g, a, 1)),
        co = [...TEAMS].sort(
          (a, b) => pctOf(g.rec[b]) * 60 + pr.indexOf(b) - (pctOf(g.rec[a]) * 60 + pr.indexOf(a)),
        )[0];
      if (co == g.me) {
        g.tru = clamp(g.tru + 6, 0, 100);
        g.coy = (g.coy || 0) + 1;
      }
      g.aw = { y: g.sy, l: L, n1: n[0], n2: n[1] || [], n3: n[2] || [], d1: Df.map(sm), rk: Rk.map(sm), co };
    }
    function reach(g, t) {
      const P = g.po;
      if (!P) return 0;
      if (P.champ == t) return 6;
      let m = 0;
      const s = P.seed[conf(t)].indexOf(t);
      if (s < 10 && !KBL) m = 1;
      for (const x of P.s) if (x.r >= 1 && (x.h == t || x.a == t)) m = Math.max(m, x.r + 1);
      return m;
    }
    const RL = KBL
      ? ['플레이오프 탈락', '', '6강 탈락', '4강 탈락', '', '준우승', '우승']
      : [
          '플레이오프 탈락',
          '플레이인 탈락',
          '1라운드 탈락',
          '2라운드 탈락',
          '컨퍼런스 결승 탈락',
          '준우승',
          '우승',
        ];
    function finish(g) {
      g.ph = 'off';
      const P = g.po,
        ch = P.champ,
        f = PL(g)
          .filter((p) => p.t == ch && p.q[0])
          .sort((a, b) => gsc(b.q) * Math.sqrt(b.q[0]) - gsc(a.q) * Math.sqrt(a.q[0]))[0];
      g.aw.fm = f && { i: f.i, n: f.n, t: f.t };
      g.aw.ch = ch;
      const r = reach(g, g.me),
        q = g.g82[g.me];
      const ned = { 5: 4, 3: 3, 2: 2, 1: 1, 0: 0 }[g.goal.k],
        df = r - ned;
      g.tru = clamp(
        g.tru + (g.goal.k == 0 ? (q.w >= (KBL ? 20 : 28) ? 10 : 2) + r * 4 : df >= 0 ? 9 + df * 6 : df * 9),
        0,
        100,
      );
      if (r == 6) g.tru = 100;
      g.hist.push({
        y: g.sy,
        t: g.me,
        w: q.w,
        l: q.l,
        r,
        k: g.goal.k,
        c: [q.w - (g.w0?.t == g.me ? g.w0.w : 0), q.l - (g.w0?.t == g.me ? g.w0.l : 0)],
        goal: g.goal.l,
        ch,
        mvp: g.aw.l[0]?.n || '',
      });
      mail(
        g,
        'boss',
        '시즌 결산',
        `${q.w}승 ${q.l}패, ${RL[r]}. 목표는 "${g.goal.l}"이었습니다. ${ch == g.me ? '구단 역사에 남을 시즌입니다. 축하합니다!' : `우승은 ${ch}이(가) 차지했습니다.`}`,
      );
      if (f) honor(g, f, 'FMVP');
      for (const p of roster(g, ch)) if (p.q[0]) honor(g, p, 'CH');
      career(g);
      g.fo = { st: 'review' };
      if (g.tru <= 0) g.fired = 1;
    }

    // ---------- 오프시즌 ----------
    // 로터리: 허브의 지명 확률 화면과 같은 2027년 규칙(하위 3팀 2개, 4~10번째 3개, 플레이인 9·10위권 2개, 7·8위 대결 패자 1개)
    const PKN = KBL ? 20 : 60,
      PK1 = KBL ? 10 : 30;
    // KBL 추첨: 플레이오프에 못 간 팀 16%씩, 6강 12%, 4강 5%, 준우승 1.5%, 우승 0.5%. 2라운드는 1라운드의 역순
    function lotteryK(g) {
      const sd = [...TEAMS].sort((a, b) => pctOf(g.g82[a]) - pctOf(g.g82[b])),
        L = sd.map((t) => [t, [16, 0, 12, 5, 0, 1.5, 0.5][reach(g, t)]]),
        o = [],
        rest = [...L];
      while (rest.length) {
        const x = wpick(rest, (y) => y[1]);
        o.push(x[0]);
        rest.splice(rest.indexOf(x), 1);
      }
      lotEnd(g, L, o, o, [...o].reverse());
    }
    function lotEnd(g, L, o, r1, r2) {
      const ow = (t, r) => {
        for (const k of TEAMS) if (g.T[k].pk.some((q) => q.y == g.sy && q.r == r && q.o == t)) return k;
        return t;
      };
      g.fo.odds = L;
      g.fo.lot = o;
      g.fo.pk = [
        ...r1.map((t, i) => ({ n: i + 1, o: t, t: ow(t, 1) })),
        ...r2.map((t, i) => ({ n: PK1 + 1 + i, o: t, t: ow(t, 2) })),
      ];
      const need = PKN + 2;
      if (g.draft.length < need) {
        const e = genClass(g).slice(0, need - g.draft.length);
        e.forEach((d, i) => {
          d.r = g.draft.length + 1 + i;
        });
        g.draft.push(...e);
      }
      g.draft.forEach((d) => {
        hidden(d);
        d.sl = g.club.stf.sct.lv - 1;
      });
      g.fo.av = g.draft.map((_, i) => i);
      g.fo.log = [];
      g.fo.st = 'draft';
    }
    function lottery(g) {
      if (KBL) return lotteryK(g);
      const P = g.po,
        sd = [...TEAMS].sort((a, b) => pctOf(g.g82[a]) - pctOf(g.g82[b])),
        inP = new Set([...P.b.E, ...P.b.W]),
        out = sd.filter((t) => !inP.has(t)),
        play = ['E', 'W'].flatMap((c) => P.seed[c].slice(8, 10)).filter((t) => out.includes(t)),
        low = out.filter((t) => !play.includes(t)),
        L = [];
      low.forEach((t, i) => L.push([t, i < 3 ? 2 : 3]));
      play.forEach((t) => L.push([t, 2]));
      for (const c of ['E', 'W']) {
        const s = P.s.find((x) => x.c == c && x.r == 0 && x.k == 'A'),
          l = s.win == s.h ? s.a : s.h;
        if (!L.some((x) => x[0] == l)) L.push([l, 1]);
      }
      const o = [],
        rest = [...L];
      while (rest.length) {
        const x = wpick(rest, (y) => y[1]);
        o.push(x[0]);
        rest.splice(rest.indexOf(x), 1);
      }
      const post = sd.filter((t) => !o.includes(t)),
        r1 = [...o, ...post];
      lotEnd(g, L, o, r1, sd);
    }
    const scout = (d) => {
      hidden(d);
      const e = d.k ? 1 : (d.sl ? 6 - d.sl : 5) + Math.round(hash(d.n + 'z') * 2),
        c = d.pt + Math.round((hash(d.n + 'q') - 0.5) * e * 1.2);
      return {
        o: [d.o - (d.k ? 0 : 2), d.o + (d.k ? 0 : 2)],
        p: [clamp(Math.round(c - e), d.o, 98), clamp(Math.round(c + e), d.o + 1, 99)],
      };
    };
    function aiPick(g, t) {
      const L = roster(g, t),
        nd = { G: 0, F: 0, C: 0 };
      for (const p of L.slice(0, 9)) for (const k in nd) if (p.ps.includes(k)) nd[k]++;
      let b = -1,
        bs = -1e9;
      for (const i of g.fo.av.slice(0, 26)) {
        const d = g.draft[i],
          s =
            -d.r * 1 +
            (hash(d.n + 'm') - 0.5) * 3 +
            (d.pt - 88) * 0.25 +
            (nd[d.ps] <= 2 ? 2.4 : 0) +
            gauss() * 1.6;
        if (s > bs) {
          bs = s;
          b = i;
        }
      }
      return b;
    }
    function take(g, i) {
      const s = g.fo.pk[g.fo.log.length],
        d = g.draft[i],
        p = rookie(g, d, s.t, s.n);
      p.sal = [0, ...p.sal];
      p.opt = ['', ...p.opt];
      g.fo.log.push({ n: s.n, t: s.t, o: s.o, i: p.i, nm: d.n, ps: d.pos });
      g.fo.av = g.fo.av.filter((x) => x != i);
      if (g.fo.log.length >= PKN) endDraft(g);
      return p;
    }
    function runDraft(g, all) {
      const mine = [];
      while (g.fo.st == 'draft') {
        const s = g.fo.pk[g.fo.log.length];
        if (s.t == g.me && !all) break;
        take(g, aiPick(g, s.t));
      }
      return mine;
    }
    function endDraft(g) {
      for (const t of TEAMS) g.T[t].pk = g.T[t].pk.filter((q) => q.y > g.sy);
      for (const t of TEAMS) for (const r of [1, 2]) g.T[t].pk.push({ y: g.sy + 4, r, o: t });
      for (const i of g.fo.av.slice(0, 4)) {
        const p = rookie(g, g.draft[i], '', 60);
        if (KBL) p.ms = 0;
        p.sal = [0];
        p.opt = [''];
      }
      // 옵션: 선수는 시장 가치가 더 크면 나가고, 구단은 비싸면 포기한다
      g.fo.exp = [];
      for (const p of PL(g)) {
        if (!p.t) continue;
        if (p.sal.length > 1 && p.opt[1]) {
          const mk = (lerp(MS, p.o) * capFor(g.yr + 1).cap) / CAP0.cap;
          if (p.opt[1] == 'P' ? mk > p.sal[1] * 1.12 : p.t != g.me && mk < p.sal[1] * 0.8) {
            p.sal = [p.sal[0]];
            p.opt = [''];
          } else if (p.opt[1] == 'T' && p.t == g.me) {
            g.fo.topt ??= [];
            g.fo.topt.push(p.i);
          }
        }
        if (!(p.sal[1] > 0)) {
          p.ex = p.t;
          if (p.t == g.me && !p.tw) g.fo.exp.push({ i: p.i, n: 3 });
        }
      }
      for (const t of TEAMS)
        if (t != g.me) {
          for (const p of roster(g, t).filter((p) => p.ex == t)) {
            const k = ask(g, p),
              C = capFor(g.yr + 1);
            if (
              KBL
                ? p.fx
                  ? R() < 0.55
                  : p.aq
                    ? R() < 0.75
                    : p.o >= 66 && payN(g, t) + k < C.a1 && R() < (p.o >= 80 ? 0.85 : 0.68)
                : !p.tw && p.o >= 72 && (p.o >= 85 ? R() < 0.93 : R() < 0.6 && payN(g, t) + k < C.a2 * 1.02)
            )
              sign(
                g,
                p,
                t,
                KBL ? Math.min(k, room(g, t, 1, p)) : k,
                p.fx ? 1 : p.o >= 80 ? rint(3, 4) : rint(1, 3),
              );
            else release(p);
          }
        }
      for (const p of roster(g, g.me)) if (p.tw) release(p);
      g.fo.st = 'resign';
    }
    const release = (p) => {
      p.t = '';
      p.sal = [0];
      p.opt = [''];
      p.tw = false;
    };
    function openFA(g) {
      for (const e of g.fo.exp) {
        release(g.P[e.i]);
      }
      if (KBL) enlist(g);
      for (const i of g.fo.topt || []) {
        /* 구단 옵션은 화면에서 고르지 않으면 이어 간다 */
      }
      g.fo.exp = [];
      for (const t of TEAMS) g.T[t].mle = 0;
      fillFA(g, 70);
      g.fo.st = 'fa';
      g.fo.rd = 1;
      g.fo.of = {};
      g.fo.nw = [];
      for (const p of PL(g)) delete p.ex;
    }
    const FAR = 6;
    // 상무 입대: 아직 군 복무를 하지 않은 24~27세 국내 선수 가운데 팀마다 많아야 한 명. 18개월 뒤 돌아온다
    function enlist(g) {
      for (const t of TEAMS) {
        const L = roster(g, t).filter(
            (p) =>
              !nc(p) && !p.ms && !p.mil && p.sal[1] > 0 && ageOn(p, g.date) >= 24 && ageOn(p, g.date) <= 28,
          ),
          p = L.find((p) => ageOn(p, g.date) >= 27) || (R() < 0.45 ? pickOf(L) : null);
        if (!p) continue;
        p.mil = 1;
        p.ms = 1;
        p.inj = { u: `${g.sy}-11-15`, l: '상무 복무' };
        if (t == g.me)
          mail(
            g,
            'news',
            '상무 입대',
            `${p.n} 선수가 상무에 합격해 입대합니다. ${g.sy}년 11월에 돌아오고, 그동안 보수는 샐러리캡에서 빠집니다.`,
          );
      }
    }
    function faRound(g) {
      const C = capFor(g.yr + 1),
        nw = [],
        F = PL(g)
          .filter((p) => !p.t)
          .sort((a, b) => b.o - a.o),
        q = 0.52 + g.fo.rd * 0.1;
      for (const p of F) {
        const k = ask(g, p) * (g.fo.rd >= 4 ? 0.82 : g.fo.rd == 3 ? 0.92 : 1),
          my = g.fo.of[p.i];
        let bt = null,
          bv = 0;
        if (p.o >= (KBL ? 63 : 67))
          for (const t of TEAMS) {
            if (t == g.me) continue;
            const n = roster(g, t).filter((x) => !nc(x) && x.sal[1] > 0).length;
            if (nc(p) ? !quota(g, t, p) : n >= (KBL ? 15 : 14)) continue;
            const rm = room(g, t, 0, p);
            if (rm < k * 0.97) continue;
            const nd = roster(g, t).filter((x) => x.ps[0] == p.ps[0] && x.o >= p.o - 1).length,
              s =
                (p.o >= 80 || p.fx ? 1 : 0.8) -
                nd * (p.fx ? 0.04 : 0.16) +
                R() * 0.7 +
                power(g, t, 1) * 0.008 -
                (payN(g, t) > C.tax ? 0.3 : 0);
            if (s > bv) {
              bv = s;
              bt = t;
            }
          }
        const win = pctOf(g.g82[g.me]);
        if (my && !my.no && my.v) {
          const s = my.s ?? my.v / k;
          if (
            my.v <= room(g, g.me, 0, p) + 0.01 &&
            (nc(p) ? quota(g, g.me, p) : nextN(g) < SMAX) &&
            s >= (bt && p.o >= 77 ? 0.99 + R() * 0.05 : 0.97)
          ) {
            close_(g, p, 'off', { r: 1, op: '', b: 0, ...my });
            nw.push({ i: p.i, n: p.n, o: p.o, t: g.me, v: my.v, y: my.y });
            continue;
          }
          if (s < 0.97) my.no = '요구액보다 낮습니다';
          else if (nc(p) ? !quota(g, g.me, p) : nextN(g) >= SMAX) my.no = '로스터가 가득 찼습니다';
        }
        if (bt && R() < q * (p.o >= 80 ? 1 : 0.72)) {
          const y = p.fx ? 1 : p.o >= 78 ? rint(2, 4) : rint(1, 3),
            v = Math.max(C.min, Math.min(k * (0.96 + R() * 0.1), room(g, bt, 0, p)));
          sign(g, p, bt, v, y);
          nw.push({ i: p.i, n: p.n, o: p.o, t: bt, v, y });
          if (my && !my.no) my.no = `${bt}과(와) 계약했습니다`;
        }
      }
      for (const i in g.fo.of) if (g.P[i].t == g.me) delete g.fo.of[i];
      g.fo.nw = nw;
      g.fo.rd++;
      if (g.fo.rd > FAR) g.fo.st = 'camp';
      return nw;
    }
    const nextN = (g) => roster(g, g.me).filter((p) => !nc(p) && p.sal[1] > 0).length;
    function newSeason(g) {
      // 새 시즌: 계약 한 해 지나감, 나이·성장, 명단 채우기, 일정 새로 짜기
      g.yr++;
      g.sy++;
      g.w0 = null;
      g.fv = {};
      g.ms = null;
      g.rum = [];
      g.prs = null;
      g.ev = null;
      if (g.duo)
        for (const k in g.duo) {
          const [a, b] = k.split('|');
          if (g.P[a]?.t == g.me && g.P[b]?.t == g.me) g.duo[k] = Math.round(g.duo[k] * 0.6);
          else delete g.duo[k];
        }
      for (const p of PL(g)) {
        p.y++;
        if (p.t == g.me) p.ex0 = g.me;
        else if (p.t) delete p.ex0;
        delete p.td;
        if (p.rk && p.s[0]) p.rk = 0;
        p.sal.shift();
        p.opt.shift();
        if (!p.sal.length) {
          p.sal = [0];
          p.opt = [''];
          p.t = '';
        }
        if (p.t && !p.sal[0]) {
          p.t = '';
        }
        p.e = 100;
        p.inj = p.inj && p.inj.u > `${g.sy - 1}-10-${KBL ? '03' : '20'}` ? p.inj : null;
        if (!p.inj) delete p.mil;
        p.mo = clamp(p.mo * 0.5 + 37, 40, 90);
        p.fm = 0;
      }
      g.date = `${g.sy - 1}-10-01`;
      develop(g, 0.45, 1);
      for (const p of PL(g)) {
        p.s = newS();
        p.q = newS();
        const a = ageOn(p, g.date);
        if (
          (!p.t && ((a >= 35 && p.o < (fame(p) > 0.6 ? 74 : 77)) || p.o < 59)) ||
          (a >= 40 && !(a < 45 && fame(p) > 0.6 && p.o >= 78 && R() < 0.75)) ||
          (a >= 37 && p.o < 74 && R() < 0.6) ||
          (p.t == '' && p.fic && R() < 0.3)
        ) {
          farewell(g, p);
          if (p.t == g.me) mail(g, 'news', '은퇴 발표', `${p.n} 선수가 은퇴를 결정했습니다.`);
          delete g.P[p.i];
        }
      }
      PC.delete(g);
      for (const t of TEAMS) {
        const q = g.T[t];
        q.dead = q.dead.map((d) => ({ n: d.n, y: d.y.slice(1) })).filter((d) => d.y.length && d.y[0] > 0);
        q.pace = clamp(q.pace + gauss() * 0.008, 0.95, 1.05);
      }
      fillFA(g, 80);
      for (const t of TEAMS) {
        const C = capFor(g.yr),
          lim = KBL ? 14 : t == g.me ? 13 : 14;
        if (KBL)
          for (const [k, m] of [
            ['fx', 2],
            ['aq', 1],
          ])
            while (roster(g, t).filter((p) => p[k]).length < m) {
              const f =
                PL(g)
                  .filter((p) => !p.t && p[k])
                  .sort((a, b) => b.o - a.o)[t == g.me ? 2 : 0] || PL(g).find((p) => !p.t && p[k]);
              if (!f) break;
              signK(g, f, t, Math.max(C.min, Math.min(room(g, t, 0, f), ask(g, f))), 1);
              if (t == g.me)
                mail(
                  g,
                  'deal',
                  k == 'fx' ? '외국인 선수 계약' : '아시아쿼터 계약',
                  `빈자리를 채우려고 구단이 ${f.n} 선수와 1년 계약을 맺었습니다.`,
                );
              fillFA(g, 30);
            }
        while (std(g, t) < lim) {
          const nd = roster(g, t),
            big = nd.filter(isBig).length < (KBL ? 4 : 3),
            f =
              PL(g)
                .filter((p) => !p.t && !p.fx && !p.aq && (!big || isBig(p)))
                .sort((a, b) => b.o - a.o)[0] || PL(g).find((p) => !p.t && !p.fx && !p.aq);
          if (!f) break;
          f.t = t;
          f.sal = [C.min];
          f.opt = [''];
          f.tw = false;
        }
        trimAI(g, t);
      }
      fillFA(g, 40); // 홈과 원정을 바꾼 82경기 일정
      const base = g.S.filter((x) => !x.po),
        sh = dayDiff(base[0].d, KBL ? `${g.sy - 1}-10-03` : `${g.sy - 1}-10-20`);
      g.S = base
        .map((x) => ({ d: addDay(x.d, sh), h: x.a, a: x.h, hs: 0, as: 0, f: 0 }))
        .sort((a, b) => (a.d < b.d ? -1 : 1));
      g.ph = 'season';
      g.date = g.S[0].d;
      g.start = g.date;
      g.lastDev = g.date;
      g.po = null;
      g.fo = null;
      g.club.cash += 20;
      g.club.inc = g.club.exp = 0;
      newCand(g);
      newTasks(g);
      g.offers = [];
      g.mode = 'full';
      g.draft = genClass(g);
      recount(g);
      goals(g);
      g.tru = clamp(g.tru, 40, 90);
      if (!g.P[g.tac.star] || g.P[g.tac.star].t != g.me) g.tac.star = '';
      autoLine(g);
      delete g.lastBox;
      mail(g, 'boss', `${g.sy - 1}-${String(g.sy).slice(2)}시즌 시작`, `새 시즌 목표는 "${g.goal.l}"입니다.`);
    }
    // 해임된 감독에게 오는 제안: 성적이 낮은 세 팀
    // ---------- 감독 평점 ----------
    // 100점 만점. 순위표에서는 올라온 시즌 기록으로 다시 계산한다. h: [연도, 구단, 승, 패, 결과, 목표]
    const GK = {
        '4강 플레이오프 진출': 3,
        '우승에 도전하기': 5,
        '플레이오프 2라운드 진출': 3,
        '플레이오프 진출': 2,
        '플레이인 토너먼트 진출': 1,
      },
      RP = ['승률', '우승', '플레이오프', '목표 대비', '경력'],
      RM = [35, 25, 15, 15, 10];
    function rating(H, coy = 0) {
      const n = H.length;
      if (!n) return null;
      let w = 0,
        l = 0,
        t = 0,
        rs = 0,
        gs = 0;
      for (const [, , a, b, r, k] of H) {
        w += a;
        l += b;
        t += r == 6;
        rs += r;
        gs += r - k;
      }
      const c = clamp,
        P = (w + 10) / (w + l + 20),
        v = [
          35 * c((P - 0.35) / 0.35, 0, 1),
          25 * (1 - 0.62 ** (t * Math.min(1, Math.sqrt(8 / n)))),
          15 * c((rs / n / 6) * 1.25, 0, 1),
          15 * c(0.5 + (gs / n) * 0.2, 0, 1),
          6 * Math.min(1, n / 8) + 4 * (1 - 0.6 ** coy),
        ],
        s = +v.reduce((a, b) => a + b, 0).toFixed(1);
      const q = v.map((x, i) => x / RM[i]),
        hi = q.indexOf(Math.max(...q.slice(0, 4))),
        lo = q.indexOf(Math.min(...q.slice(0, 4))),
        G = [
          '이기는 법을 아는 감독입니다.',
          '큰 무대에서 끝까지 이겨 내는 감독입니다.',
          '해마다 플레이오프에서 오래 살아남습니다.',
          '주어진 전력보다 더 많은 것을 끌어냅니다.',
        ],
        B = [
          '정규시즌 승률을 더 끌어올려야 합니다.',
          t ? '우승을 더 쌓으면 평가가 크게 오릅니다.' : '아직 우승이 없는 것이 아쉽습니다.',
          '플레이오프에서 더 오래 버텨야 합니다.',
          '구단이 기대한 목표에는 못 미쳤습니다.',
        ];
      return {
        s,
        v,
        n,
        w,
        l,
        t,
        best: Math.max(...H.map((h) => h[4])),
        g:
          s >= 90
            ? '역사에 남을 명장'
            : s >= 80
              ? '리그 최고의 감독'
              : s >= 70
                ? '우승을 부르는 감독'
                : s >= 60
                  ? '뛰어난 감독'
                  : s >= 50
                    ? '믿을 만한 감독'
                    : s >= 40
                      ? '가능성을 보인 감독'
                      : s >= 25
                        ? '배워 가는 감독'
                        : '험난한 출발',
        x: (q[hi] >= 0.5 ? G[hi] + ' ' : '') + (q[lo] < 0.75 ? B[lo] : '빈틈을 찾기 어렵습니다.'),
      };
    }
    const rankE = (g) => ({
      h: g.hist.slice(-40).map((h) => [h.y, h.t, ...(h.c || [h.w, h.l]), h.r, h.k ?? GK[h.goal] ?? 0]),
      coy: g.coy || 0,
    });
    // 다른 사람이 올린 값은 믿지 않고 범위를 확인한다
    function rankOk(e) {
      const I = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
      if (
        !e ||
        e.ret !== 1 ||
        !Array.isArray(e.h) ||
        e.h.length < 4 ||
        e.h.length > 40 ||
        !I(e.coy, 0, e.h.length)
      )
        return false;
      const Y = new Set();
      return e.h.every((h) => {
        if (
          !Array.isArray(h) ||
          h.length != 6 ||
          !I(h[0], 2027, 2200) ||
          Y.has(h[0]) ||
          !TEAMS.includes(h[1]) ||
          !I(h[2], 0, GN) ||
          !I(h[3], 0, GN) ||
          h[2] + h[3] > GN ||
          !I(h[4], 0, 6) ||
          !I(h[5], 0, 5)
        )
          return false;
        Y.add(h[0]);
        return true;
      });
    }
    // 감독 은퇴: 다섯 번째 시즌부터. 기록을 점수로 바꿔 평가를 남긴다
    const canRet = (g) => g.yr >= 4;
    function legacy(g) {
      const H = g.hist,
        t = H.filter((h) => h.r == 6).length,
        f = H.filter((h) => h.r == 5).length,
        c = H.filter((h) => h.r >= 2).length,
        n = g.careerW + g.careerL,
        v =
          t * 30 +
          f * 12 +
          c * 3 +
          (g.coy || 0) * 8 +
          H.filter((h) => h.w >= (KBL ? 36 : 55)).length * 4 +
          (n ? Math.max(0, g.careerW / n - 0.45) * 90 : 0) +
          H.length * 1.5,
        b = [...H].sort((a, b) => b.r - a.r || b.w - a.w)[0];
      return {
        t,
        f,
        c,
        v,
        b,
        l:
          v >= 170
            ? '역대 최고의 감독'
            : v >= 110
              ? '명예의 전당 감독'
              : v >= 65
                ? '시대를 대표한 명장'
                : v >= 35
                  ? '믿고 맡긴 감독'
                  : v >= 15
                    ? '꾸준했던 감독'
                    : '도전했던 감독',
      };
    }
    function jobs(g) {
      const L = [...TEAMS].filter((t) => t != g.me).sort((a, b) => pctOf(g.rec[a]) - pctOf(g.rec[b]));
      return KBL ? [L[0], L[2], L[4]] : [L[1], L[4], L[8]];
    }
    function move(g, t) {
      g.me = t;
      g.w0 = g.ph == 'off' ? null : { t, w: g.rec[t].w, l: g.rec[t].l };
      g.fired = 0;
      g.tru = 58;
      g.tac = { ...DT };
      g.tr = { foc: 'bal', int: 1, ind: {} };
      g.ln.slot = false;
      g.ln.sl = null;
      g.mp = null;
      g.fv = {};
      g.offers = [];
      goals(g);
      g.ln.auto = true;
      autoLine(g);
      initClub(g);
      if (g.ph == 'off') {
        g.fo = { st: g.fo.st == 'review' ? 'review' : g.fo.st, ...g.fo };
      }
      mail(g, 'boss', '새 팀 부임', `새 팀에서 다시 시작합니다. 목표는 "${g.goal.l}"입니다.`);
    }

    // ---------- 구단 운영: 재정, 스태프, 시설, 구단주 과제 (금액은 백만 달러) ----------
    const STF = {
      coach: ['수석 코치', '경기 중 작전 효과가 좋아집니다.'],
      dev: ['육성 코치', '선수가 더 빨리 성장합니다.'],
      med: ['트레이너', '부상이 짧아지고 체력이 빨리 돌아옵니다.'],
      sct: ['스카우트', '유망주의 능력과 잠재력을 더 정확히 봅니다.'],
    };
    const FAC = {
      gym: ['훈련장', '훈련 효과가 커집니다.'],
      lab: ['의료 센터', '부상이 줄고 회복이 빨라집니다.'],
      arena: ['경기장', '홈 경기 수입이 늘고 홈 이점이 커집니다.'],
    };
    const TIX = [
      ['저렴하게', 78, 1.12],
      ['보통', 105, 1],
      ['비싸게', 138, 0.82],
    ]; // KBL 화면에서는 원으로 바꿔 보여 준다
    const ST1 = KBL
      ? ''
      : 'Aaron Brent Colin Derek Evan Frank Gavin Harold Ian Joel Keith Lance Martin Neil Oliver Patrick Russell Scott Todd Victor'.split(
          ' ',
        );
    const staffer = (lv) => ({
      n: KBL ? pickOf(KS) + pickOf(KF) : pickOf(ST1) + ' ' + pickOf(LN),
      lv,
      pay: +(0.4 + lv * lv * 0.28).toFixed(1),
    });
    function initClub(g) {
      g.club = {
        cash: 60,
        tix: 1,
        hype: clamp(Math.round(35 + power(g, g.me, 1) * 1.3), 25, 92),
        stf: { coach: staffer(2), dev: staffer(2), med: staffer(2), sct: staffer(2) },
        fac: { gym: 2, lab: 2, arena: 2 },
        inc: 0,
        exp: 0,
        cand: {},
        log: [],
      };
      newCand(g);
      newTasks(g);
    }
    function newCand(g) {
      for (const k in STF) g.club.cand[k] = [staffer(rint(1, 3)), staffer(rint(2, 4)), staffer(rint(3, 5))];
    }
    const facCost = (lv) => [0, 0, 14, 26, 42][lv] || 60;
    function hire(g, k, i) {
      const c = g.club.cand[k][i],
        b = g.club.stf[k];
      if (!c) return '지원자가 없습니다.';
      const fee = +(b.pay * 0.5 + 1).toFixed(1);
      if (g.club.cash < fee) return `위약금 ${mny(fee)}을 낼 돈이 부족합니다.`;
      g.club.cash -= fee;
      g.club.exp += fee;
      g.club.stf[k] = c;
      g.club.cand[k].splice(i, 1);
      return `${c.n} ${STF[k][0]}와 계약했습니다.`;
    }
    function build(g, k) {
      const lv = g.club.fac[k],
        c = facCost(lv + 0 === 1 ? 2 : lv);
      if (lv >= 5) return '이미 가장 높은 단계입니다.';
      if (g.club.cash < c) return `공사비 ${mny(c)}이 필요합니다.`;
      g.club.cash -= c;
      g.club.exp += c;
      g.club.fac[k]++;
      return `${FAC[k][0]}을(를) ${lv + 1}단계로 올렸습니다.`;
    }
    const attend = (g) => clamp((38 + g.club.hype * 0.62) * TIX[g.club.tix][2], 30, 100);
    function gate(g, x, won) {
      const c = g.club,
        home = x.h == g.me;
      c.hype = clamp(c.hype + (won ? 0.9 : -0.8) + (c.tix == 0 ? 0.12 : c.tix == 2 ? -0.14 : 0), 8, 100);
      if (home) {
        const v =
          ((((18500 * (1 + (c.fac.arena - 2) * 0.04) * attend(g)) / 100) *
            TIX[c.tix][1] *
            (1 + (c.fac.arena - 2) * 0.05) *
            (x.po ? 2.1 : 1)) /
            1e6) *
          (KBL ? 1.55 : 1);
        c.cash += v;
        c.inc += v;
        c.last = v;
        c.att = attend(g);
      }
    }
    // 중계권 수입과 연봉·스태프 지출을 날마다 나눠 낸다
    function books(g) {
      const c = g.club,
        C = capFor(g.yr),
        i = (C.cap * (KBL ? 1.1 : 0.8)) / 174,
        e =
          (pay(g, g.me) +
            (KBL ? roster(g, g.me).reduce((s, p) => s + (p.fx || p.aq ? p.sal[0] || 0 : 0), 0) : 0) +
            taxBill(g, pay(g, g.me)) * 0.35 +
            Object.values(c.stf).reduce((s, x) => s + x.pay, 0)) /
          174;
      c.cash += i - e;
      c.inc += i;
      c.exp += e;
      if (c.cash < 0) {
        g.tru = clamp(g.tru - 0.12, 0, 100);
        if (!c.red) {
          c.red = 1;
          mail(
            g,
            'boss',
            '운영 자금 적자',
            '구단 운영 자금이 바닥났습니다. 연봉을 줄이거나 수입을 늘리지 않으면 구단주의 신뢰가 계속 떨어집니다.',
          );
        }
      } else c.red = 0;
    }
    // 구단주 과제: 한 달마다 세 개. 2K의 구단주 목표처럼 해내면 보상을 준다
    const TK = {
      w: ['이번 과제 기간에 N승 거두기', () => rint(7, 9)],
      st: ['N연승 달성하기', () => rint(3, 5)],
      hm: ['홈에서 N승 거두기', () => rint(3, 5)],
      big: ['15점 차 이상으로 N번 이기기', () => rint(2, 3)],
      y: ['23세 이하 선수에게 한 경기 25분 이상 N번 맡기기', () => rint(6, 10)],
      rd: ['원정에서 N승 거두기', () => rint(2, 4)],
      hp: ['팬 관심도를 N까지 올리기', (g) => Math.min(96, Math.round(g.club.hype + 6))],
    };
    function newTasks(g) {
      const K = Object.keys(TK)
        .sort(() => R() - 0.5)
        .slice(0, 3);
      g.club.task = K.map((k) => {
        const n = TK[k][1](g);
        return { k, n, v: 0, l: TK[k][0].replace('N', n), rw: rint(5, 11) };
      });
      g.club.tu = addDay(g.date, 30);
    }
    function taskOn(g, x, M, won) {
      const i = x.h == g.me ? 0 : 1,
        d = M.sc[i] - M.sc[1 - i];
      for (const t of g.club.task) {
        if (t.ok) continue;
        if (
          (t.k == 'w' && won) ||
          (t.k == 'hm' && won && !i) ||
          (t.k == 'rd' && won && i) ||
          (t.k == 'big' && d >= 15)
        )
          t.v++;
        if (t.k == 'st') t.v = won ? t.v + 1 : 0;
        if (t.k == 'y') t.v += M.side[i].L.filter((z) => z.m >= 25 && ageOn(z.p, g.date) <= 23).length;
        if (t.k == 'hp') t.v = Math.floor(g.club.hype);
        if (t.v >= t.n) {
          t.ok = 1;
          g.club.cash += t.rw;
          g.club.inc += t.rw;
          g.tru = clamp(g.tru + 4, 0, 100);
          mail(
            g,
            'boss',
            '구단주 과제 완료',
            `"${t.l}" 과제를 해냈습니다. 운영 자금 ${mny(t.rw)}을 받았습니다.`,
          );
        }
      }
    }
    // 트레이드 파인더: 내 선수를 내놓고 30개 구단의 제안을 받는다
    function finder(g, ge, gp, want) {
      const res = [],
        A = ge.map((i) => g.P[i]);
      for (const t of TEAMS) {
        if (t == g.me) continue;
        const rb = rebuild(g, t),
          L = roster(g, t).filter((p) => !nc(p)),
          K = g.T[t].pk.map(pkId),
          V = worth(
            g,
            A,
            g.T[g.me].pk.filter((q) => gp.includes(pkId(q))),
            rb,
          );
        if (V < -8) continue;
        let b = null;
        const sc = (gi, pi) => {
            const B = gi.map((i) => g.P[i]),
              Q = g.T[t].pk.filter((q) => pi.includes(pkId(q)));
            let v = worth(g, B, Q, false);
            if (want == 'win') v = B.reduce((s, p) => s + Math.max(0, p.o - 68) ** 1.6, 0) + v * 0.15;
            if (want == 'young')
              v =
                B.reduce((s, p) => s + (ageOn(p, g.date) <= 24 ? Math.max(0, p.pt - 74) ** 1.5 : 0), 0) +
                v * 0.15;
            if (want == 'pick') v = Q.reduce((s, q) => s + pickVal(g, q) * 3, 0) + v * 0.1;
            if (want == 'cap') v = -B.reduce((s, p) => s + p.sal.reduce((x, y) => x + y, 0), 0) + v * 0.3;
            return v;
          },
          tr = (gi, pi) => {
            const J = judge(g, t, ge, gi, gp, pi);
            if (!J.ok) return;
            const v = sc(gi, pi);
            if (!b || v > b.v) b = { v, t, gi, pi };
          };
        for (const k of K) tr([], [k]);
        for (const p of L) {
          tr([p.i], []);
          for (const k of K) tr([p.i], [k]);
        }
        for (let i = 0; i < 70; i++) {
          const a = pickOf(L),
            d = pickOf(L);
          if (a && d && a != d) tr([a.i, d.i], R() < 0.45 ? [pickOf(K)] : []);
        }
        if (b) res.push(b);
      }
      return res.sort((a, b) => b.v - a.v).slice(0, 6);
    }
    // 세 팀 트레이드. mv: {자원: 받을 팀}. 자원은 선수 id 또는 '팀:지명권'
    function judge3(g, A, mv) {
      const why = [],
        rs = {},
        out = Object.fromEntries(A.map((t) => [t, []])),
        inn = Object.fromEntries(A.map((t) => [t, []])),
        po = Object.fromEntries(A.map((t) => [t, []])),
        pi = Object.fromEntries(A.map((t) => [t, []]));
      for (const k in mv) {
        const to = mv[k];
        if (k.includes(':')) {
          const [f, id] = k.split(':'),
            q = g.T[f]?.pk.find((x) => pkId(x) == id);
          if (q && A.includes(f) && A.includes(to) && f != to) {
            po[f].push(q);
            pi[to].push(q);
          }
        } else {
          const p = g.P[k];
          if (p && A.includes(p.t) && A.includes(to) && p.t != to) {
            out[p.t].push(p);
            inn[to].push(p);
          }
        }
      }
      if ((g.ph == 'season' && g.date > DEADLINE(g)) || g.ph == 'playoffs')
        why.push('트레이드 마감이 지났습니다.');
      const NM = A.map((t) => t);
      for (const t of NM) {
        if ((!out[t].length && !po[t].length) || (!inn[t].length && !pi[t].length))
          why.push(`${t}: 보내는 것과 받는 것이 모두 있어야 합니다.`);
        const L = legal(g, t, out[t], inn[t]);
        if (L.w.length) why.push(`${t}: ${L.w.join(', ')}.`);
        if (t != g.me) {
          const rb = rebuild(g, t),
            get = worth(g, inn[t], pi[t], rb),
            giv = worth(g, out[t], po[t], rb),
            st = Math.max(0, ...out[t].map((p) => p.o)),
            need =
              giv *
                (st >= 90 ? 1.16 : st >= 84 ? 1.08 : 1.03) *
                disc(
                  g,
                  out[t].map((p) => p.i),
                ) +
              1;
          rs[t] = { r: get - need, L };
        } else rs[t] = { r: 0, L };
      }
      return { ok: !why.length && A.every((t) => t == g.me || rs[t].r >= 0), why, rs };
    }
    function do3(g, A, mv) {
      const P0 = [];
      for (const k in mv) {
        const to = mv[k];
        if (k.includes(':')) {
          const [f, id] = k.split(':'),
            L = g.T[f].pk,
            i = L.findIndex((x) => pkId(x) == id);
          if (i >= 0 && f != to) P0.push([L[i], f, to]);
        } else {
          const p = g.P[k];
          if (p.t == to) continue;
          if (p.t == g.me) delete g.tr.ind[p.i];
          p.t = to;
          p.mo = 72;
          delete p.gl;
          delete p.td;
          if (to == g.me) p.ym = 0;
        }
      }
      for (const [q, f, to] of P0) {
        g.T[f].pk = g.T[f].pk.filter((x) => x != q);
        g.T[to].pk.push(q);
      }
      for (const t of A) if (t != g.me) trimAI(g, t);
      mail(
        g,
        'deal',
        '세 팀 트레이드 성사',
        A.map(
          (t) =>
            `${t}: ${
              Object.keys(mv)
                .filter((k) => mv[k] == t)
                .map((k) => (k.includes(':') ? '지명권' : g.P[k].n))
                .join(', ') || '없음'
            }`,
        ).join(' / '),
      );
      if (!g.P[g.tac.star] || g.P[g.tac.star].t != g.me) g.tac.star = '';
      autoLine(g);
    }
    // 다른 한 팀을 끼워 연봉과 가치를 맞춘다: 우리 자원은 셋째 팀으로, 셋째 팀 자원은 상대에게
    function find3(g, i, keep = []) {
      const p = g.P[i],
        t = p.t,
        M = roster(g, g.me).filter((q) => !keep.includes(q.i) && !nc(q)),
        F = g.T[g.me].pk.filter((q) => q.r == 1).map(pkId),
        res = [],
        rt = rebuild(g, t),
        need = worth(g, [p], [], rt) * (p.o >= 90 ? 1.16 : p.o >= 84 ? 1.08 : 1.03) * disc(g, [i]) + 1,
        Ou = [];
      for (let a = 0; a < M.length; a++) {
        Ou.push([M[a]]);
        for (let b = a + 1; b < M.length; b++) Ou.push([M[a], M[b]]);
      }
      for (const x of TEAMS) {
        if (x == g.me || x == t) continue;
        const rb = rebuild(g, x),
          X = roster(g, x)
            .filter((q) => !nc(q))
            .slice(0, 13);
        let best = null;
        for (const A of Ou) {
          if (legal(g, g.me, A, [p]).w.length) continue;
          const get = worth(g, A, [], rb);
          for (const b of X) {
            const gv = val(g, b, rb) * (b.o >= 84 ? 1.08 : 1.03) + 1,
              v2 = val(g, b, rt);
            if (v2 < need - 60 || legal(g, x, [b], A).w.length || legal(g, t, [p], [b]).w.length) continue;
            for (let n = 0; n <= F.length; n++)
              for (const sp of n ? [0, 1] : [0]) {
                const pk = F.slice(0, n),
                  vT = sp ? 0 : n,
                  mv = { [i]: g.me, [b.i]: t };
                if (get + (sp ? 30 : 0) < gv || v2 + (sp ? 0 : n * 18) < need) continue;
                for (const a of A) mv[a.i] = x;
                for (const k of pk) mv[g.me + ':' + k] = sp ? x : t;
                const c = A.reduce((s, a) => s + Math.max(1, val(g, a)), 0) + n * 12;
                if (best && c >= best.c) continue;
                if (judge3(g, [g.me, t, x], mv).ok) best = { c, x, mv };
              }
          }
        }
        if (best) res.push(best);
      }
      return res.sort((a, b) => a.c - b.c).slice(0, 3);
    }
    // 선수를 콕 집어 영입을 시도한다. 상대가 받아들이고 연봉 규칙에도 맞는 조건을 성격이 다른 세 가지까지 찾는다
    function approach(g, i, keep = []) {
      const p = g.P[i],
        t = p.t,
        M = roster(g, g.me).filter((q) => !keep.includes(q.i) && !q.fx && !q.aq),
        K = g.T[g.me].pk.map(pkId),
        F = K.filter((k) => k.includes('-1-')),
        B = {};
      let near = null;
      const pv = (k) =>
        pickVal(
          g,
          g.T[g.me].pk.find((q) => pkId(q) == k),
        );
      const tr = (ge, gp) => {
        const J = judge(g, t, ge, [i], gp, []);
        if (!J.ok) {
          const ov = (q) => Math.max(0, q.i - q.mx) + (q.w.length > 1 ? 6 : 0),
            s = (J.lg ? 0 : -40 - ov(J.me) * 2 - ov(J.th) * 2) + Math.min(0, J.r);
          if (!near || s > near.s) near = { s, ge, gp, r: J.r, why: J.why };
          return;
        }
        const c =
            ge.reduce((a, x) => a + Math.max(1, val(g, g.P[x], false)), 0) +
            gp.reduce((a, k) => a + pv(k), 0),
          k = !ge.length ? 'pick' : ge.length > 1 ? 'many' : gp.length ? 'mix' : 'one';
        if (!B[k] || c < B[k].c) B[k] = { k, c, ge, gp };
      };
      for (const k of K) tr([], [k]);
      for (const a of M) {
        tr([a.i], []);
        for (const k of K) tr([a.i], [k]);
        for (let x = 0; x < F.length; x++) for (let y = x + 1; y < F.length; y++) tr([a.i], [F[x], F[y]]);
      }
      for (let x = 0; x < M.length; x++)
        for (let y = x + 1; y < M.length; y++) {
          const A = [M[x].i, M[y].i];
          tr(A, []);
          for (const k of F) tr(A, [k]);
          tr(A, F.slice(0, 2));
          tr(A, F);
        }
      const Q = M.filter((a) => !a.tw);
      if (!B.many)
        for (let x = 0; x < Q.length; x++)
          for (let y = x + 1; y < Q.length; y++)
            for (let z = y + 1; z < Q.length; z++) {
              tr([Q[x].i, Q[y].i, Q[z].i], []);
              tr([Q[x].i, Q[y].i, Q[z].i], F);
            }
      const O = Object.values(B),
        sub = (x, y) => x.every((v) => y.includes(v));
      return {
        of: O.filter((o) => !O.some((x) => x != o && sub(x.ge, o.ge) && sub(x.gp, o.gp)))
          .sort((a, b) => a.c - b.c)
          .slice(0, 3),
        near,
      };
    }
    // 2K처럼 선수의 쓰임새를 한마디로
    function arch(p) {
      const a = p.a,
        T = [];
      if (a.use >= 82 && p.o >= 86) T.push('에이스');
      if (a.pas >= 70) T.push('플레이메이커');
      if (a.thr >= 62 && a.t3 >= 64 && a.def >= 68) T.push('3점·수비형');
      else if (a.thr >= 67 && a.t3 >= 66) T.push('슈터');
      if (a.blk >= 66 && isBig(p)) T.push('림 보호');
      if (a.def >= 78 && !T.includes('3점·수비형')) T.push('수비 전문');
      if (a.reb >= 76) T.push('리바운더');
      if (a.ins >= 72 && a.use >= 62 && a.t3 < 60) T.push('골밑 공격');
      if (a.ftr >= 72) T.push('돌파형');
      if (!T.length) T.push(a.use >= 60 ? '득점 보조' : isBig(p) ? '빅맨 자원' : '롤플레이어');
      return T.slice(0, 2);
    }
    // 수뇌부 면담
    function talkTo(g, i, k) {
      const p = g.P[i],
        r = R();
      p.tk = g.date;
      if (k == 'praise') {
        p.mo = clamp(p.mo + (p.mo < 80 ? 7 : 2), 5, 99);
        return `${last(p)} 선수가 칭찬에 힘을 얻었습니다.`;
      }
      if (k == 'role') {
        p.mo = clamp(p.mo + 16, 5, 99);
        const m = g.ln.mn;
        if (!g.ln.auto) {
          m[i] = Math.min(38, (m[i] || 8) + 6);
          g.ln.mn = norm240(m);
        } else {
          g.ln.auto = false;
          m[i] = Math.min(38, (m[i] || 8) + 6);
          g.ln.mn = norm240(m);
        }
        return `출전 시간을 늘리기로 약속했습니다. ${last(p)} 선수의 목표 시간이 ${g.ln.mn[i]}분이 됐습니다.`;
      }
      if (r < 0.55) {
        p.mo = clamp(p.mo + 9, 5, 99);
        return `${last(p)} 선수가 상황을 이해했습니다.`;
      }
      p.mo = clamp(p.mo - 6, 5, 99);
      return `${last(p)} 선수가 받아들이지 않았습니다.`;
    }

    // ---------- 저장 ----------
    function pack(g) {
      const o = {
        ...g,
        P: PL(g).map((p) => {
          const q = { ...p, a: AT.map((k) => p.a[k]) };
          if (!p.s.some(Boolean)) delete q.s;
          if (!p.q.some(Boolean)) delete q.q;
          if (!p.inj) delete q.inj;
          q.fm = +p.fm.toFixed(2);
          q.mo = +p.mo.toFixed(1);
          q.e = Math.round(p.e);
          if (q.gx) q.gx = +q.gx.toFixed(2);
          q.pt = +(+p.pt).toFixed(1);
          q.sal = p.sal.map((v) => +v.toFixed(2));
          if (!p.opt.some(Boolean)) delete q.opt;
          for (const k of ['tw', 'pk', 'rk', 'fic', 'fm']) if (!q[k]) delete q[k];
          if (q.e == 100) delete q.e;
          return q;
        }),
        S: g.S.map((x) => (x.po ? x : [x.d, x.h, x.a, x.hs, x.as, x.f, x.ot || 0].join('|'))),
      };
      delete o.rec;
      return o;
    }
    function unpack(o) {
      const g = JSON.parse(JSON.stringify(o));
      g.P = Object.fromEntries(
        o.P.map((p) => {
          const q = {
            fm: 0,
            inj: null,
            tw: false,
            pk: 0,
            e: 100,
            ...JSON.parse(JSON.stringify(p)),
            a: Object.fromEntries(AT.map((k, i) => [k, p.a[i]])),
          };
          q.s ??= newS();
          q.q ??= newS();
          q.opt ??= q.sal.map(() => '');
          return [q.i, q];
        }),
      );
      g.S = o.S.map((x) => {
        if (typeof x != 'string') return { ...x };
        const [d, h, a, hs, as, f, ot] = x.split('|');
        return { d, h, a, hs: +hs, as: +as, f: +f, ...(+ot ? { ot: +ot } : {}) };
      });
      recount(g);
      return g;
    }

    const GM = {
      KBL,
      LG,
      QL,
      QS,
      GM0,
      TM,
      FO,
      RMAX,
      SMAX,
      GN,
      WON,
      FD,
      won: mny,
      W1,
      nc,
      fxLim,
      fxN,
      quota,
      DL,
      PKN,
      PK1,
      rating,
      rankE,
      rankOk,
      RP,
      RM,
      ev,
      HN,
      rumor,
      toWl,
      wst,
      pressQ,
      answer,
      car,
      judge3,
      do3,
      find3,
      fitOf,
      fit,
      duoOf,
      dk,
      best5,
      famOf,
      autoMp,
      myMp,
      mdOf,
      aiPlan,
      aceOf,
      SK,
      scoutT,
      trySim,
      canRet,
      legacy,
      fame,
      FL,
      setFame,
      approach,
      STF,
      FAC,
      TIX,
      facCost,
      hire,
      build,
      attend,
      finder,
      arch,
      talkTo,
      taskOn,
      TEAMS,
      conf,
      create,
      ovr,
      rawOf,
      Match,
      commit,
      box,
      playAI,
      endDay,
      myGame,
      table,
      power,
      winP,
      pay,
      payN,
      taxBill,
      std,
      roster,
      healthy,
      ageOn,
      autoLine,
      autoPlan,
      myPlan,
      norm240,
      TAC,
      DT,
      AT,
      AN,
      FOC,
      SI,
      SN,
      capFor,
      val,
      worth,
      pickVal,
      pkId,
      judge,
      doTrade,
      balance,
      legal,
      DEADLINE,
      ask,
      room,
      sign,
      drop,
      negStart,
      negOffer,
      PRI,
      RO,
      maxV,
      autoSlots,
      fixSl,
      leftY,
      extWhy,
      market,
      slotMin,
      SLN,
      slotOf,
      isBig,
      mail,
      addDay,
      dayDiff,
      last,
      pctOf,
      RN,
      RL,
      reach,
      gsc,
      lottery,
      scout,
      take,
      runDraft,
      PL,
      openFA,
      faRound,
      FAR,
      nextN,
      newSeason,
      jobs,
      move,
      pack,
      unpack,
      clamp,
      toR,
      isG,
      isF,
      isC,
      hash,
      release,
    };
    return GM;
  };
  const NB = make('nba');
  NB.make = make;
  if (typeof module != 'undefined') module.exports = NB;
  else root.GMcore = NB;
})(typeof self != 'undefined' ? self : this);