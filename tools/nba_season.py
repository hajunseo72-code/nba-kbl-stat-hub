"""NBA 스탯 허브 시즌 데이터 생성기.
사용: python3 nba_season.py OUT_DIR [기존 문서 JSON 파일들...]
공개 데이터(sportsdataverse, ESPN 기반)를 내려받아 OUT_DIR에 다음을 만든다.
  season/YYYY-MM.json  월별(UTC) 일정·결과     stats/players.json, stats/teams.json  시즌 누적
  box/KEY.json         최근 5일 중 기존 문서에 없는 경기의 박스스코어
  plan.json            db_write_files에 그대로 넣을 files 배열
기존 문서 파일(db_list/db_query as_file 결과)을 주면 version을 읽어 plan에 넣는다.
"""
import sys, os, json, re, subprocess, collections, datetime as dt
try:
    import pandas as pd, pyarrow  # noqa
except ImportError:
    subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', '--break-system-packages', 'pandas', 'pyarrow'], check=True)
    import pandas as pd
BASE = 'https://github.com/sportsdataverse/sportsdataverse-data/releases/download/'
FILES = {'sched': 'espn_nba_schedules/nba_schedule_2027.csv', 'player': 'espn_nba_player_boxscores/player_box_2027.parquet', 'team': 'espn_nba_team_boxscores/team_box_2027.parquet'}
AB = {'GS': 'GSW', 'NO': 'NOP', 'NY': 'NYK', 'SA': 'SAS', 'UTAH': 'UTA', 'WSH': 'WAS'}
NOTE = {'NBA Cup - Group Play': 'NBA컵 조별리그', 'NBA Cup - Quarterfinals': 'NBA컵 8강', 'NBA Cup - Semifinals': 'NBA컵 준결승', 'NBA Cup Championship': 'NBA컵 결승', 'NBA Manchester Game': '맨체스터 경기', 'NBA Paris Game': '파리 경기', 'NBA Mexico City Game': '멕시코시티 경기'}
OK = set('ATL BKN BOS CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split())
ab = lambda x: AB.get(x, x)
num = lambda v: 0 if v is None or v != v or v == '' else int(float(v))
PF = ['field_goals_made', 'field_goals_attempted', 'three_point_field_goals_made', 'three_point_field_goals_attempted', 'free_throws_made', 'free_throws_attempted', 'offensive_rebounds', 'defensive_rebounds', 'assists', 'steals', 'blocks', 'turnovers', 'fouls']

def load(tmp):
    os.makedirs(tmp, exist_ok=True); r = {}
    for k, f in FILES.items():
        p = os.path.join(tmp, os.path.basename(f))
        subprocess.run(['curl', '-sSfL', '-m', '180', '-o', p, BASE + f], check=True)
        r[k] = pd.read_csv(p, low_memory=False) if p.endswith('csv') else pd.read_parquet(p)
    return r

def build(d):
    s = d['sched'].sort_values(['date', 'id']); games = {}; season = collections.defaultdict(list)
    for x in s.itertuples():
        a, h = ab(x.away_abbreviation), ab(x.home_abbreviation)
        if a not in OK or h not in OK or x.season_type not in (2, 3, 5): continue
        t = x.date if len(x.date) > 17 else x.date.replace('Z', ':00Z')
        st = str(x.status_type_name); f = bool(x.status_type_completed) and st == 'STATUS_FINAL'
        off = 'POSTPONED' in st or 'CANCEL' in st
        note = x.notes_headline if isinstance(x.notes_headline, str) else ''
        n = NOTE.get(note, re.sub(r'[|\n]', ' ', note))
        if x.season_type != 2 and not n: n = '플레이오프' if x.season_type == 3 else '플레이인'
        sc = [str(num(x.away_score)), str(num(x.home_score))] if f else ['', '']
        season[t[:7]].append('|'.join([t, a, h, *sc, 'F' if f else 'P' if off else 'S', n]))
        if f:
            q = {}
            for side, v in (('a', x.away_linescores), ('h', x.home_linescores)):
                q[side] = re.findall(r"'?\"?value'?\"?:\s*([\d.]+)", v) if isinstance(v, str) else []
            games[int(x.id)] = dict(key=t[:10].replace('-', '') + '-' + a + '-' + h, t=t, a=a, h=h, q=q, reg=x.season_type == 2 and n != 'NBA컵 결승', sc=(num(x.away_score), num(x.home_score)))
    box = {}; P = {}; T = {}
    keep = lambda g: g in games
    for gid, g in d['player'].groupby('game_id'):
        if not keep(gid): continue
        G = games[gid]; b = box[G['key']] = {'t': G['t'], 'a': G['a'], 'h': G['h'], 'p': [], 'tm': [], 'q': [k + '|' + '|'.join(str(num(z)) for z in v) for k, v in G['q'].items() if v]}
        g = g.assign(o=(~g.starter.fillna(False)).astype(int)).sort_values(['home_away', 'o', 'minutes'], ascending=[True, True, False])
        for r in g.to_dict('records'):
            if r['did_not_play'] or num(r['minutes']) == 0 and num(r['points']) == 0 and sum(num(r[k]) for k in PF) == 0: continue
            v = [num(r[k]) for k in PF]; pts = num(r['points']); side = r['home_away'][0]
            nm = r['athlete_display_name'].replace('|', ' ')
            b['p'].append('|'.join(map(str, [side, nm, r['athlete_position_abbreviation'] or '', num(r['minutes']), *v, num(str(r['plus_minus'] or 0).replace('+', '')), pts])))
            if G['reg']:
                z = P.setdefault(int(r['athlete_id']), {'n': nm, 't': '', 'd': '', 'v': [0] * 18})
                if G['t'] >= z['d']: z['d'] = G['t']; z['t'] = G[side]; z['n'] = nm
                cat = sum(c >= 10 for c in (pts, v[6] + v[7], v[8], v[9], v[10]))
                for i, c in enumerate([1, num(r['minutes']), *v, pts, int(cat >= 2), int(cat >= 3)]): z['v'][i] += c
    # 공식 선발: 팀마다 최근 5경기, 'TEAM|경기열쇠|선수 5명'
    ST = collections.defaultdict(list)
    for gid, g in d['player'].groupby('game_id'):
        if not keep(gid): continue
        G = games[gid]
        for side, L in g[g.starter.fillna(False).astype(bool)].groupby('home_away'):
            n = [x.replace('|', ' ') for x in L.sort_values('minutes', ascending=False).athlete_display_name]
            if len(n) == 5: ST[G[side[0]]].append((G['key'], n))
    starters = ['|'.join([t, k, *n]) for t in sorted(ST) for k, n in sorted(ST[t])[-5:]]
    TF = PF[:11]
    for r in d['team'].to_dict('records'):
        if not keep(r['game_id']) or games[r['game_id']]['key'] not in box: continue
        G = games[r['game_id']]; side = r['team_home_away'][0]
        v = [num(r[k]) for k in TF] + [num(r['total_turnovers']), num(r['fouls']), num(r['team_score'])]
        box[G['key']]['tm'].append('|'.join(map(str, [side, *v, num(r.get('points_in_paint')), num(r.get('fast_break_points')), num(r.get('turnover_points'))])))
        if G['reg']:
            z = T.setdefault(G[side], [0] * 16)
            for i, c in enumerate([1, *v, num(r['opponent_team_score'])]): z[i] += c
    done = [g for g in games.values() if g['key'] in box]
    for g in done: box[g['key']]['tm'].sort()
    at = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=9)).strftime('%-m월 %-d일 %H:%M KST')
    cut = max(g['t'] for g in done)
    players = {'at': at, 'cutoff': cut, 'rows': ['|'.join(map(str, [z['n'], z['t'], *z['v']])) for z in sorted(P.values(), key=lambda z: -z['v'][15])]}
    teams = {'at': at, 'cutoff': cut, 'rows': ['|'.join(map(str, [k, *v])) for k, v in sorted(T.items())]}
    return season, players, teams, box, games, {'at': at, 'cutoff': cut, 'rows': starters}

