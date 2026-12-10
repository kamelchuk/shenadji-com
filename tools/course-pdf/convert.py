#!/usr/bin/env python3
"""Перетворює текст PDF курсу «Шлях 24 рун» (pdftotext -layout) на markdown-уроки для LMS."""
import re, sys, json, os

SECTIONS = {
    'Міф і культурний шар', 'Місце у творенні світу', 'Паралелі в інших традиціях', 'Руна в людині',
    'Тема зцілення', 'Практика тижня', 'Питання для щоденника', 'Ознаки, що руну прожито', 'Питання для роздумів',
}
END_PUNCT = tuple('.,:;!?»)…–')


def lines_of(path):
    out = []
    for l in open(path, encoding='utf-8').read().split('\n'):
        if l.startswith('\f'):
            prev = next((x for x in reversed(out) if x.strip()), '')
            if prev.rstrip().endswith(('.', '!', '?', ':', '»', ')', '…')): out.append('')
        out.append(l.replace('\f', '').rstrip())
    return out


def ind(l):
    return len(l) - len(l.lstrip(' '))


def is_table_line(l):
    s = l.strip()
    return bool(re.search(r'\S {3,}\S', s)) and not re.match(r'^\d+\.\s', s)


def convert(block):
    """block: рядки одного уроку без заголовка. Повертає (markdown, days, questions)."""
    out = []
    days, questions = [], []
    i = 0
    n = len(block)
    para = []
    section = None

    def flush():
        nonlocal para
        if para:
            out.append(join(para)); out.append('')
            para = []

    def join(parts):
        s = ''
        for p in parts:
            p = p.strip()
            if not s: s = p
            elif s.endswith('-') and not s.endswith(' -') and re.search(r'\w-$', s): s += p
            else: s += ' ' + p
        return s

    while i < n:
        l = block[i]
        s = l.strip()
        if not s:
            flush(); i += 1; continue
        k = ind(l)
        # Таблиця: рядок з колонками, відступ 0–2
        if k <= 2 and is_table_line(l) and not re.match(r'^\d+\.', s):
            flush()
            rows = []
            header = l
            starts = [m.start() for m in re.finditer(r'(?:(?<=^)|(?<=   ))\S', header)]
            # колонки за початками в рядку-заголовку
            starts = [0] + [m.end() for m in re.finditer(r'\S {3,}', header)]
            starts = [st if st == 0 else st for st in starts]
            def split(row):
                cells = []
                for ci, st in enumerate(starts):
                    en = starts[ci + 1] if ci + 1 < len(starts) else None
                    cells.append(row[st:en].strip() if en else row[st:].strip())
                return cells
            while i < n:
                r = block[i]
                if not r.strip():
                    # таблиця триває, якщо далі рядок-таблиця або продовження з великим відступом
                    j = i + 1
                    while j < n and not block[j].strip(): j += 1
                    if j < n and ((ind(block[j]) <= 2 and is_table_line(block[j])) or ind(block[j]) > 20):
                        i = j; continue
                    break
                if ind(r) > 20 and rows:
                    cells = split(r)
                    for ci, c in enumerate(cells):
                        if c: rows[-1][ci] = (rows[-1][ci] + ' ' + c).strip()
                    i += 1; continue
                if ind(r) <= 2 and is_table_line(r):
                    rows.append(split(r)); i += 1; continue
                if ind(r) <= 2 and rows and len(r.strip()) < 60 and not is_table_line(r):
                    # перша колонка без другої (рідко)
                    break
                break
            ncol = max(len(r) for r in rows)
            rows = [r + [''] * (ncol - len(r)) for r in rows]
            out.append('| ' + ' | '.join(rows[0]) + ' |')
            out.append('|' + '---|' * ncol)
            for r in rows[1:]:
                out.append('| ' + ' | '.join(c.replace('|', '/') for c in r) + ' |')
            out.append('')
            continue
        # Нумерований список
        m = re.match(r'^\s{0,2}(\d+)\.\s+(.*)', l)
        if m and k <= 2:
            flush()
            items = []
            while i < n:
                r = block[i]
                mm = re.match(r'^\s{0,2}(\d+)\.\s+(.*)', r)
                if mm and ind(r) <= 2:
                    items.append([mm.group(2).strip()]); i += 1; continue
                if r.strip() and ind(r) >= 3 and items and ind(r) < 10:
                    items[-1].append(r.strip()); i += 1; continue
                break
            texts = [join(it) for it in items]
            prev = out[-2] if len(out) >= 2 else ''
            if section in ('Питання для щоденника', 'Питання для роздумів') or prev.startswith('Питання для щоденника'):
                questions.extend(texts)
                if prev.startswith('Питання для щоденника'): out[-2:] = []
                out.append('<div data-journal></div>'); out.append('')
            elif prev.startswith('Сім днів'):
                days.extend(texts)
                out[-2:] = []
                out.append('<div data-days></div>'); out.append('')
            elif len(texts) == 1 and len(texts[0]) < 70 and not texts[0].endswith(END_PUNCT):
                out.append(f'### {m.group(1)}. {texts[0]}')
            else:
                for ti, t in enumerate(texts, 1): out.append(f'{ti}. {t}')
                out.append('')
            continue
        # Плашка (відступ 2–3, кілька рядків) → цитата-виноска
        if k in (2, 3) and not is_table_line(l):
            flush()
            box = []
            while i < n and block[i].strip() and ind(block[i]) in (2, 3):
                box.append(block[i]); i += 1
            if sum(b.strip().endswith(';') for b in box) >= 2:
                for b in box: out.append('- ' + b.strip().rstrip(';.'))
                out.append(''); continue
            txt = join(box)
            txt = re.sub(r'^([^.:\[]{2,60}\.)\s', r'**\1** ', txt, count=1) if not txt.startswith('Знак:') else txt
            out.append('> ' + txt); out.append('')
            continue
        # Маркований список (відступ 4)
        if k == 4 or (k in (5, 6) and not para):
            flush()
            items = []
            while i < n and block[i].strip() and ind(block[i]) >= 2 and ind(block[i]) <= 8 and not is_table_line(block[i]):
                r = block[i].strip()
                if items and not items[-1][-1].endswith(END_PUNCT[:-3] + ('.', ';')) :
                    items[-1].append(r)
                elif items and r[:1].islower():
                    items[-1].append(r)
                else:
                    items.append([r])
                i += 1
            for it in items: out.append('- ' + join(it).rstrip(';'))
            out.append('')
            continue
        # Заголовок розділу
        para_done = not para or (para[-1].strip().endswith(('.', '!', '?', '»', ':')) and len(para[-1]) < 90)
        nxt = block[i+1].strip() if i + 1 < n else ''
        if k == 0 and (s in SECTIONS or (len(s) < 60 and not s.endswith(('.', ',', ':', ';', '!', '?', '…', '–')) and para_done and nxt and (nxt[:1].isupper() or nxt[:1].isdigit()))):
            flush()
            section = s
            out.append('## ' + s); out.append('')
            i += 1; continue
        # Звичайний абзац
        if para and k == 0 and para[-1].strip().endswith(('.', ':', '!', '?', '»')) and len(para[-1]) < 80:
            flush()
        para.append(s)
        i += 1
    flush()
    md = '\n'.join(out)
    # підзаголовок одразу після заголовка → курсивний рядок
    md = re.sub(r'^(## .+)\n\n## (.+)$', r'\1\n\n*\2*', md, flags=re.M)
    if '<div data-journal>' in md and not re.search(r'## Питання[^\n]*\n\n<div data-journal>', md):
        md = md.replace('<div data-journal></div>', '## Питання для щоденника\n\n<div data-journal></div>')
    md = re.sub(r'\n{3,}', '\n\n', md).strip() + '\n'
    return md, days, questions


def split_units(lines, pattern):
    units = []
    cur = None
    for l in lines:
        if re.match(pattern, l):
            cur = {'head': l.strip(), 'lines': []}; units.append(cur); continue
        if cur: cur['lines'].append(l)
    return units


if __name__ == '__main__':
    src, pattern = sys.argv[1], sys.argv[2]
    units = split_units(lines_of(src), pattern)
    res = []
    for u in units:
        md, days, qs = convert(u['lines'])
        res.append({'head': u['head'], 'md': md, 'days': days, 'questions': qs})
    json.dump(res, sys.stdout, ensure_ascii=False, indent=1)
