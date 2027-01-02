#!/usr/bin/env python3
"""KBL 스탯 허브 자동 업데이트 스크립트 (Python 3 표준 라이브러리 전용).
1. KBL 공식 웹앱 JSON API (https://api.kbl.or.kr):
   - 일정·라이브 점수·종료 결과 -> kbl.json['games']
   - 종료 경기 개인 박스스코어 & 쿼터 점수 -> kbl.json['box'] (최대 6경기/회)
   (외부 접속/해외 IP 제한·응답 구조 변경 시 안전하게 건너뛰고 기존 kbl.json 유지)
2. Google News KR RSS:
   - 카테고리별(이적·부상·계약·이슈) 최신 KBL 뉴스 최대 32건 -> kbl.json['news'] (파이프 형식)
   - 부상/결장 및 최근 30일 이내 복귀 보도 -> kbl.json['inj'], kbl.json['back'], kbl.json['injAt']
   - 30일 초과 오래된 복귀 기록 및 '8월 복귀' 같은 회고성 기사 자동 필터링
"""
import datetime as dt, email.utils, json, os, re, urllib.parse, urllib.request, xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KBL_PATH = os.path.join(ROOT, 'kbl.json')
KBL_API = 'https://api.kbl.or.kr'

TEAM_CODE_MAP = {
    '10': 'MOB', '06': 'KT', '16': 'DB', '30': 'KOGAS', '35': 'SAM',
    '50': 'LG', '55': 'SK', '60': 'KCC', '66': 'SONO', '70': 'KGC',
}

def kst_now():
    return dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=9)

def clean_txt(s):
    return re.sub(r'\s+', ' ', (s or '').replace('|', ' ')).strip()

def map_kbl_team(code=None, name=None):
    c = str(code or '').strip().zfill(2) if str(code or '').strip().isdigit() else str(code or '').strip()
    if c in TEAM_CODE_MAP:
        return TEAM_CODE_MAP[c]
    nm = str(name or '')
    for kw, ab in [
        ('정관장', 'KGC'), ('KGC', 'KGC'), ('안양', 'KGC'),
        ('삼성', 'SAM'), ('서울 삼성', 'SAM'),
        ('SK', 'SK'), ('서울 SK', 'SK'),
        ('가스공사', 'KOGAS'), ('한국가스', 'KOGAS'), ('대구', 'KOGAS'),
        ('KCC', 'KCC'), ('부산', 'KCC'), ('전주', 'KCC'),
        ('KT', 'KT'), ('수원', 'KT'),
        ('DB', 'DB'), ('원주', 'DB'),
        ('소노', 'SONO'), ('SONO', 'SONO'), ('고양', 'SONO'),
        ('LG', 'LG'), ('창원', 'LG'),
        ('현대모비스', 'MOB'), ('모비스', 'MOB'), ('울산', 'MOB'),
    ]:
        if kw in nm:
            return ab
    return ''

def fetch_json(url, timeout=15):
    req = urllib.request.Request(url, headers={
        'User-Agent': 'Mozilla/5.0 (compatible; NBA-KBL-StatHub-Updater/3.4)',
        'Accept': 'application/json, text/plain, */*',
        'Channel': 'WEB',
        'TeamCode': 'XX',
        'Referer': 'https://www.kbl.or.kr/',
        'Origin': 'https://www.kbl.or.kr',
    })
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode('utf-8'))
       
def _pick(d, *keys, default=None):
    if not isinstance(d, dict):
        return default
    for k in keys:
        v = d.get(k)
        if v is not None and v != '':
            return v
    return default

def _as_int(v, default=0):
    try:
        return int(float(v))
    except Exception:
        return default

def _fmt_min(sec_or_str):
    if sec_or_str is None or sec_or_str == '':
        return '0:00'
    s = str(sec_or_str).strip()
    if ':' in s:
        return s
    try:
        val = float(s)
        if val > 60:
            m, sec = divmod(int(round(val)), 60)
            return f'{m}:{sec:02d}'
        m = int(val)
        sec = int(round((val - m) * 60))
        return f'{m}:{sec:02d}'
    except Exception:
        return '0:00'

def _norm_game_date(raw):
    s = re.sub(r'[^0-9]', '', str(raw or ''))
    if len(s) >= 8:
        return f'{s[:4]}-{s[4:6]}-{s[6:8]}'
    return ''

def _norm_game_time(raw):
    s = str(raw or '').strip()
    m = re.search(r'(\d{1,2}):(\d{2})', s)
    if m:
        return f'{int(m.group(1)):02d}:{m.group(2)}'
    d = re.sub(r'\D', '', s)
    if len(d) in (4, 6):
        return f'{int(d[:2]):02d}:{d[2:4]}'
    if len(d) == 3:
        return f'{int(d[0]):02d}:{d[1:3]}'
    return ''