def docs_in(paths):
    """db 도구가 저장한 파일에서 {경로 끝 id: version}을 읽는다."""
    r = {}
    def walk(o):
        if isinstance(o, dict):
            i = o.get('id') or o.get('path')
            if i and isinstance(o.get('version'), int): r[str(i).split('/')[-1]] = o['version']
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    for p in paths:
        for f in ([os.path.join(p, x) for x in os.listdir(p)] if os.path.isdir(p) else [p]):
            s = open(f, encoding='utf-8').read()
            for l in [s, *s.splitlines()]:
                try: walk(json.loads(l))
                except ValueError: pass
    return r

if __name__ == '__main__':
    out = sys.argv[1]; have = docs_in(sys.argv[2:]); d = load(os.path.join(out, 'tmp'))
    season, players, teams, box, games, starters = build(d)
    plan = []
    def put(path, o):
        p = os.path.join(os.path.abspath(out), path + '.json'); os.makedirs(os.path.dirname(p), exist_ok=True)
        json.dump(o, open(p, 'w', encoding='utf-8'), ensure_ascii=False)
        e = {'op': 'set', 'path': path, 'file_path': p}; v = have.get(path.split('/')[-1])
        if v: e['ifVersion'] = v
        plan.append(e)
    for m, r in sorted(season.items()): put('season/' + m, {'at': players['at'], 'rows': r})
    put('stats/players', players); put('stats/teams', teams)
    if len({r.split('|')[0] for r in starters['rows']}) == 30: put('stats/starters', starters)
    lim = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=5)).strftime('%Y-%m-%dT')
    miss = [k for k, b in sorted(box.items()) if b['t'] >= lim and k not in have and b['tm']]
    for k in miss[-35:]: put('box/' + k, box[k])
    json.dump(plan, open(os.path.join(out, 'plan.json'), 'w'), ensure_ascii=False, indent=0)
    print(json.dumps({'cutoff': players['cutoff'], 'games': len(box), 'players': len(players['rows']), 'teams': len(teams['rows']), 'new_box': miss, 'writes': len(plan)}, ensure_ascii=False))
