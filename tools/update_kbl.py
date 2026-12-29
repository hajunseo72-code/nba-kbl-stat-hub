#!/usr/bin/env python3
"""KBL 스탯 허브 자동 업데이트 스크립트 (Python 3 표준 라이브러리 전용).
- Google News KR RSS에서 카테고리별(이적·부상·계약·이슈) 최신 KBL 뉴스 최대 32건을 수집해
  kbl.json['news']에 앱이 요구하는 파이프("MM/DD|카테고리|제목|언론사|국내|URL") 형식으로 병합합니다.
- 부상/결장 및 복귀 보도에서 kbl.json 로스터 선수명을 매칭해
  kbl.json['inj'], kbl.json['back'], kbl.json['injAt']를 함께 갱신합니다.
- 외부 접속 실패 시 기존 kbl.json을 안전하게 유지하며 워크플로우를 중단시키지 않습니다.
"""
import datetime as dt, email.utils, json, os, re, urllib.parse, urllib.request, xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KBL_PATH = os.path.join(ROOT, 'kbl.json')

def kst_now():
    return dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=9)

def clean_txt(s):
    return re.sub(r'\s+', ' ', (s or '').replace('|', ' ')).strip()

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
    req = urllib.request.Request(url, headers={'User-Agent': 'NBA-KBL-StatHub-Updater/3.2'})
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
    # 보완: players 리스트에도 있는 선수 추가
    for p in (kbl_data.get('players') or []):
        if isinstance(p, str) and '|' in p:
            parts = p.split('|')
            nm, tc = parts[0].strip(), parts[1].strip()
            if len(nm) >= 2 and tc and nm not in idx:
                idx[nm] = tc
    return idx

def _mmdd_days_ago(mmdd_str, now):
    """'M/D' 또는 'MM/DD 복귀' 문자열이 현재 KST 기준 며칠 전인지 계산 (파싱 실패 시 None)."""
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
    if not cands:
        return None
    return min(cands, key=abs)

def _has_old_return_month(title, now):
    """제목에 '8월 복귀'처럼 30일 이상 지난 달의 복귀가 명시돼 있으면 True."""
    m = re.search(r'(\d{1,2})월\s*(?:말|초|중순|\d{1,2}일)?\s*복귀', title)
    if not m:
        return False
    mo = int(m.group(1))
    diff = (now.month - mo) % 12
    return diff >= 2 and diff <= 10

def update_inj_and_back(kbl_data, pool, roster_idx, now, max_days=30):
    existing_inj = [x for x in (kbl_data.get('inj') or []) if isinstance(x, str)]
    # 기존 back 목록에서도 30일 지난 복귀 기록과 오래된 월(예: 8월 복귀) 기록 자동 정리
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
    back_names = {x.split('|')[0].strip() for x in existing_back}

    # 긴 이름부터 우선 매칭
    sorted_players = sorted(roster_idx.items(), key=lambda kv: -len(kv[0]))
    added_inj = 0
    added_back = 0

    for cat, d_str, title, outlet, link in pool:
        # 30일 넘게 지난 기사는 부상/복귀 변동에 반영하지 않음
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
            if nm in back_names:
                continue
            existing_back.insert(0, f'{nm}|{tc}|{d_str} 복귀|{outlet} 보도: {title[:50]}')
            back_names.add(nm)
            # 기존 부상 목록에 있던 선수가 복귀했다면 제거
            existing_inj = [x for x in existing_inj if x.split('|')[0].strip() != nm]
            added_back += 1
        elif re.search(r'부상|결장|이탈|수술|재활|아킬레스|인대|골절|감기|통증|진단', title) and not re.search(r'복귀\s*(?:후|이후)|복귀한', title) and not _has_old_return_month(title, now):
            if nm in inj_names:
                continue
            status = '결장' if '결장' in title else '부상 이탈'
            existing_inj.insert(0, f'{nm}|{tc}|{status}|{d_str} {outlet} 보도: {title[:50]}|{d_str}')
            inj_names.add(nm)
            added_inj += 1

    # 최신 날짜 순 정렬 후 최대 20건 유지
    existing_back.sort(key=lambda x: (_mmdd_days_ago(x.split('|')[2] if x.count('|') >= 2 else '', now) or 999))
    kbl_data['inj'] = existing_inj[:40]
    kbl_data['back'] = existing_back[:20]
    kbl_data['injAt'] = f'{now.month}월 {now.day}일'
    if pruned_back:
        print(f'[INFO] Pruned {pruned_back} stale KBL return rows (> {max_days}d)')
    return added_inj, added_back

def main():
    if not os.path.exists(KBL_PATH):
        print('[WARN] kbl.json not found, skipping')
        return
    data = json.load(open(KBL_PATH, 'r', encoding='utf-8'))
    now = kst_now()
    today_mmdd = now.strftime('%m/%d')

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

    if not pool:
        print('[INFO] No new KBL news items returned — keeping existing kbl.json')
        return

    # 기존 파이프 형식 뉴스와 병합 (예전 dict 형식 항목은 호환 변환)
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

    # 기존 뉴스도 뒤에 이어 붙여 카테고리별 최대 8건 (총 최대 32건) 유지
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

    roster_idx = load_roster_index(data)
    add_inj, add_back = update_inj_and_back(data, pool, roster_idx, now)

    data['news'] = merged_news
    data['at'] = f'{now.month}월 {now.day}일 {now.strftime("%H:%M")} KST'
    with open(KBL_PATH, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False)
    print(f'[OK] KBL updated: news={len(merged_news)}, +inj={add_inj}, +back={add_back}, at={data["at"]}')

if __name__ == '__main__':
    main()
