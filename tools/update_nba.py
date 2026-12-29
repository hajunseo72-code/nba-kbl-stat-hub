#!/usr/bin/env python3
"""NBA 스탯 허브 GitHub Actions 전체 자동 업데이트 스크립트.
ESPN 공개 JSON API에서 다음 데이터를 자동으로 갱신합니다 (외부 패키지 불필요, Python 3 표준 라이브러리 전용):
  1. 경기 일정·최종 점수·라이브 진행 점수 (games.csv, live/games)
  2. 선수·팀·쿼터 박스스코어 (box/YYYYMM.csv)
  3. 30개 구단 순위·전적·최근 10경기·연승/연패 (live/standings)
  4. 시즌 누적 선수/팀 스탯 및 최근 5경기 선발 (stats/players, stats/teams, stats/starters)
  5. 트레이드·영입·방출 로스터 변경 (rosters/<TEAM> 30개 구단 전체)
  6. 샐러리캡 소속팀 자동 동기화 (salaries.csv -> live/salary, 트레이드된 선수 연봉이 새 팀 캡에 즉시 이동)
  7. 부상자 명단 (live/injuries)
  8. 최신 NBA 뉴스 헤드라인 (live/news)
"""
import argparse, collections, datetime as dt, json, os, re, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUNDLE_PATH = os.path.join(ROOT, 'data', 'live_bundle.json')
GAMES_PATH = os.path.join(ROOT, 'games.csv')
SALARIES_PATH = os.path.join(ROOT, 'salaries.csv')
BOX_DIR = os.path.join(ROOT, 'box')