def _find_game_time(g):
    for k in ('gameTime', 'gtime', 'gmTime', 'startTime', 'matchTime', 'playTime', 'gameStartTime', 'gmStartTime', 'startTm', 'game_time', 'g_time', 'gameHour', 'time'):
        t = _norm_game_time(g.get(k))
        if t:
            return t
    for k, v in g.items():
        if any(w in str(k).lower() for w in ('time', 'tm', 'hour')):
            t = _norm_game_time(v)
            if t:
                return t
    return ''

def sync_kbl_official_api(data, now, max_new_boxes=6):
    """api.kbl.or.kr에서 최근 10일~향후 7일 일정·점수·종료 경기 박스스코어 동기화."""
    start_d = '20261001'
    end_d = (now + dt.timedelta(days=7)).strftime('%Y%m%d')
    all_tcodes = ','.join(sorted(TEAM_CODE_MAP.keys()))
    urls = [
        f'{KBL_API}/match/list?fromDate={start_d}&toDate={end_d}&tcodeList={all_tcodes}&seasonGrade=1',
        f'{KBL_API}/match/list?fromDate={start_d}&toDate={end_d}&tcodeList={all_tcodes}',
        f'{KBL_API}/match/list?fromDate={start_d}&toDate={end_d}&seasonGrade=1',
        f'{KBL_API}/match/list?fromDate={start_d}&toDate={end_d}',
    ]
    raw = None
    last_err = ''
    for url in urls:
        try:
            raw = fetch_json(url, timeout=15)
            print(f'[OK] KBL API connected: {url}')
            break
        except Exception as e:
            body = ''
            if hasattr(e, 'read'):
                try:
                    body = e.read().decode('utf-8', errors='ignore')[:160]
                except Exception:
                    pass
            last_err = f'{e} {body}'.strip()
    if raw is None:
        print(f'[WARN] KBL API match/list unavailable: {last_err}')
        return 0, 0

    items = raw if isinstance(raw, list) else (
        _pick(raw, 'data', 'list', 'matches', 'games', 'result', default=[]) or []
    )
    if not isinstance(items, list) or not items:
        keys = list(raw.keys())[:10] if isinstance(raw, dict) else type(raw).__name__
        print(f'[INFO] KBL API returned 0 match items (shape={keys})')
        return 0, 0

    games_map = {}
    order = []
    for line in (data.get('games') or []):
        if not isinstance(line, str) or line.count('|') < 6:
            continue
        p = line.split('|')
        k = f'{p[0]}{p[2]}{p[3]}'
        games_map[k] = line
        order.append(k)

    box_map = data.get('box') if isinstance(data.get('box'), dict) else {}
    updated_games = 0
    added_boxes = 0

    for g in items:
        if g is items[0]:
            print('[DEBUG] KBL match raw:', json.dumps(g, ensure_ascii=False)[:600])
        if not isinstance(g, dict):
            continue
        d_str = _norm_game_date(_pick(g, 'gameDate', 'gdate', 'matchDate', 'date', 'playDate'))
        t_str = _find_game_time(g)
        h_ab = map_kbl_team(_pick(g, 'tcodeH', 'homeTeamCode', 'homeCode'), _pick(g, 'tnameH', 'homeTeamName', 'homeName'))
        a_ab = map_kbl_team(_pick(g, 'tcodeA', 'awayTeamCode', 'awayCode'), _pick(g, 'tnameA', 'awayTeamName', 'awayName'))
        if not d_str or not h_ab or not a_ab:
            continue
        if not t_str and f'{d_str}{h_ab}{a_ab}' in games_map:
            t_str = games_map[f'{d_str}{h_ab}{a_ab}'].split('|')[1]

        hs = _pick(g, 'scoreH', 'homeScore', 'hScore', 'homePoint', default='')
        as_ = _pick(g, 'scoreA', 'awayScore', 'aScore', 'awayPoint', default='')
        st_raw = str(_pick(g, 'gameStatus', 'status', 'endFlag', 'gameState', 'state', default='')).upper()
        if st_raw in ('F', 'END', 'FINAL', 'FINISHED', 'DONE', '3', 'E', 'Y'):
            st = 'F'
        elif st_raw in ('L', 'LIVE', 'ING', 'PLAYING', '2', 'ON'):
            st = 'L'
        elif st_raw in ('X', 'CANCEL', 'CANCELED', 'POSTPONED'):
            st = 'X'
        else:
            st = 'F' if (str(hs).isdigit() and str(as_).isdigit() and (_as_int(hs) + _as_int(as_)) > 0 and d_str < now.strftime('%Y-%m-%d')) else ''

        hs_out = str(_as_int(hs)) if str(hs).strip() != '' else ''
        as_out = str(_as_int(as_)) if str(as_).strip() != '' else ''
        new_line = f'{d_str}|{t_str}|{h_ab}|{a_ab}|{hs_out}|{as_out}|{st}|'
        gk = f'{d_str}{h_ab}{a_ab}'
        if games_map.get(gk) != new_line:
            if gk not in games_map:
                order.append(gk)
            games_map[gk] = new_line
            updated_games += 1

        gmkey = str(_pick(g, 'gmkey', 'gameKey', 'matchKey', 'id', default='') or '').strip()
        if st == 'F' and gmkey and gk not in box_map and added_boxes < max_new_boxes:
            try:
                p_raw = fetch_json(f'{KBL_API}/match/{urllib.parse.quote(gmkey)}/player-stat', timeout=15)
                p_list = p_raw if isinstance(p_raw, list) else (
                    _pick(p_raw, 'data', 'list', 'players', 'playerStats', 'result', default=[]) or []
                )
                rows = []
                for item in p_list:
                    if not isinstance(item, dict):
                        continue
                    pl = item.get('player') if isinstance(item.get('player'), dict) else item
                    rc = item.get('records') if isinstance(item.get('records'), dict) else item
                    pt_ab = map_kbl_team(_pick(pl, 'tcode', 'teamCode'), _pick(pl, 'tname', 'teamName'))
                    nm = clean_txt(_pick(pl, 'pname', 'playerName', 'name', 'player_name'))
                    if not pt_ab or not nm:
                        continue
                    no = clean_txt(str(_pick(pl, 'backNum', 'backNo', 'jersey', 'back_num', default='')))
                    pmin = _as_int(_pick(rc, 'playMin', 'play_min', 'min', default=0))
                    psec = _as_int(_pick(rc, 'playSec', 'play_sec', default=0))
                    mn = f'{pmin}:{psec:02d}'
                    p2m = _as_int(_pick(rc, 'fg', 'fgm2', 'twoPm', 'p2m', default=0))
                    p2a = _as_int(_pick(rc, 'fgA', 'fga2', 'twoPa', 'p2a', default=0))
                    p3m = _as_int(_pick(rc, 'threep', 'tpm', 'threePm', 'p3m', default=0))
                    p3a = _as_int(_pick(rc, 'threepA', 'tpa', 'threePa', 'p3a', default=0))
                    ftm = _as_int(_pick(rc, 'ft', 'ftm', default=0))
                    fta = _as_int(_pick(rc, 'ftA', 'fta', default=0))
                    pts = _as_int(_pick(rc, 'score', 'pts', 'points', default=p2m*2 + p3m*3 + ftm))
                    orb = _as_int(_pick(rc, 'offr', 'oreb', 'or', 'offReb', default=0))
                    drb = _as_int(_pick(rc, 'defr', 'dreb', 'dr', 'defReb', default=0))
                    ast = _as_int(_pick(rc, 'ast', 'assist', 'as', default=0))
                    stl = _as_int(_pick(rc, 'stl', 'steal', 'st', default=0))
                    blk = _as_int(_pick(rc, 'bs', 'blk', 'block', 'bl', default=0))
                    tov = _as_int(_pick(rc, 'to', 'tov', 'turnover', default=0))
                    pf = _as_int(_pick(rc, 'foul', 'pf', 'fouls', default=0))
                    pm_v = _pick(rc, 'marginCn', 'pm', 'plusMinus', 'plus_minus', default='')
                    pm_s = str(_as_int(pm_v)) if str(pm_v).strip() != '' else ''
                    rows.append(f'{pt_ab}|{no}|{nm}|{mn}|{pts}|{p2m}-{p2a}|{p3m}-{p3a}|{ftm}-{fta}|{orb}|{drb}|{ast}|{stl}|{blk}|{tov}|{pf}|{pm_s}')
                if len(rows) >= 10:
                    q_obj = None
                    try:
                        hdr = fetch_json(f'{KBL_API}/match/{urllib.parse.quote(gmkey)}', timeout=10)
                        h_d = _pick(hdr, 'data', 'match', 'game', default=hdr) if isinstance(hdr, dict) else {}
                        qh = [_as_int(_pick(h_d, f'hq{i}', f'homeQ{i}', default=0)) for i in range(1, 5)]
                        qa = [_as_int(_pick(h_d, f'aq{i}', f'awayQ{i}', default=0)) for i in range(1, 5)]
                        if sum(qh) > 0 and sum(qa) > 0:
                            q_obj = {'h': qh, 'a': qa}
                    except Exception:
                        pass
                    box_map[gk] = {'rows': rows, **({'q': q_obj} if q_obj else {})}
                    added_boxes += 1
                    print(f'[OK] KBL box added: {gk} ({len(rows)} rows)')
            except Exception as e:
                print(f'[WARN] KBL box fetch {gmkey}: {e}')

    if updated_games or added_boxes:
        order.sort()
        data['games'] = [games_map[k] for k in order if k in games_map]
        data['box'] = box_map
    print(f'[OK] KBL official API sync: games_updated={updated_games}, boxes_added={added_boxes}, total_boxes={len(box_map)}')
    return updated_games, added_boxes

