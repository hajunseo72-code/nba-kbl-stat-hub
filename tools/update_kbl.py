#!/usr/bin/env python3
"""KBL 스탯 허브 보조 자동 업데이트 스크립트 (Python 3 표준 라이브러리 전용).
- 공개 Google News RSS에서 최신 KBL 농구 뉴스 헤드라인을 수집해 kbl.json['news']에 병합합니다.
- 외부 접속 실패 시 기존 kbl.json을 안전하게 유지하며 워크플로우를 중단시키지 않습니다.
"""
import datetime as dt, json, os, re, urllib.parse, urllib.request, xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KBL_PATH = os.path.join(ROOT, 'kbl.json')

def kst_now():
    return dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=9)

def fetch_kbl_news(limit=8):
    q = urllib.parse.quote('KBL 프로농구')
    url = f'https://news.google.com/rss/search?q={q}&hl=ko&gl=KR&ceid=KR:ko'
    req = urllib.request.Request(url, headers={'User-Agent': 'NBA-KBL-StatHub-Updater/3.0'})
    with urllib.request.urlopen(req, timeout=15) as r:
        xml_data = r.read()
    root = ET.fromstring(xml_data)
    items = []
    d_str = kst_now().strftime('%m/%d')
    for it in root.findall('.//item')[:limit]:
        title_raw = (it.findtext('title') or '').strip()
        link = (it.findtext('link') or '').strip()
        src = (it.findtext('source') or '뉴스').strip()
        if ' - ' in title_raw:
            title_raw = title_raw.rsplit(' - ', 1)[0].strip()
        if not title_raw or not link.startswith('https://'):
            continue
        cat = '부상' if re.search(r'부상|결장|수술|재활', title_raw) else '이적' if re.search(r'트레이드|영입|계약|방출|FA', title_raw) else '이슈'
        items.append({'d': d_str, 'c': cat, 't': title_raw, 's': src, 'u': link})
    return items

def main():
    if not os.path.exists(KBL_PATH):
        print('[WARN] kbl.json not found, skipping')
        return
    data = json.load(open(KBL_PATH, 'r', encoding='utf-8'))
    try:
        fresh = fetch_kbl_news(8)
    except Exception as e:
        print(f'[WARN] KBL news fetch failed (keeping existing kbl.json): {e}')
        return
    if not fresh:
        print('[INFO] No new KBL news items returned')
        return

    existing = data.get('news') if isinstance(data.get('news'), list) else []
    seen = set()
    merged = []
    for item in fresh + existing:
        key = item.get('u') or item.get('t') if isinstance(item, dict) else str(item)
        if key in seen:
            continue
        seen.add(key)
        merged.append(item)
        if len(merged) >= 12:
            break

    now = kst_now()
    data['news'] = merged
    data['at'] = f'{now.month}월 {now.day}일 {now.strftime("%H:%M")} KST'
    with open(KBL_PATH, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False)
    print(f'[OK] KBL updated: {len(fresh)} fetched, {len(merged)} saved in kbl.json at {data["at"]}')

if __name__ == '__main__':
    main()