ABBR = {'GS': 'GSW', 'NO': 'NOP', 'NY': 'NYK', 'SA': 'SAS', 'UTAH': 'UTA', 'WSH': 'WAS'}
VALID = set('ATL BKN BOS CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split())
ESPN_SLUG = {
    'ATL': 'atl', 'BKN': 'bkn', 'BOS': 'bos', 'CHA': 'cha', 'CHI': 'chi',
    'CLE': 'cle', 'DAL': 'dal', 'DEN': 'den', 'DET': 'det', 'GSW': 'gs',
    'HOU': 'hou', 'IND': 'ind', 'LAC': 'lac', 'LAL': 'lal', 'MEM': 'mem',
    'MIA': 'mia', 'MIL': 'mil', 'MIN': 'min', 'NOP': 'no', 'NYK': 'ny',
    'OKC': 'okc', 'ORL': 'orl', 'PHI': 'phi', 'PHX': 'phx', 'POR': 'por',
    'SAC': 'sac', 'SAS': 'sa', 'TOR': 'tor', 'UTA': 'utah', 'WAS': 'wsh',
}
EAST = {
    'Atlantic': ['BOS', 'BKN', 'NYK', 'PHI', 'TOR'],
    'Central': ['CHI', 'CLE', 'DET', 'IND', 'MIL'],
    'Southeast': ['ATL', 'CHA', 'MIA', 'ORL', 'WAS'],
}
WEST = {
    'Northwest': ['DEN', 'MIN', 'OKC', 'POR', 'UTA'],
    'Pacific': ['GSW', 'LAC', 'LAL', 'PHX', 'SAC'],
    'Southwest': ['DAL', 'HOU', 'MEM', 'NOP', 'SAS'],
}
CONF = {t: 'E' for ts in EAST.values() for t in ts} | {t: 'W' for ts in WEST.values() for t in ts}
DIV = {t: d for d, ts in (EAST | WEST).items() for t in ts}

def ab(x):
    return ABBR.get(str(x or '').upper(), str(x or '').upper())

def norm_name(s):
    import unicodedata
    s = unicodedata.normalize('NFKD', s or '')
    s = ''.join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().strip()
    s = re.sub(r"[.'’]", '', s)
    s = s.replace('-', ' ')
    s = re.sub(r'\b(jr|sr|ii|iii|iv)\b', '', s)
    return re.sub(r'\s+', ' ', s).strip()

def fetch_json(url, timeout=20):
    req = urllib.request.Request(url, headers={'User-Agent': 'NBA-KBL-StatHub-Updater/2.0'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode('utf-8'))

def kst_now_str():
    d = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=9)
    return f'{d.month}월 {d.day}일 {d.strftime("%H:%M")} KST'

def parse_height(h_str):
    if not h_str:
        return ''
    m = re.search(r'(\d+)\s*[\'’]\s*(\d+)', str(h_str))
    if m:
        return f'{m.group(1)}-{m.group(2)}'
    return ''

def update_scores_and_boxes(days_back=4):
    lines = open(GAMES_PATH, 'r', encoding='utf-8').read().splitlines()
    header, rows = lines[0], lines[1:]
    idx = {}
    parsed = []
    for i, l in enumerate(rows):
        p = l.split('|')
        while len(p) < 7:
            p.append('')
        if len(p) >= 6:
            key = f"{p[0][:10].replace('-', '')}-{p[1]}-{p[2]}"
            idx[key] = i
        parsed.append(p)

    today = dt.datetime.now(dt.timezone.utc).date()
    updated_games = 0
    added_boxes = 0
    live_rows = []

    for d_off in range(days_back, -1, -1):
        ds = (today - dt.timedelta(days=d_off)).strftime('%Y%m%d')
        try:
            sb = fetch_json(f'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates={ds}')
        except Exception as e:
            print(f'[WARN] scoreboard {ds}: {e}')
            continue
        for ev in sb.get('events', []):
            comp = (ev.get('competitions') or [{}])[0]
            st_type = (comp.get('status') or {}).get('type') or {}
            st_name = st_type.get('name', '')
            completed = bool(st_type.get('completed')) and st_name == 'STATUS_FINAL'
            in_progress = st_name == 'STATUS_IN_PROGRESS' or st_type.get('state') == 'in'

            teams = comp.get('competitors') or []
            home = next((c for c in teams if c.get('homeAway') == 'home'), None)
            away = next((c for c in teams if c.get('homeAway') == 'away'), None)
            if not home or not away:
                continue
            ha, aa = ab(home['team']['abbreviation']), ab(away['team']['abbreviation'])
            if ha not in VALID or aa not in VALID:
                continue
            dt_iso = ev.get('date', '')
            if len(dt_iso) == 17:
                dt_iso = dt_iso.replace('Z', ':00Z')
            key = f"{dt_iso[:10].replace('-', '')}-{aa}-{ha}"
            hs = str(int(float(home.get('score', 0) or 0)))
            as_ = str(int(float(away.get('score', 0) or 0)))

            if in_progress:
                clk = (st_type.get('shortDetail') or st_type.get('detail') or 'LIVE').replace('|', ' ')
                live_rows.append(f'{dt_iso}|{aa}|{ha}|{as_}|{hs}|L|{clk}')
                continue

            if not completed:
                continue

            if key in idx:
                p = parsed[idx[key]]
                if p[5] != 'F' or p[3] != as_ or p[4] != hs:
                    p[3], p[4], p[5] = as_, hs, 'F'
                    updated_games += 1
            else:
                # Add newly scheduled/playoff games automatically
                parsed.append([dt_iso, aa, ha, as_, hs, 'F', ''])
                idx[key] = len(parsed) - 1
                updated_games += 1

            # Also keep finished recent games in live/games overlay
            live_rows.append(f'{dt_iso}|{aa}|{ha}|{as_}|{hs}|F|')

            # Fetch boxscore summary if not already stored in box/YYYYMM.csv
            ym = key[:6]
            box_path = os.path.join(BOX_DIR, f'{ym}.csv')
            existing = open(box_path, 'r', encoding='utf-8').read() if os.path.exists(box_path) else ''
            if f'{key}|p|' in existing:
                continue
            try:
                summ = fetch_json(f"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event={ev['id']}")
                new_lines = []
                for side, c in (('a', away), ('h', home)):
                    qs = [str(int(float(q.get('value', 0) or 0))) for q in (c.get('linescores') or [])]
                    if qs:
                        new_lines.append(f'{key}|q|{side}|' + '|'.join(qs))
                for bt in (summ.get('boxscore', {}).get('teams') or []):
                    t_ab = ab(bt.get('team', {}).get('abbreviation', ''))
                    side = 'a' if t_ab == aa else 'h' if t_ab == ha else ''
                    if not side:
                        continue
                    smap = {s.get('name'): s.get('displayValue', '0') for s in (bt.get('statistics') or [])}
                    def pair(k):
                        v = smap.get(k, '0-0')
                        a_, b_ = v.split('-') if '-' in v else (v, '0')
                        return int(float(a_ or 0)), int(float(b_ or 0))
                    fgm, fga = pair('fieldGoalsMade-fieldGoalsAttempted')
                    tpm, tpa = pair('threePointFieldGoalsMade-threePointFieldGoalsAttempted')
                    ftm, fta = pair('freeThrowsMade-freeThrowsAttempted')
                    gi = lambda k: int(float(smap.get(k, 0) or 0))
                    pts = int(as_ if side == 'a' else hs)
                    new_lines.append('|'.join(map(str, [
                        key, 't', side, fgm, fga, tpm, tpa, ftm, fta,
                        gi('offensiveRebounds'), gi('defensiveRebounds'),
                        gi('assists'), gi('steals'), gi('blocks'),
                        gi('turnovers'), gi('fouls'), pts, 0, 0, 0
                    ])))
                for bp in (summ.get('boxscore', {}).get('players') or []):
                    t_ab = ab(bp.get('team', {}).get('abbreviation', ''))
                    side = 'a' if t_ab == aa else 'h' if t_ab == ha else ''
                    if not side:
                        continue
                    block = (bp.get('statistics') or [{}])[0]
                    labels = block.get('labels') or []
                    for ath in (block.get('athletes') or []):
                        if ath.get('didNotPlay'):
                            continue
                        st_vals = ath.get('stats') or []
                        if not st_vals or len(st_vals) < len(labels):
                            continue
                        d = dict(zip(labels, st_vals))
                        mn = int(float(str(d.get('MIN', '0')).split(':')[0] or 0))
                        def sp(k):
                            v = d.get(k, '0-0')
                            a_, b_ = v.split('-') if '-' in v else (v, '0')
                            return int(float(a_ or 0)), int(float(b_ or 0))
                        fgm, fga = sp('FG')
                        tpm, tpa = sp('3PT')
                        ftm, fta = sp('FT')
                        gi = lambda k: int(float(str(d.get(k, 0)).replace('+', '') or 0))
                        nm = ath.get('athlete', {}).get('displayName', '').replace('|', ' ')
                        pos = (ath.get('athlete', {}).get('position') or {}).get('abbreviation', '')
                        new_lines.append('|'.join(map(str, [
                            key, 'p', side, nm, pos, mn,
                            fgm, fga, tpm, tpa, ftm, fta,
                            gi('OREB'), gi('DREB'), gi('AST'), gi('STL'), gi('BLK'),
                            gi('TO'), gi('PF'), gi('+/-'), gi('PTS')
                        ])))
                if new_lines:
                    os.makedirs(BOX_DIR, exist_ok=True)
                    with open(box_path, 'a', encoding='utf-8') as bf:
                        if existing and not existing.endswith('\n'):
                            bf.write('\n')
                        bf.write('\n'.join(new_lines) + '\n')
                    added_boxes += 1
            except Exception as e:
                print(f'[WARN] box {key}: {e}')

    with open(GAMES_PATH, 'w', encoding='utf-8') as f:
        f.write(header + '\n' + '\n'.join('|'.join(p) for p in parsed) + '\n')
    print(f'[OK] games updated: {updated_games}, new boxscores: {added_boxes}, live/recent overlay: {len(live_rows)}')
    return parsed, live_rows

def fetch_rosters_and_sync_salaries(bundle, at):
    """30개 구단 ESPN 로스터 API로 트레이드·영입·방출 반영 + salaries.csv 소속팀 자동 이동."""
    player_team = {}
    updated_teams = 0
    for tid in sorted(VALID):
        slug = ESPN_SLUG[tid]
        try:
            data = fetch_json(f'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/{slug}/roster')
        except Exception as e:
            print(f'[WARN] roster {tid}: {e}')
            continue
        athletes = data.get('athletes') or []
        if not athletes:
            continue
        rows = []
        for a in athletes:
            nm = (a.get('fullName') or a.get('displayName') or '').replace('|', ' ').strip()
            if not nm:
                continue
            no = str(a.get('jersey') or '').strip()
            pos = ((a.get('position') or {}).get('abbreviation') or '').strip()
            ht = parse_height(a.get('displayHeight'))
            m_wt = re.search(r'\d+(?:\.\d+)?', str(a.get('weight') or ''))
            wt = str(int(round(float(m_wt.group(0))))) if m_wt else ''
            sch = ((a.get('college') or {}).get('name') or '').replace('|', ' ').strip()
            bp = a.get('birthPlace') or {}
            country = (bp.get('country') or '').replace('|', ' ').strip()
            rows.append(f'{nm}|{tid}|{no}|{pos}|{ht}|{wt}|{sch}|{country}')
            player_team[norm_name(nm)] = tid
        if rows:
            bundle[f'rosters/{tid}'] = {'at': at, 'players': rows}
            updated_teams += 1

   # Sync team codes inside salaries.csv for traded ACTIVE ('A') players ONLY.
    # NEVER move 'D' (dead cap / waived / buyout / stretched) rows to a player's new team!
    moved = 0
    active_counts = {}
    if os.path.exists(SALARIES_PATH) and player_team:
        sal_lines = open(SALARIES_PATH, 'r', encoding='utf-8').read().splitlines()
        for l in sal_lines:
            if not l.strip():
                continue
            c = l.split('|')
            if len(c) >= 4 and c[3].strip().upper() == 'A':
                nk = norm_name(c[0])
                active_counts[nk] = active_counts.get(nk, 0) + 1
        out_lines = []
        for l in sal_lines:
            if not l.strip():
                continue
            cols = l.split('|')
            if len(cols) >= 4 and cols[3].strip().upper() == 'A':
                nk = norm_name(cols[0])
                new_t = player_team.get(nk)
                if new_t and new_t != cols[1] and active_counts.get(nk, 0) == 1:
                    cols[1] = new_t
                    moved += 1
            out_lines.append('|'.join(cols))
        if moved > 0:
            with open(SALARIES_PATH, 'w', encoding='utf-8') as f:
                f.write('\n'.join(out_lines) + '\n')
        if len(out_lines) >= 400:
            bundle['live/salary'] = {'at': f'{at} (액티브 계약 동기화 {moved}건 · 데드캡 보존)', 'rows': out_lines}
    print(f'[OK] rosters updated: {updated_teams}/30 teams, traded ACTIVE salary-team moved: {moved}')
TEAM_NAME_TO_ABBR = {
    'Atlanta Hawks': 'ATL', 'Brooklyn Nets': 'BKN', 'Boston Celtics': 'BOS',
    'Charlotte Hornets': 'CHA', 'Chicago Bulls': 'CHI', 'Cleveland Cavaliers': 'CLE',
    'Dallas Mavericks': 'DAL', 'Denver Nuggets': 'DEN', 'Detroit Pistons': 'DET',
    'Golden State Warriors': 'GSW', 'Houston Rockets': 'HOU', 'Indiana Pacers': 'IND',
    'LA Clippers': 'LAC', 'Los Angeles Clippers': 'LAC', 'Los Angeles Lakers': 'LAL',
    'Memphis Grizzlies': 'MEM', 'Miami Heat': 'MIA', 'Milwaukee Bucks': 'MIL',
    'Minnesota Timberwolves': 'MIN', 'New Orleans Pelicans': 'NOP', 'New York Knicks': 'NYK',
    'Oklahoma City Thunder': 'OKC', 'Orlando Magic': 'ORL', 'Philadelphia 76ers': 'PHI',
    'Phoenix Suns': 'PHX', 'Portland Trail Blazers': 'POR', 'Sacramento Kings': 'SAC',
    'San Antonio Spurs': 'SAS', 'Toronto Raptors': 'TOR', 'Utah Jazz': 'UTA',
    'Washington Wizards': 'WAS',
}

def _parse_nba_official_pdf():
    """NBA 공홈 공식 부상 리포트 PDF (ak-static.cms.nba.com/referee/injury/) 최신본 파싱."""
    try:
        import io
        from pypdf import PdfReader
    except Exception as e:
        print(f'[INFO] pypdf unavailable, skipping official NBA PDF: {e}')
        return [], ''

    now_et = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=5)
    candidates = []
    for h_back in range(0, 36):
        t = now_et - dt.timedelta(hours=h_back)
        ds = t.strftime('%Y-%m-%d')
        hr12 = t.strftime('%I')
        ampm = t.strftime('%p')
        for mm in ('30', '00'):
            candidates.append((f'{ds} {hr12}:{mm}{ampm} ET',
                               f'https://ak-static.cms.nba.com/referee/injury/Injury-Report_{ds}_{hr12}_{mm}{ampm}.pdf'))

    pdf_bytes = None
    used_label = ''
    for label, url in candidates:
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 NBA-KBL-StatHub/3.2'})
            with urllib.request.urlopen(req, timeout=8) as r:
                if r.status == 200:
                    data = r.read()
                    if data.startswith(b'%PDF'):
                        pdf_bytes = data
                        used_label = label
                        break
        except Exception:
            continue

    if not pdf_bytes:
        print('[INFO] No recent official NBA injury PDF found')
        return [], ''

    reader = PdfReader(io.BytesIO(pdf_bytes))
    full_text = '\n'.join((p.extract_text() or '') for p in reader.pages)

    team_pat = '|'.join(sorted((re.escape(k) for k in TEAM_NAME_TO_ABBR), key=len, reverse=True))
    status_map = {'Out': 'O', 'Doubtful': 'D', 'Questionable': 'Q', 'Probable': 'P', 'Available': 'P'}
    cur_team = ''
    rows = []
    seen = set()

    for raw_line in full_text.splitlines():
        line = re.sub(r'\s+', ' ', raw_line).strip()
        if not line or line.startswith('Injury Report:') or line.startswith('Game Date') or 'NOT YET SUBMITTED' in line:
            continue
        tm_m = re.search(rf'\b({team_pat})\b', line)
        if tm_m:
            cur_team = TEAM_NAME_TO_ABBR[tm_m.group(1)]
            line = line[tm_m.end():].strip()
        if not cur_team:
            continue
        st_m = re.search(r'^([A-Za-z\'\.\-\s]+,\s*[A-Za-z\'\.\-\s]+?)\s+(Out|Doubtful|Questionable|Probable)\b\s*(.*)$', line)
        if not st_m:
            continue
        raw_nm, st_word, reason = st_m.group(1).strip(), st_m.group(2), st_m.group(3).strip()
        if ',' in raw_nm:
            last, first = [x.strip() for x in raw_nm.split(',', 1)]
            nm = f'{first} {last}'.strip()
        else:
            nm = raw_nm
        nm = nm.replace('|', ' ').strip()
        if not nm or (nm, cur_team) in seen:
            continue
        seen.add((nm, cur_team))
        reason = re.sub(r'^Injury/Illness\s*-\s*', '', reason, flags=re.I)
        reason = reason.replace('|', ' ').strip()[:70] or '사유 미공개'
        rows.append(f'{nm}|{cur_team}|{status_map[st_word]}|{reason}|')

    print(f'[OK] Official NBA PDF parsed ({used_label}): {len(rows)} players')
    return rows, used_label