def pub_mmdd(pub_str, fallback):
    if not pub_str:
        return fallback
    try:
        d = email.utils.parsedate_to_datetime(pub_str)
        if d.tzinfo is None:
            d = d.replace(tzinfo=dt.timezone.utc)
        return (d.astimezone(dt.timezone.utc) + dt.timedelta(hours=9)).strftime('%m/%d')
    except Exception:
        return fallback

def classify_cat(title, fallback='이슈'):
    if re.search(r'트레이드|이적|영입|방출|외국인.*교체|웨이버|신인|드래프트|합류', title):
        return '이적'
    if re.search(r'부상|결장|수술|재활|복귀|이탈|인대|아킬레스|발목|무릎|발바닥|감기|통증|진단', title):
        return '부상'
    if re.search(r'계약|연장|재계약|FA|연봉|옵션|샐러리|보수', title):
        return '계약'
    return fallback

def fetch_rss(query, default_cat, today_mmdd, limit=10):
    q = urllib.parse.quote(query)
    url = f'https://news.google.com/rss/search?q={q}&hl=ko&gl=KR&ceid=KR:ko'
    req = urllib.request.Request(url, headers={'User-Agent': 'NBA-KBL-StatHub-Updater/3.3'})
    with urllib.request.urlopen(req, timeout=15) as r:
        xml_data = r.read()
    root = ET.fromstring(xml_data)
    items = []
    for it in root.findall('.//item')[:limit]:
        title_raw = clean_txt(it.findtext('title'))
        link = (it.findtext('link') or '').strip()
        outlet = clean_txt(it.findtext('source')) or '국내 언론'
        if ' - ' in title_raw:
            t_part, s_part = title_raw.rsplit(' - ', 1)
            title_raw = clean_txt(t_part)
            if not outlet or outlet == '국내 언론':
                outlet = clean_txt(s_part)
        if not title_raw or not link.startswith('https://'):
            continue
        d_str = pub_mmdd(it.findtext('pubDate'), today_mmdd)
        cat = classify_cat(title_raw, default_cat)
        items.append((cat, d_str, title_raw, outlet, link))
    return items

