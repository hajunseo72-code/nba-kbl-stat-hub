// 감독 모드 화면. 계산은 gm-core.js(GMcore)가 하고, 여기서는 그리기와 누르기만 맡는다.
// 허브 스타일과 섞이지 않도록 shadow root 안에 그린다.
// 허브 본문(index.html)이 window.GMhub에 팀 정보와 원본 자료를 넣어 준다.
// LG: 'nba' 또는 'kbl'. 화면 하나를 두 리그가 함께 쓴다
window.GMmake = (LG) => {
  'use strict';
  const KBL = LG == 'kbl',
    C = KBL ? window.GMcore.make('kbl') : window.GMcore,
    H = KBL ? window.GMhubK : window.GMhub,
    { esc, T, badge, toast } = H,
    $ = (s) => root.querySelector(s);
  let root,
    sh,
    g = null,
    slot = 0,
    tab = 'home',
    V = {},
    M = null,
    mt = null,
    busy = false,
    metas = [null, null, null],
    cloud = null,
    dirtyAt = 0;
  const nick = (t) => T[t].nick,
    M1 = (v) => (KBL ? C.won(v) : (v < 0 ? '-' : '') + '$' + Math.abs(v).toFixed(1) + 'M'),
    MP = (p, v) => (KBL ? C.W1(v, p) : M1(v)),
    LN = KBL ? 'KBL' : 'NBA',
    HB = KBL ? '#kbl-gm' : '#gm',
    SV = KBL ? 'kbl-gm' : 'nba-gm',
    f1 = (v) => v.toFixed(1),
    pg = (p, k) => (p.s[0] ? p.s[C.SI[k]] / p.s[0] : 0);
  const last = C.last,
    josa = (w, a, b) => {
      const c = w.charCodeAt(w.length - 1);
      return w + (c >= 44032 && c <= 55203 ? ((c - 44032) % 28 ? a : b) : /[aeiouyAEIOUY]$/.test(w) ? b : a);
    };
  const day = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`,
    wd = (d) => '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()],
    sea = (y) => `${y - 1}-${String(y).slice(2)}`;
  const posK = (p) =>
    p.ps.replace('G', '가드').replace('F', '포워드').replace('C', '센터').replace('-', '·') +
    (p.fx ? ', 외국인' : p.aq ? ', 아시아쿼터' : '');
  const tier = (o) => (o >= 90 ? 't1' : o >= 84 ? 't2' : o >= 78 ? 't3' : o >= 72 ? 't4' : 't5'),
    ov = (o, s) => `<b class="ov ${tier(o)}${s ? ' ' + s : ''}">${o}</b>`;
  const moodL = (m) =>
    m >= 82
      ? ['아주 좋음', 'g']
      : m >= 64
        ? ['좋음', 'g']
        : m >= 48
          ? ['보통', '']
          : m >= 34
            ? ['불만', 'b']
            : ['매우 불만', 'b'];
  const bar = (v, c = '', l = '') =>
    `<span class="br"${l ? ` role="img" aria-label="${l}"` : ''}><i class="${c || (v < 55 ? 'b' : v < 75 ? 'm' : '')}" style="width:${Math.max(2, Math.min(100, v))}%"></i></span>`;
  const btn = (a, l, c = '', x = '') =>
      `<button type="button" class="${c}" data-g="${esc(a)}"${x}>${l}</button>`,
    seg = (a, opts, cur, lab) =>
      `<div class="gs" role="group" aria-label="${lab}">${opts.map(([v, l]) => btn(a + ':' + v, l, '', ` aria-pressed="${String(v) == String(cur)}"`)).join('')}</div>`;
  const jer = (p, w) => H.jsy(p.no, p.t ? T[p.t].c : '#5a5a62', p.t ? H.c2(p.t) : '#cccccc', w);
  const yrs = (p) => p.sal.filter((v) => v > 0).length;
  const pn = (p, x = '') =>
    `<button type="button" class="pn" data-g="p:${p.i}"><span>${esc(p.n)}${p.inj ? `<i class="inj">${esc(p.inj.l)}</i>` : ''}</span>${x ? `<small>${x}</small>` : ''}</button>`;
  const mine = () => C.roster(g, g.me),
    rankOf = (t) => C.table(g, C.conf(t)).indexOf(t) + 1,
    confK = (t) => (KBL ? '순위' : C.conf(t) == 'E' ? '동부' : '서부');
  const gmOf = (x, t) => {
    const o = x.h == t ? x.a : x.h,
      a = x.h == t ? x.hs : x.as,
      b = x.h == t ? x.as : x.hs;
    return { o, home: x.h == t, a, b, w: a > b };
  };
  const nextG = () => g.S.find((x) => !x.f && x.d >= g.date && (x.h == g.me || x.a == g.me));

  // ---------- 저장: 이 브라우저에 바로 저장하고, 로그인했으면 계정에도 저장한다 ----------
  const LK = (n) => SV + '-' + n,
    meta = (n, at) => ({
      n,
      at,
      me: g.me,
      name: g.name,
      sy: g.sy,
      d: g.date,
      w: g.rec[g.me].w,
      l: g.rec[g.me].l,
      ph: g.ph,
    });
  function save(force) {
    if (!g || M) return;
    const at = Date.now(),
      s = JSON.stringify({ at, g: C.pack(g) });
    metas[slot] = meta(slot, at);
    try {
      localStorage.setItem(LK(slot), s);
      localStorage.setItem(SV + '-meta', JSON.stringify(metas));
    } catch {
      if (!cloud && !V.full) {
        V.full = 1;
        toast('이 브라우저에 저장할 공간이 부족합니다.');
      }
    }
    if (cloud && (force || at - dirtyAt > 25e3)) {
      dirtyAt = at;
      cSave(slot, at, metas[slot], s);
    }
  }
  // 계정 저장은 문서 하나의 한도를 넘지 않도록 9만 자씩 나눈다. 본문을 먼저, 목록(m)이 든 첫 문서를 마지막에 쓴다
  let cq = Promise.resolve();
  const PZ = 9e4;
  function cSave(n, at, m, s) {
    const k = Math.ceil(s.length / PZ);
    cq = cq
      .then(async () => {
        for (let i = k - 1; i >= 0; i--)
          await cloud
            .doc(i ? n + '-' + i : n)
            .set({ at, ...(i ? {} : { m, k }), s: s.slice(i * PZ, (i + 1) * PZ) });
      })
      .catch(() => {});
  }
  async function cLoad(n) {
    const d = await cloud.doc(n).get();
    if (!d?.exists) return null;
    const x = d.data();
    let s = x.s;
    for (let i = 1; i < (x.k || 1); i++) {
      const e = await cloud.doc(n + '-' + i).get();
      if (!e?.exists || e.data().at != x.at) return null;
      s += e.data().s;
    }
    return { at: x.at, s };
  }
  async function loadMeta() {
    try {
      metas = JSON.parse(localStorage.getItem(SV + '-meta')) || metas;
    } catch {}
    cloud = await H.cloud().catch(() => null);
    if (cloud)
      for (let i = 0; i < 3; i++)
        try {
          const d = await cloud.doc(i).get();
          if (d?.exists) {
            const x = d.data();
            if (x?.m && x.at > (metas[i]?.at || 0)) {
              metas[i] = x.m;
              metas[i].cl = 1;
            }
          }
        } catch {}
    if (!g) render();
  }
  async function open(n) {
    let s = null;
    try {
      s = JSON.parse(localStorage.getItem(LK(n)));
    } catch {}
    if (cloud && (!s || metas[n]?.cl))
      try {
        const x = await cLoad(n);
        if (x && x.at > (s?.at || 0)) s = JSON.parse(x.s);
      } catch {}
    if (!s?.g) {
      toast('저장된 게임을 불러오지 못했습니다.');
      return;
    }
    try {
      g = C.unpack(s.g);
      slot = n;
      V = {};
      if (Object.values(g.P).some((p) => p.fp == null || !p.cr)) {
        const G = g;
        H.src()
          .then((x) => {
            C.setFame(G, x.prof);
            if (g == G && !M) render();
          })
          .catch(() => {});
      }
      go('home');
    } catch (e) {
      g = null;
      toast('저장된 게임이 손상되어 열 수 없습니다.');
    }
  }
  addEventListener('pagehide', () => save(1));

  // ---------- 감독 순위표 ----------
  // 허브 커뮤니티와 같은 내 문서에 시즌 기록만 올린다. 점수는 읽는 쪽에서 계산한다
  async function rankPost() {
    if (!g?.rk || !g.ret) return;
    const G = g,
      e = { ...C.rankE(g), n: g.rk.n, t: g.me, at: Date.now(), ret: 1 };
    G.gid ??= 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const ok = await H.rankSave((m) => {
      m[G.gid] = e;
      const K = Object.keys(m);
      if (K.length > 6)
        for (const k of K.sort((a, b) => (+m[a]?.at || 0) - (+m[b]?.at || 0)).slice(0, K.length - 6))
          delete m[k];
    }).catch(() => false);
    if (ok) toast('최종 기록을 순위표에 올렸습니다.');
    else delete G.rk;
    if (g == G && !M) {
      save();
      render();
    }
  }
  function rankRows() {
    const R = H.rank(),
      L = [];
    for (const { u, gm } of R.rows) {
      let b = null;
      for (const k in gm) {
        const e = gm[k];
        if (!C.rankOk(e)) continue;
        const q = C.rating(e.h, e.coy);
        if (!b || q.s > b.q.s)
          b = {
            u,
            k,
            e,
            q,
            n: (typeof e.n == 'string' ? e.n.slice(0, 20) : '') || '이름 없는 감독',
            t: T[e.t] ? e.t : e.h.at(-1)[1],
          };
      }
      if (b) L.push(b);
    }
    L.sort((a, b) => b.q.s - a.q.s || b.q.n - a.q.n);
    return { R, L };
  }
  const rkBar = (q) =>
    `<ul class="rkb">${C.RP.map((l, i) => `<li><span>${l}</span>${bar((q.v[i] / C.RM[i]) * 100, q.v[i] / C.RM[i] >= 0.66 ? 'g' : q.v[i] / C.RM[i] >= 0.33 ? 'm' : 'b')}<b>${f1(q.v[i])}<small>/${C.RM[i]}</small></b></li>`).join('')}</ul>`;
  let rkT = 0;
  const rkDetail = (x) => {
    const q = x.q;
    return `<div class="rd">${rkBar(q)}<p>${q.x}</p><p class="nt">${[...x.e.h]
      .reverse()
      .map((h) => `${sea(h[0])} ${nick(h[1])} ${h[2]}-${h[3]}, ${C.RL[h[4]]}`)
      .join('<br>')}</p></div>`;
  };
  function rankList(lim) {
    const { R, L } = rankRows();
    if (!R.ready) {
      clearTimeout(rkT);
      if ((rankList.n = (rankList.n || 0) + 1) < 12)
        rkT = setTimeout(() => {
          if ($('#rkl') && !M) render();
        }, 1200);
      return '<p id="rkl">순위표를 불러오는 중입니다.</p>';
    }
    if (R.err && !L.length) return `<p id="rkl">${esc(R.err)}</p>`;
    if (!L.length)
      return '<p id="rkl">아직 올라온 기록이 없습니다. 은퇴한 첫 번째 감독이 되어 보세요.</p>';
    const me = L.findIndex((x) => x.u == R.uid),
      S = L.slice(0, lim);
    if (me >= lim) S.push(L[me]);
    const top = S.slice(0, 3),
      rest = S.slice(3);
    const podOrder = top.length >= 3 ? [1, 0, 2] : top.length == 2 ? [1, 0] : [0];
    const pod = `<div class="rkp3">${podOrder
      .map((idx) => {
        const x = top[idx],
          q = x.q,
          rk = idx + 1,
          o = V.ro == x.u,
          cls = rk == 1 ? 'p1' : rk == 2 ? 'p2' : 'p3';
        return `<button type="button" class="rkp-col ${cls}${x.u == R.uid ? ' me' : ''}" data-g="ro:${esc(x.u)}" aria-expanded="${o}">
          <span class="rkp-top">${badge(x.t)}<b>${esc(x.n)}</b><small>${esc(q.g)} · ${f1(q.s)}점</small></span>
          <span class="rkp-box"><i class="rkp-m">${rk}</i><em>${rk}위</em></span>
        </button>`;
      })
      .join('')}</div>`;
    const openTop = top.find((x) => V.ro == x.u);
    const rows = rest.length
      ? `<ol class="rkg">${rest
          .map((x) => {
            const i = L.indexOf(x),
              q = x.q,
              o = V.ro == x.u;
            return `<li class="${x.u == R.uid ? 'me' : ''}"><button type="button" data-g="ro:${esc(x.u)}" aria-expanded="${o}"><span class="rk">${i + 1}</span>${badge(x.t)}<span class="rn"><b>${esc(x.n)}</b><small>${esc(q.g)} · ${q.n}시즌 ${q.w}승 ${q.l}패 · 우승 ${q.t}회</small></span><strong>${f1(q.s)}</strong><span class="chev" aria-hidden="true">${o ? '⌄' : '›'}</span></button>${o ? rkDetail(x) : ''}</li>`;
          })
          .join('')}</ol>`
      : '';
    return `<div class="rklw" id="rkl">${pod}${openTop ? `<div class="rkp-det">${rkDetail(openTop)}</div>` : ''}${rows}</div>${L.length > lim ? `<p class="nt">모두 ${L.length}명이 참여했습니다.</p>` : ''}`;
  }
  function rankV() {
    const q = C.rating(C.rankE(g).h, g.coy || 0),
      { R, L } = rankRows(),
      i = L.findIndex((x) => x.u == R.uid),
      p = q && L.length > 1 ? Math.round((L.filter((x) => x.q.s < q.s).length / L.length) * 100) : null;
    return `<div class="g2"><section class="cd"><h3>${g.ret ? `${esc(g.name)} 감독의 최종 평점` : `${esc(g.name)} 감독의 현재 평점`}</h3>${q ? `<div class="rs0"><strong>${f1(q.s)}</strong><span>/ 100점<b>${q.g}</b></span></div><p>${q.x}${p != null ? ` 최종 기록을 올린 감독 ${L.length}명 가운데 ${p}%보다 점수가 높습니다.` : ''}</p>${rkBar(q)}` : '<p>첫 시즌을 마치면 점수가 나옵니다.</p>'}
 ${!g.ret ? `<p class="nt">은퇴하면 확정된 최종 기록이 자동으로 순위표에 올라갑니다. ${C.canRet(g) ? '구단 메뉴에서 은퇴할 수 있습니다.' : `은퇴는 다섯 번째 시즌부터 할 수 있습니다. 지금은 ${g.yr + 1}번째 시즌입니다.`}</p>` : !R.uid ? '<p class="nt">커뮤니티 연결(로그인) 상태에서만 순위표에 올릴 수 있습니다.</p>' : g.rk ? `<p class="nt">"${esc(g.rk.n)}" 이름으로 올라가 있습니다.</p><div class="bs">${btn('rkx', '순위표에서 내리기', 'gh0')}</div>` : `<label class="lb" for="rkn">순위표에 보일 이름</label><div class="bs"><input id="rkn" maxlength="20" value="${esc(V.rn ?? (R.nick || g.name))}" autocomplete="off">${btn('rkp', '최종 기록 올리기', 'go')}</div><p class="nt">이 페이지를 보는 모든 사람에게 이름과 시즌 기록이 보입니다. 나중에 내릴 수 있습니다.</p>`}</section>
 <section><h3>감독 순위표 <small>은퇴한 감독의 최종 기록, 한 사람당 가장 높은 것 하나</small></h3>${rankList(50)}</section></div><section><h3>점수 계산</h3><p class="nt">승률 35점, 우승 25점, 플레이오프 성적 15점, 시즌 목표 대비 결과 15점, 지휘한 시즌 수와 올해의 감독 수상 10점입니다. 약한 팀을 맡아 기대보다 잘하면 목표 대비 점수가 오릅니다. 시즌 도중에 맡은 팀은 맡은 뒤의 승패만 셉니다. 끝난 시즌만 반영하므로 시즌 도중에 은퇴하면 그 시즌은 빠집니다.</p></section>`;
  }

  // ---------- 뼈대 ----------
  const TABS = [
    ['home', '홈'],
    ['squad', '선수단'],
    ['tactics', '전술'],
    ['market', '이적'],
    ['training', '훈련'],
    ['league', '리그'],
    ['club', '구단'],
  ];
  const go = (t) => {
    const h = HB + (t == 'home' ? '' : '-' + t);
    if (location.hash == h) show(t);
    else location.hash = h;
  };
  function show(t) {
    tab = t == 'ranking' ? 'ranking' : TABS.some((x) => x[0] == t) ? t : 'home';
    render();
  }
  function render() {
    if (!root) return;
    const a = sh.activeElement,
      k = a ? a.dataset.g || a.id : '',
      sc = [...root.querySelectorAll('[data-sc]')].map((e) => [e.dataset.sc, e.scrollLeft, e.scrollTop]);
    if (g) root.style.setProperty('--tc', T[g.me].c), root.style.setProperty('--t2', H.c2(g.me));
    if (M) {
      drawMatch();
      return;
    }
    root.innerHTML = !g
      ? tab == 'ranking'
        ? `<div class="wrap gb" id="gmb"><div class="rkhead"><div><h2>${LN} 감독 순위표</h2><p class="nt">은퇴한 감독들의 최종 기록 순위입니다. 1·2·3위는 시상대에 오르고, 은퇴하면 자동으로 반영됩니다.</p></div>${btn('gohome', '감독 모드로 돌아가기', 'go')}</div>${rankList(50)}</div>`
        : startV()
      : head() +
        `<div class="wrap gb" id="gmb">${g.ret ? retV() : g.fired ? firedV() : V.box ? boxV(V.box) : tab == 'ranking' ? rankV() : { home, squad, tactics, market, training, league, club }[tab]()}</div>` +
        (V.ng ? negV() : V.p ? playerV() : V.ap ? apV() : '');
    const dt = V.ng && root.querySelector('.ngd');
    for (const [n, x, y] of sc) {
      const e = root.querySelector(`[data-sc="${n}"]`);
      if (e) {
        e.scrollLeft = x;
        e.scrollTop = y;
      }
    }
    if (k) {
      const e = [...root.querySelectorAll('[data-g],[id]')].find((e) => e.dataset.g == k || e.id == k);
      e?.focus({ preventScroll: true });
    }
    root.querySelectorAll('.gs').forEach((e) => {
      const a = e.querySelector('[aria-pressed=true]');
      if (a && e.scrollWidth > e.clientWidth) e.scrollLeft = Math.max(0, a.offsetLeft - e.offsetLeft - 60);
    });
    if ($('.sg')) slotLive();
    const d = root.querySelector('dialog');
    if (d && !d.open) {
      d.showModal();
      d.onclose = () => {
        if (V.ng) {
          V.ng = null;
          render();
        } else if (V.p) {
          V.p = '';
          render();
        } else if (V.ap) {
          V.ap = null;
          render();
        }
      };
      if (V.ng) {
        const l = d.querySelector('.tkl');
        l.scrollTop = 9e9;
      }
      d.onclick = (e) => {
        if (e.target == d) d.close();
      };
    }
  }
  function head() {
    const r = g.rec[g.me],
      n = g.msg.filter((m) => m.nw).length,
      c = g.club;
    return `<div class="gh"><div class="wrap"><div class="gh9">${badge(g.me)}<div><h2>${T[g.me].full}</h2><p>${esc(g.name)} 감독, ${sea(g.sy)}시즌</p></div></div>
 <dl><div><dt>성적</dt><dd>${r.w}-${r.l}</dd></div><div><dt>${confK(g.me)}</dt><dd>${rankOf(g.me)}위</dd></div><div><dt>현지 날짜</dt><dd>${+g.date.slice(5, 7)}.${+g.date.slice(8)} ${wd(g.date)}</dd></div><div><dt>운영 자금</dt><dd class="${c.cash < 0 ? 'neg' : ''}">${M1(c.cash)}</dd></div><div><dt>구단주 신뢰</dt><dd>${Math.round(g.tru)}</dd></div></dl></div>
 <nav class="wrap gt" data-sc="tab" aria-label="감독 모드 메뉴">${TABS.map(([k, l]) => `<a href="${HB}${k == 'home' ? '' : '-' + k}"${k == tab && !V.box ? ' aria-current="page"' : ''}>${l}${k == 'home' && n ? `<i>${n}</i>` : k == 'market' && g.offers.length ? `<i>${g.offers.length}</i>` : ''}</a>`).join('')}</nav></div>`;
  }

  // ---------- 시작 화면 ----------
  function startV() {
    V.md ??= 'now';
    const sl = metas
      .map((m, i) =>
        m
          ? `<li>${badge(m.me)}<div><b>${esc(m.name)} 감독</b><small>${sea(m.sy)}시즌 ${day(m.d)}, ${m.w}승 ${m.l}패</small></div>${btn('open:' + i, '이어하기', 'go')}${btn('del:' + i, V.del == i ? '정말 지우기' : '지우기', 'gh0')}</li>`
          : '',
      )
      .join('');
    return `<div class="g0"><svg viewBox="0 0 940 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="none" stroke="#fff" stroke-width="3" opacity=".3"><path d="M0 170H190V330H0M190 190A60 60 0 0 1 190 310M0 30H140A237.5 237.5 0 0 1 140 470H0M470 0V500M940 170H750V330H940M750 190A60 60 0 0 0 750 310M940 30H800A237.5 237.5 0 0 0 800 470H940"/><circle cx="470" cy="250" r="60"/></g><g fill="none" stroke="#ffd27a" stroke-width="6" stroke-linecap="round"><path d="M560 120C640 70 760 90 800 200" stroke-dasharray="2 16"/><path d="M600 390Q700 430 790 330M790 330l-26 6M790 330l-4 26"/><path d="M545 105l32 32M577 105l-32 32M640 235l32 32M672 235l-32 32"/><circle cx="585" cy="390" r="19"/><circle cx="815" cy="225" r="19"/><circle cx="700" cy="150" r="19"/></g></svg>
 <div class="wrap"><h2>감독 모드</h2><p>${LN} 구단을 맡아 전술을 짜고, 경기를 지휘하고, 트레이드와 드래프트로 팀을 키워 우승에 도전하세요. 지금 실제 로스터와 연봉, 시즌 기록에서 시작합니다.</p></div></div>
 <div class="wrap gb">${sl ? `<h3>저장된 게임</h3><ul class="sv">${sl}</ul>` : ''}
 <h3>새 게임</h3><div class="ng"><div><span class="lb">시작 시점</span>${seg(
   'md',
   [
     ['now', '오늘 순위에서 이어서'],
     ['full', '개막전부터 새로'],
   ],
   V.md,
   '시작 시점',
 )}<p class="nt">${V.md == 'now' ? '실제로 끝난 경기의 성적, 선수 기록, 부상 상황을 그대로 물려받고 남은 경기를 지휘합니다.' : `지금 로스터로 ${C.GN}경기를 처음부터 치릅니다. 부상 없이 0승 0패에서 시작합니다.`}</p></div><div><label class="lb" for="gmn">감독 이름</label><input id="gmn" maxlength="12" value="${esc(V.nm || '')}" placeholder="내 이름" autocomplete="off"></div></div>
 <span class="lb">맡을 구단</span><div class="pkg">${Object.values(T)
   .sort((a, b) => a.full.localeCompare(b.full, 'ko'))
   .map(
     (t) =>
       `<button type="button" class="pt${V.tm == t.id ? ' on' : ''}" aria-pressed="${V.tm == t.id}" style="--c:${t.c}" data-g="tm:${t.id}">${t.nick}<small>${t.city}</small></button>`,
   )
   .join('')}</div>
 <div class="nb">${btn('new', V.tm ? `${nick(V.tm)} 감독으로 시작` : '구단을 골라 주세요', 'go big', V.tm && !busy ? '' : ' disabled')}${V.err ? `<p class="neg" role="alert">${esc(V.err)}</p>` : ''}</div>
 <h3>감독 순위표</h3>${rankList(10)}<p class="nt">게임 안의 결과는 모두 가상이며 허브의 실제 순위와 기록에는 영향을 주지 않습니다. ${KBL ? '능력치는 이번 시즌 모든 경기의 박스스코어로 계산했습니다. 보수는 구단별 상위 선수와 총액만 공개돼 있어 나머지 선수의 보수, 모든 선수의 계약 기간, 일부 선수의 나이와 군 복무 여부는 추정입니다.' : '능력치는 이번 시즌과 지난 시즌 기록으로 계산했습니다.'} 드래프트 지명권은 모든 구단이 자기 것을 가진 상태에서 시작하고, 빈자리를 채우는 일부 자유계약 선수와 다음 해부터의 신인은 가상 인물입니다.</p></div>`;
  }
  async function newGame() {
    if (!V.tm || busy) return;
    busy = true;
    V.nm = $('#gmn')?.value.trim() || V.nm || '';
    toast('구단 자료를 준비하는 중입니다.');
    try {
      const src = await H.src();
      if (
        KBL
          ? !src.k || src.roster.length < 150 || src.games.length < 200
          : src.players.length < 300 || src.games.length < 1000
      )
        throw Error('low');
      let n = metas.findIndex((m) => !m);
      if (n < 0) n = metas.reduce((b, m, i) => (m.at < metas[b].at ? i : b), 0);
      if (metas[n] && V.ow != n) {
        V.ow = n;
        V.err = `저장 칸 3개가 모두 찼습니다. 한 번 더 누르면 가장 오래된 게임(${nick(metas[n].me)})을 덮어씁니다.`;
        busy = false;
        render();
        return;
      }
      g = C.create(src, V.tm, V.md, V.nm || '나');
      slot = n;
      V = {};
      busy = false;
      save(1);
      go('home');
      scrollTo(0, 0);
    } catch (e) {
      console.error(e);
      busy = false;
      V.err = '아직 선수 자료를 다 받지 못했습니다. 몇 초 뒤에 다시 눌러 주세요.';
      render();
    }
  }

  // 플레이오프에서 아직 떨어지지 않았는지
  function alive() {
    const P = g.po;
    if (!P) return true;
    const L = P.s.filter((x) => x.h == g.me || x.a == g.me),
      i = P.seed[C.conf(g.me)].indexOf(g.me);
    if (!L.length) return i < 6 && P.r == 0;
    const z = L.at(-1);
    return !z.win || z.win == g.me || (z.r == 0 && z.k == 'A' && P.r == 0);
  }
  // ---------- 홈 ----------
  function home() {
    if (g.ph == 'off') return offV();
    const x = nextG();
    const Q = C.pressQ(g);
    return `${Q ? `<section class="cd prs"><h3>기자회견</h3><p class="pq">"${esc(tnm(Q.q))}"</p><div class="to">${Q.a.map(([t, d], n) => btn('prs:' + n, `<b>"${t}"</b><small>${d}</small>`)).join('')}</div></section>` : ''}<div class="g2"><div>${x ? matchCard(x) : `<section class="cd"><h3>플레이오프</h3><p>${alive() ? '다음 상대가 정해지기를 기다리고 있습니다. 그동안 선수들의 체력을 회복합니다.' : '우리 팀의 시즌은 끝났습니다. 남은 플레이오프를 진행하면 시즌 결산으로 넘어갑니다.'}</p><div class="bs">${alive() ? btn('sim:next', '다음 경기 날까지 진행', 'go big') : btn('sim:end', '시즌 결산까지 진행', 'go')}</div></section>`}${g.ph == 'playoffs' ? bracket() : ''}
 <section><h3>구단주 과제 <small>${day(g.club.tu)}까지</small></h3>${tasks()}</section><section><h3>최근 경기</h3>${recent()}</section></div><div><section><h3>받은 편지함</h3>${inbox()}</section></div></div>`;
  }
  const tasks = () =>
    `<ul class="tk">${g.club.task.map((t) => `<li class="${t.ok ? 'ok' : ''}"><div><b>${esc(t.l)}</b><small>보상 ${M1(t.rw)}, 구단주 신뢰 상승</small></div><span>${t.ok ? '완료' : `${Math.min(t.v, t.n)}/${t.n}`}</span>${bar((t.v / t.n) * 100, t.ok ? 'g' : 'a')}</li>`).join('')}</ul>`;
  function recent() {
    const L = g.S.filter((x) => x.f && (x.h == g.me || x.a == g.me))
      .slice(-5)
      .reverse();
    return L.length
      ? `<ul class="rl">${L.map((x) => {
          const q = gmOf(x, g.me);
          return `<li><span>${day(x.d)}</span>${badge(q.o)}<span>${q.home ? '홈' : '원정'} ${nick(q.o)}${x.po ? `<small>${esc(x.po)}</small>` : ''}</span><b class="${q.w ? 'w' : ''}">${q.w ? '승' : '패'}</b><em>${q.a}-${q.b}</em></li>`;
        }).join('')}</ul>${g.lastBox ? btn('box', '지난 경기 기록 보기', 'gh0') : ''}`
      : '<p class="nt">아직 치른 경기가 없습니다.</p>';
  }
  const tnm = (x) =>
    x.replace(/\b([A-Z]{3})\b(이\(가\)|와\(과\))?/g, (_, t, j) =>
      !T[t] ? _ : j == '이(가)' ? josa(nick(t), '이', '가') : j ? josa(nick(t), '과', '와') : nick(t),
    );
  function inbox() {
    const L = g.msg.slice(0, V.mm ? 60 : 9);
    const K = { boss: '구단주', inj: '의료', deal: '이적', dev: '훈련', talk: '면담', news: '리그' };
    return `<ul class="ib">${L.map((m) => `<li class="${m.nw ? 'nw' : ''}"><small>${K[m.k] || ''}, ${day(m.d)}</small><b>${esc(m.t)}</b><p>${esc(tnm(m.x))}</p>${m.act?.t == 'ap' && g.P[m.act.p] && g.P[m.act.p].t != g.me ? btn('ap:' + m.act.p, '영입 시도', 'gh0') : ''}${m.act?.t == 'go' ? btn('goto:' + m.act.v, '보러 가기', 'gh0') : ''}${m.act?.t == 'offer' && g.offers.some((o) => o.i == m.act.o) ? btn('mk:offers', '제안 보기', 'gh0') : ''}${m.act?.t == 'ext' && !m.done && g.P[m.act.p] && canExt(g.P[m.act.p]) ? `<div class="bs">${btn('ng:ext:' + m.act.p + ':' + m.i, '협상하기', 'gh0')}${btn('xno:' + m.i, '거절하기', 'gh0')}</div>` : ''}${m.act?.t == 'talk' && !m.done && g.P[m.act.p]?.t == g.me ? `<div class="bs">${btn('talk:' + m.i + ':role', '출전 시간 약속', 'gh0')}${btn('talk:' + m.i + ':wait', '이해를 구하기', 'gh0')}${btn('talk:' + m.i + ':no', '단호하게 거절', 'gh0')}</div>` : ''}</li>`).join('')}</ul>${g.msg.length > 9 ? btn('mm', V.mm ? '접기' : '더 보기', 'gh0') : ''}`;
  }
  function keyMen(t, n) {
    return C.roster(g, t)
      .filter((p) => C.healthy(g, p))
      .slice(0, n);
  }
  function advice(o) {
    const L = keyMen(o, 8),
      A = mine()
        .filter((p) => C.healthy(g, p))
        .slice(0, 8),
      av = (a, k) => a.reduce((s, p) => s + p.a[k], 0) / a.length,
      out = [];
    if (av(L, 't3') > av(A, 't3') + 5 && av(L, 'thr') > 58)
      out.push(['상대는 3점이 강합니다. 스위치 수비가 잘 맞습니다.', 'def', 'switch']);
    else if (L.some((p) => C.isC(p) && p.a.ins > 72 && p.a.use > 60))
      out.push(['상대 센터의 골밑 공격이 위협적입니다. 드롭이나 지역 방어를 생각해 보세요.', 'def', 'drop']);
    if (av(L, 'hnd') < 52)
      out.push(['상대는 턴오버가 많은 편입니다. 전면 압박이 통할 수 있습니다.', 'def', 'press']);
    if (av(A, 'thr') > av(L, 'def') - 4 && av(A, 't3') > 64)
      out.push(['우리 슈터들의 감각이 좋습니다. 3점 위주 공격을 추천합니다.', 'off', 'three']);
    else if (av(A, 'pas') > 50)
      out.push(['패스가 좋은 선수가 많습니다. 볼 무브먼트로 수비를 흔들 수 있습니다.', 'off', 'move']);
    else out.push(['중심 선수에게 공격을 맡기는 편이 효율적입니다.', 'off', 'star']);
    const t = A.filter((p) => p.e < 74);
    if (t.length)
      out.push([
        `${t.slice(0, 3).map(last).join(', ')}의 체력이 떨어져 있습니다. 출전 시간을 줄여 주세요.`,
        '',
        '',
      ]);
    return out.slice(0, 3);
  }
  function matchCard(x) {
    const q = gmOf(x, g.me),
      o = q.o,
      wp = C.winP(g, x.h, x.a),
      my = x.h == g.me ? wp : 1 - wp,
      td = x.d == g.date,
      rO = g.rec[o],
      n = C.dayDiff(g.date, x.d),
      side = (t) =>
        `<div class="sd" style="--c:${T[t].c}">${badge(t)}<b>${nick(t)}</b><small>${g.rec[t].w}승 ${g.rec[t].l}패</small></div>`;
    return `<section class="mc"><h3>${td ? '오늘 경기' : `${n}일 뒤 경기`} <small>${day(x.d)} ${wd(x.d)}요일, ${q.home ? '홈' : '원정'}${x.po ? ', ' + esc(x.po) : ''}</small></h3><div class="vs">${side(g.me)}<div class="wp"><strong>${Math.round(my * 100)}<i>%</i></strong><small>승리 확률</small></div>${side(o)}</div><div class="wb" aria-hidden="true"><i style="width:${my * 100}%;background:${T[g.me].c}"></i><i style="width:${100 - my * 100}%;background:${T[o].c}"></i></div>
 <div class="km"><div><h4>우리 핵심 선수</h4>${keyMen(g.me, 3)
   .map((p) => `<div>${ov(p.o)}${pn(p)}<small>체력 ${Math.round(p.e)}</small></div>`)
   .join('')}</div><div><h4>상대 핵심 선수</h4>${keyMen(o, 3)
   .map((p) => `<div>${ov(p.o)}${pn(p)}<small>${f1(pg(p, 'pts'))}점</small></div>`)
   .join('')}</div></div>
 <div class="bs">${btn('tq:opp', '상대 분석 보기', 'gh1')}${btn('tq:fit', '라인업 궁합 보기', 'gh1')}</div><h4>코치진 의견</h4><ul class="ad">${advice(
   o,
 )
   .map(
     ([t, k, v]) =>
       `<li><span>${esc(t)}</span>${k ? (g.tac[k] == v ? '<em>적용 중</em>' : btn(`tac:${k}:${v}`, '적용', 'gh0')) : btn('tab:tactics', '조정', 'gh0')}</li>`,
   )
   .join('')}</ul>
 <div class="bs">${td ? btn('play', '경기 시작', 'go big') + btn('quick', '결과만 보기', 'gh1') : btn('sim:next', `경기 날까지 진행`, 'go big')}<label class="sm"><span>자동 진행</span><select id="gsim"><option value="">기간 선택</option><option value="7">1주일</option><option value="30">한 달</option>${g.ph == 'season' && g.date < C.DEADLINE(g) ? '<option value="dl">트레이드 마감일까지</option>' : ''}<option value="end">${g.ph == 'playoffs' ? '시즌 결산까지' : '정규시즌 끝까지'}</option></select></label></div></section>`;
  }

  // ---------- 선수단 ----------
  const SQ = [
    ['o', '능력치'],
    ['age', '나이'],
    ['pt', '잠재력'],
    ['e', '체력'],
    ['mo', '기분'],
    ['pts', '득점'],
    ['reb', '리바운드'],
    ['ast', '어시스트'],
    ['min', '출전'],
    ['sal', '연봉'],
  ];
  function squad() {
    V.sq ??= 'list';
    const n = mine().filter((p) => !C.extWhy(g, p)).length;
    return (
      seg(
        'sq',
        [
          ['list', '선수 명단'],
          ['cap', '샐러리캡'],
          ['ext', `연장 계약 ${n}`],
        ],
        V.sq,
        '선수단 메뉴',
      ) + { list: listV, cap: capV, ext: extV }[V.sq]()
    );
  }
  function listV() {
    V.sk ??= 'o';
    const d = (p) =>
        ({ o: p.o, age: C.ageOn(p, g.date), pt: p.pt, e: p.e, mo: p.mo, sal: p.sal[0] || 0 })[V.sk] ??
        pg(p, V.sk),
      L = mine().sort((a, b) => d(b) - d(a)),
      v = C.pay(g, g.me),
      K = C.capFor(g.yr);
    return `<h3>선수단 ${L.length}명 <small>${KBL ? '국내 선수' : '정식 계약'} ${C.std(g, g.me)}명, ${KBL ? '보수 총액' : '총연봉'} ${M1(v)}</small></h3><p class="nt">${KBL ? (v > K.cap ? `샐러리캡을 ${M1(v - K.cap)} 넘었습니다. 시즌이 끝나면 초과금의 일부를 기금으로 냅니다. 예상액은 ${M1(C.taxBill(g, v))}입니다.` : `샐러리캡까지 ${M1(K.cap - v)} 남았습니다. 외국인과 아시아쿼터 선수는 캡에 들어가지 않습니다.`) : v > K.a2 ? '2차 에이프런을 넘었습니다. 영입과 트레이드에 가장 강한 제한을 받습니다.' : v > K.a1 ? '1차 에이프런을 넘어 트레이드에서 보낸 연봉보다 더 받을 수 없습니다.' : v > K.tax ? `사치세 구간입니다. 사치세 예상액은 ${M1(C.taxBill(g, v))}입니다.` : v > K.cap ? `샐러리캡을 넘었지만 사치세까지 ${M1(K.tax - v)} 남았습니다.` : `샐러리캡까지 ${M1(K.cap - v)} 남았습니다.`} 이름을 누르면 자세한 능력치를 보고 면담, 개인 훈련, 방출을 할 수 있습니다.</p>
 <div class="scroll" data-sc="sq"><table class="gl"><thead><tr><th class="name">선수</th>${SQ.map(([k, l]) => `<th aria-sort="${V.sk == k ? 'descending' : 'none'}">${btn('sk:' + k, l, '', V.sk == k ? ' data-on' : '')}</th>`).join('')}</tr></thead><tbody>${L.map(
   (p) => {
     const m = moodL(p.mo);
     return `<tr><td class="name"><div class="pc">${jer(p, 30)}${pn(p, `${posK(p)}, ${C.arch(p).join(', ')}`)}</div></td><td>${ov(p.o)}</td><td>${C.ageOn(p, g.date)}</td><td>${Math.round(p.pt)}</td><td>${bar(p.e, '', '체력 ' + Math.round(p.e))}</td><td class="t md ${m[1]}">${m[0]}</td><td>${f1(pg(p, 'pts'))}</td><td>${f1(pg(p, 'reb'))}</td><td>${f1(pg(p, 'ast'))}</td><td>${f1(pg(p, 'min'))}</td><td>${p.tw ? '투웨이' : MP(p, p.sal[0]) + `<small>${yrs(p)}년</small>`}</td></tr>`;
   },
 ).join('')}</tbody></table></div>`;
  }
  function playerV() {
    const p = g.P[V.p];
    if (!p) {
      V.p = '';
      return '';
    }
    const my = p.t == g.me,
      fa = !p.t,
      m = moodL(p.mo),
      A = C.AT,
      S = p.s,
      pc = (a, b) => (S[C.SI[b]] ? f1((S[C.SI[a]] / S[C.SI[b]]) * 100) + '%' : '-'),
      cd = p.tk && C.dayDiff(p.tk, g.date) < 7;
    return `<dialog class="pd" aria-label="${esc(p.n)}"><div class="ph0" style="--c:${p.t ? T[p.t].c : '#4a4a52'}">${jer(p, 76)}<div><h3>${esc(p.n)}</h3><p>${p.t ? T[p.t].full : '자유계약 선수'}, ${posK(p)}, ${p.cm}cm, ${C.ageOn(p, g.date)}세${p.fic ? ', 가상 선수' : ''}</p><p>${C.arch(p).join(', ')}, 이름값 ${C.FL(p)}</p></div><div class="po"><strong>${p.o}</strong><small>잠재력 ${Math.round(p.pt)}</small></div><button type="button" class="x" data-g="pclose" aria-label="닫기">×</button></div><div class="pb">
 ${p.inj ? `<p class="neg">${esc(p.inj.l)}, ${day(p.inj.u)} 복귀 예정</p>` : ''}<dl class="ps"><div><dt>득점</dt><dd>${f1(pg(p, 'pts'))}</dd></div><div><dt>리바운드</dt><dd>${f1(pg(p, 'reb'))}</dd></div><div><dt>어시스트</dt><dd>${f1(pg(p, 'ast'))}</dd></div><div><dt>야투</dt><dd>${pc('fgm', 'fga')}</dd></div><div><dt>3점</dt><dd>${pc('tpm', 'tpa')}</dd></div><div><dt>경기</dt><dd>${S[0]}</dd></div></dl>
 <ul class="at">${A.map((k) => `<li><span>${C.AN[k]}</span>${bar(p.a[k], p.a[k] >= 78 ? 'g' : p.a[k] < 45 ? 'b' : 'm')}<b>${p.a[k]}</b></li>`).join('')}</ul>
 ${p.gl ? '<p class="ct"><b>' + C.DL + '에서 뛰는 중입니다.</b> ' + LN + ' 경기에는 나오지 않습니다.</p>' : ''}${C.rumor(g, p.i) ? `<p class="adp">${C.rumor(g, p.i).k == 'd' ? '소속 팀에 이적을 요구했습니다.' : '트레이드 소문이 도는 선수입니다.'}</p>` : ''}${p.td ? '<p class="adp">우리 팀에 이적을 요구하고 있습니다.</p>' : ''}<p class="ct">${
   fa
     ? `요구 연봉 ${MP(p, C.ask(g, p))}`
     : p.tw
       ? '투웨이 계약'
       : `계약: ${p.sal
           .map((v, i) =>
             v > 0
               ? `${sea(g.sy + i)} ${MP(p, v)}${p.opt[i] == 'P' ? ' (선수 옵션)' : p.opt[i] == 'T' ? ' (팀 옵션)' : ''}`
               : '',
           )
           .filter(Boolean)
           .join(', ')}`
 }</p>
 ${((c) => (c[0] ? `<p class="ct">통산 ${c[0].toLocaleString()}경기 ${c[1].toLocaleString()}점 ${c[2].toLocaleString()}리바운드 ${c[3].toLocaleString()}어시스트</p>` : ''))(p.cr ? C.car(p) : [0])}${
   p.aws
     ? `<p class="ct">게임 속 수상: ${Object.entries(p.aws)
         .map(([k, y]) => `${C.HN[k] || k}${y.length > 1 ? ` ${y.length}회` : ` (${sea(y[0])})`}`)
         .join(', ')}</p>`
     : ''
 }${
   p.lg?.length
     ? `<details><summary>시즌별 기록</summary><div class="scroll"><table class="gl"><thead><tr><th class="name">시즌</th><th>경기</th><th>득점</th><th>리바</th><th>어시</th><th>능력치</th></tr></thead><tbody>${[
         ...p.lg,
       ]
         .reverse()
         .map(
           (x) =>
             `<tr><td class="name">${sea(x[0])} ${x[1] ? badge(x[1]) : ''}</td><td>${x[2]}</td><td>${x[3]}</td><td>${x[4]}</td><td>${x[5]}</td><td>${x[6]}</td></tr>`,
         )
         .join('')}</tbody></table></div></details>`
     : ''
 }${my && !p.tw ? `<p class="ct">예상 시장가치: 연 ${M1(C.market(g, p).v)} <small>적정 범위 ${rng(C.market(g, p))}</small></p>` : ''}${
   my
     ? `<p class="ct">기분 <b class="md ${m[1]}">${m[0]}</b>, 체력 ${Math.round(p.e)}</p><div class="bs">${btn('tp:praise', '칭찬하기', 'gh1', cd ? ' disabled' : '')}${btn('tp:role', '출전 시간 늘리기로 약속', 'gh1', cd ? ' disabled' : '')}${btn('star:' + p.i, g.tac.star == p.i ? '에이스 해제' : '에이스로 지정', 'gh1')}</div>${cd ? '<p class="nt">면담은 한 선수와 일주일에 한 번 할 수 있습니다.</p>' : ''}
 <label class="sm"><span>개인 훈련</span><select id="gind"><option value="">팀 훈련만</option>${['ins', 'thr', 'ft', 'use', 'pas', 'hnd', 'reb', 'def', 'stl', 'blk', 'sta'].map((k) => `<option value="${k}"${g.tr.ind[p.i] == k ? ' selected' : ''}>${C.AN[k]}</option>`).join('')}</select></label><div class="bs">${canExt(p) ? btn('ng:ext:' + p.i, '연장 계약 제안', 'gh1') : ''}${p.gl || glOk(p) ? btn('gl:' + p.i, p.gl ? LN + '로 불러올리기' : C.DL + '로 보내기', 'gh1') : ''}${btn('fnd:' + p.i, '트레이드 상대 찾기', 'gh1')}${btn('cut:' + p.i, V.cut == p.i ? `정말 방출하기${p.tw ? '' : ' (남은 연봉은 계속 지급)'}` : '방출', 'gh0')}</div>`
     : fa
       ? `<div class="bs">${g.ph == 'off' ? (g.fo.st == 'fa' && !g.fo.of[p.i]?.no ? btn('ng:off:' + p.i, '협상 시작', 'go') : '') : btn('ng:fa:' + p.i, '협상 시작', 'go')}${btn('wl:' + p.i, g.wl?.[p.i] ? '관심 선수에서 빼기' : '관심 선수로 담기', 'gh1')}</div>`
       : `<div class="bs">${btn('ap:' + p.i, '영입 시도', 'go')}${btn('want:' + p.i, '직접 트레이드 짜기', 'gh1')}${btn('wl:' + p.i, g.wl?.[p.i] ? '관심 선수에서 빼기' : '관심 선수로 담기', 'gh1')}</div>`
 }</div></dialog>`;
  }

  // ---------- 전술 ----------
  const SPOT = [
    [50, 82],
    [20, 64],
    [80, 64],
    [30, 30],
    [62, 26],
  ];
  const FG = { 'A+': 'g', A: 'g', B: 'm', C: 'b', D: 'b' },
    fgr = (f) => `<b class="fgr ${FG[f.g]}">${f.g}</b>`,
    fl5 = (it) =>
      it.length
        ? `<ul class="fi">${it.map(([k, t]) => `<li class="${k ? 'g' : 'b'}"><b>${k ? '장점' : '약점'}</b>${esc(t)}</li>`).join('')}</ul>`
        : '<p class="nt">눈에 띄는 장점이나 약점이 없는 조합입니다.</p>';
  function tactics() {
    V.tq ??= 'set';
    return (
      seg(
        'tq',
        [
          ['set', '전술과 출전 시간'],
          ['fit', '라인업 궁합'],
          ['opp', '상대 분석'],
        ],
        V.tq,
        '전술 메뉴',
      ) + { set: tacV, fit: fitV, opp: oppV }[V.tq]()
    );
  }
  function fitV() {
    const st = C.myPlan(g).st,
      f = C.fit(g, st),
      D = C.duoOf(g),
      pr = [];
    for (let i = 0; i < 5; i++)
      for (let j = i + 1; j < 5; j++) pr.push([st[i], st[j], D[C.dk(st[i], st[j])] || 0]);
    pr.sort((a, b) => b[2] - a[2]);
    const nm = (ids) => ids.map((i) => esc(g.P[i] ? last(g.P[i]) : '떠난 선수')).join(', '),
      F = Object.entries(g.fv || {})
        .filter(([, v]) => v[0] >= 12)
        .sort((a, b) => b[1][0] - a[1][0])
        .slice(0, 10);
    return `<p class="nt">같은 능력치라도 조합에 따라 결과가 달라집니다. 슈터, 패스, 골밑 수비, 키를 함께 보고, 오래 함께 뛴 선수끼리는 호흡이 좋아집니다. 경기 중에도 지금 뛰는 5명의 궁합이 그대로 반영됩니다.</p><div class="g2"><div><section><h3>선발 5명의 궁합 ${fgr(f)}</h3><div class="f5">${st.map((i) => `<div>${jer(g.P[i], 44)}<b>${esc(last(g.P[i]))}</b></div>`).join('')}</div>${fl5(f.it)}</section>
 <section><h3>코치가 추천하는 조합</h3><ul class="fb">${C.best5(g)
   .map((b) => {
     const on = b.ids.every((i) => st.includes(i));
     return `<li>${fgr(b.f)}<div><b>${nm(b.ids)}</b><small>${
       b.f.it
         .filter((x) => x[0])
         .map((x) => esc(x[1]))
         .slice(0, 2)
         .join(', ') || '능력치가 가장 좋은 조합입니다'
     }</small></div>${on ? '<span>현재 선발</span>' : btn('f5:' + b.ids.join('.'), '선발로', 'gh1')}</li>`;
   })
   .join('')}</ul></section></div>
 <div><section><h3>함께 뛴 시간</h3><ul class="du">${pr.map(([a, b, m]) => `<li><span>${nm([a, b])}</span>${bar(Math.min(100, m / 9), m >= 500 ? 'g' : m >= 200 ? 'm' : 'b')}<b>${Math.round(m)}분</b></li>`).join('')}</ul></section></div></div>
 <section><h3>이번 시즌 5인 조합 기록</h3>${
   F.length
     ? `<div class="scroll" data-sc="fv"><table class="gl"><thead><tr><th class="name">조합</th><th>시간</th><th>득점</th><th>실점</th><th>${C.GM0}분당 점수 차</th></tr></thead><tbody>${F.map(
         ([k, v]) => {
           const n = ((v[1] - v[2]) / v[0]) * C.GM0;
           return `<tr><td class="name wrp">${nm(k.split('.'))}</td><td>${Math.round(v[0])}분</td><td>${v[1]}</td><td>${v[2]}</td><td class="${n < 0 ? 'neg' : ''}"><b>${n > 0 ? '+' : ''}${f1(n)}</b></td></tr>`;
         },
       ).join('')}</tbody></table></div>`
     : '<p class="nt">경기를 치르면 조합별 기록이 쌓입니다.</p>'
 }</section>`;
  }
  // 상대 분석
  function oppV() {
    const x = nextG();
    if (!x) return '<p>다음 상대가 정해지면 분석이 나옵니다.</p>';
    const t = x.h == g.me ? x.a : x.h,
      rk = C.scoutT(g, t),
      mr = C.scoutT(g, g.me),
      pl = C.aiPlan(g, t, x),
      mp = C.myMp(g, t),
      L = C.roster(g, t)
        .filter((p) => C.healthy(g, p))
        .slice(0, 8),
      man = !!g.mp?.man,
      hi = KBL ? 3 : 8,
      lo = KBL ? 8 : 23,
      K = Object.keys(C.SK).sort((a, b) => rk[a] - rk[b]),
      my = mine()
        .filter((p) => C.healthy(g, p))
        .slice(0, 10),
      q = mp && g.P[mp.by],
      z = mp && g.P[mp.ace],
      md = q && z ? C.mdOf(q, z) : 0,
      sm = V.ts && V.ts.k == x.d + t ? V.ts : null;
    return `<h3>${badge(t)} ${T[t].full} <small>${day(x.d)} ${x.h == g.me ? '홈' : '원정'}${x.po ? ', ' + esc(x.po) : ''}</small></h3>${pl.ad ? `<p class="adp">상대가 지난 경기 패배 뒤 전술을 바꿨습니다. ${C.TAC.off[pl.tac.off][0]} 공격으로 나오고, 수비는 ${C.TAC.def[pl.tac.def][0]}일 것 같습니다.</p>` : `<p class="nt">예상 전술: ${C.TAC.off[pl.tac.off][0]} 공격, 수비는 ${C.TAC.def[pl.tac.def][0]}. ${x.po ? '플레이오프에서는 진 팀이 다음 경기에 전술을 바꿔 옵니다.' : ''}</p>`}
 <div class="g2"><div><section><h3>강점과 약점 <small>${C.TEAMS.length}개 구단 중 순위</small></h3><ul class="rkl">${K.map((k) => `<li class="${rk[k] <= hi ? 'g' : rk[k] >= lo ? 'b' : ''}"><span>${C.SK[k]}</span>${bar(((C.TEAMS.length + 1 - rk[k]) / C.TEAMS.length) * 100, rk[k] <= hi ? 'g' : rk[k] >= lo ? 'b' : 'm')}<b>${rk[k]}위</b><small>우리 ${mr[k]}위</small></li>`).join('')}</ul></section></div>
 <div><section><h3>에이스 막기</h3>${
   z
     ? `<div class="bs">${seg(
         'mpm',
         [
           [0, '코치에게 맡기기'],
           [1, '직접 정하기'],
         ],
         man ? 1 : 0,
         '수비 지정 방식',
       )}</div><div class="mpx"><label>막을 선수<select id="mpace"${man ? '' : ' disabled'}>${L.map((p) => `<option value="${p.i}"${p.i == mp.ace ? ' selected' : ''}>${esc(p.n)} (${p.o})</option>`).join('')}</select></label><label>전담 수비수<select id="mpby"${man ? '' : ' disabled'}><option value="">지정 안 함</option>${my.map((p) => `<option value="${p.i}"${p.i == mp.by ? ' selected' : ''}>${esc(p.n)} (수비 ${p.a.def}, ${p.cm}cm)</option>`).join('')}</select></label></div><p class="md ${md > 0.008 ? 'g' : md < -0.004 ? 'b' : ''}">${q ? (md > 0.008 ? '잘 맞는 상대입니다. 에이스의 슛 성공률이 떨어집니다.' : md < -0.004 ? `막기 힘든 상대입니다.${Math.abs(z.cm - q.cm) > 10 ? ' 키 차이가 큽니다.' : ''}` : '무난한 상대입니다.') : '모두가 나눠 막습니다.'}</p><p class="nt">전담 수비수는 체력이 더 떨어지고 파울도 늘기 쉽습니다.</p><h4>더블팀</h4>${seg(
         'mpd',
         [
           [0, '안 함'],
           [1, '필요할 때'],
           [2, '항상'],
         ],
         mp.dbl,
         '더블팀',
       )}<p class="nt">${['일대일로 막습니다.', '공을 오래 잡으면 둘이 막습니다. 에이스의 슛은 줄지만 다른 선수에게 기회가 조금 납니다.', '에이스에게 공이 가는 것부터 막습니다. 패스와 동료의 슛이 좋은 팀에게는 역효과가 납니다.'][mp.dbl]}</p>`
     : ''
 }</section></div></div>
 <section><h3>모의 경기</h3><p class="nt">지금 전술, 명단, 수비 지정 그대로 120번 겨뤄 봅니다. 설정을 바꿔 가며 비교해 보세요.</p><div class="bs">${btn('tsim', '120번 돌려 보기', 'go')}</div>${sm ? `<dl class="ps"><div><dt>승률</dt><dd>${Math.round(sm.r.w * 100)}%</dd></div><div><dt>평균 점수 차</dt><dd>${sm.r.d > 0 ? '+' : ''}${f1(sm.r.d)}</dd></div><div><dt>상대 에이스 득점</dt><dd>${f1(sm.r.ac)}</dd></div>${sm.o ? `<div><dt>직전 결과</dt><dd class="w">${Math.round(sm.o.w * 100)}%, ${sm.o.d > 0 ? '+' : ''}${f1(sm.o.d)}</dd></div>` : ''}</dl><p class="nt">120번이라 승률은 9%포인트쯤 오차가 있을 수 있습니다.</p>` : ''}</section>
 <section><h3>주요 선수</h3><ul class="srl op">${L.slice(0, 6)
   .map((p) => {
     const a = p.a,
       w = [
         ['3점', a.thr >= 62 && a.t3 >= 60],
         ['골밑 공격', a.ins >= 78],
         ['패스', a.pas >= 70],
         ['수비', a.def >= 72],
         ['블록', a.blk >= 70],
         ['리바운드', a.reb >= 75],
       ]
         .filter((x) => x[1])
         .map((x) => x[0]);
     return `<li>${jer(p, 34)}${pn(p, `${posK(p)}, ${f1(pg(p, 'pts'))}점 ${f1(pg(p, 'reb'))}리바운드 ${f1(pg(p, 'ast'))}어시스트`)}${ov(p.o)}<span>${w.length ? '조심할 것: ' + w.join(', ') : a.def < 56 ? '수비가 약합니다' : '무난합니다'}</span></li>`;
   })
   .join('')}</ul></section>`;
  }
  function tacV() {
    const P = C.myPlan(g),
      st = P.st.map((i) => g.P[i]).sort((a, b) => a.cm - b.cm),
      L = mine(),
      t = g.tac,
      tot = Object.values(g.ln.mn).reduce((a, b) => a + b, 0),
      opt = (k, O) =>
        `<div class="to">${Object.entries(O)
          .map(([v, [l, d]]) =>
            btn(
              `tac:${k}:${v}`,
              `<b>${l}</b>${d ? `<small>${d}</small>` : ''}`,
              '',
              ` aria-pressed="${t[k] == v}"`,
            ),
          )
          .join('')}</div>`;
    return `<div class="g2 tg"><div><section><h3>선발 라인업</h3><div class="ct5"><svg viewBox="0 0 500 430" aria-hidden="true"><rect width="500" height="430" fill="#d9a566"/><g fill="none" stroke="#fff" stroke-width="3"><path d="M170 0V190H330V0M190 190A60 60 0 0 0 310 190M30 0V140A237.5 237.5 0 0 0 470 140V0M0 428H500M190 430A60 60 0 0 1 310 430"/><circle cx="250" cy="52" r="8"/><path d="M220 40H280"/></g></svg>${st.map((p, i) => `<button type="button" style="left:${SPOT[i][0]}%;top:${SPOT[i][1]}%" data-g="sw:${p.i}" aria-pressed="${V.sw == p.i}">${jer(p, 46)}<b>${esc(last(p))}</b><small>${p.o}${t.star == p.i ? ', 에이스' : ''}</small></button>`).join('')}</div><p class="nt">${V.sw ? `${esc(last(g.P[V.sw]))} 대신 나갈 선수를 아래 명단에서 고르세요.` : '선발 선수를 누른 뒤 아래 명단에서 바꿀 선수를 고르세요.'}</p></section>
 <section class="rt"><h3>출전 시간 <small>합계 ${g.ln.slot ? C.TM : tot}분 / ${C.TM}분</small></h3><div class="bs">${seg(
   'auto',
   [
     [1, '코치 추천'],
     [0, '총 시간'],
     [2, '시간대별 명단'],
   ],
   g.ln.slot ? 2 : g.ln.auto ? 1 : 0,
   '출전 시간 배분',
 )}</div>${foulSeg('fr')}${g.ln.slot ? slotV(L) : ''}<ul class="mn"${g.ln.slot ? ' hidden' : ''}>${L.map(
   (p) => {
     const h = C.healthy(g, p),
       v = P.mn[p.i] || 0,
       s = P.st.includes(p.i);
     return `<li class="${h ? '' : 'off'}">${ov(p.o)}${V.sw && !s && h ? btn('in:' + p.i, `${esc(p.n)}<small>선발로</small>`, 'pn sl') : pn(p, `${posK(p)}${s ? ', 선발' : ''}, 체력 ${Math.round(p.e)}`)}<input type="range" min="0" max="${C.GM0 - 6}" value="${v}" data-mn="${p.i}" id="mn-${p.i}" aria-label="${esc(p.n)} 출전 시간"${h ? '' : ' disabled'}><output>${h ? v + '분' : p.gl ? C.DL : '부상'}</output></li>`;
   },
 ).join('')}</ul></section></div>
 <div><section><h3>공격</h3>${opt('off', C.TAC.off)}${
   t.off == 'star'
     ? `<label class="sm"><span>에이스</span><select id="gstar">${L.slice(0, 8)
         .map((p) => `<option value="${p.i}"${t.star == p.i ? ' selected' : ''}>${esc(p.n)}</option>`)
         .join('')}</select></label>`
     : ''
 }</section><section><h3>수비</h3>${opt('def', C.TAC.def)}</section><section><h3>경기 속도</h3>${seg(
   'tac:pace',
   Object.entries(C.TAC.pace).sort((a, b) => a[0] - b[0]),
   t.pace,
   '경기 속도',
 )}<p class="nt">빠를수록 공격 횟수와 쉬운 득점이 늘지만 체력이 더 떨어집니다.</p></section><section><h3>공격 리바운드</h3>${seg(
   'tac:cr',
   Object.entries(C.TAC.cr)
     .sort((a, b) => a[0] - b[0])
     .map(([k, v]) => [k, v[0]]),
   t.cr,
   '공격 리바운드',
 )}<p class="nt">${C.TAC.cr[t.cr][1] || '상황에 따라 가담합니다.'}</p></section></div></div>`;
  }

  const foulSeg = (a) =>
    `<div class="fr"><span>파울 관리</span>${seg(
      a,
      [
        [0, '신경 안 씀'],
        [1, '보통'],
        [2, '엄격'],
      ],
      g.ln.fr ?? 1,
      '파울 관리',
    )}</div><p class="nt">${(KBL ? ['파울이 쌓여도 퇴장당할 때까지 그대로 뜁니다.', '1쿼터 2개, 2쿼터 3개, 3쿼터 4개가 되면 벤치로 불러 쉬게 합니다. 5개면 퇴장입니다.', '1·2쿼터 2개, 3쿼터 3개면 바로 빼고, 4개인 선수는 4쿼터 막판까지 아낍니다.'] : ['파울이 쌓여도 퇴장당할 때까지 그대로 뜁니다.', '1쿼터 3개, 2쿼터 4개, 3쿼터 5개가 되면 벤치로 불러 쉬게 합니다.', '1쿼터 2개, 2쿼터 3개, 3쿼터 4개면 바로 빼고, 5개인 선수는 4쿼터 막판까지 아낍니다.'])[g.ln.fr ?? 1]}</p>`;
  function slotV(L) {
    const sl = g.ln.sl,
      q = (V.qt ??= 1),
      a = q ? (q - 1) * C.QL : 0,
      n = q ? C.QL : C.GM0,
      R = Array.from({ length: n }, (_, k) => a + k),
      c = (k) => `c${k % C.QL ? '' : ' q'}`;
    return `<p class="nt">칸 하나가 1분입니다. 누르거나 옆으로 끌어서 뛸 시간을 칠하세요. 매분 5명이 되어야 하고, 넘치면 능력치가 높은 5명이, 모자라면 코치가 고른 선수가 뜁니다. 파울이 쌓이거나 지치거나 다치면 벤치에서 대신 들어가고, 괜찮아지면 명단대로 돌아옵니다. 연장전은 마지막 1분 명단으로 뜁니다.${KBL ? ' 외국인 선수는 1·4쿼터에 1명, 2·3쿼터에 2명까지 뛸 수 있습니다.' : ''}</p>
 <div class="bs">${seg(
   'qt',
   [
     [1, '1쿼터'],
     [2, '2쿼터'],
     [3, '3쿼터'],
     [4, '4쿼터'],
     [0, '전체'],
   ],
   q,
   '쿼터',
 )}</div>
 <div class="sg${q ? '' : ' all'}"><div class="sr hd"><span>선수</span><div class="sgs" aria-hidden="true">${R.map((k) => `<span class="${c(k)}">${q ? (k % C.QL) + 1 + '분' : k % C.QL ? '' : k / C.QL + 1 + '쿼터'}</span>`).join('')}</div><b>합계</b></div>${L.map(
   (p) => {
     const h = C.healthy(g, p);
     return `<div class="sr${h ? '' : ' off'}"><div class="sn">${ov(p.o)}${pn(p, `${posK(p)}${h ? '' : p.gl ? ', ' + C.DL : ', 부상'}`)}</div><div class="sgs" data-sp="${p.i}" role="group" aria-label="${esc(p.n)}">${R.map((k) => `<button type="button" class="${c(k)}" data-k="${k}"${q ? '' : ' tabindex="-1"'} aria-pressed="${sl[k].includes(p.i)}" aria-label="${((k / C.QL) | 0) + 1}쿼터 ${(k % C.QL) + 1}분"></button>`).join('')}</div><b data-sm="${p.i}"></b></div>`;
   },
 ).join(
   '',
 )}<div class="sr ft"><span>인원</span><div class="sgs">${R.map((k) => `<span class="${c(k)}" data-sc="${k}"></span>`).join('')}</div><b id="sgt"></b></div>${q ? `<div class="sr ft fz"><span>궁합</span><div class="sgs">${R.map((k) => `<span data-sf0="${k}"></span>`).join('')}</div><b></b></div>` : ''}</div><p class="nt" id="sgw" role="status"></p>
 <div class="bs">${btn('sla', '코치 추천으로 채우기', 'gh1')}${q > 1 ? btn('slc:' + q, '앞 쿼터 복사', 'gh1') : ''}${q ? btn('sle:' + q, `${q}쿼터 비우기`, 'gh0') : ''}</div>`;
  }
  // 칠하는 동안에는 전체를 다시 그리지 않고 숫자만 고친다
  function slotLive() {
    const sl = g.ln.sl;
    let t = 0,
      bad = [];
    root.querySelectorAll('[data-sm]').forEach((e) => {
      const n = sl.filter((f) => f.includes(e.dataset.sm)).length;
      e.textContent = n + '분';
      e.className = n > C.GM0 - 6 ? 'neg' : '';
    });
    sl.forEach((f, k) => {
      t += f.length;
      const P = f.map((i) => g.P[i]).filter(Boolean),
        w =
          f.length < 5
            ? `${5 - f.length}명 부족`
            : f.length > 5
              ? `${f.length - 5}명 초과`
              : KBL && C.fxN(P) > C.fxLim(((k / C.QL) | 0) + 1)
                ? '외국인 초과'
                : !P.some(C.isBig)
                  ? '빅맨 없음'
                  : !P.some(C.isG)
                    ? '가드 없음'
                    : '';
      if (w) {
        const z = bad[bad.length - 1];
        if (z && z.w == w && z.b == k - 1 && k % C.QL) z.b = k;
        else bad.push({ w, a: k, b: k });
      }
      const e = $(`span[data-sc="${k}"]`);
      if (e) {
        e.textContent = V.qt ? f.length : '';
        e.classList.toggle('bad', f.length != 5);
      }
      const z = $(`span[data-sf0="${k}"]`);
      if (z) {
        const q = P.length == 5 ? C.fit(g, f) : null;
        z.textContent = q ? q.g : '-';
        z.className = q ? FG[q.g] : '';
      }
    });
    $('#sgt').textContent = t + '/' + C.TM;
    $('#sgw').innerHTML = bad.length
      ? '확인할 시간: ' +
        bad
          .slice(0, 5)
          .map(
            (z) =>
              `<b>${((z.a / C.QL) | 0) + 1}쿼터 ${(z.a % C.QL) + 1}${z.b > z.a ? '~' + ((z.b % C.QL) + 1) : ''}분</b> ${z.w}`,
          )
          .join(', ') +
        (bad.length > 5 ? ` 외 ${bad.length - 5}곳` : '')
      : '모든 시간에 5명이 채워졌습니다.';
  }
  let pt = null;
  function slotSet(k) {
    const sl = g.ln.sl;
    for (let j = Math.min(k, pt.k); j <= Math.max(k, pt.k); j++) {
      const h = sl[j].includes(pt.i);
      if (pt.on && !h) sl[j].push(pt.i);
      else if (!pt.on && h) sl[j] = sl[j].filter((x) => x != pt.i);
      const b = pt.el.querySelector(`[data-k="${j}"]`);
      if (b) b.setAttribute('aria-pressed', pt.on);
    }
    pt.k = k;
    slotLive();
  }
  function slotDown(e) {
    const el = e.target.closest?.('[data-sp]'),
      b = e.target.closest?.('[data-k]');
    if (!el || !b || e.button) return;
    const i = el.dataset.sp,
      k = +b.dataset.k,
      on = !g.ln.sl[k].includes(i);
    if (on && !C.healthy(g, g.P[i])) {
      toast('부상 중인 선수는 넣을 수 없습니다.');
      return;
    }
    const a = V.qt ? (V.qt - 1) * C.QL : 0;
    pt = { i, k, on, el, a, n: V.qt ? C.QL : C.GM0 };
    if (e.type == 'pointerdown')
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
    slotSet(k);
  }
  function slotMove(e) {
    if (!pt) return;
    const r = pt.el.getBoundingClientRect(),
      k = pt.a + Math.max(0, Math.min(pt.n - 1, Math.floor(((e.clientX - r.left) / r.width) * pt.n)));
    if (k != pt.k) slotSet(k);
  }
  function slotUp() {
    if (pt) {
      pt = null;
      save();
    }
  }

  // ---------- 샐러리캡 ----------
  const CL = KBL
    ? [
        [
          'cap',
          '샐러리캡',
          '국내 선수 보수 총액의 기준입니다. 넘을 수 있지만 초과금의 일부를 기금으로 냅니다.',
        ],
        ['a1', '캡의 110%', '초과금의 30%를 냅니다. 다른 팀 선수는 이 선까지만 영입할 수 있습니다.'],
        ['a2', '캡의 120%', '초과금의 40%를 냅니다. 우리 선수 재계약과 트레이드는 이 선까지 할 수 있습니다.'],
      ]
    : [
        ['cap', '샐러리캡', '넘으면 예외 조항으로만 영입할 수 있습니다.'],
        ['tax', '사치세', '넘은 금액에 세금이 붙습니다.'],
        ['a1', '1차 에이프런', '트레이드에서 보낸 연봉보다 더 받을 수 없습니다.'],
        ['a2', '2차 에이프런', '최저 연봉 영입만 가능하고 트레이드에서 연봉을 합칠 수 없습니다.'],
      ];
  function capV() {
    const off = g.ph == 'off' && g.fo.st != 'review' ? 1 : 0;
    V.cy = Math.max(off, Math.min(4, V.cy ?? off));
    const Y = V.cy,
      N = [0, 1, 2, 3, 4].slice(off),
      L = mine(),
      D = g.T[g.me].dead,
      sum = (i) =>
        L.reduce((a, p) => a + (C.nc(p) || p.mil ? 0 : p.sal[i] || 0), 0) +
        D.reduce((a, d) => a + (d.y[i] || 0), 0),
      K = (i) => C.capFor(g.yr + i),
      k = K(Y),
      v = sum(Y),
      mx = Math.max(k.a2, v) * 1.08,
      tx = C.taxBill({ yr: g.yr + Y }, v),
      rm = C.room(g, g.me),
      st = KBL
        ? v > k.cap
          ? '캡 초과'
          : '캡 여유 있음'
        : v > k.a2
          ? '2차 에이프런 초과'
          : v > k.a1
            ? '1차 에이프런 초과'
            : v > k.tax
              ? '사치세 구간'
              : v > k.cap
                ? '캡 초과, 사치세 아래'
                : '캡 여유 있음';
    const all = C.TEAMS.map((t) => [
        t,
        C.roster(g, t).reduce((a, p) => a + (C.nc(p) || p.mil ? 0 : p.sal[Y] || 0), 0) +
          g.T[t].dead.reduce((a, d) => a + (d.y[Y] || 0), 0),
      ]).sort((a, b) => b[1] - a[1]),
      opt = (p, i) =>
        p.opt[i] == 'P' ? '<small>선수 옵션</small>' : p.opt[i] == 'T' ? '<small>팀 옵션</small>' : '';
    return `${seg(
      'cy',
      N.map((i) => [i, sea(g.sy + i)]),
      Y,
      '시즌',
    )}<section><h3>${sea(g.sy + Y)}시즌 총연봉 ${M1(v)} <small>${st}, 리그 ${all.findIndex((a) => a[0] == g.me) + 1}위</small></h3>
 <div class="cg" role="img" aria-label="총연봉 ${M1(v)}, ${CL.map(([q, l]) => l + ' ' + M1(k[q])).join(', ')}"><i style="width:${(v / mx) * 100}%"></i>${CL.map(([q, l], n) => `<span class="n${n}" style="left:${(k[q] / mx) * 100}%"></span>`).join('')}</div>
 <ul class="cl">${CL.map(([q, l, d], n) => {
   const r = k[q] - v;
   return `<li><i class="n${n}"></i><div><b>${l} ${M1(k[q])}</b><small>${d}</small></div><strong class="${r < 0 ? 'neg' : ''}">${M1(Math.abs(r))} ${r < 0 ? '초과' : '여유'}</strong></li>`;
 }).join('')}</ul>
 <dl class="ps"><div><dt>${KBL ? '기금 납부 예상액' : '사치세 예상액'}</dt><dd>${M1(tx)}</dd></div><div><dt>지금 영입 한도</dt><dd>${M1(rm)}</dd></div><div><dt>${KBL ? '국내 선수' : '정식 계약'}</dt><dd>${off ? C.nextN(g) : C.std(g, g.me)}/${C.RMAX}명</dd></div>${
   KBL
     ? `<div><dt>외국인 보수 (한도 100만 달러)</dt><dd>${C.W1(
         L.reduce((a, p) => a + (p.fx ? p.sal[Y] || 0 : 0), 0),
         { fx: 1 },
       )}</dd></div>`
     : ''
 }</dl>${KBL ? '<p class="nt">외국인 선수는 2명 합계 100만 달러, 한 명 70만 달러까지 쓸 수 있고 캡에는 들어가지 않습니다. 아시아쿼터 보수도 이 게임에서는 캡에서 뺐습니다.</p>' : ''}${Y && !off ? `<p class="nt">앞으로의 시즌은 지금 맺은 계약만 더한 금액입니다. ${KBL ? '캡은 해마다 3% 오른다고 가정했습니다.' : '캡은 27-28시즌 리그 전망을 바탕으로 해마다 5% 오른다고 계산합니다.'}</p>` : ''}</section>
 <section><h3>선수별 계약</h3><div class="scroll" data-sc="cap"><table class="gl ctb"><thead><tr><th class="name">선수</th>${N.map((i) => `<th class="${i == Y ? 'on' : ''}">${sea(g.sy + i)}</th>`).join('')}<th></th></tr></thead><tbody>${[
   ...L,
 ]
   .sort((a, b) => (b.sal[Y] || 0) - (a.sal[Y] || 0))
   .map(
     (p) =>
       `<tr><td class="name">${pn(p, `${ov(p.o)} ${C.ageOn(p, g.date)}세`)}</td>${N.map((i) => `<td class="${i == Y ? 'on' : ''}">${p.tw ? (i == off && !off ? '투웨이' : '-') : p.sal[i] > 0 ? MP(p, p.sal[i]) + opt(p, i) : '-'}</td>`).join('')}<td>${canExt(p) ? btn('ng:ext:' + p.i, '연장 제안', 'gh1') : ''}</td></tr>`,
   )
   .join('')}${D.filter((d) => d.y.slice(off).some((x) => x > 0))
   .map(
     (d) =>
       `<tr class="dd"><td class="name">${esc(d.n)}<small>방출 선수 잔여 연봉</small></td>${N.map((i) => `<td class="${i == Y ? 'on' : ''}">${d.y[i] > 0 ? M1(d.y[i]) : '-'}</td>`).join('')}<td></td></tr>`,
   )
   .join('')}</tbody><tfoot>${[
   ['총연봉', (i) => sum(i)],
   ['캡 여유', (i) => K(i).cap - sum(i)],
   [KBL ? '120%까지' : '사치세 여유', (i) => K(i)[KBL ? 'a2' : 'tax'] - sum(i)],
 ]
   .map(
     ([l, f]) =>
       `<tr><td class="name"><b>${l}</b></td>${N.map((i) => {
         const x = f(i);
         return `<td class="${i == Y ? 'on' : ''} ${x < 0 ? 'neg' : ''}"><b>${M1(x)}</b></td>`;
       }).join('')}<td></td></tr>`,
   )
   .join('')}</tfoot></table></div></section>
 <section><h3>${C.TEAMS.length}개 구단 비교</h3><div class="scroll" data-sc="cpa"><table class="gl"><thead><tr><th class="name">구단</th><th>총연봉</th><th>캡 여유</th>${KBL ? '<th>110%까지</th><th>120%까지</th>' : '<th>사치세 여유</th><th>2차 에이프런 여유</th>'}</tr></thead><tbody>${all.map(([t, x], i) => `<tr class="${t == g.me ? 'me' : ''}"><td class="name"><span class="rk">${i + 1}</span>${badge(t)} ${nick(t)}</td><td>${M1(x)}</td>${(KBL ? ['cap', 'a1', 'a2'] : ['cap', 'tax', 'a2']).map((q) => `<td class="${k[q] - x < 0 ? 'neg' : ''}">${M1(k[q] - x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
  }
  const canExt = (p) => p.t == g.me && !C.extWhy(g, p),
    rng = (m) => `${M1(m.lo)}~${M1(m.hi)}`;
  function extV() {
    const L = mine().filter((p) => !p.tw),
      A = L.filter(canExt).sort((a, b) => C.leftY(g, a) - C.leftY(g, b) || b.o - a.o),
      B = L.filter((p) => !canExt(p)),
      off = g.ph == 'off' ? 1 : 0,
      ms = g.msg
        .filter((m) => m.act?.t == 'ext' && !m.done && g.P[m.act.p] && canExt(g.P[m.act.p]))
        .map((m) => m.act.p);
    return `<p class="nt">계약이 2년 이하로 남은 선수에게 연장을 제안할 수 있습니다. 새 계약은 지금 계약이 끝난 다음 해부터 시작합니다. 시장가치는 능력치, 나이, 잠재력, 캡 상승을 반영한 예상 연봉입니다.</p>${
      A.length
        ? `<ul class="xl">${A.map((p) => {
            const m = C.market(g, p),
              c = p.sal[p.sal.length - 1],
              l = C.leftY(g, p),
              md = moodL(p.mo);
            return `<li>${jer(p, 42)}<div class="xn">${pn(p, `${posK(p)}, ${C.ageOn(p, g.date)}세, 기분 <b class="md ${md[1]}">${md[0]}</b>`)}${ms.includes(p.i) ? '<p class="xq">대리인이 먼저 연장을 제안했습니다</p>' : ''}</div>${ov(p.o)}<dl><div><dt>지금 연봉</dt><dd>${MP(p, p.sal[off] || 0)}<small>${l}년 남음</small></dd></div><div><dt>예상 시장가치</dt><dd>${M1(m.v)}<small>${m.v > c * 1.15 ? `지금보다 ${M1(m.v - c)} 높음` : m.v < c * 0.87 ? `지금보다 ${M1(c - m.v)} 낮음` : '지금과 비슷함'}</small></dd></div></dl>${btn('ng:ext:' + p.i, '연장 제안', 'gh1')}</li>`;
          }).join('')}</ul>`
        : '<p>지금 연장을 제안할 수 있는 선수가 없습니다.</p>'
    }${B.length ? `<h4>지금은 제안할 수 없는 선수</h4><ul class="xo">${B.map((p) => `<li>${ov(p.o)}${pn(p)}<span>${C.extWhy(g, p)}</span></li>`).join('')}</ul>` : ''}`;
  }
  function mktV(p, ak) {
    const m = C.market(g, p),
      x = Math.max(...m.ys.map((y) => y.v)),
      d = ak / m.v - 1;
    return `<section class="mv"><h4>예상 시장가치 <strong>연 ${M1(m.v)}</strong><small>적정 범위 ${rng(m)}</small></h4><p class="nt">${d > 0.1 ? `지금 요구액은 시장가치보다 ${Math.round(d * 100)}% 높습니다.` : d < -0.05 ? `지금 요구액은 시장가치보다 ${Math.round(-d * 100)}% 낮아 구단에 유리합니다.` : '지금 요구액은 시장가치와 비슷합니다.'}</p><ol class="my" aria-label="시즌별 예상 가치">${m.ys.map((y) => `<li><b>${M1(y.v)}</b><i style="height:${Math.max(4, (y.v / x) * 56)}px"></i><span>${sea(y.y).slice(2)}</span><small>능력치 ${y.o}</small></li>`).join('')}</ol>${
      m.cmp.length
        ? `<p class="lb">비슷한 선수의 지금 연봉</p><ul class="mc2">${m.cmp
            .map((c) => {
              const q = g.P[c.i];
              return `<li>${ov(q.o)}<span>${esc(q.n)}<small>${nick(q.t)}, ${C.ageOn(q, g.date)}세</small></span><b>${M1(c.v)}<small>${c.l}년 남음</small></b></li>`;
            })
            .join('')}</ul>`
        : ''
    }</section>`;
  }

  // ---------- 연봉 협상 창 ----------
  const KN = { fa: '자유계약 협상', off: '자유계약 협상', re: '재계약 협상', ext: '연장 계약 협상' };
  const nU = (p) => (!KBL ? 1 : p.fx ? C.FD / 100 : C.WON),
    rk2 = (v, d) => +v.toFixed(d);
  const payY = (i) =>
    mine().reduce((a, p) => a + (C.nc(p) || p.mil ? 0 : p.sal[i] || 0), 0) +
    g.T[g.me].dead.reduce((a, d) => a + (d.y[i] || 0), 0);
  function negV() {
    const N = V.ng,
      p = g.P[N.i],
      f = N.f,
      k = N.k,
      nx = N.nx,
      c = C.capFor(g.yr + nx),
      b = payY(nx) + (KBL && C.nc(p) ? 0 : f.v),
      mx = Math.max(c.min, C.maxV(g, k, p)),
      U = nU(p),
      us = p.fx && KBL ? 1 : KBL ? 0.05 : 0.1,
      ud = p.fx && KBL ? 0 : KBL ? 2 : 1,
      tot = Array.from({ length: f.y }, (_, i) => f.v * (1 + 0.05 * i)).reduce((a, x) => a + x, 0),
      end = N.end,
      m =
        N.pat >= 70
          ? ['이야기가 잘 통합니다', 'g']
          : N.pat >= 40
            ? ['조금 답답해합니다', 'm']
            : ['협상을 끝내려 합니다', 'b'];
    return `<dialog class="pd ngd" aria-label="${esc(p.n)} ${KN[k]}"><div class="ph0" style="--c:${T[g.me].c}">${jer(p, 64)}<div><h3>${esc(p.n)}</h3><p>${KN[k]}, ${posK(p)}, ${C.ageOn(p, g.date)}세</p><p>${C.arch(p).join(', ')}</p></div><div class="po"><strong>${p.o}</strong><small>잠재력 ${Math.round(p.pt)}</small></div><button type="button" class="x" data-g="ngx" aria-label="닫기">×</button></div><div class="pb">
 <dl class="ps"><div><dt>가장 중요한 것</dt><dd class="w">${C.PRI[N.pri][0]}</dd></div><div><dt>원하는 역할</dt><dd class="w">${C.RO[N.r0]}</dd></div>${k == 'fa' || k == 'off' ? `<div><dt>관심 구단</dt><dd>${N.rv}곳</dd></div>` : `<div><dt>지금 연봉</dt><dd>${MP(p, p.sal[0] || 0)}</dd></div>`}<div><dt>현재 요구액</dt><dd>${MP(p, N.ak)}</dd></div></dl><p class="nt">${C.PRI[N.pri][1]}${k == 'ext' && !end ? ` 새 계약은 ${sea(g.sy + nx)}시즌부터 시작합니다.` : ''}</p>${k == 'ext' && !end ? mktV(p, N.ak) : ''}
 <div class="pa"><span>협상 분위기: <b class="md ${m[1]}">${m[0]}</b></span>${bar(N.pat, N.pat >= 70 ? 'g' : N.pat >= 40 ? 'm' : 'b')}</div>
 <ul class="tkl" role="log" aria-live="polite">${N.log
   .slice(-5)
   .map(([w, t]) => `<li class="${w}"><small>${w == 'm' ? '우리 구단' : '선수 대리인'}</small>${esc(t)}</li>`)
   .join('')}</ul>
 ${
   end
     ? `<p class="endm ${end.st == 'walk' ? 'neg' : ''}">${esc(end.t)}</p><div class="bs">${btn('ngx', '닫기', 'go')}</div>`
     : `<div class="nf0"><label>${KBL ? (p.fx ? '보수 (만 달러)' : '보수 (1년차, 억원)') : '연봉 (1년차, 백만 달러)'}<span><input type="range" id="ngr" min="${rk2(c.min / U, ud)}" max="${rk2(mx / U, ud)}" step="${us}" value="${rk2(f.v / U, ud)}" aria-label="연봉 조절"><input type="number" id="ngv" min="${rk2(c.min / U, ud)}" max="${rk2(mx / U, ud)}" step="${us}" value="${rk2(f.v / U, ud)}" inputmode="decimal"></span></label>
 <div><span class="lb">기간</span>${seg(
   'ngs:y',
   (KBL && p.fx ? [1] : k == 'fa' || k == 'off' ? [1, 2, 3, 4] : k == 'ext' && C.leftY(g, p) > 1 ? [1, 2, 3, 4] : [1, 2, 3, 4, 5]).map(
     (y) => [y, y + '년'],
   ),
   f.y,
   '계약 기간',
 )}</div><div><span class="lb">약속할 역할</span>${seg(
   'ngs:r',
   C.RO.map((l, i) => [i, l]),
   f.r,
   '약속할 역할',
 )}</div><div><span class="lb">마지막 해 옵션</span>${seg(
   'ngs:op',
   [
     ['', '없음'],
     ['P', '선수 옵션'],
     ['T', '팀 옵션'],
   ],
   f.y > 1 ? f.op : '',
   '마지막 해 옵션',
 )}</div></div>
 <p class="ct" id="ngt">${negSum(tot, b, c)}</p><p class="nt">역할을 약속하면 15경기 동안 지켰는지 확인합니다. 주전은 평균 ${KBL ? 20 : 24}분, 로테이션은 ${KBL ? 11 : 13}분을 채우지 못하면 선수가 크게 실망합니다.</p>
 <div class="bs">${btn('ngo', '제안하기', 'go big')}${btn('nga', '요구 조건 받아들이기', 'gh1', N.ak > mx + 0.05 ? ' disabled' : '')}${btn('ngx', '나중에 하기', 'gh0')}</div>`
 }</div></dialog>`;
  }
  const negSum = (tot, b, c) =>
    `${KBL ? '' : `총액 ${M1(tot)}. `}계약하면 첫해 ${KBL ? '국내 선수 보수 총액은' : '총연봉은'} ${M1(b)}, ${KBL ? (b > c.cap ? `캡을 ${M1(b - c.cap)} 넘습니다.` : `캡까지 ${M1(c.cap - b)} 남습니다.`) : b > c.a2 ? '2차 에이프런을 넘습니다.' : b > c.a1 ? '1차 에이프런을 넘습니다.' : b > c.tax ? '사치세 구간입니다.' : b > c.cap ? `사치세까지 ${M1(c.tax - b)} 남습니다.` : `캡까지 ${M1(c.cap - b)} 남습니다.`}`;
  function negLive() {
    const N = V.ng,
      f = N.f,
      c = C.capFor(g.yr + N.nx),
      b = payY(N.nx) + (KBL && C.nc(g.P[N.i]) ? 0 : f.v);
    $('#ngt').textContent = negSum(
      Array.from({ length: f.y }, (_, i) => f.v * (1 + 0.05 * i)).reduce((a, x) => a + x, 0),
      b,
      c,
    );
  }
  function negDo(o) {
    const N = V.ng,
      r = C.negOffer(g, N, o);
    if (r.st == 'err') {
      toast(r.t);
      return;
    }
    if (r.st != 'counter') N.end = r;
    if (g.ln.auto && r.st == 'deal') C.autoLine(g);
    save();
  }

  const fpOk = (p, f) => !f || (f == 'd' ? !C.nc(p) : f == 'fx' || f == 'aq' ? !!p[f] : p.ps.includes(f));
  // ---------- 이적 ----------
  function market() {
    V.mk ??= 'srch';
    const C0 = g.ph == 'playoffs' || (g.ph == 'season' && g.date > C.DEADLINE(g));
    return `${seg(
      'mk',
      [
        ['srch', '선수 검색'],
        ['news', `소식과 관심 선수 ${Object.keys(g.wl || {}).length || ''}`],
        ['trade', '트레이드'],
        ['t3', '세 팀 트레이드'],
        ['find', '트레이드 찾기'],
        ['offers', `받은 제안 ${g.offers.length}`],
        ['fa', '자유계약'],
      ],
      V.mk,
      '이적 메뉴',
    )}${C0 && !['fa', 'srch', 'news'].includes(V.mk) ? '<p class="neg">이번 시즌 트레이드 마감이 지났습니다. 시즌이 끝난 뒤 다시 할 수 있습니다.</p>' : ''}${{ srch: srchV, news: newsV, t3: t3V, trade: tradeV, find: findV, offers: offersV, fa: faV }[V.mk]()}`;
  }
  // ---------- 소식과 관심 선수 ----------
  const row = (p, x) =>
    `<li>${p.t ? badge(p.t) : '<span class="b fa0">FA</span>'}${pn(p, x || `${p.t ? nick(p.t) : '자유계약'}, ${posK(p)}, ${C.ageOn(p, g.date)}세`)}${ov(p.o)}<span class="sv0"><b>${p.t ? (p.tw ? '투웨이' : MP(p, p.sal[0])) : MP(p, C.ask(g, p))}</b><small>${p.t ? yrs(p) + '년 계약' : '요구 연봉'}</small></span><span class="sv0"><b>${Math.round(p.pt)}</b><small>잠재력</small></span>${btn('ap:' + p.i, '영입 시도', 'gh1')}</li>`;
  function newsV() {
    const W = Object.keys(g.wl || {})
        .map((i) => g.P[i])
        .filter(Boolean),
      R0 = (g.rum || []).filter((r) => r.u >= g.date && g.P[r.i]?.t == r.t);
    return `<section><h3>관심 선수 <small>${W.length}명</small></h3><p class="nt">팀 이동, 부상, 소문, 능력치 변화가 생기면 편지함으로 알려 줍니다. 선수 카드에서 담을 수 있습니다.</p>${W.length ? `<ul class="srl">${W.map((p) => row(p)).join('')}</ul>` : '<p>담아 둔 선수가 없습니다.</p>'}</section><section><h3>시장 소식</h3><p class="nt">이적을 요구한 선수는 확실히 싸게 데려올 수 있습니다. 소문은 사실일 수도, 아닐 수도 있습니다.</p>${
      R0.length
        ? `<ul class="srl">${R0.sort((a, b) => (a.k < b.k ? -1 : 1))
            .map((r) =>
              row(
                g.P[r.i],
                `<b class="md ${r.k == 'd' ? 'b' : ''}">${r.k == 'd' ? '이적 요구' : '트레이드 소문'}</b> ${day(r.u)}까지`,
              ),
            )
            .join('')}</ul>`
        : '<p>지금 도는 소식이 없습니다.</p>'
    }</section>`;
  }
  // ---------- 세 팀 트레이드 ----------
  const t3 = () => {
    const x = (V.t3 ??= {
      a: C.TEAMS.find((t) => t != g.me),
      b: C.TEAMS.filter((t) => t != g.me)[1],
      mv: {},
    });
    return x;
  };
  const t3n = (k) => {
    if (k.includes(':')) {
      const [f, id] = k.split(':'),
        q = g.T[f].pk.find((x) => C.pkId(x) == id);
      return q ? `${nick(f)} ${pkL(q)}` : '지명권';
    }
    return esc(g.P[k].n);
  };
  function t3V() {
    const x = t3(),
      A = [g.me, x.a, x.b],
      n = Object.keys(x.mv).length,
      J = n ? C.judge3(g, A, x.mv) : null,
      sel = (k, t) =>
        `<select data-t3="${k}" aria-label="${k.includes(':') ? '지명권' : esc(g.P[k].n)} 보낼 팀"><option value="">그대로</option>${A.filter(
          (q) => q != t,
        )
          .map((q) => `<option value="${q}"${x.mv[k] == q ? ' selected' : ''}>${nick(q)}에게</option>`)
          .join('')}</select>`,
      ts = (k, v, o) =>
        `<select id="t3${k}" aria-label="${k == 'a' ? '둘째' : '셋째'} 구단">${C.TEAMS.filter(
          (t) => t != g.me && t != o,
        )
          .sort((a, b) => T[a].full.localeCompare(T[b].full, 'ko'))
          .map((t) => `<option value="${t}"${t == v ? ' selected' : ''}>${T[t].full}</option>`)
          .join('')}</select>`;
    return `<p class="nt">선수나 지명권마다 어느 팀으로 보낼지 고르세요. 세 팀 모두 보내는 것과 받는 것이 있어야 합니다.</p><section class="jd" role="status">${
      J
        ? `<h3>${J.ok ? '세 팀 모두 받아들입니다' : '아직 성사되지 않습니다'}</h3>${A.map(
            (t) =>
              `<p><b>${nick(t)}</b> 받는 것: ${
                Object.keys(x.mv)
                  .filter((k) => x.mv[k] == t)
                  .map(t3n)
                  .join(', ') || '없음'
              }${t == g.me ? '' : ` <b class="md ${J.rs[t].r >= 0 ? 'g' : 'b'}">${J.rs[t].r >= 0 ? '만족' : J.rs[t].r > -6 ? '조금 부족' : '많이 부족'}</b>`}</p>`,
          ).join(
            '',
          )}${J.why.length ? `<ul class="neg">${J.why.map((w) => `<li>${esc(tnm(w))}</li>`).join('')}</ul>` : ''}`
        : '<p>고른 자원이 여기에 정리됩니다.</p>'
    }<div class="bs">${btn('t3d', '트레이드 성사시키기', 'go', J?.ok ? '' : ' disabled')}${btn('t3c', '비우기', 'gh0')}</div></section>
 <div class="t3g">${A.map(
   (t, i) =>
     `<section><h3>${i ? ts(i == 1 ? 'a' : 'b', t, A[3 - i]) : nick(t)}</h3><small class="nt">총연봉 ${M1(C.pay(g, t))}</small><ul>${C.roster(
       g,
       t,
     )
       .filter((p) => !p.fx && !p.aq)
       .map(
         (p) =>
           `<li class="${x.mv[p.i] ? 'on' : ''}">${ov(p.o)}<span>${esc(p.n)}<small>${C.ageOn(p, g.date)}세, ${p.tw ? '투웨이' : MP(p, p.sal[0]) + ' ' + yrs(p) + '년'}</small></span>${sel(p.i, t)}</li>`,
       )
       .join('')}${g.T[t].pk
       .slice()
       .sort((a, b) => a.r - b.r || a.y - b.y)
       .map((q) => {
         const k = t + ':' + C.pkId(q);
         return `<li class="${x.mv[k] ? 'on' : ''}"><b class="ov t5">픽</b><span>${pkL(q)}</span>${sel(k, t)}</li>`;
       })
       .join('')}</ul></section>`,
 ).join('')}</div>`;
  }
  // ---------- 선수 검색 ----------
  // 이름은 영문이지만 많이 찾는 선수는 한글로도 찾을 수 있게 한다
  const KO =
    '웸반야마=Wembanyama,요키치=Jokić,돈치치=Dončić,루카=Luka Dončić,길저스알렉산더=Gilgeous-Alexander,샤이=Shai,SGA=Gilgeous-Alexander,커리=Stephen Curry,스테판 커리=Stephen Curry,아데토쿤보=Antetokounmpo,야니스=Giannis,쿤보=Antetokounmpo,에드워즈=Anthony Edwards,앤트맨=Anthony Edwards,카와이 레너드=Kawhi Leonard,플래그=Cooper Flagg,자말 머레이=Jamal Murray,듀렌=Jalen Duren,앤서니 데이비스=Anthony Davis,갈매기=Anthony Davis,도노반 미첼=Donovan Mitchell,커닝햄=Cade Cunningham,케이드=Cade Cunningham,듀란트=Kevin Durant,센군=Sengun,타운스=Towns,홈그렌=Holmgren,맥시=Maxey,스카티 반즈=Scottie Barnes,테이텀=Tatum,모블리=Mobley,리브스=Reaves,고베어=Gobert,자이언 윌리엄슨=Zion Williamson,아브디야=Avdija,릴라드=Lillard,지미 버틀러=Jimmy Butler,아멘 탐슨=Amen Thompson,할리버튼=Haliburton,아데바요=Adebayo,부커=Devin Booker,다이슨 다니엘스=Dyson Daniels,제일런 존슨=Jalen Johnson,케슬러=Kessler,엠비드=Embiid,클링언=Clingan,캐슬=Stephon Castle,데릭 화이트=Derrick White,재럿 앨런=Jarrett Allen,하든=James Harden,맥다니엘스=McDaniels,반케로=Banchero,르브론 제임스=LeBron James,트레이 머피=Trey Murphy,폴 조지=Paul George,카이리 어빙=Kyrie Irving,아우사르 탐슨=Ausar Thompson,베인=Desmond Bane,프란츠 바그너=Franz Wagner,제일런 브라운=Jaylen Brown,마카넨=Markkanen,랜들=Julius Randle,시아캄=Siakam,라멜로 볼=LaMelo Ball,아누노비=Anunoby,브런슨=Brunson,디애런 팍스=Fox,딜런 하퍼=Dylan Harper,크누펠=Knueppel,파웰=Norman Powell,잭 이디=Zach Edey,포터 주니어=Porter Jr,즈루 할러데이=Jrue Holiday,샤프=Shaedon Sharpe,퀴클리=Quickley,포르징기스=Porziņģis,재런 잭슨=Jaren Jackson,트레이 영=Trae Young,프리차드=Pritchard,클랙스턴=Claxton,하텐슈타인=Hartenstein,제일런 윌리엄스=Jalen Williams,서그스=Suggs,마일스 브릿지스=Miles Bridges,미칼 브릿지스=Mikal Bridges,모란트=Ja Morant,라빈=LaVine,바셀=Vassell,사르=Alex Sarr,탐슨=Thompson,클레이 탐슨=Klay Thompson,드레이먼드 그린=Draymond Green,호포드=Horford,로페즈=Brook Lopez,부세비치=Vučević,맥컬럼=McCollum,콘리=Conley,잉그램=Ingram,헤로=Herro,갈란드=Garland,가랜드=Garland,기디=Giddey,에이튼=Ayton,식스턴=Sexton,디벤차=Dybantsa,디반사=Dybantsa,버젤리스=Buzelis,부젤리스=Buzelis,카루소=Caruso,바셋=Vassell,쿠민가=Kuminga,러셀 웨스트브룩=Westbrook'
      .split(',')
      .map((x) => x.split('='));
  const nrm = (s) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^a-z0-9가-힣]/g, '');
  const KOI = KO.map(([k, e]) => [nrm(k), nrm(e)]);
  function srchL() {
    const f = V.sf,
      q = nrm(f.q),
      ko = /[가-힣]/.test(q),
      E = ko && q.length > 1 ? KOI.filter((x) => x[0].includes(q) || q.includes(x[0])).map((x) => x[1]) : [],
      off = g.ph == 'off' ? 1 : 0,
      hit = (p) => {
        if (!q) return true;
        const n = nrm(p.n);
        return KBL
          ? n.includes(q) || (p.t && nrm(T[p.t].full + T[p.t].nick).includes(q))
          : ko
            ? E.some((e) => n.includes(e)) || (p.t && nrm(T[p.t].full).includes(q))
            : n.includes(q);
      };
    const L = C.PL(g).filter(
        (p) =>
          hit(p) &&
          (!f.t || (f.t == 'FA' ? !p.t : p.t == f.t)) &&
          fpOk(p, f.ps) &&
          (!f.ag ||
            ((a) => (f.ag == 'y' ? a <= 24 : f.ag == 'm' ? a >= 25 && a <= 30 : a >= 31))(
              C.ageOn(p, g.date),
            )) &&
          (!f.sl || (p.t ? p.sal[off] || p.sal[0] : C.ask(g, p)) <= +f.sl),
      ),
      k = {
        o: (p) => p.o,
        pt: (p) => p.pt + p.o / 100,
        age: (p) => -C.ageOn(p, g.date) + p.o / 100,
        sal: (p) => -(p.sal[off] || p.sal[0] || 0) + p.o / 100,
      }[f.so];
    L.sort((a, b) => k(b) - k(a));
    return `<p class="nt" role="status">${L.length ? `${L.length}명${L.length > 40 ? ' 중 40명을 보여 줍니다' : ''}` : ko && !KBL ? '찾는 선수가 없습니다. 한글 이름은 유명 선수만 됩니다. 영문 성으로 검색해 보세요.' : '찾는 선수가 없습니다. 조건을 줄이거나 철자를 확인해 보세요.'}</p>${
      L.length
        ? `<ul class="srl">${L.slice(0, 40)
            .map(
              (p) =>
                `<li>${p.t ? badge(p.t) : '<span class="b fa0">FA</span>'}${pn(p, `${p.t ? nick(p.t) : '자유계약'}, ${posK(p)}, ${C.ageOn(p, g.date)}세${C.rumor(g, p.i) ? `, <b class="md b">${C.rumor(g, p.i).k == 'd' ? '이적 요구' : '소문'}</b>` : ''}`)}${ov(p.o)}<span class="sv0"><b>${!p.t ? MP(p, C.ask(g, p)) : p.tw ? '투웨이' : MP(p, p.sal[off] || p.sal[0])}</b><small>${!p.t ? '요구 연봉' : p.tw ? '' : `${C.leftY(g, p)}년 남음`}</small></span><span class="sv0"><b>${Math.round(p.pt)}</b><small>잠재력</small></span>${p.t == g.me ? '<span class="my0">우리 팀</span>' : btn('ap:' + p.i, '영입 시도', 'gh1')}</li>`,
            )
            .join('')}</ul>`
        : ''
    }`;
  }
  function srchV() {
    const f = (V.sf ??= { q: '', t: '', ps: '', ag: '', sl: '', so: 'o' }),
      se = (k, l, O) =>
        `<label><span>${l}</span><select data-sf="${k}" id="sf-${k}">${O.map(([v, t]) => `<option value="${v}"${f[k] == v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
    return `<div class="sf"><label class="sq0"><span>선수 이름</span><input type="search" id="sfq" value="${esc(f.q)}" placeholder="${KBL ? '예: 허훈, 워니, 소노' : '예: LeBron, 커리, 셀틱스'}" autocomplete="off"></label>${se(
      't',
      '소속',
      [
        ['', '전체'],
        ['FA', '자유계약 선수'],
        ...C.TEAMS.slice()
          .sort((a, b) => T[a].full.localeCompare(T[b].full, 'ko'))
          .map((t) => [t, T[t].full]),
      ],
    )}${se('ps', '포지션', [
      ['', '전체'],
      ['G', '가드'],
      ['F', '포워드'],
      ['C', '센터'],
      ...(KBL
        ? [
            ['d', '국내 선수'],
            ['fx', '외국인'],
            ['aq', '아시아쿼터'],
          ]
        : []),
    ])}${se('ag', '나이', [
      ['', '전체'],
      ['y', '24세 이하'],
      ['m', '25~30세'],
      ['o', '31세 이상'],
    ])}${se(
      'sl',
      '연봉',
      KBL
        ? [
            ['', '전체'],
            [String(C.WON), '1억원 이하'],
            [String(C.WON * 3), '3억원 이하'],
            [String(C.WON * 5), '5억원 이하'],
          ]
        : [
            ['', '전체'],
            ['5', '$5M 이하'],
            ['15', '$15M 이하'],
            ['30', '$30M 이하'],
          ],
    )}${se('so', '정렬', [
      ['o', '능력치 높은 순'],
      ['pt', '잠재력 높은 순'],
      ['age', '어린 순'],
      ['sal', '연봉 낮은 순'],
    ])}</div><div id="srl">${srchL()}</div>`;
  }
  // 영입 시도 창
  const APK = { one: '선수 한 명', mix: '선수와 지명권', many: '여러 선수', pick: '지명권만' };
  function apRun() {
    const A = V.ap,
      K = A.keep
        ? mine()
            .filter((p) => !C.nc(p))
            .sort((a, b) => b.o - a.o)
            .slice(0, 3)
            .map((p) => p.i)
        : [];
    A.r = C.approach(g, A.i, K);
    A.kp = K;
  }
  function apV() {
    const A = V.ap,
      p = g.P[A.i],
      r = A.r,
      t = p.t,
      C0 = g.ph == 'playoffs' || (g.ph == 'season' && g.date > C.DEADLINE(g)),
      n = r.near,
      of = (o, x) => `<article style="--c:${T[g.me].c}"><h4>${x}</h4>${pack(g.me, o.ge, o.gp)}`;
    return `<dialog class="pd" aria-label="${esc(p.n)} 영입 시도"><div class="ph0" style="--c:${T[t].c}">${jer(p, 64)}<div><h3>${esc(p.n)}</h3><p>${T[t].full}, ${posK(p)}, ${C.ageOn(p, g.date)}세</p><p>${p.tw ? '투웨이 계약' : `${MP(p, p.sal[0])}, ${yrs(p)}년 계약`}</p></div><div class="po"><strong>${p.o}</strong><small>잠재력 ${Math.round(p.pt)}</small></div><button type="button" class="x" data-g="apx" aria-label="닫기">×</button></div><div class="pb">
 ${
   C0
     ? '<p class="neg">트레이드 마감이 지나 지금은 데려올 수 없습니다. 시즌이 끝난 뒤 다시 시도하세요.</p>'
     : `<label class="kp"><input type="checkbox" id="apk"${A.keep ? ' checked' : ''}> 우리 팀 핵심 3명은 내보내지 않기 <small>${A.kp.length ? A.kp.map((i) => esc(last(g.P[i]))).join(', ') : ''}</small></label>
 ${r.of.length ? `<p class="ct">${nick(t)} 구단이 받아들일 조건입니다. 연봉 규칙도 모두 통과했습니다.</p><div class="of">${r.of.map((o, k) => of(o, `보낼 자원: ${APK[o.k]}`) + `<div class="bs">${btn('apd:' + k, A.sure == k ? '정말 성사시키기' : '이 조건으로 영입', 'go')}${btn('apt:' + k, '조건 바꾸기', 'gh1')}</div></article>`).join('')}</div>` : `<p class="ct">${A.keep ? '핵심 선수를 빼고는' : '지금 우리 자원으로는'} ${nick(t)} 구단이 받아들일 조건을 찾지 못했습니다.</p>${n ? `<p>${n.why.length ? '연봉 규칙에 걸립니다. ' + esc(n.why[0]) : '가장 가까운 조건도 상대가 보기에 가치가 부족합니다.'}</p><div class="of">${of(n, '가장 가까운 조건')}<div class="bs">${btn('apt:n', '이 조건에서 더 맞춰 보기', 'gh1')}</div></article></div>` : ''}`}<h4>세 팀 트레이드</h4>${
   A.r3
     ? A.r3.length
       ? `<p class="nt">다른 한 팀을 끼우면 이렇게 성사됩니다.</p><div class="of">${A.r3
           .map(
             (o, k) =>
               `<article style="--c:${T[o.x].c}"><h4>${badge(o.x)} ${nick(o.x)} 참여</h4>${[g.me, t, o.x]
                 .map(
                   (q) =>
                     `<p><b>${nick(q)}</b> 받음: ${
                       Object.keys(o.mv)
                         .filter((z) => o.mv[z] == q)
                         .map(t3n)
                         .join(', ') || '없음'
                     }</p>`,
                 )
                 .join(
                   '',
                 )}<div class="bs">${btn('ap3:' + k, A.sure == '3' + k ? '정말 성사시키기' : '이 조건으로 영입', 'go')}${btn('ap3e:' + k, '조건 바꾸기', 'gh1')}</div></article>`,
           )
           .join('')}</div>`
       : '<p>다른 팀을 끼워도 맞는 조건이 없습니다.</p>'
     : `<div class="bs">${btn('ap3f', '끼어들 팀 찾기', 'gh1')}</div>`
 }`
 }</div></dialog>`;
  }

  const tr = () => (V.tr ??= { t: C.TEAMS.find((t) => t != g.me), ge: [], gi: [], gp: [], pi: [] }),
    pkL = (q) => `${q.y} ${q.r}라운드${q.o != '' ? ` (${nick(q.o)})` : ''}`;
  function side(t, sel, pk, a) {
    const L = C.roster(g, t).filter((p) => !p.fx && !p.aq);
    return `<ul class="tl2" data-sc="tl${a}">${L.map((p) => `<li class="${sel.includes(p.i) ? 'on' : ''}"><label><input type="checkbox" data-tr="${a}:${p.i}"${sel.includes(p.i) ? ' checked' : ''}>${ov(p.o)}<span>${esc(p.n)}<small>${C.ageOn(p, g.date)}세, 잠재력 ${Math.round(p.pt)}, ${p.tw ? '투웨이' : MP(p, p.sal[0]) + ' ' + yrs(p) + '년'}${p.inj ? ', 부상' : ''}</small></span></label></li>`).join('')}</ul><div class="pks0">${g.T[
      t
    ].pk
      .slice()
      .sort((x, y) => x.y - y.y || x.r - y.r)
      .map((q) => {
        const k = C.pkId(q);
        return btn(`pk:${a}:${k}`, pkL(q), '', ` aria-pressed="${pk.includes(k)}"`);
      })
      .join('')}</div>`;
  }
  function tradeV() {
    const t = tr(),
      J =
        t.ge.length + t.gp.length && t.gi.length + t.pi.length
          ? C.judge(g, t.t, t.ge, t.gi, t.gp, t.pi)
          : null,
      mood =
        J &&
        (J.r >= 0
          ? ['받아들일 생각입니다', 'g']
          : J.r > -6
            ? ['조금만 더 얹으면 됩니다', 'm']
            : J.r > -18
              ? ['부족하다고 봅니다', 'b']
              : ['대화할 생각이 없습니다', 'b']);
    return `<div class="tr2"><section><h3>${nick(g.me)} <small>보낼 자원, 총연봉 ${M1(C.pay(g, g.me))}</small></h3>${side(g.me, t.ge, t.gp, 'e')}</section><section><h3><label class="vh" for="gtt">상대 구단</label><select id="gtt">${C.TEAMS.filter(
      (x) => x != g.me,
    )
      .sort((a, b) => T[a].full.localeCompare(T[b].full, 'ko'))
      .map((x) => `<option value="${x}"${x == t.t ? ' selected' : ''}>${T[x].full}</option>`)
      .join(
        '',
      )}</select> <small>받을 자원, 총연봉 ${M1(C.pay(g, t.t))}</small></h3>${side(t.t, t.gi, t.pi, 'i')}</section></div>
 <section class="jd" role="status">${J ? `<h3>${nick(t.t)}의 반응: <span class="md ${mood[1]}">${mood[0]}</span></h3><div class="bl"><span>상대가 받는 가치</span>${bar(50 + Math.max(-48, Math.min(48, J.r * 1.3)), J.r >= 0 ? 'g' : 'b')}</div>${J.me ? `<p>보내는 연봉 ${M1(J.me.o)}, 받는 연봉 ${M1(J.me.i)}. 거래 뒤 우리 총연봉은 ${M1(J.me.af)}입니다.</p>` : ''}${J.why.length ? `<ul class="neg">${J.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}` : '<p>양쪽에서 선수나 지명권을 고르면 상대 구단의 반응과 연봉 규칙 통과 여부가 나옵니다.</p>'}<div class="bs">${btn('dotr', '트레이드 제안', 'go', J?.ok ? '' : ' disabled')}${btn('bal', '무엇을 더하면 될까요?', 'gh1', J && !J.ok ? '' : ' disabled')}${btn('clr', '비우기', 'gh0')}</div></section>`;
  }
  const pack = (t, gi, pi) =>
    [
      ...gi.map((i) => {
        const p = g.P[i];
        return `<div>${ov(p.o)}${pn(p, `${C.ageOn(p, g.date)}세, ${p.tw ? '투웨이' : MP(p, p.sal[0]) + ' ' + yrs(p) + '년'}`)}</div>`;
      }),
      ...pi.map((k) => {
        const q = g.T[t].pk.find((x) => C.pkId(x) == k);
        return q ? `<div><b class="ov t5">픽</b><span>${pkL(q)}</span></div>` : '';
      }),
    ].join('');
  function findV() {
    V.fd ??= { ge: [], w: 'win', r: null };
    const f = V.fd;
    return `<p class="nt">내보낼 선수를 고르고 원하는 것을 정하면, ${C.TEAMS.length - 1}개 구단이 지금 바로 받아들일 제안을 찾아 줍니다.</p><div class="bs">${seg(
      'fw',
      [
        ['win', '즉시 전력'],
        ['young', '유망주'],
        ['pick', '지명권'],
        ['cap', '연봉 줄이기'],
      ],
      f.w,
      '원하는 것',
    )}</div><div class="fl">${mine()
      .filter((p) => !C.nc(p))
      .map((p) =>
        btn(
          'fg:' + p.i,
          `${ov(p.o)} ${esc(p.n)}<small>${MP(p, p.sal[0])} ${yrs(p)}년</small>`,
          '',
          ` aria-pressed="${f.ge.includes(p.i)}"`,
        ),
      )
      .join(
        '',
      )}</div><div class="bs">${btn('fgo', '제안 찾기', 'go', f.ge.length ? '' : ' disabled')}</div>${f.r ? (f.r.length ? `<div class="of">${f.r.map((o, n) => `<article style="--c:${T[o.t].c}"><h4>${badge(o.t)} ${nick(o.t)}</h4>${pack(o.t, o.gi, o.pi)}<div class="bs">${btn('ftk:' + n, '이 조건으로 보기', 'gh1')}</div></article>`).join('')}</div>` : '<p>지금 이 선수를 원하는 구단이 없습니다. 지명권을 얹어 직접 제안해 보세요.</p>') : ''}`;
  }
  function offersV() {
    return g.offers.length
      ? `<div class="of">${g.offers.map((o) => `<article style="--c:${T[o.t].c}"><h4>${badge(o.t)} ${nick(o.t)} <small>${day(o.u)}까지</small></h4><p>원하는 선수: ${o.ge.map((i) => esc(g.P[i].n)).join(', ')}</p>${pack(o.t, o.gi, o.pk)}<div class="bs">${btn('oa:' + o.i, '수락', 'go')}${btn('oe:' + o.i, '조건 바꾸기', 'gh1')}${btn('ox:' + o.i, '거절', 'gh0')}</div></article>`).join('')}</div>`
      : '<p>받은 제안이 없습니다. 시즌을 진행하면 다른 구단에서 제안이 옵니다.</p>';
  }
  function faV() {
    V.fp ??= '';
    const L = C.PL(g)
        .filter((p) => !p.t && fpOk(p, V.fp))
        .sort((a, b) => b.o - a.o)
        .slice(0, 40),
      rm = C.room(g, g.me);
    return `<p class="nt">지금 한 선수에게 줄 수 있는 최대 연봉은 ${M1(rm)}입니다. ${KBL ? `국내 선수는 ${C.RMAX}명까지(현재 ${C.std(g, g.me)}명), 외국인은 2명, 아시아쿼터는 1명까지 보유할 수 있습니다. 외국인을 바꾸려면 먼저 지금 선수를 방출하세요.` : `정식 계약은 15명까지 가능합니다(현재 ${C.std(g, g.me)}명).`}</p>${seg(
      'fp',
      [
        ['', '전체'],
        ['G', '가드'],
        ['F', '포워드'],
        ['C', '센터'],
        ...(KBL
          ? [
              ['d', '국내'],
              ['fx', '외국인'],
              ['aq', '아시아쿼터'],
            ]
          : []),
      ],
      V.fp,
      '포지션',
    )}<div class="scroll" data-sc="fa"><table class="gl"><thead><tr><th class="name">선수</th><th>능력치</th><th>나이</th><th>잠재력</th><th>요구 연봉</th><th></th></tr></thead><tbody>${L.map((p) => `<tr><td class="name">${pn(p, `${posK(p)}, ${C.arch(p).join(', ')}${p.fic ? ', 가상 선수' : ''}`)}</td><td>${ov(p.o)}</td><td>${C.ageOn(p, g.date)}</td><td>${Math.round(p.pt)}</td><td>${MP(p, C.ask(g, p))}</td><td>${btn('ng:fa:' + p.i, '협상', 'gh1')}</td></tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- 훈련 ----------
  const glOk = (p) =>
    p.t == g.me &&
    !p.fx &&
    !p.aq &&
    g.ph == 'season' &&
    !p.gl &&
    (p.tw || C.ageOn(p, g.date) <= 24 || p.o < 70) &&
    (!p.inj || p.inj.u <= g.date);
  function glV() {
    const L = mine(),
      I = L.filter((p) => p.gl),
      O = L.filter(glOk)
        .sort((a, b) => b.pt - b.o - a.pt + a.o)
        .slice(0, 8),
      li = (p, b) =>
        `<li>${ov(p.o)}${pn(p, `${C.ageOn(p, g.date)}세, 잠재력 ${Math.round(p.pt)}${p.gl ? `, ${C.DL} 평균 ${f1(Math.max(6, 13 + (p.o - 62) * 0.9))}점` : `, ${LN} 평균 ${f1(pg(p, 'min'))}분`}`)}${b}</li>`;
    return `<section><h3>${C.DL} <small>${I.length}/4명</small></h3><p class="nt">많이 못 뛰는 젊은 선수를 보내면 매 경기 30분 넘게 뛰며 더 빨리 큽니다. 그동안 ${LN} 경기에는 나올 수 없고, 다치는 선수가 많으면 자동으로 불러올립니다.</p>${g.ph != 'season' ? '<p>정규시즌에만 보낼 수 있습니다.</p>' : `<ul class="fb gl0">${I.map((p) => li(p, btn('gl:' + p.i, '불러올리기', 'gh1'))).join('')}${O.map((p) => li(p, btn('gl:' + p.i, '보내기', 'gh1', I.length >= 4 ? ' disabled' : ''))).join('')}</ul>${I.length + O.length ? '' : '<p>보낼 만한 선수가 없습니다.</p>'}`}</section>`;
  }
  function training() {
    const t = g.tr,
      L = mine().sort((a, b) => b.pt - b.o - (a.pt - a.o)),
      nd = 30 - C.dayDiff(g.lastDev, g.date),
      D = {
        bal: '모든 능력을 고르게 다듬습니다.',
        off: '득점력과 파울 유도를 키웁니다.',
        thr: '3점과 자유투를 집중해서 연습합니다.',
        def: '수비, 스틸, 블록, 리바운드를 키웁니다.',
        pas: '패스와 볼 간수를 키웁니다.',
        con: '체력을 끌어올립니다.',
        rest: '성장은 느리지만 체력이 빨리 돌아옵니다.',
      };
    return `${glV()}<div class="g2"><div><section><h3>팀 훈련 <small>다음 보고서까지 ${Math.max(0, nd)}일</small></h3><div class="to">${Object.entries(
      C.FOC,
    )
      .map(([k, [l]]) =>
        btn('foc:' + k, `<b>${l}</b><small>${D[k]}</small>`, '', ` aria-pressed="${t.foc == k}"`),
      )
      .join('')}</div></section><section><h3>훈련 강도</h3>${seg(
      'int',
      [
        [0, '가볍게'],
        [1, '보통'],
        [2, '강하게'],
      ],
      t.int,
      '훈련 강도',
    )}<p class="nt">강할수록 빨리 성장하지만 체력 회복이 느려지고 훈련 중 부상이 생길 수 있습니다.</p></section></div><div><section><h3>개인 훈련</h3><p class="nt">성장할 여지가 큰 선수부터 보여 줍니다. 고른 능력치가 먼저 오릅니다.</p><ul class="mn">${L.map((p) => `<li class="in">${ov(p.o)}${pn(p, `${C.ageOn(p, g.date)}세, 잠재력 ${Math.round(p.pt)}`)}<select data-ind="${p.i}" id="ind-${p.i}" aria-label="${esc(p.n)} 개인 훈련"><option value="">팀 훈련만</option>${['ins', 'thr', 'ft', 'use', 'pas', 'hnd', 'reb', 'def', 'stl', 'blk', 'sta'].map((k) => `<option value="${k}"${t.ind[p.i] == k ? ' selected' : ''}>${C.AN[k]} ${p.a[k]}</option>`).join('')}</select></li>`).join('')}</ul></section></div></div>`;
  }

  // ---------- 리그 ----------
  function league() {
    V.lg ??= 'st';
    return (
      seg(
        'lg',
        [
          ['st', '순위'],
          ['sc', '우리 일정'],
          ['ld', '기록 순위'],
          ...(g.po ? [['po', '플레이오프']] : []),
          ['ev', '이벤트'],
          ['car', '통산 기록'],
          ['hof', '명예의 전당'],
          ['hi', '감독 기록'],
          ['rk', '감독 순위표'],
        ],
        V.lg,
        '리그 메뉴',
      ) +
      { st: stV, sc: scV, ld: ldV, po: bracket, hi: hiV, ev: evV, car: carV, hof: hofV, rk: rankV }[V.lg]()
    );
  }
  const stV = () =>
    `<div class="${KBL ? '' : 'g2'}">${(KBL ? ['E'] : ['E', 'W'])
      .map((c) => {
        const L = C.table(g, c),
          a = g.rec[L[0]];
        return `<section><h3>${KBL ? '정규리그 순위' : (c == 'E' ? '동부' : '서부') + ' 컨퍼런스'}</h3><div class="scroll" data-sc="s${c}"><table class="gl"><thead><tr><th class="name">구단</th><th>승</th><th>패</th><th>승차</th><th>득실</th><th>최근 10</th><th>연속</th></tr></thead><tbody>${L.map(
          (t, i) => {
            const r = g.rec[t],
              gp = r.w + r.l || 1;
            return `<tr class="${t == g.me ? 'me' : ''}${i == 5 || i == (KBL ? 1 : 9) ? ' cut' : ''}"><td class="name"><span class="rk">${i + 1}</span>${badge(t)} ${nick(t)}</td><td>${r.w}</td><td>${r.l}</td><td>${(a.w - r.w + r.l - a.l) / 2 || '-'}</td><td>${((r.pf - r.pa) / gp > 0 ? '+' : '') + f1((r.pf - r.pa) / gp)}</td><td>${r.l10.filter((x) => x).length}-${r.l10.filter((x) => !x).length}</td><td class="t">${r.st ? Math.abs(r.st) + (r.st > 0 ? '연승' : '연패') : '-'}</td></tr>`;
          },
        ).join('')}</tbody></table></div></section>`;
      })
      .join('')}</div>`;
  function scV() {
    const L = g.S.filter((x) => x.h == g.me || x.a == g.me),
      ms = [...new Set(L.map((x) => x.d.slice(0, 7)))];
    V.sm = ms.includes(V.sm) ? V.sm : ms.includes(g.date.slice(0, 7)) ? g.date.slice(0, 7) : ms.at(-1);
    return `${seg(
      'sm',
      ms.map((m) => [m, +m.slice(5) + '월']),
      V.sm,
      '달',
    )}<ul class="rl">${L.filter((x) => x.d.startsWith(V.sm))
      .map((x) => {
        const q = gmOf(x, g.me);
        return `<li class="${x.d == g.date ? 'td' : ''}"><span>${day(x.d)} ${wd(x.d)}</span>${badge(q.o)}<span>${q.home ? '홈' : '원정'} ${nick(q.o)}${x.po ? `<small>${esc(x.po)}</small>` : ''}</span><b class="${x.f && q.w ? 'w' : ''}">${x.f ? (q.w ? '승' : '패') : ''}</b><em>${x.f ? q.a + '-' + q.b : '예정'}</em></li>`;
      })
      .join('')}</ul>`;
  }
  function ldV() {
    const K = [
        ['pts', '득점'],
        ['reb', '리바운드'],
        ['ast', '어시스트'],
        ['stl', '스틸'],
        ['blk', '블록'],
        ['tpm', '3점 성공'],
      ],
      mx = Math.max(1, ...C.TEAMS.map((t) => g.rec[t].w + g.rec[t].l)),
      L = C.PL(g).filter((p) => p.t && p.s[0] >= mx * 0.6);
    return `<div class="ldg">${K.map(
      ([k, l]) =>
        `<section><h3>${l}</h3><ol class="ld">${[...L]
          .sort((a, b) => pg(b, k) - pg(a, k))
          .slice(0, 10)
          .map(
            (p) => `<li class="${p.t == g.me ? 'me' : ''}">${badge(p.t)}${pn(p)}<b>${f1(pg(p, k))}</b></li>`,
          )
          .join('')}</ol></section>`,
    ).join('')}</div>`;
  }
  function bracket() {
    const P = g.po;
    if (!P) return '';
    const s = (x) => {
      const r = (t, w, k) =>
        `<div class="${x.win ? (x.win == t ? 'w' : 'l') : ''}${t == g.me ? ' me' : ''}">${badge(t)}<span>${nick(t)}</span><b>${x.n == 1 ? (x.win ? (x.win == t ? '승' : '패') : '') : w}</b></div>`;
      return `<li>${r(x.h, x.w[0])}${r(x.a, x.w[1])}</li>`;
    };
    return `<section><h3>플레이오프 대진${P.champ ? ` <small>우승 ${nick(P.champ)}</small>` : ''}</h3><div class="bk scroll" data-sc="bk">${C.RN.map(
      (l, r) => {
        const L = P.s.filter((x) => x.r == r);
        return L.length && l ? `<div><h4>${l}</h4><ul>${L.map(s).join('')}</ul></div>` : '';
      },
    ).join('')}</div></section>`;
  }
  const pl = (x, z = '') =>
    `<li>${badge(x.t)}<span>${g.P[x.i] ? pn(g.P[x.i]) : esc(x.n)}</span><b>${z}</b></li>`;
  function evV() {
    const E = C.ev(g),
      A = E.as,
      c = E.cup,
      nm = (i) => g.P[i];
    return `<div class="g2"><div><section><h3>올스타전 <small>${KBL ? '1월 중순' : '2월 중순'}</small></h3>${
      !A
        ? `<p class="nt">명단은 ${KBL ? '1월 6일' : '2월 5일'}에 발표됩니다.</p>`
        : `${
            A.r
              ? `<p class="big0">${KBL ? '1팀' : '동부'} ${A.r.sc.E} : ${A.r.sc.W} ${KBL ? '2팀' : '서부'}</p><p>MVP ${esc(A.r.mv.n)} (${nick(A.r.mv.t)}), ${A.r.mv.v}점</p><div class="ev2"><div><h4>3점 콘테스트</h4><ol class="evl">${A.r.tp
                  .slice(0, 4)
                  .map((x) => pl(x, x.b ? `결승 ${x.b}` : `예선 ${x.a}`))
                  .join(
                    '',
                  )}</ol></div><div><h4>덩크 콘테스트</h4><ol class="evl">${A.r.dk.map((x) => pl(x, x.b ? `결승 ${x.b}` : `예선 ${x.a}`)).join('')}</ol></div></div>`
              : '<p>명단이 나왔고 경기는 곧 열립니다.</p>'
          }<div class="ev2">${['E', 'W'].map((k) => `<div><h4>${KBL ? (k == 'E' ? '1팀' : '2팀') : k == 'E' ? '동부' : '서부'} 명단 <small>감독 ${nick(A.co[k])}</small></h4><ol class="evl">${A[k].map((i, n) => (nm(i) ? pl({ i, t: nm(i).t, n: nm(i).n }, n < 5 ? '선발' : '') : '')).join('')}</ol></div>`).join('')}</div>`
    }</section></div>
 <div>${
   KBL
     ? ''
     : `<section><h3>NBA컵 <small>12월, 우승 상금 $10M</small></h3>${
         c
           ? `${c.win ? `<p class="big0">우승 ${nick(c.win)}</p><p>MVP ${esc(c.mvp?.n || '-')}</p>` : ''}${[
               '8강',
               '4강',
               '결승',
             ]
               .map((l, n) => {
                 const L = c.g.filter((q) => q.r == n);
                 return L.length
                   ? `<h4>${l}</h4><ul class="evl">${L.map((q) => `<li>${badge(q.h)}<span>${q.w == q.h ? '<b>' : ''}${nick(q.h)}${q.w == q.h ? '</b>' : ''} 대 ${q.w == q.a ? '<b>' : ''}${nick(q.a)}${q.w == q.a ? '</b>' : ''}</span><b>${q.s || '예정'}</b></li>`).join('')}</ul>`
                   : '';
               })
               .join('')}`
           : g.start > `${g.sy - 1}-12-01`
             ? '<p class="nt">이번 시즌은 NBA컵이 끝난 뒤에 지휘를 시작했습니다. 다음 시즌부터 열립니다.</p>'
             : g.date > `${g.sy - 1}-12-09`
               ? '<p class="nt">이번 시즌에는 열리지 않았습니다.</p>'
               : '<p class="nt">12월 5일 성적으로 콘퍼런스마다 네 팀이 8강에 오릅니다.</p>'
       }</section>`
 }<section><h3>이달의 선수 ${KBL ? '<small>국내, 외국인 한 명씩</small>' : ''}</h3>${
   E.mon.length
     ? [...E.mon]
         .reverse()
         .map(
           (o) =>
             `<h4>${o.m}월${o.co ? ` <small>이달의 감독 ${esc(g.name)} (${o.co})</small>` : ''}</h4><ul class="evl">${['E', 'W'].map((k) => (o[k] ? pl(o[k], o[k].x) : '')).join('')}</ul>`,
         )
         .join('')
     : '<p class="nt">매달 1일에 발표합니다.</p>'
 }</section></div></div>`;
  }
  function carV() {
    const K = [
        ['득점', 1],
        ['리바운드', 2],
        ['어시스트', 3],
        ['3점 성공', ''],
      ].slice(0, 3),
      L = C.PL(g)
        .filter((p) => p.cr)
        .map((p) => [p, C.car(p)]);
    return `<p class="nt">${KBL ? '이번 시즌부터 쌓인 정규리그 기록입니다. 지난 시즌까지의 기록은 들어 있지 않습니다.' : '지금 뛰는 선수들의 정규시즌 통산 기록입니다. 이번 시즌 기록도 더했습니다.'}</p><div class="ldg">${K.map(
      ([l, k]) =>
        `<section><h3>${l}</h3><ol class="ld">${[...L]
          .sort((a, b) => b[1][k] - a[1][k])
          .slice(0, 15)
          .map(
            ([p, c]) =>
              `<li class="${p.t == g.me ? 'me' : ''}">${p.t ? badge(p.t) : '<span class="b fa0">FA</span>'}${pn(p)}<b>${c[k].toLocaleString()}</b></li>`,
          )
          .join('')}</ol></section>`,
    ).join('')}</div>`;
  }
  const hof1 = (h, x = '') =>
    `<li><div><b>${esc(h.n)}</b><small>${h.t ? nick(h.t) + ', ' : ''}${sea(h.y)}시즌 뒤 은퇴. 통산 ${h.c[1].toLocaleString()}점 ${h.c[2].toLocaleString()}리바운드 ${h.c[3].toLocaleString()}어시스트</small>${h.aw.length ? `<small>게임 속 수상: ${h.aw.map(([k, n]) => `${C.HN[k] || k} ${n}회`).join(', ')}</small>` : ''}</div>${x}</li>`;
  const hofV = () =>
    `<p class="nt">수상 경력이나 통산 득점이 뛰어난 선수가 은퇴하면 헌액됩니다.</p>${g.hof?.length ? `<ul class="hof">${g.hof.map((h) => hof1(h)).join('')}</ul>` : '<p>아직 헌액된 선수가 없습니다.</p>'}`;
  const hiV = () =>
    `<p>통산 ${g.careerW}승 ${g.careerL}패, 우승 ${g.hist.filter((h) => h.r == 6).length}회</p>${
      g.hist.length
        ? `<div class="scroll" data-sc="hi"><table class="gl"><thead><tr><th class="name">시즌</th><th>성적</th><th>결과</th><th>목표</th><th>우승</th><th>MVP</th></tr></thead><tbody>${[
            ...g.hist,
          ]
            .reverse()
            .map(
              (h) =>
                `<tr><td class="name">${sea(h.y)} ${badge(h.t)}</td><td>${h.w}-${h.l}</td><td class="t">${C.RL[h.r]}</td><td class="t">${esc(h.goal)}</td><td class="t">${nick(h.ch)}</td><td class="t">${esc(h.mvp)}</td></tr>`,
            )
            .join('')}</tbody></table></div>`
        : '<p class="nt">시즌을 마치면 기록이 쌓입니다.</p>'
    }`;

  // ---------- 구단 ----------
  function club() {
    const c = g.club,
      v = C.pay(g, g.me),
      tx = C.taxBill(g, v),
      K = C.capFor(g.yr),
      lv = (n) =>
        `<span class="lv" role="img" aria-label="${n}단계">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
    return `<div class="g2"><div><section><h3>구단주</h3><div class="ow"><strong>${Math.round(g.tru)}</strong><div><p>시즌 목표: <b>${esc(g.goal.l)}</b></p>${bar(g.tru, g.tru >= 60 ? 'g' : g.tru < 30 ? 'b' : 'm', '구단주 신뢰')}<p class="nt">신뢰가 0이 되면 해임됩니다. 이기고, 과제를 해내고, 흑자를 내면 오릅니다.</p></div></div>${tasks()}</section>
 <section><h3>재정</h3><dl class="ps"><div><dt>운영 자금</dt><dd class="${c.cash < 0 ? 'neg' : ''}">${M1(c.cash)}</dd></div><div><dt>시즌 수입</dt><dd>${M1(c.inc)}</dd></div><div><dt>시즌 지출</dt><dd>${M1(c.exp)}</dd></div><div><dt>총연봉</dt><dd>${M1(v)}</dd></div><div><dt>${KBL ? '기금 납부액' : '사치세'}</dt><dd>${M1(tx)}</dd></div><div><dt>캡까지</dt><dd class="${K.cap - v < 0 ? 'neg' : ''}">${M1(K.cap - v)}</dd></div></dl><div class="bs">${btn('sq:cap', '샐러리캡 자세히 보기', 'gh1')}</div></section>
 <section><h3>입장권 가격</h3>${seg(
   'tix',
   C.TIX.map((t, i) => [i, KBL ? `${t[0]} ${(t[1] * 200).toLocaleString()}원` : `${t[0]} $${t[1]}`]),
   c.tix,
   '입장권 가격',
 )}<p class="nt">팬 관심도 ${Math.round(c.hype)}, 예상 좌석 점유율 ${Math.round(C.attend(g))}%. ${c.last ? `지난 홈 경기 수입은 ${M1(c.last)}입니다. ` : ''}싸게 팔면 관심도가 오르고, 비싸게 팔면 조금씩 떨어집니다.</p></section></div>
 <div><section><h3>스태프 <small>매달 15일에 지원자가 바뀝니다</small></h3><ul class="stf">${Object.entries(
   C.STF,
 )
   .map(
     ([k, [l, d]]) =>
       `<li><div><b>${l}: ${esc(c.stf[k].n)}</b>${lv(c.stf[k].lv)}<small>${d} 연봉 ${M1(c.stf[k].pay)}</small></div>${btn('st:' + k, V.st == k ? '닫기' : '지원자 보기', 'gh0')}${V.st == k ? `<ul>${c.cand[k].map((x, i) => `<li><span>${esc(x.n)}${lv(x.lv)}<small>연봉 ${M1(x.pay)}</small></span>${btn(`hire:${k}:${i}`, `고용 (위약금 ${M1(c.stf[k].pay * 0.5 + 1)})`, 'gh1')}</li>`).join('') || '<li>남은 지원자가 없습니다.</li>'}</ul>` : ''}</li>`,
   )
   .join('')}</ul></section>
 <section><h3>시설</h3><ul class="stf">${Object.entries(C.FAC)
   .map(
     ([k, [l, d]]) =>
       `<li><div><b>${l}</b>${lv(c.fac[k])}<small>${d}</small></div>${c.fac[k] < 5 ? btn('bld:' + k, `확장 ${M1(C.facCost(c.fac[k]))}`, 'gh1', c.cash < C.facCost(c.fac[k]) ? ' disabled' : '') : '<span>최고 단계</span>'}</li>`,
   )
   .join('')}</ul></section>
 <section><h3>영구결번</h3>${(g.num?.[g.me] || []).length ? `<ul class="hof">${g.num[g.me].map((h) => hof1(h, `<strong class="num">${esc(h.no)}</strong>`)).join('')}</ul>` : '<p class="nt">우리 팀에서 오래 뛴 스타가 은퇴하면 지정할 수 있습니다.</p>'}${(g.numc || []).length ? `<h4>후보</h4><ul class="hof">${g.numc.map((h, n) => hof1(h, btn('num:' + n, `${esc(h.no)}번 영구결번`, 'gh1'))).join('')}</ul>` : ''}</section><section><h3>감독 은퇴</h3><p class="nt">${C.canRet(g) ? '지금까지의 기록으로 감독 생활을 평가받고 마무리합니다. 은퇴한 뒤에도 기록을 볼 수 있고, 원하면 복귀할 수도 있습니다. 은퇴하면 최종 평점이 나오고 순위표에 올릴 수 있습니다.' : `다섯 번째 시즌부터 은퇴할 수 있습니다. 지금은 ${g.yr + 1}번째 시즌입니다.`}</p><div class="bs">${btn('ret', V.rt0 ? '정말 은퇴하기' : '은퇴하기', V.rt0 ? 'go' : 'gh1', C.canRet(g) ? '' : ' disabled')}${V.rt0 ? btn('rtx', '취소', 'gh0') : ''}</div></section><section><h3>게임 관리</h3><p class="nt">하루가 지날 때마다 이 브라우저에 자동으로 저장합니다.${cloud ? ' 로그인한 계정에도 저장되어 다른 기기에서 이어할 수 있습니다.' : ''}</p><div class="bs">${btn('quit', '저장하고 시작 화면으로', 'gh1')}</div></section></div></div>`;
  }
  function retV() {
    const L = C.legacy(g),
      H = g.hist,
      n = g.careerW + g.careerL,
      tm = [...new Set([...H.map((h) => h.t), g.me])],
      b = L.b;
    return `<section class="cd chp"><h3>${esc(g.name)} 감독 은퇴</h3><p class="big0">${C.rating(C.rankE(g).h, g.coy || 0)?.g || L.l}</p><p>${sea(g.ret.y)}시즌 ${day(g.ret.d)}, ${H.length ? `${H.length}시즌을 마친 뒤` : ''} 감독 생활을 마무리했습니다.</p><dl class="ps"><div><dt>통산 성적</dt><dd>${g.careerW}-${g.careerL}</dd></div><div><dt>승률</dt><dd>${n ? f1((g.careerW / n) * 100) : 0}%</dd></div><div><dt>우승</dt><dd>${L.t}회</dd></div><div><dt>준우승</dt><dd>${L.f}회</dd></div><div><dt>플레이오프</dt><dd>${L.c}회</dd></div></dl><p>지휘한 구단: ${tm.map((t) => `${badge(t)} ${nick(t)}`).join(' ')}</p>${b ? `<p>최고의 시즌은 ${sea(b.y)} ${nick(b.t)}입니다. ${b.w}승 ${b.l}패, ${C.RL[b.r]}.</p>` : ''}</section>${rankV()}<section><h3>시즌별 기록</h3>${hiV()}</section><div class="bs">${btn('quit', '시작 화면으로', 'go')}${btn('unret', '은퇴를 번복하고 복귀하기', 'gh0')}</div>`;
  }
  const firedV = () =>
    `<section class="cd"><h3>감독 해임</h3><p>${T[g.me].full} 구단주가 감독 교체를 결정했습니다. 아래 구단이 당신에게 감독직을 제안했습니다.</p><div class="of">${C.jobs(
      g,
    )
      .map(
        (t) =>
          `<article style="--c:${T[t].c}"><h4>${badge(t)} ${T[t].full}</h4><p>${g.rec[t].w}승 ${g.rec[t].l}패, ${KBL ? '' : confK(t) + ' '}${rankOf(t)}위</p>${keyMen(
            t,
            3,
          )
            .map((p) => `<div>${ov(p.o)}<span>${esc(p.n)}</span></div>`)
            .join('')}<div class="bs">${btn('job:' + t, '제안 수락', 'go')}</div></article>`,
      )
      .join(
        '',
      )}</div><div class="bs">${C.canRet(g) ? btn('ret', V.rt0 ? '정말 은퇴하기' : '여기서 은퇴하기', 'gh1') : ''}${btn('quit', '시작 화면으로', 'gh0')}</div></section>`;

  // ---------- 오프시즌 ----------
  const OS = [
    ['review', '시즌 결산'],
    ['draft', '드래프트'],
    ['resign', '재계약'],
    ['fa', '자유계약'],
    ['camp', '새 시즌 준비'],
  ];
  function offV() {
    const s = g.fo.st,
      i = OS.findIndex((x) => x[0] == s);
    return `<ol class="osb">${OS.map(([k, l], n) => `<li class="${n == i ? 'on' : n < i ? 'dn' : ''}"${n == i ? ' aria-current="step"' : ''}>${l}</li>`).join('')}</ol>${{ review: rvV, draft: drV, resign: rsV, fa: ofV, camp: cpV }[s]()}`;
  }
  function rvV() {
    const h = g.hist.at(-1),
      a = g.aw,
      ch = a.ch == g.me;
    return `<section class="cd${ch ? ' chp' : ''}"><h3>${ch ? `${T[g.me].full}, ${LN} 우승` : `${sea(g.sy)}시즌 결산`}</h3><p class="big0">${h.w}승 ${h.l}패, ${C.RL[h.r]}</p><p>시즌 목표는 "${esc(h.goal)}"이었고, 구단주 신뢰는 ${Math.round(g.tru)}입니다.${ch ? '' : ` 우승은 ${josa(T[a.ch].full, '이', '가')} 차지했습니다.`}</p></section><div class="g2"><section><h3>시즌 수상</h3><ul class="aw">${a.fm ? `<li><small>파이널 MVP</small><b>${esc(a.fm.n)}</b><span>${nick(a.fm.t)}</span></li>` : ''}${a.l.map((x) => `<li><small>${x.k}</small><b>${esc(x.n)}</b><span>${nick(x.t)}, ${x.x}</span></li>`).join('')}</ul></section><section><h3>${KBL ? '베스트 5' : '올NBA 퍼스트 팀'}</h3><ul class="aw">${a.n1.map((x) => `<li><b>${esc(x.n)}</b><span>${nick(x.t)}, ${x.x}</span></li>`).join('')}</ul></section></div>${
      a.n2
        ? `<div class="g2">${
            KBL
              ? ''
              : `<section><h3>올NBA 세컨드, 서드 팀</h3><ul class="aw">${a.n2
                  .concat(a.n3)
                  .map(
                    (x, i) =>
                      `<li><small>${i < 5 ? '세컨드' : '서드'}</small><b>${esc(x.n)}</b><span>${nick(x.t)}</span></li>`,
                  )
                  .join('')}</ul></section>`
          }<section><h3>${KBL ? '수비 5걸' : '올디펜시브 팀'}</h3><ul class="aw">${a.d1.map((x) => `<li><b>${esc(x.n)}</b><span>${nick(x.t)}</span></li>`).join('')}</ul><h3>${KBL ? '신인 5걸' : '올루키 팀'}</h3><ul class="aw">${a.rk.map((x) => `<li><b>${esc(x.n)}</b><span>${nick(x.t)}</span></li>`).join('')}</ul><p>${KBL ? '감독상' : '올해의 감독'}: ${a.co == g.me ? `<b>${esc(g.name)}</b>` : nick(a.co) + ' 감독'}</p></section></div>`
        : ''
    }${bracket()}${((q) => (q ? `<section class="cd"><h3>지금까지의 감독 평점 ${f1(q.s)}점 <small>${q.g}</small></h3><p>${q.x}</p><div class="bs">${btn('goto:lg:rk', '순위표와 비교하기', 'gh1')}</div></section>` : ''))(C.rating(C.rankE(g).h, g.coy || 0))}<div class="bs">${btn('lot', '드래프트 추첨 진행', 'go big')}</div>`;
  }
  function drV() {
    const f = g.fo,
      cur = f.pk[f.log.length],
      my = f.pk.filter((x) => x.t == g.me),
      on = cur?.t == g.me;
    V.dp ??= '';
    const L = f.av
        .map((i) => [i, g.draft[i]])
        .filter(([, d]) => !V.dp || d.ps == V.dp)
        .slice(0, V.dm ? 60 : 24),
      left = 5 - g.draft.filter((d) => d.k).length;
    return `<div class="g2 dg"><div><section><h3>${on ? `${cur.n}순위, 지명할 차례입니다` : cur ? `${cur.n}순위 ${nick(cur.t)} 지명 차례` : '드래프트 종료'}</h3><p class="nt">우리 지명권: ${my.map((x) => x.n + '순위').join(', ') || '없음'}. 능력치와 잠재력은 스카우트가 추정한 범위입니다. 집중 관찰을 쓰면 정확히 볼 수 있습니다(남은 횟수 ${left}).</p><div class="bs">${on ? '' : btn('drun', '우리 차례까지 진행', 'go')}${btn('dall', '남은 지명 모두 맡기기', 'gh0')}</div>${seg(
      'dp',
      [
        ['', '전체'],
        ['G', '가드'],
        ['F', '포워드'],
        ['C', '센터'],
      ],
      V.dp,
      '포지션',
    )}<ul class="pr">${L.map(([i, d]) => {
      const s = C.scout(d);
      return `<li><span class="rk">${d.r}</span><div><b>${esc(d.n)}</b><small>${esc(d.pos)}, ${esc(d.sch)}, ${d.cm}cm, ${d.age}세${d.fic ? ', 가상 선수' : ''}</small><small>${d.pts}점 ${d.reb}리바운드 ${d.ast}어시스트 ${d.blk}블록</small></div><dl><div><dt>현재</dt><dd>${s.o[0] == s.o[1] ? s.o[0] : s.o.join('~')}</dd></div><div><dt>잠재력</dt><dd>${s.p.join('~')}</dd></div></dl>${d.k ? '' : btn('sct:' + i, '집중 관찰', 'gh0', left > 0 ? '' : ' disabled')}${btn('dpk:' + i, '지명', 'go', on ? '' : ' disabled')}</li>`;
    }).join(
      '',
    )}</ul>${f.av.length > 24 ? btn('dm', V.dm ? '접기' : '더 보기', 'gh0') : ''}</section></div><div><section><h3>${f.log.length ? '지명 결과' : '추첨 결과'}</h3><ol class="dl">${f.pk
      .slice(0, f.log.length ? C.PKN : C.PK1 == 10 ? 10 : 16)
      .map((x, n) => {
        const l = f.log[n];
        return `<li class="${x.t == g.me ? 'me' : ''}"><span class="rk">${x.n}</span>${badge(x.t)}<span>${l ? esc(l.nm) : nick(x.t)}${x.o != x.t ? `<small>${nick(x.o)} 지명권</small>` : ''}</span>${l && g.P[l.i] && x.t == g.me ? ov(g.P[l.i].o) : ''}</li>`;
      })
      .join('')}</ol></section></div></div>`;
  }
  function rsV() {
    const f = g.fo;
    return `<section><h3>계약이 끝난 선수 ${f.exp.length}명</h3><p class="nt">다음 시즌 확정 총연봉은 ${M1(C.payN(g, g.me))}, 샐러리캡은 ${M1(C.capFor(g.yr + 1).cap)}입니다. ${KBL ? '우리 선수는 캡의 120%까지 재계약할 수 있고, 외국인은 해마다 새로 계약합니다.' : '우리 선수는 캡을 넘어도 재계약할 수 있습니다.'} 협상 분위기가 바닥나면 선수는 자유계약 시장으로 나갑니다.</p>${
      f.exp.length
        ? `<ul class="ng0">${f.exp
            .map((e) => {
              const p = g.P[e.i],
                k = C.ask(g, p),
                m = moodL(p.mo);
              return `<li>${ov(p.o)}${pn(p, `${C.ageOn(p, g.date)}세, 잠재력 ${Math.round(p.pt)}, 기분 ${m[0]}`)}<span class="ak">시장 가치 ${MP(p, k)}</span>${btn('ng:re:' + e.i, p.np ? '협상 이어가기' : '협상 시작', 'go')}</li>`;
            })
            .join('')}</ul>`
        : '<p>재계약할 선수가 없습니다.</p>'
    }</section>${
      (f.topt || []).filter((i) => g.P[i]?.t == g.me && g.P[i].sal[1] > 0).length
        ? `<section><h3>팀 옵션</h3><ul class="ng0">${f.topt
            .filter((i) => g.P[i]?.t == g.me && g.P[i].sal[1] > 0)
            .map((i) => {
              const p = g.P[i];
              return `<li>${ov(p.o)}${pn(p, `${C.ageOn(p, g.date)}세`)}<span class="ak">다음 시즌 ${MP(p, p.sal[1])}</span>${btn('to:' + i, '옵션 포기하고 내보내기', 'gh0')}</li>`;
            })
            .join('')}</ul><p class="nt">그대로 두면 옵션을 실행해 계약을 이어 갑니다.</p></section>`
        : ''
    }<div class="bs">${btn('ofa', '자유계약 시장 열기', 'go big')}<span class="nt">${f.exp.length ? '재계약하지 않은 선수는 시장으로 나갑니다.' : ''}</span></div>`;
  }
  function ofV() {
    const f = g.fo,
      rm = C.room(g, g.me);
    V.fp ??= '';
    const L = C.PL(g)
      .filter((p) => !p.t && fpOk(p, V.fp))
      .sort((a, b) => b.o - a.o)
      .slice(0, 45);
    return `<section><h3>자유계약 ${f.rd}일차 <small>${C.FAR}일 동안 진행</small></h3><p class="nt">한 선수에게 줄 수 있는 최대 연봉 ${M1(rm)}, 다음 시즌 총연봉 ${M1(C.payN(g, g.me))}, 계약 선수 ${C.nextN(g)}명(여름에는 ${C.SMAX}명, 개막 때는 ${C.RMAX}명까지). 좋은 선수일수록 다른 구단 제안과 비교한 뒤 다음 날 답합니다. 날이 지날수록 남은 선수의 눈높이가 내려갑니다.</p><div class="bs">${btn('fday', '하루 진행', 'go')}${btn('fend', '시장 마감까지 진행', 'gh0')}</div>${
      f.nw?.length
        ? `<details${V.nwo ? ' open' : ''}><summary>어제 계약 ${f.nw.length}건</summary><ul class="nwl">${f.nw
            .slice(0, 20)
            .map(
              (x) =>
                `<li class="${x.t == g.me ? 'me' : ''}">${badge(x.t)} ${esc(x.n)} ${ov(x.o)} <span>${x.y}년, 연 ${MP(g.P[x.i] || {}, x.v)}</span></li>`,
            )
            .join('')}</ul></details>`
        : ''
    }${Object.entries(f.of)
      .filter(([, o]) => o.no)
      .map(
        ([i, o]) =>
          `<p class="neg">${esc(g.P[i].n)}: ${esc(o.no.replace(/^[A-Z]{3}/, (t) => (T[t] ? nick(t) : t)))}.</p>`,
      )
      .join('')}${seg(
      'fp',
      [
        ['', '전체'],
        ['G', '가드'],
        ['F', '포워드'],
        ['C', '센터'],
        ...(KBL
          ? [
              ['d', '국내'],
              ['fx', '외국인'],
              ['aq', '아시아쿼터'],
            ]
          : []),
      ],
      V.fp,
      '포지션',
    )}<ul class="ng0">${L.map((p) => {
      const k = C.ask(g, p) * (f.rd >= 4 ? 0.82 : f.rd == 3 ? 0.92 : 1),
        o = f.of[p.i],
        ok = o && !o.no;
      return `<li class="${ok ? 'on' : ''}">${ov(p.o)}${pn(p, `${posK(p)}, ${C.ageOn(p, g.date)}세, 잠재력 ${Math.round(p.pt)}`)}<span class="ak">시장 가치 ${MP(p, k)}</span>${ok ? `<span class="md g">${o.y}년 ${MP(p, o.v)}, 내일 답변</span>${btn('fx:' + p.i, '제안 취소', 'gh0')}` : o?.no ? '<span class="neg">협상 끝</span>' : btn('ng:off:' + p.i, p.np ? '협상 이어가기' : '협상', 'gh1')}</li>`;
    }).join('')}</ul></section>`;
  }
  const cpV = () => {
    const n = C.nextN(g);
    return `<section class="cd"><h3>새 시즌 준비</h3><p>계약 선수는 ${n}명입니다. ${n > C.RMAX ? `${C.RMAX}명을 넘으면 가치가 낮은 선수부터 방출됩니다.` : n < (KBL ? 14 : 13) ? `${KBL ? 14 : 13}명이 될 때까지 구단이 최저 연봉 선수로 채웁니다.` : '개막 준비가 됐습니다.'} 선수들은 여름 동안 성장하거나 나이가 들어 기량이 달라집니다.</p><div class="bs">${btn('nsea', `${sea(g.sy + 1)}시즌 시작`, 'go big')}${btn('mk:trade', '트레이드 시장 보기', 'gh1')}</div></section>`;
  };

  // ---------- 경기 기록 ----------
  const IV = {
    w: [
      ['team', '"선수들이 모두 잘해 줬습니다."', '모든 선수의 기분이 좋아집니다.'],
      ['star', '"오늘의 주인공은 따로 있습니다."', '가장 잘한 선수의 기분이 크게 좋아집니다.'],
      ['more', '"아직 만족할 때가 아닙니다."', '기분은 조금 떨어지지만 집중력이 오릅니다.'],
    ],
    l: [
      ['me', '"패배는 제 책임입니다."', '선수들의 기분을 지키지만 구단주 신뢰가 조금 떨어집니다.'],
      ['ref', '"운이 따르지 않았습니다."', '기분이 조금 나아집니다.'],
      ['hard', '"이런 경기력으로는 안 됩니다."', '기분이 떨어지지만 다음 경기 집중력이 오릅니다.'],
    ],
  };
  function boxV(b, live) {
    const i = b.h == g.me ? 0 : 1,
      w = b.sc[i] > b.sc[1 - i],
      hd = ['분', '득점', '리바', '어시', '스틸', '블록', '야투', '3점', '자유투', '턴오버', '파울', '+/-'],
      tb = (k) => {
        const t = k ? b.a : b.h;
        return `<h4>${badge(t)} ${T[t].full}</h4><div class="scroll" data-sc="bx${k}"><table class="gl bx"><thead><tr><th class="name">선수</th>${hd.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${b.L[
          k
        ]
          .map((z) => {
            const s = z.s,
              I = C.SI;
            return `<tr><td class="name">${esc(z.n)}${z.st ? '<small>선발</small>' : ''}</td><td>${z.m}</td><td><b>${s[I.pts]}</b></td><td>${s[I.reb]}</td><td>${s[I.ast]}</td><td>${s[I.stl]}</td><td>${s[I.blk]}</td><td>${s[I.fgm]}-${s[I.fga]}</td><td>${s[I.tpm]}-${s[I.tpa]}</td><td>${s[I.ftm]}-${s[I.fta]}</td><td>${s[I.to]}</td><td>${s[I.pf]}</td><td>${z.pm > 0 ? '+' : ''}${z.pm}</td></tr>`;
          })
          .join('')}</tbody></table></div>`;
      };
    const qn = b.qs[0].map((_, n) => (n < 4 ? `${n + 1}쿼터` : `연장${n > 4 ? n - 3 : ''}`));
    return `${live ? '' : `<section class="cd fin"><h3>${w ? '승리' : '패배'}${b.po ? ` <small>${esc(b.po)}</small>` : ''}</h3><div class="fs">${badge(b.h)}<strong>${b.sc[0]} : ${b.sc[1]}</strong>${badge(b.a)}</div><div class="scroll"><table class="gl qt"><thead><tr><th class="name">구단</th>${qn.map((q) => `<th>${q}</th>`).join('')}</tr></thead><tbody>${[0, 1].map((k) => `<tr><td class="name">${nick(k ? b.a : b.h)}</td>${b.qs[k].map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${V.iv ? `<p>${esc(V.iv)}</p>` : V.fresh ? `<h4>경기 뒤 인터뷰</h4><div class="to">${IV[w ? 'w' : 'l'].map(([k, t, d]) => btn('iv:' + k, `<b>${t}</b><small>${d}</small>`)).join('')}</div>` : ''}<div class="bs">${btn('bxx', V.fresh ? '다음 날로' : '닫기', 'go big')}</div></section>`}${tb(i)}${tb(1 - i)}`;
  }

  // ---------- 경기 중계 ----------
  // 한 공격(ev)을 선수 이동, 패스, 슛의 짧은 장면으로 바꿔 코트에 그린다
  const HX = [88.75, 5.25],
    RED = matchMedia('(prefers-reduced-motion:reduce)').matches;
  function startMatch() {
    const x = C.myGame(g);
    if (!x) return;
    V = { ...V, box: null, p: '' };
    M = new C.Match(g, x);
    M.wp = C.winP(g, x.h, x.a);
    const me = x.h == g.me ? 0 : 1;
    mt = {
      me,
      sp: 2,
      pa: false,
      log: [],
      pt: 'sub',
      q: 1,
      sel: '',
      pos: new Map(),
      ball: [47, 25, 0],
      t: 0,
      sc: null,
      raf: 0,
      lt: 0,
      asked: '',
      flash: null,
      dn: false,
    };
    root.innerHTML = matchShell();
    bindCanvas();
    drawMatch();
    say('점프볼로 경기를 시작합니다.', 'q');
    scrollTo(0, root.getBoundingClientRect().top + scrollY);
    loop0();
  }
  function matchShell() {
    const t = (i) =>
      `<div class="st" style="--c:${T[i ? M.a : M.h].c}">${badge(i ? M.a : M.h)}<span>${nick(i ? M.a : M.h)}</span></div>`;
    return `<div class="mw"><div class="sb">${t(0)}<div class="sm0"><strong id="msc">0 : 0</strong><span id="mck">1쿼터 12:00</span></div>${t(1)}</div><canvas id="mcv" role="img" aria-label="경기 장면"></canvas><div class="mctl" id="mctl"></div><div class="mcol"><div><div id="mcall"></div><ol id="mlog" class="lg0" aria-live="polite"></ol></div><div id="mpan"></div></div></div>`;
  }
  const clk = (c) => `${Math.floor(c / 60)}:${String(Math.floor(c % 60)).padStart(2, '0')}`,
    qL = (q) => (q > 4 ? `연장${q > 5 ? q - 4 : ''}` : q + '쿼터');
  function say(t, k, sc) {
    mt.log.unshift([t, k, sc]);
    if (mt.log.length > 60) mt.log.length = 60;
    const o = $('#mlog');
    if (o) {
      const l = document.createElement('li');
      l.className = k || '';
      l.innerHTML = (sc ? `<b>${sc}</b>` : '') + `<span>${esc(t)}</span>`;
      o.prepend(l);
      while (o.children.length > 60) o.lastChild.remove();
    }
  }
  const Z = {
    rim: ['골밑 슛', '레이업', '덩크', '플로터'],
    mid: ['중거리 슛', '풀업 점프슛', '턴어라운드 슛'],
    c3: ['코너 3점'],
    w3: ['윙 3점', '스텝백 3점', '캐치 앤드 슛 3점'],
    t3: ['정면 3점', '풀업 3점'],
  };
  function tell(e) {
    const P = (i) => last(g.P[i]),
      n = P(e.by),
      t = nick(e.o ? M.a : M.h),
      sc = e.sc.join(':'),
      rp = (a) => a[Math.floor(Math.random() * a.length)],
      s = e.z ? rp(Z[e.z]) : '';
    let x = '',
      k = e.o == mt.me ? 'me' : '';
    for (const [i, inn, out] of e.subs)
      if (mt.sp < 8 && i == mt.me)
        say(
          `교체: ${inn.map((z) => last(z.p)).join(', ')} 투입, ${out.map((z) => last(z.p) + (z.f >= C.FO ? `(${C.FO}반칙 퇴장)` : z.why ? `(${z.why})` : '')).join(', ')} ${out.every((z) => z.f >= C.FO) ? '아웃' : '휴식'}`,
          's',
        );
    if (e.k == 'make') {
      x = `${t} ${n}, ${s} 성공.${e.as ? ` ${P(e.as)}의 도움.` : ''}${e.and ? (e.a1 ? ' 추가 자유투까지 넣었습니다!' : ' 추가 자유투는 놓쳤습니다.') : ''}`;
      k += ' pt';
    } else if (e.k == 'miss')
      x = e.bk
        ? `${P(e.bk)}의 블록! ${n}의 ${s}을 막아 냈습니다.`
        : `${t} ${n}의 ${s}, 빗나갑니다.${e.rb ? ` ${e.or ? '공격 ' : ''}리바운드 ${P(e.rb)}.` : ''}`;
    else if (e.k == 'to')
      x = e.st ? `${P(e.st)}의 스틸! ${n}이(가) 공을 빼앗겼습니다.` : `${t} ${n}의 턴오버.`;
    else if (e.k == 'ft') {
      x = `${t} ${n}, 자유투 ${e.fn}개 중 ${e.pts}개 성공.${e.fk ? ' 상대가 파울 작전을 씁니다.' : ''}`;
      if (e.pts) k += ' pt';
    }
    x = x.replace(/(.)이\(가\)/, (_, c) => josa(c, '이', '가'));
    if (x) say(x, k, e.pts ? sc : '');
    if (e.inj) say(`${P(e.inj[0])} 선수가 다쳐 코트를 떠납니다. ${e.inj[1]}.`, 's');
    if (e.tmo != null) say(`${nick(e.tmo ? M.a : M.h)} 작전 타임.`, 's');
    if (e.qe)
      say(
        e.over ? `경기 종료. ${nick(M.h)} ${M.sc[0]}, ${nick(M.a)} ${M.sc[1]}.` : `${qL(e.q)} 종료. ${sc}`,
        'q',
      );
  }
  // 자리 배치: 공격 5명은 대형대로, 수비 5명은 자기 상대와 골대 사이에 선다
  const FORM = [
      [
        [26, 25],
        [22, 8],
        [22, 42],
        [6, 3.5],
        [9, 31],
      ],
      [
        [27, 20],
        [20, 42],
        [6, 46.5],
        [14, 10],
        [8, 20],
      ],
      [
        [25, 30],
        [21, 7],
        [6, 3],
        [12, 38],
        [10, 24],
      ],
    ],
    ZP = {
      rim: () => [3 + Math.random() * 4, -4 + Math.random() * 8],
      mid: () => [13 + Math.random() * 4, -9 + Math.random() * 18],
      c3: () => [1.5, (Math.random() < 0.5 ? -1 : 1) * 22],
      w3: () => [17 + Math.random() * 3, (Math.random() < 0.5 ? -1 : 1) * 18],
      t3: () => [25, -6 + Math.random() * 12],
    };
  function scene(e) {
    const o = e.o,
      A = [...M.side[o].L.filter((z) => e.on[o].includes(z.i))].sort((a, b) => a.p.cm - b.p.cm),
      B = [...M.side[1 - o].L.filter((z) => e.on[1 - o].includes(z.i))].sort((a, b) => a.p.cm - b.p.cm),
      hx = HX[o],
      dr = o == 0 ? -1 : 1,
      F = FORM[Math.floor(Math.random() * 3)],
      to = new Map(),
      at = (d, w) => [hx + dr * d, 25 + w];
    A.forEach((z, i) => {
      const f = F[i] || [20, 25];
      to.set(z.i, [hx + dr * f[0], f[1] + Math.random() * 3 - 1.5]);
    });
    const sh =
      e.k == 'make' || e.k == 'miss' ? at(...(ZP[e.z] || ZP.mid)()) : e.k == 'ft' ? at(13.7, 0) : null;
    const hand = A[0]?.i == e.by && A[1] ? A[1].i : A[0]?.i;
    const t2 = new Map(to);
    if (sh) t2.set(e.by, sh);
    B.forEach((z, i) => {
      const a = A[i];
      if (!a) return;
      const q = t2.get(a.i),
        w = to.get(a.i);
      to.set(z.i, [w[0] + (hx - w[0]) * 0.24, w[1] + (25 - w[1]) * 0.24]);
      t2.set(z.i, [q[0] + (hx - q[0]) * 0.2 + 1, q[1] + (25 - q[1]) * 0.2 + 1]);
    });
    const pass = e.as || hand || e.by;
    mt.sc = { e, to, t2, pass, hx, T: [0.9, 1.5, 2.05, 2.6], hit: 0 };
    if (mt.pos.size > 10) for (const k of [...mt.pos.keys()]) if (!to.has(k)) mt.pos.delete(k);
    for (const [k, v] of to)
      if (!mt.pos.has(k)) mt.pos.set(k, [47 + (Math.random() * 6 - 3), Math.random() < 0.5 ? 1 : 49]);
  }
  function runEv() {
    if (M.over) return finishMatch();
    if (M.clutch(mt.me) && mt.sp < 8 && mt.asked != M.q + ':' + M.poss[mt.me]) {
      mt.asked = M.q + ':' + M.poss[mt.me];
      mt.pa = true;
      mt.cl = 1;
      drawMatch();
      return;
    }
    const on = [0, 1].map((i) => M.on(i).map((z) => z.i)),
      q0 = M.q,
      e = M.step();
    e.on = on;
    if (e.subs.length)
      e.on = [0, 1].map((i) => {
        const s = new Set(on[i]);
        for (const [k, inn, out] of e.subs)
          if (k == i) {
            out.forEach((z) => s.delete(z.i));
            inn.forEach((z) => s.add(z.i));
          }
        return [...s];
      });
    mt.t = 0;
    if (mt.sp >= 8 || RED) {
      tell(e);
      after(e);
    } else scene(e);
    if (M.q != q0 && M.q == 3 && !M.over && mt.sp < 16) {
      mt.half = 1;
    }
  }
  function after(e) {
    const s = $('#msc');
    if (s) s.textContent = e.sc.join(' : ');
    const c = $('#mck');
    if (c) c.textContent = M.over ? '경기 종료' : `${qL(M.q)} ${clk(M.c)}`;
    mt.sc = null;
    if (mt.half && !mt.ht) {
      mt.ht = 1;
      mt.half = 0;
      mt.pa = true;
      drawMatch();
    } else if (!M.over && (mt.n = (mt.n || 0) + 1) % 3 == 0) panel();
    if (e.qe) ctl();
  }
  function loop0() {
    cancelAnimationFrame(mt.raf);
    mt.lt = 0;
    const f = (t) => {
      if (!M || !mt) return;
      const dt = mt.lt ? Math.min(0.05, (t - mt.lt) / 1e3) : 0;
      mt.lt = t;
      if (!mt.pa && !document.hidden) {
        if (mt.sp >= 8) {
          const n = mt.sp >= 99 ? 60 : mt.sp >= 16 ? 4 : 1;
          mt.ac = (mt.ac || 0) + (mt.sp >= 16 ? 1 : dt * 9);
          while (mt.ac >= 1 && !mt.pa && M && !mt.dn) {
            mt.ac -= 1;
            for (let i = 0; i < n && !mt.pa && !mt.dn && M; i++) runEv();
          }
        } else if (!mt.sc) {
          if (RED) {
            mt.ac = (mt.ac || 0) + dt * mt.sp * 0.6;
            if (mt.ac >= 1) {
              mt.ac = 0;
              runEv();
            }
          } else runEv();
        } else tick(dt * mt.sp);
      }
      if (M) paint(dt);
      if (M && mt) mt.raf = requestAnimationFrame(f);
    };
    mt.raf = requestAnimationFrame(f);
  }
  const mix = (a, b, t) => a + (b - a) * t,
    ez = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
  function tick(dt) {
    const s = mt.sc,
      e = s.e,
      [a, b, c, d] = s.T;
    mt.t += dt;
    const t = mt.t,
      tg = t < a ? s.to : s.t2,
      k = 1 - Math.exp(-dt * 4.2);
    for (const [i, p] of mt.pos) {
      const q = tg.get(i);
      if (q) {
        p[0] = mix(p[0], q[0], k);
        p[1] = mix(p[1], q[1], k);
      }
    }
    const P = (i) => mt.pos.get(i) || [47, 25],
      B = mt.ball,
      fly = (u, v, w, h) => {
        const q = ez(w);
        B[0] = mix(u[0], v[0], q);
        B[1] = mix(u[1], v[1], q);
        B[2] = Math.sin(Math.PI * Math.min(1, Math.max(0, w))) * h;
      };
    if (t < a) fly([mix(B[0], P(s.pass)[0], 0.2), mix(B[1], P(s.pass)[1], 0.2)], P(s.pass), 1, 0);
    else if (t < b) fly(P(s.pass), P(e.by), ((t - a) / (b - a)) * 1.6, 1.2);
    else if (e.k == 'to') {
      const x = e.st ? P(e.st) : [47, -2];
      fly(P(e.by), x, (t - b) / (c - b), 0.5);
    } else if (t < c) {
      s.fr ??= [...P(e.by)];
      if (e.bk && t > mix(b, c, 0.35)) fly(s.fr, P(e.bk), 1, 1);
      else fly(s.fr, [s.hx, 25], (t - b) / (c - b), e.z == 'rim' ? 1.2 : 5);
    } else {
      if (!s.hit) {
        s.hit = 1;
        mt.flash = e.pts ? [s.hx, 25, 1, e.o] : null;
        tell(e);
        s.told = 1;
        const q = $('#msc');
        if (q) q.textContent = e.sc.join(' : ');
      }
      if (e.rb && e.k == 'miss') fly([s.hx, 25], P(e.rb), ((t - c) / (d - c)) * 1.5, 1.5);
      else B[2] = 0;
    }
    if (t >= d) {
      if (!s.told) tell(e);
      after(e);
    }
  }
  let cv, cx, cw, ch;
  function bindCanvas() {
    cv = $('#mcv');
    cx = cv.getContext('2d');
    const rs = () => {
      if (!cv.isConnected) return;
      const r = Math.min(2, devicePixelRatio || 1);
      cw = cv.clientWidth;
      ch = (cw * 50) / 94;
      cv.width = cw * r;
      cv.height = ch * r;
      cv.style.height = ch + 'px';
      cx.setTransform(r, 0, 0, r, 0, 0);
    };
    const w = cv.clientWidth;
    rs();
    new ResizeObserver(() => {
      if (cv.clientWidth != cw) rs();
    }).observe(cv.parentElement);
  }
  function paint(dt) {
    if (!cw) return;
    const u = cw / 94,
      c = cx,
      L = (a, b, x, y) => {
        c.beginPath();
        c.moveTo(a * u, b * u);
        c.lineTo(x * u, y * u);
        c.stroke();
      };
    c.fillStyle = '#dba868';
    c.fillRect(0, 0, cw, ch);
    c.fillStyle = '#0000000a';
    for (let i = 0; i < 94; i += 6) c.fillRect(i * u, 0, 3 * u, ch);
    for (const s of [0, 1]) {
      const t = T[s ? M.h : M.a];
      c.fillStyle = t.c;
      c.globalAlpha = 0.82;
      c.fillRect((s ? 75 : 0) * u, 17 * u, 19 * u, 16 * u);
      c.globalAlpha = 1;
    }
    c.strokeStyle = '#fff';
    c.lineWidth = Math.max(1.2, u * 0.22);
    c.strokeRect(0.3 * u, 0.3 * u, 93.4 * u, 49.4 * u);
    L(47, 0, 47, 50);
    c.beginPath();
    c.arc(47 * u, 25 * u, 6 * u, 0, 7);
    c.stroke();
    for (const s of [0, 1]) {
      const f = (x) => (s ? 94 - x : x) * u;
      c.strokeRect(Math.min(f(0), f(19)), 17 * u, 19 * u, 16 * u);
      c.beginPath();
      c.arc(f(19), 25 * u, 6 * u, s ? Math.PI / 2 : -Math.PI / 2, s ? -Math.PI / 2 : Math.PI / 2);
      c.stroke();
      L(s ? 94 : 0, 3, s ? 80 : 14, 3);
      L(s ? 94 : 0, 47, s ? 80 : 14, 47);
      c.beginPath();
      const an = Math.asin(22 / 23.75);
      c.arc(f(5.25), 25 * u, 23.75 * u, s ? Math.PI - an : -an, s ? Math.PI + an : an);
      c.stroke();
      c.lineWidth *= 1.4;
      L(s ? 90 : 4, 22, s ? 90 : 4, 28);
      c.lineWidth /= 1.4;
      c.strokeStyle = '#ff6a1f';
      c.beginPath();
      c.arc(f(5.25), 25 * u, 0.9 * u, 0, 7);
      c.stroke();
      c.strokeStyle = '#fff';
    }
    const r = Math.max(7.5, u * 1.75),
      by = mt.sc?.e.by,
      lab = (t, x, y, s) => {
        c.font = `700 ${s}px "IBM Plex Sans KR",sans-serif`;
        c.textAlign = 'center';
        c.lineWidth = 3;
        c.strokeStyle = '#000b';
        c.strokeText(t, x, y);
        c.fillStyle = '#fff';
        c.fillText(t, x, y);
      };
    for (const i of [0, 1])
      for (const z of M.side[i].L) {
        const p = mt.pos.get(z.i);
        if (!p) continue;
        const x = p[0] * u,
          y = p[1] * u,
          t = T[i ? M.a : M.h];
        c.fillStyle = '#0003';
        c.beginPath();
        c.ellipse(x, y + r * 0.9, r * 0.9, r * 0.35, 0, 0, 7);
        c.fill();
        c.fillStyle = i ? '#fff' : t.c;
        c.strokeStyle = i ? t.c : H.c2(t.id);
        c.lineWidth = Math.max(2, r * 0.24);
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.fill();
        c.stroke();
        c.fillStyle = i ? t.c : '#fff';
        c.font = `700 ${r * 1.15}px "Barlow Condensed","Arial Narrow",sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(z.p.no || '', x, y + 1);
        c.textBaseline = 'alphabetic';
        if (z.i == by && mt.t > 0.5) lab(last(z.p), x, y - r - 4, Math.max(11, u * 1.5));
      }
    const b = mt.ball,
      bx = b[0] * u,
      bz = (b[1] - b[2]) * u;
    c.fillStyle = '#0004';
    c.beginPath();
    c.ellipse(bx, b[1] * u + 2, r * 0.4, r * 0.2, 0, 0, 7);
    c.fill();
    c.fillStyle = '#f07a1c';
    c.strokeStyle = '#5a2508';
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(bx, bz, r * (0.46 + b[2] * 0.03), 0, 7);
    c.fill();
    c.stroke();
    if (mt.flash) {
      const f = mt.flash;
      f[2] -= dt * 1.6 * Math.min(mt.sp, 4);
      if (f[2] <= 0) mt.flash = null;
      else {
        c.globalAlpha = f[2];
        c.strokeStyle = H.c2(f[3] ? M.a : M.h);
        c.lineWidth = 4;
        c.beginPath();
        c.arc(f[0] * u, f[1] * u, (1.2 + (1 - f[2]) * 5) * u, 0, 7);
        c.stroke();
        c.globalAlpha = 1;
      }
    }
  }
  function drawMatch() {
    ctl();
    callBox();
    panel();
  }
  function ctl() {
    const o = $('#mctl');
    if (!o || !mt) return;
    o.innerHTML = `${btn('m:pa', mt.pa ? '계속하기' : '일시 정지', 'go')}${seg(
      'm:sp',
      [
        [1, '1배속'],
        [2, '2배속'],
        [4, '4배속'],
        [8, '문자 중계'],
      ],
      mt.sp,
      '속도',
    )}${btn('m:to', `작전 타임 ${M.to[mt.me]}`, 'gh1', M.to[mt.me] ? '' : ' disabled')}${btn('m:q', '쿼터 끝까지', 'gh0')}${btn('m:end', '결과 보기', 'gh0')}`;
  }
  function callBox() {
    const o = $('#mcall');
    if (!o) return;
    const d = M.sc[mt.me] - M.sc[1 - mt.me];
    o.innerHTML = mt.cl
      ? `<div class="cb" role="alert"><h4>${clk(M.c)} 남은 승부처, ${d > 0 ? d + '점 앞섬' : d < 0 ? -d + '점 뒤짐' : '동점'}. 어떤 공격을 지시할까요?</h4><div class="to">${[
          ['iso', '에이스에게 맡기기', '가장 믿을 만한 선수가 일대일로 해결합니다.'],
          ['three', '3점 세트 플레이', '슈터에게 열린 3점을 만들어 줍니다.'],
          ['drive', '골밑 돌파', '파울이나 쉬운 슛을 노립니다.'],
          ['', '선수들에게 맡기기', '평소처럼 공격합니다.'],
        ]
          .map(([k, l, t]) => btn('m:cl:' + k, `<b>${l}</b><small>${t}</small>`))
          .join('')}</div></div>`
      : mt.ht == 1 && mt.pa
        ? `<div class="cb" role="alert"><h4>하프타임. ${d > 0 ? `${d}점 앞서 있습니다.` : d < 0 ? `${-d}점 뒤져 있습니다.` : '동점입니다.'} 선수들에게 뭐라고 할까요?</h4><div class="to">${[
            ['up', '칭찬하고 북돋우기', '앞서거나 접전일 때 효과가 좋습니다.'],
            ['mad', '강하게 질책하기', '크게 뒤질 때 반전을 노릴 수 있지만 역효과도 있습니다.'],
            ['calm', '차분히 작전 정리', '작지만 확실한 효과가 있습니다.'],
          ]
            .map(([k, l, t]) => btn('m:ht:' + k, `<b>${l}</b><small>${t}</small>`))
            .join('')}</div></div>`
        : '';
  }
  function panel() {
    const o = $('#mpan');
    if (!o || !mt) return;
    if (o.contains(sh.activeElement) && sh.activeElement.tagName == 'SELECT') return;
    const s = M.side[mt.me],
      k = sh.activeElement?.dataset.g,
      on = s.L.filter((z) => z.on).sort((a, b) => a.p.cm - b.p.cm),
      be = s.L.filter((z) => !z.on).sort(
        (a, b) => (a.out || a.f >= C.FO) - (b.out || b.f >= C.FO) || b.p.o - a.p.o,
      ),
      li = (z) => {
        const x = z.s,
          dis = z.out || z.f >= C.FO;
        return `<li>${btn('m:s:' + z.i, `${ov(z.p.o)}<span>${esc(last(z.p))}<small>${dis ? (z.hurt ? '부상' : '퇴장') : `${x[3]}점 ${x[11]}리바 ${x[12]}어시, <i class="${z.f >= C.FO - 1 ? 'neg' : ''}">파울 ${z.f}</i>`}</small></span>${bar(z.e, '', '체력 ' + Math.round(z.e))}<em>${Math.round(z.m)}분</em>`, '', ` aria-pressed="${mt.sel == z.i}"${dis ? ' disabled' : ''}`)}</li>`;
      };
    o.innerHTML = `${seg(
      'm:pt',
      [
        ['sub', '교체'],
        ['tac', '전술'],
        ['box', '기록'],
      ],
      mt.pt,
      '경기 메뉴',
    )}${
      mt.pt == 'sub'
        ? `<div class="bs">${seg(
            'm:man',
            [
              [0, '자동 교체'],
              [1, '내가 바꿀 때만'],
            ],
            s.man ? 1 : 0,
            '교체 방식',
          )}</div><p class="nt">${mt.sel ? '바꿀 선수를 고르세요.' : s.man ? '코치가 교체하지 않습니다. 선수들의 체력을 직접 챙겨 주세요.' : '뺄 선수와 넣을 선수를 차례로 누르면 교체합니다. 5분쯤 지나면 ' + (s.sl ? '시간대별 명단으로 돌아갑니다.' : '코치가 다시 출전 시간을 맞춥니다.')}</p>${foulSeg('m:fr')}<h4>코트 위 ${((f) => (f ? `<small>궁합</small> ${fgr(f)}<small>${esc(f.it[0]?.[1] || '무난한 조합입니다')}</small>` : ''))(on.length == 5 && M.ft(mt.me))}</h4><ul class="sbx">${on.map(li).join('')}</ul><h4>벤치</h4><ul class="sbx">${be.map(li).join('')}</ul>`
        : mt.pt == 'tac'
          ? ['off', 'def']
              .map(
                (k) =>
                  `<h4>${k == 'off' ? '공격' : '수비'}</h4><div class="gs wr">${Object.entries(C.TAC[k])
                    .map(([v, [l]]) => btn(`m:t:${k}:${v}`, l, '', ` aria-pressed="${s.tac[k] == v}"`))
                    .join('')}</div><p class="nt">${C.TAC[k][s.tac[k]][1]}</p>`,
              )
              .join('') +
            `<h4>경기 속도</h4>${seg(
              'm:t:pace',
              Object.entries(C.TAC.pace).sort((a, b) => a[0] - b[0]),
              s.tac.pace,
              '경기 속도',
            )}<h4>공격 리바운드</h4>${seg(
              'm:t:cr',
              Object.entries(C.TAC.cr)
                .sort((a, b) => a[0] - b[0])
                .map(([k, v]) => [k, v[0]]),
              s.tac.cr,
              '공격 리바운드',
            )}${
              s.mp && g.P[s.mp.ace]
                ? `<h4>${esc(last(g.P[s.mp.ace]))} 막기</h4><label class="sm"><span>전담 수비</span><select id="mmby"><option value="">지정 안 함</option>${s.L.filter(
                    (z) => !z.out && z.f < C.FO,
                  )
                    .slice(0, 10)
                    .map(
                      (z) =>
                        `<option value="${z.i}"${s.mp.by == z.i ? ' selected' : ''}>${esc(z.p.n)} (수비 ${z.p.a.def}, 파울 ${z.f})</option>`,
                    )
                    .join('')}</select></label>${seg(
                    'm:db',
                    [
                      [0, '더블팀 안 함'],
                      [1, '필요할 때'],
                      [2, '항상'],
                    ],
                    s.mp.dbl,
                    '더블팀',
                  )}`
                : ''
            }<label class="sm"><span>우리 에이스</span><select id="mstar"><option value="">지정 안 함</option>${s.L.filter(
              (z) => !z.out,
            )
              .slice(0, 10)
              .map(
                (z) => `<option value="${z.i}"${s.tac.star == z.i ? ' selected' : ''}>${esc(z.p.n)}</option>`,
              )
              .join(
                '',
              )}</select></label><p class="nt">상대는 ${C.TAC.off[M.side[1 - mt.me].tac.off][0]} 공격과 ${C.TAC.def[M.side[1 - mt.me].tac.def][0]} 수비를 쓰고 있습니다.</p>`
          : boxV(C.box(M), 1)
    }`;
    if (k && k.startsWith('m:'))
      [...o.querySelectorAll('[data-g]')].find((e) => e.dataset.g == k)?.focus({ preventScroll: true });
  }
  function finishMatch() {
    if (mt.dn) return;
    mt.dn = true;
    cancelAnimationFrame(mt.raf);
    C.commit(g, M);
    const t = M.side[mt.me].tac;
    M = null;
    mt = null;
    V.box = g.lastBox;
    V.fresh = 1;
    V.iv = '';
    g.pend = 1;
    save();
    render();
    root.scrollIntoView();
  }
  function interview(k) {
    const b = V.box,
      i = b.h == g.me ? 0 : 1,
      L = mine(),
      all = (v) => L.forEach((p) => (p.mo = C.clamp(p.mo + v, 5, 99))),
      fo = (v) => L.forEach((p) => (p.fm = C.clamp(p.fm + v, -1.4, 1.4))),
      top = [...b.L[i]].sort((x, y) => C.gsc([1, ...y.s.slice(1)]) - C.gsc([1, ...x.s.slice(1)]))[0];
    V.iv = {
      team: () => {
        all(2);
        return '선수들이 감독의 말에 웃음을 지었습니다.';
      },
      star: () => {
        const p = g.P[top.i];
        p.mo = C.clamp(p.mo + 9, 5, 99);
        return `${top.n} 선수를 치켜세웠습니다.`;
      },
      more: () => {
        all(-1);
        fo(0.22);
        return '선수들이 다음 경기를 벼르고 있습니다.';
      },
      me: () => {
        all(2.4);
        g.tru = C.clamp(g.tru - 1.2, 1, 100);
        return '선수들이 감독을 더 믿게 됐습니다.';
      },
      ref: () => {
        all(1);
        return '분위기가 조금 나아졌습니다.';
      },
      hard: () => {
        all(-2.2);
        fo(0.35);
        return '라커룸이 조용해졌습니다. 다음 경기에서 답해야 합니다.';
      },
    }[k]();
  }

  // ---------- 날짜 진행 ----------
  async function sim(k) {
    if (busy) return;
    busy = true;
    const st = g.date,
      ph = g.ph,
      lim = k == 'next' ? nextG()?.d : k == 'dl' ? C.DEADLINE(g) : k == 'end' ? '' : C.addDay(g.date, +k),
      w0 = g.rec[g.me].w,
      l0 = g.rec[g.me].l;
    let n = 0;
    const ov0 = document.createElement('div');
    ov0.className = 'sp0';
    ov0.setAttribute('role', 'status');
    root.append(ov0);
    try {
      while (n++ < 400) {
        if (g.fired || g.ph == 'off') break;
        if (k == 'end' && ph == 'season' && g.ph != 'season') break;
        if (lim && g.date >= lim) break;
        if (k == 'next' && C.myGame(g)) break;
        C.endDay(g);
        if (n % 4 == 0) {
          ov0.textContent = `${day(g.date)} 진행 중, ${g.rec[g.me].w}승 ${g.rec[g.me].l}패`;
          await new Promise((r) => setTimeout(r));
        }
      }
    } finally {
      ov0.remove();
      busy = false;
    }
    save(1);
    if (k != 'next') {
      const w = g.rec[g.me].w - w0,
        l = g.rec[g.me].l - l0;
      if (w + l) toast(`${w}승 ${l}패를 기록했습니다.`);
    }
    go('home');
    render();
    scrollTo(0, 0);
  }

  // ---------- 누르기 ----------
  const tgl = (a, v) => (a.includes(v) ? a.filter((x) => x != v) : [...a, v]);
  const ACT = {
    md(v) {
      V.md = v;
      V.nm = $('#gmn')?.value || '';
    },
    tm(v) {
      V.nm = $('#gmn')?.value || '';
      V.tm = v;
      V.err = '';
      V.ow = null;
    },
    new() {
      newGame();
      return 1;
    },
    open(n) {
      open(+n);
      return 1;
    },
    del(n) {
      if (V.del != n) {
        V.del = n;
        return;
      }
      metas[n] = null;
      V.del = null;
      try {
        localStorage.removeItem(LK(n));
        localStorage.setItem(SV + '-meta', JSON.stringify(metas));
      } catch {}
      cloud
        ?.doc(+n)
        .delete?.()
        .catch(() => {});
    },
    quit() {
      save(1);
      g = null;
      V = {};
      if (location.hash != HB) location.hash = HB;
    },
    tab(t) {
      go(t);
      return 1;
    },
    mm() {
      V.mm = !V.mm;
      g.msg.forEach((m) => (m.nw = 0));
    },
    p(i) {
      V.p = i;
      V.cut = '';
    },
    pclose() {
      V.p = '';
    },
    sk(k) {
      V.sk = k;
    },
    play() {
      startMatch();
      return 1;
    },
    quick() {
      const x = C.myGame(g);
      if (!x) return;
      C.playAI(g, x);
      V.box = g.lastBox;
      V.fresh = 1;
      V.iv = '';
      g.pend = 1;
      save();
      scrollTo(0, 0);
    },
    box() {
      V.box = g.lastBox;
      V.fresh = 0;
      V.iv = '';
      scrollTo(0, 0);
    },
    bxx() {
      const f = V.fresh;
      V.box = null;
      V.fresh = 0;
      V.iv = '';
      if (f) {
        C.endDay(g);
        g.pend = 0;
        save();
      }
      if (tab != 'home') go('home');
      scrollTo(0, 0);
    },
    iv(k) {
      interview(k);
    },
    sim(k) {
      sim(k);
      return 1;
    },
    talk(id, k) {
      const m = g.msg.find((x) => x.i == id);
      m.done = 1;
      toast(
        k == 'no'
          ? ((g.P[m.act.p].mo = C.clamp(g.P[m.act.p].mo - 8, 5, 99)), '선수가 실망한 표정으로 나갔습니다.')
          : C.talkTo(g, m.act.p, k),
      );
    },
    tp(k) {
      toast(C.talkTo(g, V.p, k));
    },
    star(i) {
      g.tac.star = g.tac.star == i ? '' : i;
      if (g.tac.star) g.tac.off = 'star';
      else if (g.tac.off == 'star') g.tac.off = 'bal';
    },
    cut(i) {
      if (V.cut != i) {
        V.cut = i;
        return;
      }
      const p = g.P[i];
      if (mine().length <= 9) {
        toast('선수가 너무 적어 방출할 수 없습니다.');
        return;
      }
      C.drop(g, p);
      C.mail(g, 'deal', '방출', `${p.n} 선수를 내보냈습니다.`);
      V.p = '';
      V.cut = '';
      if (g.ln.auto) C.autoLine(g);
      toast(`${p.n} 선수를 방출했습니다.`);
    },
    tac(k, v) {
      g.tac[k] = k == 'pace' || k == 'cr' ? +v : v;
      if (k == 'off' && v == 'star' && (!g.tac.star || g.P[g.tac.star]?.t != g.me))
        g.tac.star = mine().filter((p) => C.healthy(g, p))[0].i;
    },
    sw(i) {
      V.sw = V.sw == i ? '' : i;
    },
    in(i) {
      const P = C.myPlan(g);
      if (g.ln.slot) {
        const S = g.ln.sl;
        S[0] = [...P.st];
        for (let k = 0; k < C.GM0 && S[k].includes(V.sw); k++)
          S[k] = [...new Set(S[k].map((x) => (x == V.sw ? i : x)))];
        V.sw = '';
        return;
      }
      g.ln.auto = false;
      g.ln.st = P.st.map((x) => (x == V.sw ? i : x));
      const m = { ...P.mn },
        a = m[V.sw] || 24;
      m[V.sw] = m[i] || 12;
      m[i] = a;
      g.ln.mn = C.norm240(m);
      g.ln.sl = C.autoSlots(g, { st: g.ln.st, mn: g.ln.mn });
      V.sw = '';
    },
    auto(v) {
      g.ln.slot = v == '2';
      g.ln.auto = v == '1';
      if (g.ln.auto) {
        C.autoLine(g);
        g.ln.sl = C.autoSlots(g, { st: g.ln.st, mn: g.ln.mn });
      } else if (g.ln.slot) {
        g.ln.sl ??= C.autoSlots(g);
      }
      V.sw = '';
    },
    qt(v) {
      V.qt = +v;
    },
    slc(q) {
      q = +q;
      for (let k = 0; k < C.QL; k++) g.ln.sl[(q - 1) * C.QL + k] = [...g.ln.sl[(q - 2) * C.QL + k]];
    },
    sle(q) {
      for (let k = 0; k < C.QL; k++) g.ln.sl[(q - 1) * C.QL + k] = [];
    },
    sla() {
      g.ln.sl = C.autoSlots(g);
    },
    fr(v) {
      g.ln.fr = +v;
    },
    cy(v) {
      V.cy = +v;
    },
    sq(v) {
      V.sq = v;
      if (tab != 'squad') {
        location.hash = HB + '-squad';
        return 1;
      }
    },
    xno(id) {
      const m = g.msg.find((x) => x.i == id),
        p = g.P[m.act.p];
      m.done = 1;
      p.mo = C.clamp(p.mo - 4, 5, 99);
      toast(`${last(p)} 선수에게 지금은 연장하지 않겠다고 전했습니다.`);
    },
    ng(k, i) {
      V.ng = C.negStart(g, i, k);
      V.p = '';
    },
    ngx() {
      V.ng = null;
    },
    ngs(k, v) {
      const f = V.ng.f;
      f[k] = k == 'op' ? v : +v;
      if (k == 'y' && f.y < 2) f.op = '';
    },
    ngo() {
      negDo({ ...V.ng.f });
    },
    nga() {
      const N = V.ng;
      const o = { v: N.ak, y: N.y0, r: N.r0, op: '', b: 0 };
      N.f = { ...o };
      negDo(o);
    },
    tq(v) {
      V.tq = v;
      if (tab != 'tactics') {
        go('tactics');
        return 1;
      }
    },
    f5(k) {
      const ids = k.split('.');
      if (g.ln.slot) {
        for (const [a, b] of KBL
          ? [
              [0, 5],
              [20, 24],
            ]
          : [
              [0, 6],
              [24, 29],
            ])
          for (let j = a; j < b; j++) g.ln.sl[j] = [...ids];
      } else {
        const m = { ...C.myPlan(g).mn };
        for (const i of ids) m[i] = Math.max(m[i] || 0, 26);
        g.ln.auto = false;
        g.ln.st = ids;
        g.ln.mn = C.norm240(m);
      }
      V.sw = '';
      toast('선발을 바꿨습니다.');
    },
    mpm(v) {
      const x = nextG(),
        t = x.h == g.me ? x.a : x.h;
      g.mp = v == '1' ? { man: 1, ...C.myMp(g, t) } : null;
    },
    mpd(v) {
      const x = nextG(),
        t = x.h == g.me ? x.a : x.h;
      g.mp = { man: 1, ...C.myMp(g, t), dbl: +v };
    },
    tsim() {
      const x = nextG(),
        t = x.h == g.me ? x.a : x.h,
        k = x.d + t,
        o = V.ts?.k == k ? V.ts.r : null;
      V.ts = { k, o, r: C.trySim(g, x) };
    },
    ret() {
      if (!C.canRet(g)) return;
      if (!V.rt0) {
        V.rt0 = 1;
        return;
      }
      V.rt0 = 0;
      g.ret = { d: g.date, y: g.sy };
      const R = H.rank();
      if (R.uid) {
        const nm = (V.rn ?? (R.nick || g.name || '이름 없는 감독')).trim().slice(0, 20) || '이름 없는 감독';
        g.rk = { n: nm };
        toast('은퇴 완료! 최종 기록을 순위표에 반영하는 중입니다.');
        rankPost();
      } else {
        toast('은퇴했습니다. 로그인 후 순위표에 올릴 수 있습니다.');
      }
      save(1);
      go('home');
      scrollTo(0, 0);
    },
    rtx() {
      V.rt0 = 0;
    },
    unret() {
      const k = g.gid;
      if (g.rk) {
        H.rankSave((m) => {
          delete m[k];
        });
        delete g.rk;
      }
      delete g.ret;
      save(1);
    },
    gohome() {
      tab = 'home';
      location.hash = HB;
      render();
      return 1;
    },
    ro(u) {
      V.ro = V.ro == u ? '' : u;
    },
    rkp() {
      const n = ($('#rkn')?.value || '').trim().slice(0, 20);
      if (!n) {
        toast('순위표에 보일 이름을 적어 주세요.');
        return 1;
      }
      g.rk = { n };
      toast('순위표에 올리는 중입니다.');
      rankPost();
      return 1;
    },
    rkx() {
      const k = g.gid;
      H.rankSave((m) => {
        delete m[k];
      }).then((ok) => {
        if (ok) {
          delete g.rk;
          save();
          toast('순위표에서 내렸습니다.');
          render();
        }
      });
      return 1;
    },
    prs(n) {
      C.answer(g, +n);
      save();
      toast('답변이 전해졌습니다.');
    },
    goto(k, v) {
      if (k == 'lg') {
        V.lg = v;
        if (tab != 'league') {
          go('league');
          return 1;
        }
      } else {
        go(v);
        return 1;
      }
    },
    gl(i) {
      const p = g.P[i];
      if (p.gl) delete p.gl;
      else {
        if (!glOk(p) || mine().filter((q) => q.gl).length >= 4) {
          toast(C.DL + '에는 4명까지 보낼 수 있습니다.');
          return;
        }
        if (mine().filter((q) => C.healthy(g, q)).length <= 9) {
          toast(LN + '에서 뛸 선수가 9명은 남아야 합니다.');
          return;
        }
        p.gl = 1;
        p.mo = C.clamp(p.mo - 3, 5, 99);
      }
      if (g.ln.auto) C.autoLine(g);
      save();
    },
    wl(i) {
      C.toWl(g, i);
      save();
      toast(g.wl[i] ? '관심 선수로 담았습니다.' : '관심 선수에서 뺐습니다.');
    },
    num(n) {
      const h = g.numc.splice(+n, 1)[0];
      ((g.num ??= {})[g.me] ??= []).push(h);
      for (const p of mine()) p.mo = C.clamp(p.mo + 2, 5, 99);
      save();
      toast(`${h.no}번을 영구결번으로 지정했습니다.`);
    },
    t3c() {
      V.t3.mv = {};
    },
    t3d() {
      const x = t3(),
        A = [g.me, x.a, x.b];
      if (!C.judge3(g, A, x.mv).ok) return;
      C.do3(g, A, x.mv);
      x.mv = {};
      save();
      toast('세 팀 트레이드가 성사됐습니다.');
    },
    ap3f() {
      const A = V.ap;
      A.r3 = C.find3(g, A.i, A.kp);
    },
    ap3e(k) {
      const A = V.ap,
        o = A.r3[k];
      V.t3 = { a: g.P[A.i].t, b: o.x, mv: { ...o.mv } };
      V.ap = null;
      V.mk = 't3';
      if (tab != 'market') {
        go('market');
        return 1;
      }
    },
    ap3(k) {
      const A = V.ap,
        o = A.r3[k],
        p = g.P[A.i],
        B = [g.me, p.t, o.x];
      if (A.sure != '3' + k) {
        A.sure = '3' + k;
        return;
      }
      if (!C.judge3(g, B, o.mv).ok) {
        toast('상황이 바뀌어 성사되지 않습니다.');
        A.r3 = null;
        return;
      }
      C.do3(g, B, o.mv);
      V.ap = null;
      V.t3 = null;
      V.tr = null;
      save();
      toast(`${p.n} 선수를 영입했습니다.`);
    },
    ap(i) {
      const p = g.P[i];
      if (!p) return;
      if (p.t && (p.fx || p.aq)) {
        toast(
          '외국인과 아시아쿼터 선수는 다른 팀과 계약 중이면 데려올 수 없습니다. 시즌이 끝나 시장에 나오면 협상할 수 있습니다.',
        );
        return 1;
      }
      if (!p.t) {
        if (g.ph == 'off' && g.fo.st != 'fa') {
          toast('자유계약 시장이 열리면 협상할 수 있습니다.');
          return 1;
        }
        if (g.ph == 'off' && g.fo.of[i]?.no) {
          toast('이 선수와의 협상은 끝났습니다.');
          return 1;
        }
        V.ng = C.negStart(g, i, g.ph == 'off' ? 'off' : 'fa');
        V.p = '';
        return;
      }
      V.p = '';
      V.ap = { i, keep: true };
      apRun();
    },
    apx() {
      V.ap = null;
    },
    apt(k) {
      const A = V.ap,
        o = k == 'n' ? A.r.near : A.r.of[k];
      V.tr = { t: g.P[A.i].t, ge: [...o.ge], gi: [A.i], gp: [...o.gp], pi: [] };
      V.ap = null;
      V.mk = 'trade';
      if (tab != 'market') {
        go('market');
        return 1;
      }
    },
    apd(k) {
      const A = V.ap,
        o = A.r.of[k],
        p = g.P[A.i];
      if (A.sure != k) {
        A.sure = k;
        return;
      }
      if (!C.judge(g, p.t, o.ge, [A.i], o.gp, []).ok) {
        toast('상황이 바뀌어 이 조건으로는 성사되지 않습니다.');
        apRun();
        return;
      }
      C.doTrade(g, p.t, o.ge, [A.i], o.gp, []);
      V.ap = null;
      V.tr = null;
      save();
      toast(`${p.n} 선수를 영입했습니다.`);
    },
    mk(v) {
      V.mk = v;
      if (tab != 'market') {
        go('market');
        return 1;
      }
    },
    pk(a, k) {
      const t = tr(),
        n = a == 'e' ? 'gp' : 'pi';
      t[n] = tgl(t[n], k);
    },
    dotr() {
      const t = tr(),
        J = C.judge(g, t.t, t.ge, t.gi, t.gp, t.pi);
      if (!J.ok) return;
      C.doTrade(g, t.t, t.ge, t.gi, t.gp, t.pi);
      V.tr = { ...t, ge: [], gi: [], gp: [], pi: [] };
      save();
      toast('트레이드가 성사됐습니다.');
    },
    bal() {
      const t = tr(),
        b = C.balance(g, t.t, t.ge, t.gi, t.gp, t.pi);
      if (!b) {
        toast('지금 우리 자원으로는 맞출 수 없습니다.');
        return;
      }
      t.ge = b.ge;
      t.gp = b.gp;
      toast('상대가 받아들일 만한 자원을 더했습니다.');
    },
    clr() {
      const t = tr();
      V.tr = { ...t, ge: [], gi: [], gp: [], pi: [] };
    },
    want(i) {
      const p = g.P[i];
      V.tr = { t: p.t, ge: [], gi: [i], gp: [], pi: [] };
      V.p = '';
      V.mk = 'trade';
      V.box = null;
      if (tab != 'market') {
        go('market');
        return 1;
      }
    },
    fnd(i) {
      V.fd = { ge: [i], w: 'win', r: null };
      V.p = '';
      V.mk = 'find';
      if (tab != 'market') {
        go('market');
        return 1;
      }
    },
    fw(v) {
      V.fd.w = v;
      V.fd.r = null;
    },
    fg(i) {
      V.fd.ge = tgl(V.fd.ge, i).slice(-3);
      V.fd.r = null;
    },
    fgo() {
      V.fd.r = C.finder(g, V.fd.ge, [], V.fd.w);
    },
    ftk(n) {
      const o = V.fd.r[n];
      V.tr = { t: o.t, ge: [...V.fd.ge], gi: o.gi, gp: [], pi: o.pi };
      V.mk = 'trade';
    },
    oa(i) {
      const o = g.offers.find((x) => x.i == i);
      if (!o) return;
      if (g.date > C.DEADLINE(g)) {
        toast('트레이드 마감이 지났습니다.');
        return;
      }
      const J = C.judge(g, o.t, o.ge, o.gi, [], o.pk);
      if (!J.lg) {
        toast(J.why[0] || '지금은 규칙에 맞지 않습니다.');
        return;
      }
      C.doTrade(g, o.t, o.ge, o.gi, [], o.pk);
      g.offers = g.offers.filter((x) => x != o);
      save();
      toast('트레이드가 성사됐습니다.');
    },
    oe(i) {
      const o = g.offers.find((x) => x.i == i);
      V.tr = { t: o.t, ge: [...o.ge], gi: [...o.gi], gp: [], pi: [...o.pk] };
      V.mk = 'trade';
    },
    ox(i) {
      g.offers = g.offers.filter((x) => x.i != i);
    },
    fp(v) {
      V.fp = v;
    },
    foc(k) {
      g.tr.foc = k;
    },
    int(v) {
      g.tr.int = +v;
    },
    lg(v) {
      V.lg = v;
    },
    sm(v) {
      V.sm = v;
    },
    tix(v) {
      g.club.tix = +v;
    },
    st(k) {
      V.st = V.st == k ? '' : k;
    },
    hire(k, i) {
      toast(C.hire(g, k, +i));
    },
    bld(k) {
      toast(C.build(g, k));
    },
    job(t) {
      C.move(g, t);
      save();
      go('home');
    },
    lot() {
      C.lottery(g);
      V.dp = '';
      save();
    },
    drun() {
      C.runDraft(g);
      save();
    },
    dall() {
      C.runDraft(g, 1);
      save();
    },
    dp(v) {
      V.dp = v;
    },
    dm() {
      V.dm = !V.dm;
    },
    sct(i) {
      g.draft[i].k = 1;
    },
    dpk(i) {
      const p = C.take(g, +i);
      toast(`${p.n} 지명. 능력치 ${p.o}, 잠재력 ${Math.round(p.pt)}`);
      C.runDraft(g);
      save();
    },
    to(i) {
      C.release(g.P[i]);
      g.fo.topt = g.fo.topt.filter((x) => x != i);
    },
    ofa() {
      C.openFA(g);
      V.fp = '';
      save();
      scrollTo(0, 0);
    },
    fx(i) {
      delete g.fo.of[i];
    },
    fday() {
      C.faRound(g);
      V.nwo = 1;
      save();
      const m = g.fo.nw.filter((x) => x.t == g.me);
      if (m.length) toast(`${m.map((x) => x.n).join(', ')} 영입에 성공했습니다.`);
      scrollTo(0, 0);
    },
    fend() {
      while (g.fo.st == 'fa') C.faRound(g);
      save();
      scrollTo(0, 0);
    },
    nsea() {
      C.newSeason(g);
      V = {};
      save(1);
      scrollTo(0, 0);
    },
    m(a, b, c) {
      if (!M) return 1;
      const s = M.side[mt.me];
      if (a == 'pa') {
        if (mt.pa && (mt.cl || mt.ht == 1)) {
          if (mt.cl) mt.cl = 0;
          if (mt.ht == 1) mt.ht = 2;
        }
        mt.pa = !mt.pa;
      } else if (a == 'sp') {
        mt.sp = +b;
        mt.sc = null;
        mt.ac = 0;
      } else if (a == 'to') {
        if (M.timeout(mt.me)) {
          say('우리 팀 작전 타임. 선수들이 숨을 고르고 다음 공격을 준비합니다.', 's');
        }
      } else if (a == 'q' || a == 'end') {
        if (mt.sc) {
          if (!mt.sc.told) tell(mt.sc.e);
          after(mt.sc.e);
        }
        const q = M.q;
        mt.pa = false;
        mt.cl = 0;
        if (mt.ht == 1) mt.ht = 2;
        const sp = mt.sp;
        mt.sp = a == 'end' ? 99 : 16;
        let n = 0;
        while (!M.over && n++ < 900 && (a == 'end' || M.q == q)) {
          const e = M.step();
          tell(e);
          if (e.qe || M.over) after(e);
        }
        mt.sp = sp;
        if (M.over) {
          finishMatch();
          return 1;
        }
        if (M.q == 3 && !mt.ht) {
          mt.ht = 1;
          mt.pa = true;
        }
        mt.half = 0;
      } else if (a == 'cl') {
        M.call = b || '';
        mt.cl = 0;
        mt.pa = false;
        if (b)
          say(
            {
              iso: '감독의 지시: 에이스에게 공을 맡깁니다.',
              three: '감독의 지시: 3점 세트 플레이.',
              drive: '감독의 지시: 골밑으로 돌파합니다.',
            }[b],
            's',
          );
      } else if (a == 'ht') {
        const r = M.talk(mt.me, b);
        mt.ht = 2;
        mt.pa = false;
        say('하프타임: ' + r.m, 's');
      } else if (a == 'pt') mt.pt = b;
      else if (a == 'man') s.man = b == '1';
      else if (a == 'db') s.mp.dbl = +b;
      else if (a == 'fr') {
        s.fr = g.ln.fr = +b;
        s.rq = 1;
      } else if (a == 't') {
        s.tac[b] = b == 'pace' || b == 'cr' ? +c : c;
        if (b == 'off' && c == 'star' && !s.tac.star)
          s.tac.star = [...s.L].filter((z) => !z.out).sort((x, y) => y.p.o - x.p.o)[0].i;
        g.tac = { ...s.tac };
      } else if (a == 's') {
        if (!mt.sel) mt.sel = b;
        else if (mt.sel == b) mt.sel = '';
        else {
          const x = s.L.find((z) => z.i == mt.sel),
            y = s.L.find((z) => z.i == b);
          if (x.on != y.on) {
            const [o, n] = x.on ? [x, y] : [y, x];
            const sw = M.swap(mt.me, o.i, n.i);
            if (sw == 'fx')
              toast(
                '지금 쿼터에는 외국인 선수를 1명만 뛰게 할 수 있습니다.'.replace('1명', C.fxLim(M.q) + '명'),
              );
            else if (sw) say(`교체: ${last(n.p)} 투입, ${last(o.p)} 휴식`, 's');
            mt.sel = '';
          } else mt.sel = b;
        }
      }
      drawMatch();
      return 1;
    },
  };
  function onClick(e) {
    const b = e.target.closest('[data-g]');
    if (!b || b.disabled) return;
    const [a, ...r] = b.dataset.g.split(':');
    if (!ACT[a]) return;
    if (!ACT[a](...r)) render();
  }
  function onInput(e) {
    const t = e.target,
      d = t.dataset;
    if (t.id == 'rkn') {
      V.rn = t.value;
      return;
    }
    if (t.id == 'sfq' || d.sf) {
      if (d.sf) V.sf[d.sf] = t.value;
      else {
        if (V.sf.q == t.value) return;
        V.sf.q = t.value;
      }
      $('#srl').innerHTML = srchL();
      return;
    }
    if (t.id == 'apk') {
      if (e.type == 'change') {
        V.ap.keep = t.checked;
        V.ap.sure = null;
        V.ap.r3 = null;
        apRun();
        render();
      }
      return;
    }
    if (V.ng && /^ng[rv]$/.test(t.id)) {
      const f = V.ng.f,
        v = +t.value || 0;
      f.v = v * nU(g.P[V.ng.i]);
      const o = $(t.id == 'ngr' ? '#ngv' : '#ngr');
      o.value = v;
      negLive();
      return;
    }
    if (d.mn && e.type == 'input') {
      t.nextElementSibling.textContent = t.value + '분';
      return;
    }
    if (e.type != 'change') return;
    if (d.mn) {
      const prev = C.myPlan(g),
        m = { ...prev.mn },
        fix = Math.max(0, Math.min(C.GM0 - 6, Math.round(+t.value || 0)));
      if (!g.ln.st.length) g.ln.st = [...prev.st];
      g.ln.auto = false;
      g.ln.slot = false;
      if (fix > 0) m[d.mn] = fix;
      else delete m[d.mn];
      const K = Object.keys(m).filter((k) => k != d.mn),
        cap = C.GM0 - 6,
        target = C.TM - fix;
      if (K.length) {
        const s = K.reduce((a, k) => a + m[k], 0) || 1;
        for (const k of K) m[k] = Math.max(1, Math.min(cap, Math.round((m[k] * target) / s)));
        let diff = target - K.reduce((a, k) => a + m[k], 0),
          guard = 0;
        while (diff !== 0 && guard++ < 400) {
          const pool = diff > 0 ? K.filter((k) => m[k] < cap) : K.filter((k) => m[k] > 1);
          if (!pool.length) break;
          pool.sort((a, b) => (diff > 0 ? m[a] - m[b] : m[b] - m[a]));
          m[pool[0]] += diff > 0 ? 1 : -1;
          diff += diff > 0 ? -1 : 1;
        }
      }
      g.ln.mn = m;
      g.ln.sl = C.autoSlots(g, { st: g.ln.st, mn: m });
      save();
      render();
    } else if (d.ind != null) {
      t.value ? (g.tr.ind[d.ind] = t.value) : delete g.tr.ind[d.ind];
      save();
    } else if (d.tr) {
      const [a, i] = d.tr.split(':'),
        x = tr(),
        n = a == 'e' ? 'ge' : 'gi';
      x[n] = tgl(x[n], i);
      render();
    } else if (t.id == 'gsim' && t.value) sim(t.value);
    else if (t.id == 'gtt') {
      V.tr = { ...tr(), t: t.value, gi: [], pi: [] };
      render();
    } else if (t.id == 'mpace' || t.id == 'mpby') {
      g.mp = {
        man: 1,
        ...C.myMp(g, ((x) => (x.h == g.me ? x.a : x.h))(nextG())),
        [t.id == 'mpace' ? 'ace' : 'by']: t.value,
      };
      save();
      render();
    } else if (d.t3) {
      const x = t3();
      t.value ? (x.mv[d.t3] = t.value) : delete x.mv[d.t3];
      render();
    } else if (t.id == 't3a' || t.id == 't3b') {
      const x = t3(),
        o = x[t.id[2]];
      x[t.id[2]] = t.value;
      for (const k in x.mv) if (x.mv[k] == o || k.startsWith(o + ':') || g.P[k]?.t == o) delete x.mv[k];
      render();
    } else if (t.id == 'mmby') M.side[mt.me].mp.by = t.value;
    else if (t.id == 'gstar') { g.tac.star = t.value; save(); }
    else if (t.id == 'mstar') {
      M.side[mt.me].tac.star = t.value;
      g.tac.star = t.value;
    } else if (t.id == 'gind') {
      t.value ? (g.tr.ind[V.p] = t.value) : delete g.tr.ind[V.p];
      save();
    }
  }

  return {
    show(el, t) {
      if (!root) {
        sh = el.attachShadow({ mode: 'open' });
        sh.innerHTML = '<link rel="stylesheet" href="gm.css"><div id="gmr"></div>';
        root = sh.getElementById('gmr');
        root.addEventListener('click', onClick);
        root.addEventListener('input', onInput);
        root.addEventListener('pointerdown', slotDown);
        root.addEventListener('pointermove', slotMove);
        root.addEventListener('pointerup', slotUp);
        root.addEventListener('pointercancel', slotUp);
        root.addEventListener('keydown', (e) => {
          if ((e.key == 'Enter' || e.key == ' ') && e.target.dataset?.k) {
            e.preventDefault();
            slotDown(e);
            slotUp();
          }
        });
        root.addEventListener('change', onInput);
        loadMeta();
      }
      if (M) return;
      if (V.box && V.fresh && t != 'home') {
        V.box = null;
        V.fresh = 0;
        C.endDay(g);
        g.pend = 0;
        save();
      } else if (V.box && t != tab) V.box = null;
      if (g?.pend && !V.box) {
        C.endDay(g);
        g.pend = 0;
        save();
      }
      V.p = '';
      show(t || 'home');
    },
    hide() {
      if (M && mt) (mt.pa = true), ctl();
    },
    dbg: () => ({ g, M, V }),
  };
};
