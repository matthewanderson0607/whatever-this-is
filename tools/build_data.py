#!/usr/bin/env python3
"""Tạo data/songs.json từ file Excel tải về từ Google Sheets.

  python3 tools/build_data.py <bang-tinh.xlsx> [ban-cu.html]

- Bảng tính phải có trang tính với cột đầu là "Mã BMS" (ID được giữ nguyên).
- Bản cũ (không bắt buộc) bổ sung thể loại, hạng BOF, hồ sơ BMS và ID cũ
  để nhập được bản sao lưu FR01.json. Nếu không truyền, các trường này lấy
  lại từ songs.json hiện có.
Chỉ dùng thư viện chuẩn của Python.
"""
import json, re, sys, zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
OUT = Path(__file__).resolve().parent.parent / 'data' / 'songs.json'
FIELDS = ['id', 'rank', 'title', 'artist', 'event', 'bpmMin', 'bpmMax', 'views', 'yt',
          'genre', 'bof', 'page', 'old', 'approx', 'alt']


def sheets(path):
    z = zipfile.ZipFile(path)
    shared = []
    if 'xl/sharedStrings.xml' in z.namelist():
        root = ET.fromstring(z.read('xl/sharedStrings.xml'))
        shared = [''.join(t.text or '' for t in si.iter(NS + 't')) for si in root.iter(NS + 'si')]
    for name in sorted(n for n in z.namelist() if n.startswith('xl/worksheets/sheet')):
        rows = []
        for r in ET.fromstring(z.read(name)).iter(NS + 'row'):
            row = {}
            for c in r.iter(NS + 'c'):
                v, kind = c.find(NS + 'v'), c.get('t')
                if kind == 's' and v is not None:
                    val = shared[int(v.text)]
                elif kind == 'inlineStr':
                    val = ''.join(t.text or '' for t in c.iter(NS + 't'))
                elif v is None or v.text is None:
                    continue
                else:
                    val = v.text if kind in ('str', 'e', 'b') else float(v.text)
                if val != '':
                    row[re.match('[A-Z]+', c.get('r'))[0]] = val
            rows.append(row)
        yield rows


def text(v):
    if isinstance(v, float):
        v = int(v) if v.is_integer() else v
    return str(v if v is not None else '').strip()


def num(v):
    try:
        f = float(v)
        return int(f) if f.is_integer() else f
    except (TypeError, ValueError):
        return None


def video(v):
    m = re.search(r'(?:[?&]v=|youtu\.be/|/shorts/|/embed/)([\w-]{11})', str(v or ''))
    return m[1] if m else None


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    table = next((r for r in sheets(sys.argv[1]) if r and text(r[0].get('A')) == 'Mã BMS'), None)
    if not table:
        sys.exit('Không tìm thấy trang tính có cột đầu "Mã BMS".')

    extra_yt, extra_rest, extra_id = {}, defaultdict(list), {}
    if len(sys.argv) > 2:
        html = Path(sys.argv[2]).read_text('utf-8')
        old = json.loads(re.search(r'<script id=data type=application/json>(.*?)</script>', html, re.S)[1])
        for i, d in enumerate(old):
            m = re.search(r'event=(\d+)&num=(\d+)', d.get('u') or '')
            e = dict(genre=d.get('g') or None, bof=d.get('r') or None, old=i, b=num(d.get('b')),
                     page=f'{m[1]}/{m[2]}' if m else (d.get('u') or None), alt=d.get('alt'),
                     artist=(d.get('a') or '').strip())
            if d.get('y'):
                extra_yt[d['y']] = e
            else:
                extra_rest[d['t'].strip(), d.get('origin') or d['e']].append(e)
    elif OUT.exists():
        cur = json.loads(OUT.read_text('utf-8'))
        for r in cur['rows']:
            d = dict(zip(cur['fields'], r + [None] * 20))
            extra_id[d['id']] = dict(d, b=d['bpmMin'] if d['approx'] == 1 else None)

    out, seen, videos = [], set(), set()
    for r in table[1:]:
        sid = num(r.get('A'))
        if sid is None or not text(r.get('C')):
            continue
        if sid in seen:
            sys.exit(f'Mã BMS bị trùng: {sid}')
        seen.add(sid)
        title, artist, event = text(r['C']), text(r.get('D')), text(r.get('E'))
        yt = video(r.get('I'))
        if yt in videos:
            print('Cảnh báo: video dùng cho nhiều bài', yt, sid)
        if yt:
            videos.add(yt)
        x = extra_id.get(sid) or (extra_yt.get(yt) if yt else None)
        if not x:
            pool = extra_rest.get((title, event)) or []
            x = next((e for e in pool if e['artist'] == artist), pool[0] if pool else {})
            if x:
                pool.remove(x)
        lo, hi, approx = num(r.get('F')), num(r.get('G')), None
        if lo is None and x.get('b'):          # bản cũ chỉ ghi một BPM, chưa xác nhận khoảng
            lo = hi = x['b']; approx = 1
        elif lo is not None and hi is None:
            hi = lo; approx = 2                # chỉ biết BPM tối thiểu
        row = [sid, text(r.get('B')) or None, title, artist or None, event or None, lo, hi, num(r.get('H')), yt,
               x.get('genre'), x.get('bof'), x.get('page'), x.get('old'), approx, x.get('alt')]
        while row[-1] is None:
            row.pop()
        out.append(row)
    out.sort(key=lambda r: r[0])
    OUT.write_text('{"fields":' + json.dumps(FIELDS) + ',"rows":[\n' + ',\n'.join(
        json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in out) + '\n]}\n', 'utf-8')
    pad = [r + [None] * (len(FIELDS) - len(r)) for r in out]
    print(f'{len(out)} bài, {sum(bool(r[8]) for r in pad)} có video, '
          f'{sum(r[5] is not None for r in pad)} có BPM, {sum(r[12] is not None for r in pad)} khớp ID cũ '
          f'({len(set(r[12] for r in pad if r[12] is not None))} khác nhau)')


if __name__ == '__main__':
    main()