def load_roster_index(kbl_data):
    """kbl.json['roster'](파이프 문자열 리스트) 및 players에서 (선수명 -> 팀코드) 매핑 생성."""
    idx = {}
    roster = kbl_data.get('roster') or []
    if isinstance(roster, list):
        for p in roster:
            if isinstance(p, str) and '|' in p:
                parts = p.split('|')
                nm, tc = parts[0].strip(), parts[1].strip()
                if len(nm) >= 2 and tc:
                    idx[nm] = tc
            elif isinstance(p, dict):
                nm = str(p.get('n') or p.get('name') or '').strip()
                tc = str(p.get('t') or p.get('team') or '').strip()
                if len(nm) >= 2 and tc:
                    idx[nm] = tc
    elif isinstance(roster, dict):
        for team_code, plist in roster.items():
            if not isinstance(plist, list):
                continue
            for p in plist:
                nm = p.split('|')[0].strip() if isinstance(p, str) else str(p.get('n') or p.get('name') or '').strip() if isinstance(p, dict) else ''
                if len(nm) >= 2:
                    idx[nm] = str(team_code)
    for p in (kbl_data.get('players') or []):
        if isinstance(p, str) and '|' in p:
            parts = p.split('|')
            nm, tc = parts[0].strip(), parts[1].strip()
            if len(nm) >= 2 and tc and nm not in idx:
                idx[nm] = tc
    return idx

def _mmdd_days_ago(mmdd_str, now):
    m = re.search(r'(\d{1,2})/(\d{1,2})', str(mmdd_str or ''))
    if not m:
        return None
    mo, da = int(m.group(1)), int(m.group(2))
    today = now.date()
    cands = []
    for yr in (today.year - 1, today.year, today.year + 1):
        try:
            cands.append((today - dt.date(yr, mo, da)).days)
        except ValueError:
            pass
    return min(cands, key=abs) if cands else None

