"""Turn downloaded protocols into text: the PDF's text layer when it is clean, OCR otherwise.

usage: python3 -I text.py <data dir> [--jobs N] [--ocr <id> ...]

For every <data dir>/pdf/protokol-<id>.pdf without text yet:
  - protocols-text/protokol-<id>.layer.txt  from `pdftotext -layout`
  - protocols-text/protokol-<id>.ocr.txt    from tesseract, only if the layer is unusable
    (no layer, or Cyrillic read as Latin) or the id is named after --ocr.
parse.py prefers .ocr.txt when both exist.
OCR runs one page per job (pdftoppm 300 dpi gray -> tesseract -l bul --psm 4), N jobs at a time:
a 150-page protocol takes a few minutes on 16 cores, and hours as a single job.
"""
import concurrent.futures, os, pathlib, re, subprocess, sys, tempfile

args = sys.argv[1:]
data = pathlib.Path(args[0])
jobs = int(args[args.index('--jobs') + 1]) if '--jobs' in args else max(1, (os.cpu_count() or 2) - 1)
force = set(args[args.index('--ocr') + 1:]) if '--ocr' in args else set()
pdfs, texts = data / 'pdf', data / 'protocols-text'
texts.mkdir(parents=True, exist_ok=True)


def page_count(pdf):
    out = subprocess.run(['pdfinfo', str(pdf)], capture_output=True, text=True).stdout
    return int(re.search(r'^Pages:\s+(\d+)', out, re.M).group(1))


def layer_is_clean(text, n_pages):
    """Clean layers have 900+ Cyrillic letters a page; garbled ones have none (Latin look-alikes or nothing)."""
    cyr, lat = len(re.findall(r'[А-Яа-я]', text)), len(re.findall(r'[A-Za-z]', text))
    return cyr / n_pages >= 300 and cyr / max(1, cyr + lat) >= 0.9, cyr, lat


def ocr_page(pdf, n, work):
    base = work / f'pg-{n:04d}'
    subprocess.run(['pdftoppm', '-r', '300', '-gray', '-png', '-f', str(n), '-l', str(n), '-singlefile',
                    str(pdf), str(base)], check=True, capture_output=True)
    subprocess.run(['tesseract', f'{base}.png', str(base), '-l', 'bul', '--psm', '4'], check=True,
                   capture_output=True, env={**os.environ, 'OMP_THREAD_LIMIT': '1'})
    pathlib.Path(f'{base}.png').unlink()
    return n, pathlib.Path(f'{base}.txt').read_text(encoding='utf-8')


def ocr(pdf, n_pages, out):
    with tempfile.TemporaryDirectory(prefix='sos-ocr-') as work, \
            concurrent.futures.ThreadPoolExecutor(jobs) as pool:  # threads only wait on the subprocesses
        pages = dict(pool.map(lambda n: ocr_page(pdf, n, pathlib.Path(work)), range(1, n_pages + 1)))
    out.write_text(''.join(f'{pages[n]}\n{n}\n' for n in range(1, n_pages + 1)), encoding='utf-8')


if 'bul' not in subprocess.run(['tesseract', '--list-langs'], capture_output=True, text=True).stdout.split():
    print('warning: tesseract has no Bulgarian data (tesseract-ocr-bul): OCR will fail')

for pdf in sorted(pdfs.glob('protokol-*.pdf')):
    sid = pdf.stem.removeprefix('protokol-')
    layer, ocr_txt = texts / f'{pdf.stem}.layer.txt', texts / f'{pdf.stem}.ocr.txt'
    if ocr_txt.exists():
        continue
    n = page_count(pdf)
    if not layer.exists():
        subprocess.run(['pdftotext', '-layout', str(pdf), str(layer)], check=True)
    clean, cyr, lat = layer_is_clean(layer.read_text(encoding='utf-8', errors='replace'), n)
    if clean and sid not in force:
        print(f'{sid}: text layer ok ({n} pages, {cyr} Cyrillic letters)')
        continue
    print(f'{sid}: text layer unusable (Cyrillic {cyr}, Latin {lat}); OCR of {n} pages with {jobs} jobs...', flush=True)
    ocr(pdf, n, ocr_txt)
    cyr = len(re.findall(r'[А-Яа-я]', ocr_txt.read_text(encoding='utf-8')))
    print(f'{sid}: OCR done, {cyr} Cyrillic letters ({cyr // n} a page)')
print('text: done')