def _fmt_ret_md(raw):
    """ESPN returnDate(YYYY-MM-DD) -> 앱 '곧 돌아오는 선수' 정규식(/^M\/D$/) 형식으로 변환."""
    s = str(raw or '').strip()
    if not s:
        return ''
    if '시즌 아웃' in s or 'out for season' in s.lower():
        return '시즌 아웃'
    m = re.match(r'^(\d{4})-(\d{1,2})-(\d{1,2})', s)
    if m:
        return f'{int(m.group(2))}/{int(m.group(3))}'
    m2 = re.match(r'^(\d{1,2})/(\d{1,2})$', s)
    if m2:
        return f'{int(m2.group(1))}/{int(m2.group(2))}'
    return ''

def fetch_injuries(bundle, at):
    status_map = {
        'Out': 'O', 'OUT': 'O', 'Injured Reserve': 'O', 'Suspension': 'O',
        'Doubtful': 'D', 'DOUBTFUL': 'D',
        'Questionable': 'Q', 'QUESTIONABLE': 'Q', 'Day-To-Day': 'Q', 'DAY-TO-DAY': 'Q',
        'Probable': 'P', 'PROBABLE': 'P',
    }
    def resolve_team(blk, item):
        t_obj = blk.get('team') or {}
        for cand in [
            t_obj.get('abbreviation'),
            (item.get('athlete') or {}).get('team', {}).get('abbreviation'),
            TEAM_NAME_TO_ABBR.get(blk.get('displayName') or ''),
            TEAM_NAME_TO_ABBR.get(t_obj.get('displayName') or ''),
        ]:
            if cand:
                code = ab(cand)
                if code in VALID:
                    return code
        return ''

    # ESPN 부상 API에서 예상 복귀일(M/D) + 오늘 경기 없는 구단 부상 정보 확보
    espn_rows = []
    espn_ret_by_key = {}
    espn_ret_by_name = {}
    try:
        data = fetch_json('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries')
        seen_e = set()
        for team_blk in (data.get('injuries') or []):
            for item in (team_blk.get('injuries') or []):
                t_ab = resolve_team(team_blk, item)
                if not t_ab:
                    continue
                ath = item.get('athlete') or {}
                nm = (ath.get('displayName') or ath.get('fullName') or '').replace('|', ' ').strip()
                if not nm or (norm_name(nm), t_ab) in seen_e:
                    continue
                seen_e.add((norm_name(nm), t_ab))
                st_raw = str(item.get('status') or '')
                st_desc = str((item.get('type') or {}).get('description') or '')
                st = status_map.get(st_raw) or status_map.get(st_desc) or ('Q' if 'day' in (st_raw + st_desc).lower() else 'O')
                det = item.get('details') or {}
                why = (det.get('type') or item.get('shortComment') or item.get('longComment') or '사유 미공개')
                if det.get('side'):
                    why = f"{det.get('side')} {why}"
                why = str(why).replace('|', ' ').strip()[:70]
                ret = _fmt_ret_md(det.get('returnDate'))
                if ret:
                    espn_ret_by_key[(norm_name(nm), t_ab)] = ret
                    espn_ret_by_name.setdefault(norm_name(nm), ret)
                espn_rows.append((nm, t_ab, st, why, ret))
    except Exception as e:
        print(f'[WARN] injuries espn enrich: {e}')

    # 1순위: NBA 공홈 공식 부상 리포트 PDF + ESPN 예상 복귀일(M/D) 결합
    official_rows, pdf_label = _parse_nba_official_pdf()
    if len(official_rows) >= 15:
        merged = []
        seen_m = set()
        for row in official_rows:
            parts = row.split('|')
            if len(parts) < 4:
                continue
            nm, t_ab, st, why = parts[0], parts[1], parts[2], parts[3]
            ret = parts[4].strip() if len(parts) >= 5 else ''
            if not ret:
                ret = espn_ret_by_key.get((norm_name(nm), t_ab)) or espn_ret_by_name.get(norm_name(nm)) or ''
            merged.append(f'{nm}|{t_ab}|{st}|{why}|{ret}')
            seen_m.add((norm_name(nm), t_ab))
        # 오늘 경기 일정에 없어 PDF에 빠진 구단 선수 중 복귀 예상일이 있는 선수는 추가 보완
        for nm, t_ab, st, why, ret in espn_rows:
            if (norm_name(nm), t_ab) not in seen_m and (ret or st in ('O', 'D')):
                merged.append(f'{nm}|{t_ab}|{st}|{why}|{ret}')
                seen_m.add((norm_name(nm), t_ab))
        bundle['live/injuries'] = {'at': f'{at} (NBA 공식 리포트 {pdf_label} + 예상 복귀일)', 'rows': merged}
        ret_cnt = sum(1 for r in merged if r.split('|')[4].strip())
        print(f'[OK] injuries updated from official NBA PDF + ESPN ret: {len(merged)} players (with returnDate={ret_cnt})')
        return

    # 2순위 폴백: ESPN 공개 부상 API (M/D 복귀일 형식 적용)
    if espn_rows:
        rows = [f'{nm}|{t_ab}|{st}|{why}|{ret}' for nm, t_ab, st, why, ret in espn_rows]
        bundle['live/injuries'] = {'at': f'{at} (ESPN 보정)', 'rows': rows}
        ret_cnt = sum(1 for _, _, _, _, ret in espn_rows if ret)
        print(f'[OK] injuries updated from ESPN fallback: {len(rows)} players (with returnDate={ret_cnt})')
    else:
        print('[WARN] injuries parsed 0 rows — keeping existing live/injuries')