def _has_old_return_month(title, now):
    m = re.search(r'(\d{1,2})월\s*(?:말|초|중순|\d{1,2}일)?\s*복귀', title)
    if not m:
        return False
    mo = int(m.group(1))
    diff = (now.month - mo) % 12
    return 2 <= diff <= 10
def detect_returns_from_box(kbl_data, now, max_days=14):
    T_KO = {'MOB':'현대모비스','KT':'KT','DB':'DB','KOGAS':'한국가스공사','SAM':'삼성','LG':'LG','SK':'SK','KCC':'KCC','SONO':'소노','KGC':'정관장'}
    box = kbl_data.get('box') or {}
    if not isinstance(box, dict) or not box:
        return 0
    team_games = {t: [] for t in T_KO}
    for gk in sorted(box.keys()):
        m = re.match(r'^(\d{4}-\d{2}-\d{2})([A-Z]+)([A-Z]+)$', gk)
        if not m:
            continue
        d_str, h, a = m.group(1), m.group(2), m.group(3)
        b = box.get(gk) or {}
        rows = b.get('rows') or []
        played = {h: {}, a: {}}
        for r in rows:
            if not isinstance(r, str):
                continue
            p = r.split('|')
            if len(p) < 11:
                continue
            tc, nm, mn = p[0], p[2].strip(), p[3]
            if tc in played and nm and mn not in ('', '0:00', '00:00'):
                pts = int(p[4]) if str(p[4]).isdigit() else 0
                reb = (int(p[8]) if str(p[8]).isdigit() else 0) + (int(p[9]) if str(p[9]).isdigit() else 0)
                ast = int(p[10]) if str(p[10]).isdigit() else 0
                played[tc][nm] = (mn, pts, reb, ast)
        for tc, opp in ((h, a), (a, h)):
            if tc in team_games:
                team_games[tc].append((d_str, opp, played[tc]))

    existing_back = [x for x in (kbl_data.get('back') or []) if isinstance(x, str)]
    existing_inj = [x for x in (kbl_data.get('inj') or []) if isinstance(x, str)]
    back_map = {x.split('|')[0].strip(): x for x in existing_back}
    found = []
    today = now.date()

    for tc, games in team_games.items():
        if len(games) < 3:
            continue
        games.sort(key=lambda x: x[0])
        seen = {}
        for idx, (d_str, opp, pl) in enumerate(games):
            for nm in pl:
                seen.setdefault(nm, []).append(idx)
        for nm, idxs in seen.items():
            if len(idxs) < 2:
                continue
            last_i, prev_i = idxs[-1], idxs[-2]
            missed = last_i - prev_i - 1
            if missed < 1:
                continue
            d_str, opp, pl = games[last_i]
            try:
                age = (today - dt.date.fromisoformat(d_str)).days
            except ValueError:
                continue
            if age < 0 or age > max_days:
                continue
            mn, pts, reb, ast = pl[nm]
            parts = d_str.split('-')
            mmdd = f'{int(parts[1])}/{int(parts[2])}'
            opp_ko = T_KO.get(opp, opp)
            stat = f'{pts}점' + (f' {reb}리바운드' if reb >= 4 else '') + (f' {ast}어시스트' if ast >= 5 else '')
            miss_txt = f'{missed}경기 결장 뒤 ' if missed > 1 else '직전 경기 결장 뒤 '
            desc = f'{miss_txt}{opp_ko}전에서 {mn} 뛰며 {stat}을 기록했습니다.'
            found.append((age, nm, tc, f'{nm}|{tc}|{mmdd} 복귀|{desc}'))

    added = 0
    for age, nm, tc, row in sorted(found, key=lambda x: x[0]):
        old = back_map.get(nm)
        old_age = _mmdd_days_ago(old.split('|')[2], now) if old and old.count('|') >= 2 else 999
        if old and old_age is not None and age >= old_age:
            continue
        existing_back = [x for x in existing_back if x.split('|')[0].strip() != nm]
        existing_back.append(row)
        back_map[nm] = row
        existing_inj = [x for x in existing_inj if x.split('|')[0].strip() != nm]
        added += 1

    existing_back.sort(key=lambda x: (_mmdd_days_ago(x.split('|')[2] if x.count('|') >= 2 else '', now) or 999))
    kbl_data['back'] = existing_back[:20]
    kbl_data['inj'] = existing_inj[:40]
    return added
