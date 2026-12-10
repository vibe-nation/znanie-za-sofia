"""List the group tag each speaker carries in each protocol ("Име Фамилия /Група/ - Изказване").

usage: python3 -I tags.py <sessions.json> <protocols-text dir> <out tags.json>

One row per speaker and session date with the tag seen most often: use it to date group changes
(a councillor who starts speaking as "независим", a group that splits).
"""
import collections, json, os, re, sys

sessions_path, txt_dir, out = sys.argv[1:4]
TAG = re.compile(r"^\s*([А-Я][а-я]+(?:\s+[А-Я][а-я]+)?\s+[А-Я][а-я]+(?:\s*-\s*[А-Я][а-я]+)?)\s*/\s*([^/]{3,140}?)\s*/\s*[-–]?\s*(?:Изказване|Реплика|Дуплика|Процедура|Процедурно|Лично обяснение|Отрицателен вот|Обяснение)")
rows = collections.defaultdict(collections.Counter)
for s in json.load(open(sessions_path, encoding='utf-8')):
    base = f"{txt_dir}/protokol-{s['id']}"
    path = base + '.layer.txt' if os.path.exists(base + '.layer.txt') and not os.path.exists(base + '.ocr.txt') else base + '.ocr.txt'
    if not os.path.exists(path):
        continue
    for line in open(path, encoding='utf-8', errors='replace'):
        m = TAG.match(line)
        if m:
            name = re.sub(r'\s+', ' ', m.group(1))
            words = name.split()
            name = f'{words[0]} {words[-1]}'
            rows[(name, s['date'])][re.sub(r'\s+', ' ', m.group(2)).strip()] += 1
res = [{'name': n, 'date': d, 'tag': t.most_common(1)[0][0], 'n': sum(t.values())} for (n, d), t in sorted(rows.items())]
json.dump(res, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(res), 'name-date tags')