def fetch_news(bundle, at):
    """국내(Google News KR) + 해외(ESPN API, Google News US) 다중 출처에서
    이적·부상·계약·이슈 4개 카테고리를 균형 있게 최대 40건(카테고리별 최대 10건) 수집."""
    import email.utils, urllib.parse, xml.etree.ElementTree as ET

    now_kst = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=9)
    today_mmdd = now_kst.strftime('%m/%d')

    def pub_mmdd(pub_str):
        if not pub_str:
            return today_mmdd
        try:
            d = email.utils.parsedate_to_datetime(pub_str)
            if d.tzinfo is None:
                d = d.replace(tzinfo=dt.timezone.utc)
            return (d.astimezone(dt.timezone.utc) + dt.timedelta(hours=9)).strftime('%m/%d')
        except Exception:
            return today_mmdd

    def classify_cat(title, fallback='이슈'):
        if re.search(r'트레이드|이적|영입|방출|웨이브|드래프트|trade|traded|waive|waived|buyout|deal\b|rumor', title, re.I):
            return '이적'
        if re.search(r'부상|결장|수술|재활|복귀|인대|아킬레스|발목|무릎|햄스트링|injur|out for|surgery|sprain|tear|concussion|miss\b|sideline|questionable|doubtful', title, re.I):
            return '부상'
        if re.search(r'계약|연장|재계약|FA|맥스|샐러리|연봉|옵션|contract|exten|signing|re-sign|free agen|salary|cap\b|deal worth', title, re.I):
            return '계약'
        return fallback

    def clean_txt(s):
        return re.sub(r'\s+', ' ', (s or '').replace('|', ' ')).strip()

    def fetch_rss(query, hl, gl, ceid, region_label, default_cat, limit=8):
        q = urllib.parse.quote(query)
        url = f'https://news.google.com/rss/search?q={q}&hl={hl}&gl={gl}&ceid={ceid}'
        out = []
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'NBA-KBL-StatHub-Updater/3.1'})
            with urllib.request.urlopen(req, timeout=15) as r:
                xml_data = r.read()
            root = ET.fromstring(xml_data)
            for it in root.findall('.//item')[:limit]:
                title_raw = clean_txt(it.findtext('title'))
                link = (it.findtext('link') or '').strip()
                outlet = clean_txt(it.findtext('source')) or ('국내 언론' if region_label == '국내' else '해외 언론')
                if ' - ' in title_raw:
                    t_part, s_part = title_raw.rsplit(' - ', 1)
                    title_raw = clean_txt(t_part)
                    if not outlet or outlet in ('국내 언론', '해외 언론'):
                        outlet = clean_txt(s_part)
                if not title_raw or not link.startswith('https://'):
                    continue
                d_str = pub_mmdd(it.findtext('pubDate'))
                cat = classify_cat(title_raw, default_cat)
                out.append((cat, region_label, d_str, title_raw, outlet, link))
        except Exception as e:
            print(f'[WARN] news rss ({region_label}/{query}): {e}')
        return out

    pool = []

    # 1. 해외: ESPN 공개 NBA 뉴스 API (최대 25건)
    try:
        nf = fetch_json('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=25')
        for a in (nf.get('articles') or []):
            title = clean_txt(a.get('headline'))
            link = ((a.get('links') or {}).get('web') or {}).get('href', '')
            if not title or not link.startswith('https://'):
                continue
            pub_iso = a.get('published') or ''
            d_str = today_mmdd
            if len(pub_iso) >= 10:
                try:
                    d = dt.datetime.fromisoformat(pub_iso.replace('Z', '+00:00'))
                    d_str = (d.astimezone(dt.timezone.utc) + dt.timedelta(hours=9)).strftime('%m/%d')
                except Exception:
                    pass
            cat = classify_cat(title, '이슈')
            pool.append((cat, '해외', d_str, title, 'ESPN', link))
    except Exception as e:
        print(f'[WARN] news espn: {e}')

    # 2. 국내 언론 (Google News Korea RSS)
    for q, dcat in [
        ('NBA 트레이드 OR 이적', '이적'),
        ('NBA 부상 OR 결장', '부상'),
        ('NBA 계약 OR 연장 OR FA', '계약'),
        ('NBA 농구', '이슈'),
    ]:
        pool.extend(fetch_rss(q, 'ko', 'KR', 'KR:ko', '국내', dcat, limit=8))

    # 3. 해외 언론 (Google News US RSS)
    for q, dcat in [
        ('NBA trade rumor OR deal', '이적'),
        ('NBA injury report OR surgery', '부상'),
        ('NBA contract extension OR signing', '계약'),
        ('NBA news', '이슈'),
    ]:
        pool.extend(fetch_rss(q, 'en-US', 'US', 'US:en', '해외', dcat, limit=8))

    seen_url = set()
    seen_title = set()
    buckets = {c: {'국내': [], '해외': []} for c in ('이적', '부상', '계약', '이슈')}
    for cat, reg, d_str, title, outlet, link in pool:
        tk = re.sub(r'[^a-z0-9가-힣]', '', title.lower())[:40]
        if link in seen_url or (tk and tk in seen_title):
            continue
        seen_url.add(link)
        if tk:
            seen_title.add(tk)
        buckets.setdefault(cat, {'국내': [], '해외': []})[reg].append(f'{d_str}|{cat}|{title}|{reg}|{outlet}|{link}')

    nrows = []
    for cat in ('이적', '부상', '계약', '이슈'):
        kr = buckets[cat]['국내']
        gl = buckets[cat]['해외']
        picked = []
        i = 0
        while len(picked) < 10 and (i < len(kr) or i < len(gl)):
            if i < len(kr):
                picked.append(kr[i])
            if len(picked) < 10 and i < len(gl):
                picked.append(gl[i])
            i += 1
        nrows.extend(picked)

    if nrows:
        bundle['live/news'] = {'at': at, 'rows': nrows}
        print(f'[OK] news updated: {len(nrows)} articles (kr={sum(1 for r in nrows if "|국내|" in r)}, global={sum(1 for r in nrows if "|해외|" in r)})')