def update_inj_and_back(kbl_data, pool, roster_idx, now, max_days=14):
    existing_inj = []
    for x in (kbl_data.get('inj') or []):
        if not isinstance(x, str):
            continue
        parts = x.split('|')
        desc = parts[3] if len(parts) > 3 else ''
        d_tag = parts[4] if len(parts) > 4 else desc
        age = _mmdd_days_ago(d_tag, now)
        # 시즌 아웃·수술·장기 부상이 아닌데 21일 이상 지난 결장/부상 기록은 정리
        if age is not None and age > 21 and not re.search(r'시즌\s*아웃|수술|장기|재활|아킬레스|십자인대', desc):
            continue
        existing_inj.append(x)

    existing_back = []
    pruned_back = 0
    for x in (kbl_data.get('back') or []):
        if not isinstance(x, str):
            continue
        parts = x.split('|')
        age = _mmdd_days_ago(parts[2] if len(parts) > 2 else '', now)
        desc = parts[3] if len(parts) > 3 else ''
        if (age is not None and age > max_days) or _has_old_return_month(desc, now):
            pruned_back += 1
            continue
        existing_back.append(x)

    inj_names = {x.split('|')[0].strip() for x in existing_inj}
    back_map = {x.split('|')[0].strip(): x for x in existing_back}
    sorted_players = sorted(roster_idx.items(), key=lambda kv: -len(kv[0]))
    added_inj = 0
    added_back = 0

    for cat, d_str, title, outlet, link in pool:
        art_age = _mmdd_days_ago(d_str, now)
        if art_age is not None and (art_age > max_days or art_age < -2):
            continue
        if cat != '부상' and not re.search(r'부상|결장|이탈|복귀|수술|재활|감기', title):
            continue
        matched = [(nm, tc) for nm, tc in sorted_players if nm in title]
        if not matched:
            continue
        nm, tc = matched[0]
        is_back = (
            bool(re.search(r'복귀|출전\s*예정|라인업\s*복귀|돌아', title))
            and not re.search(r'복귀\s*미정|복귀\s*불발|결장|복귀\s*후|복귀한', title)
            and not _has_old_return_month(title, now)
        )
        if is_back:
            old_row = back_map.get(nm)
            old_age = _mmdd_days_ago(old_row.split('|')[2], now) if old_row and old_row.count('|') >= 2 else 999
            if old_row and art_age is not None and old_age is not None and art_age >= old_age:
                continue
            new_row = f'{nm}|{tc}|{d_str} 복귀|{outlet} 보도: {title[:50]}'
            existing_back = [x for x in existing_back if x.split('|')[0].strip() != nm]
            existing_back.insert(0, new_row)
            back_map[nm] = new_row
            existing_inj = [x for x in existing_inj if x.split('|')[0].strip() != nm]
            inj_names.discard(nm)
            added_back += 1
        elif re.search(r'부상|결장|이탈|수술|재활|아킬레스|인대|골절|감기|통증|진단', title) and not re.search(r'복귀\s*(?:후|이후)|복귀한', title) and not _has_old_return_month(title, now):
            # 더 최신 부상·결장 보도가 나오면 기존 복귀 목록에서 제거 (배지 충돌 방지)
            if nm in back_map:
                old_back_age = _mmdd_days_ago(back_map[nm].split('|')[2], now)
                if art_age is None or old_back_age is None or art_age <= old_back_age:
                    existing_back = [x for x in existing_back if x.split('|')[0].strip() != nm]
                    back_map.pop(nm, None)
            if nm in inj_names:
                continue
            status = '결장' if '결장' in title else '부상 이탈'
            existing_inj.insert(0, f'{nm}|{tc}|{status}|{d_str} {outlet} 보도: {title[:50]}|{d_str}')
            inj_names.add(nm)
            added_inj += 1

    # 현재 결장/부상 목록(inj)에 있는 선수는 복귀 목록(back)에서 제외
    final_inj_names = {x.split('|')[0].strip() for x in existing_inj}
    existing_back = [x for x in existing_back if x.split('|')[0].strip() not in final_inj_names]

    existing_back.sort(key=lambda x: (_mmdd_days_ago(x.split('|')[2] if x.count('|') >= 2 else '', now) or 999))
    kbl_data['inj'] = existing_inj[:40]
    kbl_data['back'] = existing_back[:20]
    kbl_data['injAt'] = f'{now.month}월 {now.day}일'
    if pruned_back:
        print(f'[INFO] Pruned {pruned_back} stale KBL return rows (> {max_days}d)')
    added_back += detect_returns_from_box(kbl_data, now, max_days=max_days)   
    return added_inj, added_back
    
