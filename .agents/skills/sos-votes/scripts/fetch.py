"""Download what is new on council.sofia.bg for the 2023-2027 mandate: session list, session pages, protocols.

usage: python3 -I fetch.py <auth dir> <data dir> [--recheck-all]

<auth dir> holds jar.txt and ua.txt (from cookies.py). Cookies are only read: nothing the server sets is saved,
because saving rotated cookies gets the session blocked.
<data dir> gets sessions.json, pages/ (list and session pages) and pdf/protokol-<id>.pdf.

Sessions are keyed by date and number (YYYY-MM-DD-NN): the site numbers several early sessions "№ 01".
What is already there is skipped: a protocol is downloaded only if neither its PDF nor its text exists.
A session page is fetched when the session is new, or has no protocol yet and is younger than 180 days
(protocols are published weeks after a session); --recheck-all fetches every session without a protocol.
Stops at the first blocked answer: open the site in the browser, run cookies.py again, then rerun this.
"""
import datetime, html, json, pathlib, re, subprocess, sys, time

auth, data = map(pathlib.Path, sys.argv[1:3])
recheck_all = '--recheck-all' in sys.argv
BASE = 'https://council.sofia.bg'
LIST = BASE + '/meetings-mandat-2023-2027'
ua = (auth / 'ua.txt').read_text().strip()
pages, pdfs, texts = data / 'pages', data / 'pdf', data / 'protocols-text'
for d in (pages, pdfs):
    d.mkdir(parents=True, exist_ok=True)


def get(url, dest):
    time.sleep(1)
    r = subprocess.run(['curl', '-sS', '-L', '-b', str(auth / 'jar.txt'), '-A', ua,
                        '-H', 'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                        '-H', 'Accept-Language: bg,en;q=0.8', '--compressed', '--max-time', '180',
                        '-o', str(dest), '-w', '%{http_code}', url], capture_output=True, text=True)
    return r.stdout.strip()


def get_page(url, dest, what):
    code = get(url, dest)
    text = dest.read_text(encoding='utf-8', errors='replace') if dest.exists() else ''
    if code != '200' or 'блокирана' in text or 'Unsupported Browser' in text or len(text) < 20000:
        dest.unlink(missing_ok=True)
        sys.exit(f'BLOCKED on {what} (http {code}): open the site in the browser, rerun cookies.py, then rerun fetch.py')
    return text


def save(sessions):
    (data / 'sessions.json').write_text(
        json.dumps(sorted(sessions.values(), key=lambda s: s['id']), ensure_ascii=False, indent=1), encoding='utf-8')


old = {}
if (data / 'sessions.json').exists():
    old = {s['id']: s for s in json.loads((data / 'sessions.json').read_text(encoding='utf-8'))}

# 1. the paginated list of sessions
found, todo, done = {}, [(1, LIST)], set()
while todo:
    n, url = todo.pop(0)
    if n in done:
        continue
    done.add(n)
    t = get_page(url, pages / f'list-{n}.html', f'list page {n}')
    for href, title in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>\s*(Заседание[^<]*?)\s*<', t):
        title = html.unescape(title).strip()
        m = re.search(r'№\s*0*(\d+)\s+(?:от|на)\s+(\d\d)\.(\d\d)\.(\d{4})', title)
        if not m:
            print('  skipped title (no number/date):', title)
            continue
        no, date = int(m.group(1)), f'{m.group(4)}-{m.group(3)}-{m.group(2)}'
        sid = f'{date}-{no:02d}'
        found[sid] = {'id': sid, 'no': no, 'date': date, 'title': title, 'url': html.unescape(href),
                      'protocol': old.get(sid, {}).get('protocol')}
    for href, p in re.findall(r'href="([^"]*INSTANCE_yino_cur=(\d+)[^"]*)"', t):
        if int(p) not in done:
            todo.append((int(p), html.unescape(href)))
print(f'list: {len(done)} pages, {len(found)} sessions ({len(set(found) - set(old))} new)')
for sid in sorted(set(old) - set(found)):
    print('  no longer in the list, kept:', sid)
sessions = {**old, **found}
save(sessions)

# 2. session pages (for the protocol link) and the protocols
recent = (datetime.date.today() - datetime.timedelta(days=180)).isoformat()
waiting, downloaded = [], []
for sid, s in sorted(sessions.items()):
    if sid not in found:
        continue
    if not s['protocol'] and (sid not in old or recheck_all or s['date'] >= recent):
        p = get_page(s['url'], pages / f'session-{sid}.html', f'session {sid} page')
        links = [html.unescape(h) for h, x in re.findall(r'<a[^>]+href="([^"#]+)"[^>]*>\s*([^<]*?)\s*</a>', p)
                 if re.match(r'Протокол\b', x.strip())]
        if links:
            s['protocol'] = BASE + links[0] if links[0].startswith('/') else links[0]
            save(sessions)
    if not s['protocol']:
        if s['date'] >= recent:
            waiting.append(sid)
        continue
    pdf = pdfs / f'protokol-{sid}.pdf'
    if pdf.exists() or any((texts / f'protokol-{sid}.{k}.txt').exists() for k in ('layer', 'ocr')):
        continue
    code = get(s['protocol'], pdf)
    if not pdf.exists() or pdf.read_bytes()[:5] != b'%PDF-':
        pdf.unlink(missing_ok=True)
        sys.exit(f'BLOCKED on protocol {sid} (http {code}, not a PDF): open the site in the browser, rerun cookies.py, then rerun fetch.py')
    downloaded.append(sid)
    print(f'  protocol {sid}: {pdf.stat().st_size // 1024} KB')

with_protocol = sum(1 for s in sessions.values() if s['protocol'])
print(f'{len(sessions)} sessions, {with_protocol} with a protocol; downloaded now: {downloaded or "none"}')
print('recent sessions still without a protocol:', waiting or 'none')