PROFILES_PATH = os.path.join(ROOT, 'profiles.csv')
DRAFT_PATH = os.path.join(ROOT, 'draft.csv')
SAL_OVERRIDES_PATH = os.path.join(ROOT, 'data', 'salary_overrides.csv')

def sync_salaries_from_bref(bundle, at):
    """Basketball-Reference 계약표에서 신규 계약(A)만 안전하게 병합.
    - 기존 salaries.csv의 정상 A/D 행과 옵션 표기(P/T)는 절대 삭제·덮어쓰지 않습니다.
    - 같은 선수가 2개 이상 팀에 있으면 ESPN 현 로스터 팀만 A, 나머지는 D(데드캡)로 분류합니다.
    - 현 소속팀 A 행과 충돌하는 잘못된 중복 D 행(예: POR 릴라드 중복)은 자동 정리합니다.
    """
    import html as _html
    url = 'https://www.basketball-reference.com/contracts/players.html'
    req = urllib.request.Request(url, headers={
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
    })
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            page = r.read().decode('utf-8', errors='ignore')
    except Exception as e:
        print(f'[WARN] BBRef salaries blocked/unavailable: {e} — keeping existing salaries.csv')
        return False

    m_tbl = re.search(r'<table[^>]*id="player-contracts"[^>]*>(.*?)</table>', page, re.S)
    if not m_tbl:
        print('[WARN] BBRef player-contracts table not found — keeping existing salaries.csv')
        return False

    def _money(cell_html):
        s = re.sub(r'<[^>]+>', '', cell_html)
        s = _html.unescape(s).replace('$', '').replace(',', '').strip()
        return s if s.isdigit() and int(s) > 0 else ''

    # 현재 ESPN 로스터에서 선수별 현 소속팀 파악
    roster_team = {}
    for k, v in bundle.items():
        if not k.startswith('rosters/') or not isinstance(v, dict):
            continue
        for rl in (v.get('players') or []):
            rc = rl.split('|')
            if len(rc) >= 2:
                roster_team[norm_name(rc[0])] = rc[1].strip().upper()

    bref_raw = []
    seen = set()
    for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', m_tbl.group(1), re.S):
        if 'class="thead"' in tr:
            continue
        m_p = re.search(r'data-stat="player"[^>]*>(.*?)</td>', tr, re.S)
        m_t = re.search(r'data-stat="team_id"[^>]*>(.*?)</td>', tr, re.S)
        if not m_p or not m_t:
            continue
        nm = _html.unescape(re.sub(r'<[^>]+>', '', m_p.group(1))).strip()
        tm_raw = _html.unescape(re.sub(r'<[^>]+>', '', m_t.group(1))).strip().upper()
        tm = ab(tm_raw)
        if not nm or tm not in VALID:
            continue
        y1 = re.search(r'data-stat="y1"[^>]*>(.*?)</td>', tr, re.S)
        s1 = _money(y1.group(1)) if y1 else ''
        if not s1:
            continue
        nk = norm_name(nm)
        key = (nk, tm)
        if key in seen:
            continue
        seen.add(key)
        extras = []
        for yi in ('y2', 'y3', 'y4', 'y5'):
            ym = re.search(rf'data-stat="{yi}"[^>]*>(.*?)</td>', tr, re.S)
            sv = _money(ym.group(1)) if ym else ''
            if sv:
                extras.append(sv)
            else:
                break
        bref_raw.append((nk, nm.replace('|', ' '), tm, s1, extras))

    if len(bref_raw) < 350:
        print(f'[WARN] BBRef parsed too few rows ({len(bref_raw)}) — keeping existing salaries.csv')
        return False

    # 기존 salaries.csv를 (선수, 팀) 기준 A/D 딕셔너리로 로드 (옵션 P/T 보존)
    exist_a, exist_d = {}, {}
    if os.path.exists(SALARIES_PATH):
        for l in open(SALARIES_PATH, 'r', encoding='utf-8').read().splitlines():
            s = l.strip()
            if not s:
                continue
            c = s.split('|')
            if len(c) < 4:
                continue
            nk, tm, st = norm_name(c[0]), c[1].strip().upper(), c[3].strip().upper()
            if tm not in VALID:
                continue
            if st == 'D':
                exist_d[(nk, tm)] = s
            else:
                exist_a[(nk, tm)] = s

    # BBRef 행 중 기존에 없는 신규 계약/누락 데드캡만 추가
    by_name = {}
    for row in bref_raw:
        by_name.setdefault(row[0], []).append(row)

    added_a = 0
    added_d = 0
    for nk, rows in by_name.items():
        cur_tm = roster_team.get(nk)
        for _, nm, tm, s1, extras in rows:
            if (nk, tm) in exist_a or (nk, tm) in exist_d:
                continue
            is_dead = (len(rows) > 1 and cur_tm and tm != cur_tm)
            if is_dead:
                exist_d[(nk, tm)] = '|'.join([nm, tm, s1, 'D'] + extras)
                added_d += 1
            elif not any(k[0] == nk for k in exist_a):
                exist_a[(nk, tm)] = '|'.join([nm, tm, s1, 'A'] + extras)
                added_a += 1

    # 현 소속팀 액티브(A) 행과 충돌하는 잘못된 중복 데드캡(D) 자동 제거
    cleaned_d = 0
    for key in list(exist_d.keys()):
        if key in exist_a:
            del exist_d[key]
            cleaned_d += 1

    out_lines = list(exist_a.values()) + list(exist_d.values())
    with open(SALARIES_PATH, 'w', encoding='utf-8') as f:
        f.write('\n'.join(out_lines) + '\n')
    bundle['live/salary'] = {'at': f'{at} (액티브 {len(exist_a)}건 · 데드캡 {len(exist_d)}건)', 'rows': out_lines}
    print(f'[OK] BBRef salaries merged: active={len(exist_a)} (+{added_a}), dead={len(exist_d)} (+{added_d}, cleaned={cleaned_d}), total={len(out_lines)}')
    return True
  