def sync_kbl_players(data):
    """KBL 공식 API(/match/list + /match/{gmkey}/player-stat) 전 경기 합산으로 전 선수 평균 기록 생성."""
    import time
    from datetime import datetime, timedelta
    now_d = datetime.now()
    start_d = '20261001'
    end_d = (now_d + timedelta(days=1)).strftime('%Y%m%d')
    all_tcodes = ','.join(sorted(TEAM_CODE_MAP.keys()))
    list_url = f'{KBL_API}/match/list?fromDate={start_d}&toDate={end_d}&tcodeList={all_tcodes}&seasonGrade=1'

    def _elist(x):
        if isinstance(x, list):
            return x
        if isinstance(x, dict):
            for k in ('data', 'list', 'items', 'result', 'players', 'rows', 'object', 'matchList'):
                v = x.get(k)
                if isinstance(v, list) and v:
                    return v
                if isinstance(v, dict):
                    sub = _elist(v)
                    if sub:
                        return sub
        return []

    def _f(d, *keys):
        for k in keys:
            if k in d and d[k] not in (None, ''):
                try:
                    return float(str(d[k]).replace(',', ''))
                except Exception:
                    pass
        return 0.0

    try:
        mraw = fetch_json(list_url, timeout=20)
        matches = _elist(mraw)
    except Exception as e:
        print(f'[WARN] KBL match/list for players failed: {e}')
        return 0

    gmkeys = []
    for m in matches:
        if not isinstance(m, dict):
            continue
        gk = str(m.get('gmkey') or m.get('gameKey') or '').strip()
        hs = _f(m, 'scoreH', 'homeScore', 'hs')
        as_ = _f(m, 'scoreA', 'awayScore', 'as')
        if gk and (hs > 0 or as_ > 0):
            gmkeys.append(gk)

    if not gmkeys:
        print(f'[INFO] KBL players: no finished gmkeys found (matches={len(matches)})')
        return 0

    # 이미 합산한 경기 캐시 (매번 130경기 다시 안 받고 새 경기만 추가)
    done_keys = set(data.get('_pbox_done') or [])
    agg = data.get('_pbox_agg') or {}
    new_keys = [gk for gk in gmkeys if gk not in done_keys]

    valid_t = {'DB','KCC','KGC','KOGAS','KT','LG','MOB','SAM','SK','SONO'}
    ok_new = 0
    for gk in new_keys:
        try:
            braw = fetch_json(f'{KBL_API}/match/{gk}/player-stat', timeout=15)
            prows = _elist(braw)
        except Exception:
            continue
        if not prows:
            continue
        parsed_any = False
        for item in prows:
            if not isinstance(item, dict):
                continue
            pl = item.get('player') if isinstance(item.get('player'), dict) else item
            rc = item.get('records') if isinstance(item.get('records'), dict) else item
            nm = str(pl.get('pname') or pl.get('playerName') or '').replace('|', ' ').strip()
            tc_raw = str(pl.get('tcode') or pl.get('teamCode') or '').strip().upper()
            tc = TEAM_CODE_MAP.get(tc_raw.zfill(2), TEAM_CODE_MAP.get(tc_raw, tc_raw))
            if not nm or tc not in valid_t:
                continue
            pmin = _f(rc, 'playMin', 'play_min', 'min')
            psec = _f(rc, 'playSec', 'play_sec')
            sec = pmin * 60 + psec
            if sec <= 0:
                continue
            parsed_any = True
            rec = agg.setdefault(nm, [tc, 0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0])
            rec[0] = tc
            rec[1] += 1
            rec[2] += sec
            rec[3] += _f(rc, 'score', 'pts')
            rec[4] += _f(rc, 'ast', 'as')
            rec[5] += _f(rc, 'rb', 'reb') or (_f(rc, 'offr', 'or') + _f(rc, 'defr', 'dr'))
            rec[6] += _f(rc, 'stl', 'st')
            rec[7] += _f(rc, 'bs', 'blk', 'bl')
            fgm = _f(rc, 'fgt', 'fgm')
            if fgm == 0:
                fgm = _f(rc, 'fg') + _f(rc, 'threep', 'tp')
            fga = _f(rc, 'fgtA', 'fgt_a', 'fgta')
            if fga == 0:
                fga = _f(rc, 'fgA', 'fga') + _f(rc, 'threepA', 'tpa')
            rec[8] += fgm
            rec[9] += fga
            rec[10] += _f(rc, 'threep', 'tp', 'fg3m')
            rec[11] += _f(rc, 'threepA', 'threep_a', 'tpa', 'fg3a')
            rec[12] += _f(rc, 'ft', 'ftm')
            rec[13] += _f(rc, 'ftA', 'ft_a', 'fta')
            rec[14] += _f(rc, 'to', 'tov')
        if parsed_any:
            done_keys.add(gk)
            ok_new += 1
        time.sleep(0.05)

    data['_pbox_done'] = sorted(done_keys)
    data['_pbox_agg'] = agg

    if len(agg) < 60:
        print(f'[WARN] KBL players agg too few ({len(agg)}) (new={ok_new}/{len(new_keys)}, total_done={len(done_keys)})')
        return 0

    rows = []
    for nm, r in agg.items():
        tc, gp, sec, pts, ast, reb, stl, blk, fgm, fga, tpm, tpa, ftm, fta, tov = r
        gp = max(1, gp)
        asec = sec / gp
        mn_s = f'{int(asec // 60)}:{int(asec % 60):02d}'
        fgp = (fgm / fga * 100) if fga > 0 else 0.0
        tpp = (tpm / tpa * 100) if tpa > 0 else 0.0
        ftp = (ftm / fta * 100) if fta > 0 else 0.0
        rows.append((pts / gp, f"{nm}|{tc}|{mn_s}|{pts/gp:.1f}|{ast/gp:.1f}|{reb/gp:.1f}|{stl/gp:.1f}|{blk/gp:.1f}|{fgm/gp:.1f}|{tpm/gp:.1f}|{ftm/gp:.1f}|{fgp:.1f}|{tpp:.1f}|{ftp:.1f}|{tov/gp:.1f}"))

    rows.sort(key=lambda x: x[0], reverse=True)
    data['players'] = [x[1] for x in rows]
    print(f'[OK] KBL players synced: {len(rows)} players (new_games={ok_new}, total_games={len(done_keys)})')
    return len(rows)