def apply_salary_overrides(bundle, at):
    """data/salary_overrides.csv의 신규 계약(A)·바이아웃/데드캡(D)을 (선수명, 팀, 상태) 기준으로 병합."""
    if not os.path.exists(SAL_OVERRIDES_PATH) or not os.path.exists(SALARIES_PATH):
        return
    ov = {}
    for line in open(SAL_OVERRIDES_PATH, 'r', encoding='utf-8').read().splitlines():
        s = line.strip()
        if not s or s.startswith('#'):
            continue
        cols = [c.strip() for c in s.split('|')]
        if len(cols) >= 3:
            st = cols[3].upper() if len(cols) >= 4 and cols[3] else 'A'
            if len(cols) < 4:
                cols.append(st)
            else:
                cols[3] = st
            key = (norm_name(cols[0]), cols[1].upper(), st)
            ov[key] = '|'.join(cols)
    if not ov:
        return
    sal_lines = [l for l in open(SALARIES_PATH, 'r', encoding='utf-8').read().splitlines() if l.strip()]
    seen = set()
    out = []
    for l in sal_lines:
        cols = [c.strip() for c in l.split('|')]
        if len(cols) >= 3:
            st = cols[3].upper() if len(cols) >= 4 and cols[3] else 'A'
            key = (norm_name(cols[0]), cols[1].upper(), st)
            if key in ov:
                out.append(ov[key])
                seen.add(key)
                continue
        out.append(l)
    for key, row in ov.items():
        if key not in seen:
            out.append(row)
    with open(SALARIES_PATH, 'w', encoding='utf-8') as f:
        f.write('\n'.join(out) + '\n')
    if len(out) >= 400:
        bundle['live/salary'] = {'at': f'{at} (신규계약·바이아웃 {len(ov)}건 반영)', 'rows': out}
    print(f'[OK] salary overrides applied: {len(ov)} rows')

def load_rookie_names():
    rookies = set()
    if not os.path.exists(PROFILES_PATH):
        return rookies
    for l in open(PROFILES_PATH, 'r', encoding='utf-8').read().splitlines():
        parts = l.split('|')
        if len(parts) < 5:
            continue
        nm, draft_info, career = parts[0], parts[2], parts[4]
        if draft_info.startswith('2026,') or (not career.strip() and '2026' in draft_info):
            rookies.add(norm_name(nm))
    return rookies

def rebuild_ladders_allstar_draft_awards(bundle, P, st, at):
    # Win% lookup from recomputed standings
    wp = {t: (st[t]['w'] / max(1, st[t]['w'] + st[t]['l'])) for t in VALID}
    rookies = load_rookie_names()

    def score_player(z):
        gp, mn, fgm, fga, tpm, tpa, ftm, fta, orb, drb, ast, stl, blk, tov, pf, pts = z['v'][:16]
        if gp < 5:
            return -1e9
        eff = (pts + 1.2 * (orb + drb) + 1.5 * ast + 2.0 * stl + 2.0 * blk - 1.5 * tov) / gp
        return eff * (0.72 + 0.45 * wp.get(z['t'], 0.5))

    def score_rookie(z):
        gp, mn, fgm, fga, tpm, tpa, ftm, fta, orb, drb, ast, stl, blk, tov, pf, pts = z['v'][:16]
        if gp < 3:
            return -1e9
        return (pts + 1.15 * (orb + drb) + 1.4 * ast + 1.8 * stl + 1.8 * blk - 1.2 * tov) / gp

    ranked_mvp = sorted(P.values(), key=score_player, reverse=True)
    mvp_rows = [f"{z['n']}|{z['t']}|{i+1}" for i, z in enumerate(ranked_mvp[:10]) if score_player(z) > -1e8]

    ranked_roy = sorted([z for z in P.values() if norm_name(z['n']) in rookies], key=score_rookie, reverse=True)
    roy_rows = [f"{z['n']}|{z['t']}|{i+1}" for i, z in enumerate(ranked_roy[:10]) if score_rookie(z) > -1e8]
    if mvp_rows:
        bundle['live/ladders'] = {
            'mvp': {'at': f'{at} (시즌 스탯·승률 자동 집계)', 'rows': mvp_rows},
            'roy': {'at': f'{at} (신인 스탯 자동 집계)', 'rows': roy_rows or (bundle.get('live/ladders', {}).get('roy', {}).get('rows', []))},
        }

    # All-Star top 10 East / West (fan-style composite index from live stats)
    def as_entry(z):
        gp = max(1, z['v'][0])
        pts = z['v'][15] / gp
        return [z['n'], z['t'], f'평균 {pts:.1f}점']

    east_top = [as_entry(z) for z in ranked_mvp if CONF.get(z['t']) == 'E' and z['v'][0] >= 5][:10]
    west_top = [as_entry(z) for z in ranked_mvp if CONF.get(z['t']) == 'W' and z['v'][0] >= 5][:10]
    if east_top and west_top:
        bundle['live/allstar'] = {
            'at': at,
            'date': f'{at} (스탯 기반 자동 집계)',
            'url': '',
            'east': east_top,
            'west': west_top,
        }

    # Draft board sync from draft.csv
    if os.path.exists(DRAFT_PATH):
        drows = [l.strip() for l in open(DRAFT_PATH, 'r', encoding='utf-8').read().splitlines() if l.strip()]
        if len(drows) >= 35:
            bundle['live/draft'] = {'at': at, 'rows': drows}

    # Awards bundle initialization (preserves existing manual/external award entries)
    if 'live/awards' not in bundle:
        bundle['live/awards'] = {'at': at, 'rows': []}