def main():
    if not os.path.exists(KBL_PATH):
        print('[WARN] kbl.json not found, skipping')
        return
    data = json.load(open(KBL_PATH, 'r', encoding='utf-8'))
    now = kst_now()
    today_mmdd = now.strftime('%m/%d')

    # 1. KBL 공홈 공식 JSON API (일정·점수·종료 경기 개인 박스스코어)
    sync_kbl_official_api(data, now, max_new_boxes=25)
    sync_kbl_players(data)

    # 2. Google News KR RSS (카테고리별 최대 8건, 총 32건) + 부상·복귀 매칭
    pool = []
    for q, dcat in [
        ('KBL 트레이드 OR 영입 OR 외국인 교체', '이적'),
        ('KBL 부상 OR 결장 OR 복귀 OR 이탈', '부상'),
        ('KBL 계약 OR FA OR 재계약 OR 연봉', '계약'),
        ('KBL 프로농구', '이슈'),
    ]:
        try:
            pool.extend(fetch_rss(q, dcat, today_mmdd, limit=10))
        except Exception as e:
            print(f'[WARN] KBL rss ({q}): {e}')

    add_inj, add_back = 0, 0
    if pool:
        def to_pipe(x):
            if isinstance(x, str) and x.count('|') >= 4:
                return x
            if isinstance(x, dict):
                return f"{x.get('d', today_mmdd)}|{x.get('c', '이슈')}|{clean_txt(x.get('t'))}|{clean_txt(x.get('s') or '국내 언론')}|국내|{x.get('u', '')}"
            return ''

        seen_url = set()
        seen_title = set()
        buckets = {c: [] for c in ('이적', '부상', '계약', '이슈')}
        for cat, d_str, title, outlet, link in pool:
            tk = re.sub(r'[^a-z0-9가-힣]', '', title.lower())[:36]
            if link in seen_url or (tk and tk in seen_title):
                continue
            seen_url.add(link)
            if tk:
                seen_title.add(tk)
            buckets.setdefault(cat, []).append(f'{d_str}|{cat}|{title}|{outlet}|국내|{link}')

        for raw in (data.get('news') or []):
            line = to_pipe(raw)
            if not line:
                continue
            parts = line.split('|')
            cat, title, link = parts[1], parts[2], '|'.join(parts[5:])
            tk = re.sub(r'[^a-z0-9가-힣]', '', title.lower())[:36]
            if link in seen_url or (tk and tk in seen_title):
                continue
            seen_url.add(link)
            if tk:
                seen_title.add(tk)
            buckets.setdefault(cat if cat in buckets else '이슈', []).append(line)

        merged_news = []
        for cat in ('이적', '부상', '계약', '이슈'):
            merged_news.extend(buckets[cat][:8])
        data['news'] = merged_news

        roster_idx = load_roster_index(data)
        add_inj, add_back = update_inj_and_back(data, pool, roster_idx, now)

    data['at'] = f'{now.month}월 {now.day}일 {now.strftime("%H:%M")} KST'
    with open(KBL_PATH, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False)
    print(f'[OK] KBL updated: news={len(data.get("news", []))}, +inj={add_inj}, +back={add_back}, at={data["at"]}')

if __name__ == '__main__':
    main()