def rebuild_bundle(parsed_games, live_rows, full=False):
    bundle = json.load(open(BUNDLE_PATH, 'r', encoding='utf-8')) if os.path.exists(BUNDLE_PATH) else {}
    at = kst_now_str()

    # 1. Live / recent scores overlay
    if live_rows:
        bundle['live/games'] = {'at': at, 'rows': live_rows}

    # 2. Standings recomputed from ALL completed regular-season games
    st = {t: {'w':0,'l':0,'cw':0,'cl':0,'dw':0,'dl':0,'hw':0,'hl':0,'rw':0,'rl':0,'res':[]} for t in VALID}
    done = []
    games_meta = {}
    for p in parsed_games:
        if len(p) < 6:
            continue
        t, a, h, asc, hsc, status = p[:6]
        note = p[6] if len(p) > 6 else ''
        key = f"{t[:10].replace('-', '')}-{a}-{h}"
        games_meta[key] = {'t': t, 'a': a, 'h': h, 'reg': (status == 'F' and 'NBA컵 결승' not in note)}
        if status == 'F' and asc and hsc and a in st and h in st and 'NBA컵 결승' not in note:
            done.append((t, a, h, int(asc), int(hsc)))
    done.sort(key=lambda x: x[0])
    for t, a, h, asc, hsc in done:
        aw = asc > hsc
        st[a]['w' if aw else 'l'] += 1
        st[a]['rw' if aw else 'rl'] += 1
        st[a]['res'].append(aw)
        st[h]['w' if not aw else 'l'] += 1
        st[h]['hw' if not aw else 'hl'] += 1
        st[h]['res'].append(not aw)
        if CONF[a] == CONF[h]:
            st[a]['cw' if aw else 'cl'] += 1
            st[h]['cw' if not aw else 'cl'] += 1
        if DIV[a] == DIV[h]:
            st[a]['dw' if aw else 'dl'] += 1
            st[h]['dw' if not aw else 'dl'] += 1

    def row(tid):
        x = st[tid]
        r = x['res']
        l10 = r[-10:]
        w10 = sum(1 for v in l10 if v)
        stk = 'W0'
        if r:
            cur = r[-1]; n = 0
            for v in reversed(r):
                if v == cur: n += 1
                else: break
            stk = ('W' if cur else 'L') + str(n)
        return '|'.join([tid, str(x['w']), str(x['l']), f"{x['cw']}-{x['cl']}", f"{x['dw']}-{x['dl']}",
                         f"{x['hw']}-{x['hl']}", f"{x['rw']}-{x['rl']}", '0-0', '0-0', f"{w10}-{len(l10)-w10}", stk])

    sort_c = lambda c: sorted([t for t in VALID if CONF[t] == c], key=lambda t: (-(st[t]['w']/max(1,st[t]['w']+st[t]['l'])), -st[t]['w'], t))
    bundle['live/standings'] = {'at': at, 'rows': [row(t) for t in sort_c('E')] + [row(t) for t in sort_c('W')]}

    # 3. Season stats & starters from box/*.csv
    P, TM, ST = {}, {}, collections.defaultdict(list)
    max_t = ''
    for fn in sorted(os.listdir(BOX_DIR)):
        if not fn.endswith('.csv'):
            continue
        per_side = collections.defaultdict(list)
        per_tm = {}
        for line in open(os.path.join(BOX_DIR, fn), encoding='utf-8').read().splitlines():
            if not line.strip():
                continue
            x = line.split('|')
            key, kind, side = x[0], x[1], x[2]
            gm = games_meta.get(key)
            if not gm:
                continue
            if gm['t'] > max_t:
                max_t = gm['t']
            team = gm['a'] if side == 'a' else gm['h']
            if kind == 'p' and len(x) >= 21:
                nm = x[3]
                mn = int(float(x[5] or 0))
                fgm, fga, tpm, tpa, ftm, fta = [int(float(v or 0)) for v in x[6:12]]
                orb, drb, ast, stl, blk, tov, pf = [int(float(v or 0)) for v in x[12:19]]
                pts = int(float(x[20] or 0))
                per_side[(key, side)].append((nm, mn))
                if gm['reg']:
                    pk = nm.strip().lower()
                    z = P.setdefault(pk, {'n': nm, 't': team, 'd': '', 'v': [0]*18})
                    if gm['t'] >= z['d']:
                        z['d'] = gm['t']; z['t'] = team; z['n'] = nm
                    cat = sum(1 for c in (pts, orb+drb, ast, stl, blk) if c >= 10)
                    for i, c in enumerate([1, mn, fgm, fga, tpm, tpa, ftm, fta, orb, drb, ast, stl, blk, tov, pf, pts, int(cat>=2), int(cat>=3)]):
                        z['v'][i] += c
            elif kind == 't' and len(x) >= 17:
                per_tm[(key, side)] = [int(float(v or 0)) for v in x[3:17]]
        for (key, side), vals in per_tm.items():
            gm = games_meta[key]
            if not gm['reg']:
                continue
            opp = per_tm.get((key, 'h' if side == 'a' else 'a'))
            team = gm['a'] if side == 'a' else gm['h']
            z = TM.setdefault(team, [0]*16)
            z[0] += 1
            for i in range(14): z[i+1] += vals[i]
            z[15] += (opp[13] if opp else 0)
        for (key, side), plist in per_side.items():
            if len(plist) >= 5:
                gm = games_meta[key]
                team = gm['a'] if side == 'a' else gm['h']
                ST[team].append((key, [n for n, _ in plist[:5]]))

    bundle['stats/players'] = {'at': at, 'cutoff': max_t, 'rows': ['|'.join(map(str, [z['n'], z['t'], *z['v']])) for z in sorted(P.values(), key=lambda z: -z['v'][15])]}
    bundle['stats/teams'] = {'at': at, 'cutoff': max_t, 'rows': ['|'.join(map(str, [k, *v])) for k, v in sorted(TM.items())]}
    bundle['stats/starters'] = {'at': at, 'cutoff': max_t, 'rows': ['|'.join([t, k, *n]) for t in sorted(ST) for k, n in sorted(ST[t])[-5:]]}

    # 4. Ladders, All-Star, Draft, Awards, News, Injuries, Rosters & Salary sync
    rebuild_ladders_allstar_draft_awards(bundle, P, st, at)
    apply_salary_overrides(bundle, at)
    fetch_news(bundle, at)
    if full:
        fetch_injuries(bundle, at)
        fetch_rosters_and_sync_salaries(bundle, at)
        sync_salaries_from_bref(bundle, at)
    apply_salary_overrides(bundle, at)

    os.makedirs(os.path.dirname(BUNDLE_PATH), exist_ok=True)
    json.dump(bundle, open(BUNDLE_PATH, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print(f"[OK] bundle rebuilt at {at} (standings=30, players={len(P)}, teams={len(TM)}, games={len(done)}, full={full})")

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--full', action='store_true', help='Also sync 30 team rosters, injuries, and traded player teams in salaries.csv')
    ap.add_argument('--days-back', type=int, default=4)
    args = ap.parse_args()
    parsed, live_rows = update_scores_and_boxes(days_back=args.days_back)
    rebuild_bundle(parsed, live_rows, full=args.full)
