#!/usr/bin/env python3
"""Збирає markdown-уроки курсу «Шлях 24 рун» з трьох PDF (через pdftotext -layout) у src/content/learn/24-runy/."""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(__file__))
from convert import lines_of, split_units, convert

T = '/tmp'
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)

RUNES = [
    ('fehu', 'Феху', 'ᚠ'), ('uruz', 'Уруз', 'ᚢ'), ('turysaz', 'Турисаз', 'ᚦ'), ('ansuz', 'Ансуз', 'ᚨ'),
    ('raido', 'Райдо', 'ᚱ'), ('kano', 'Кано', 'ᚲ'), ('hebo', 'Гебо', 'ᚷ'), ('vunio', 'Вуньо', 'ᚹ'),
    ('hahalaz', 'Хагалаз', 'ᚺ'), ('nautyz', 'Наутиз', 'ᚾ'), ('isa', 'Іса', 'ᛁ'), ('yera', 'Йера', 'ᛃ'),
    ('eivaz', 'Ейваз', 'ᛇ'), ('pert', 'Перт', 'ᛈ'), ('alhiz', 'Альгіз', 'ᛉ'), ('soulu', 'Соулу', 'ᛊ'),
    ('teivaz', 'Тейваз', 'ᛏ'), ('berkana', 'Беркана', 'ᛒ'), ('evaz', 'Еваз', 'ᛖ'), ('mannaz', 'Манназ', 'ᛗ'),
    ('lahuz', 'Лагуз', 'ᛚ'), ('inhuz', 'Інгуз', 'ᛜ'), ('otala', 'Отала', 'ᛟ'), ('dahaz', 'Дагаз', 'ᛞ'),
]
INTRO_SLUGS = ['pryntsypy', 'shcho-take-runa', 'istoriia-i-kultura', 'tvorennia-svitu', 'runy-v-liudyni', 'sakralni-tradytsii', 'yak-my-pratsiuiemo']


def yaml_str(s):
    return json.dumps(s, ensure_ascii=False)


def write(slug, meta, md):
    fm = ['---']
    for k, v in meta.items():
        if isinstance(v, list):
            fm.append(f'{k}:')
            for x in v: fm.append(f'  - {yaml_str(x)}')
        elif isinstance(v, (int, float)): fm.append(f'{k}: {v}')
        else: fm.append(f'{k}: {yaml_str(v)}')
    fm.append('---')
    open(os.path.join(OUT, slug + '.md'), 'w', encoding='utf-8').write('\n'.join(fm) + '\n\n' + md)


def take_subtitle(lines, n=1):
    sub = []
    rest = list(lines)
    while rest and not rest[0].strip(): rest.pop(0)
    for _ in range(n):
        sub.append(rest.pop(0).strip())
    return ' '.join(sub), rest


order = 0
# --- Вступний модуль
units = split_units(lines_of(f'{T}/488bb3fb-pryntsypy-ta-vstupnyi-modul.txt'), r'^(Урок 0\.\d|Принципи курсу)')
for idx, u in enumerate(units):
    order += 1
    head = u['head']
    lines = u['lines']
    if idx == 0:
        title, num = 'Принципи курсу', ''
        sub, lines = take_subtitle(lines)
    else:
        m = re.match(r'Урок (0\.\d)\.\s*(.*)', head)
        num, title = m.group(1), m.group(2)
        if num == '0.5':
            # заголовок переноситься на другий рядок
            extra, lines = take_subtitle(lines)
            title = f'{title} {extra}'
        sub, lines = take_subtitle(lines)
    md, days, qs = convert(lines)
    meta = {'module': 0, 'order': order, 'num': num, 'title': title, 'subtitle': sub, 'kind': 'intro'}
    write(f'{order:02d}-{INTRO_SLUGS[idx]}', meta, md)

# --- 24 уроки
units = split_units(lines_of(f'{T}/6272631a-shliakh-24-run-uroky.txt'), r'^(Урок \d+\.|\s?Модуль \d|Як працювати з уроками)')
howto = next(u for u in units if u['head'].startswith('Як працювати'))
order += 1
md, _, _ = convert(howto['lines'])
md = md.split('\n## Зміст')[0].split('\nЗміст\n')[0].rstrip() + '\n'
write(f'{order:02d}-yak-pratsiuvaty-z-urokamy', {'module': 0, 'order': order, 'num': '', 'title': 'Як працювати з уроками', 'subtitle': 'Ритм, щоденна практика і безпека', 'kind': 'intro'}, md)

IQ = {8: ['Моя Феху – це…, мій Уруз – це… (визначення для кожної з восьми рун)', 'Які руни прожилися легко, а які було важко прожити?', 'Що змінилося в житті?'],
      16: ['Мій Хагалаз – це…, моя Іса – це… (визначення для кожної з восьми рун)', 'Які кризи я прожила по-новому?', 'Що відтануло?'],
      24: ['Моє коло Футарку: визначення для кожної з 24 рун', 'З чим я прийшла на курс і з чим іду далі?']}
INTEGR = {8: ('intehratsiia-1', 'Тиждень інтеграції першого аетту'), 16: ('intehratsiia-2', 'Тиждень інтеграції другого аетту'), 24: ('zavershennia-shliakhu', 'Завершення шляху')}
for u in units:
    m = re.match(r'Урок (\d+)\.\s*(\S+)\s*(\S*)', u['head'])
    if not m: continue
    n = int(m.group(1))
    slug, name, glyph = RUNES[n - 1]
    sub, lines = take_subtitle(u['lines'])
    md, days, qs = convert(lines)
    # знак/звук/назва — перша цитата
    meta_line = ''
    mm = re.match(r'> (Знак:.*)\n\n', md)
    if mm:
        meta_line = mm.group(1)
        md = md[mm.end():]
    integ = None
    if n in INTEGR:
        parts = re.split(r'\n> \*\*(Тиждень інтеграції[^*]*|Завершення шляху\.)\*\* ', md)
        if len(parts) == 3:
            md = parts[0].rstrip() + '\n'
            integ = (parts[1].rstrip('.'), parts[2].strip())
    module = (n - 1) // 8 + 1
    order += 1
    write(f'{order:02d}-{slug}', {'module': module, 'order': order, 'num': str(n), 'title': name, 'glyph': glyph, 'subtitle': sub,
                                 'kind': 'rune', 'facts': meta_line.replace('Знак: ' + glyph + ' · ', ''), 'days': days, 'questions': qs}, md)
    if integ:
        order += 1
        islug, ititle = INTEGR[n]
        body = integ[1]
        qs2 = []
        write(f'{order:02d}-{islug}', {'module': module, 'order': order, 'num': '', 'title': ititle, 'subtitle': 'Перечитати, зібрати, подякувати' if n < 24 else 'Твоє особисте коло Футарку',
                                      'kind': 'integration', 'questions': IQ[n]},
              body + '\n\n## Щоденник інтеграції\n\n<div data-journal></div>\n')

# --- Завершальний модуль
units = split_units(lines_of(f'{T}/541fb24c-runa-narodzhennia-ta-enerhetychnyi-pasport.txt'), r'^(Вступ: особиста руна)')
md, days, qs = convert(units[0]['lines'])
md = '## Вступ: особиста руна\n\n' + md
sq = re.search(r'\n1 · Гельгейм.*?999 Крок 3\. Дев’ять світів\n', md, flags=re.S)
assert sq, 'square'
md = md[:sq.start()] + '''
| | | |
|---|---|---|
| **1 · Гельгейм**<br>111 | **4 · Мідгард**<br>44 | **7 · Альвгейм**<br>— |
| **2 · Муспельгейм**<br>— | **5 · Ванагейм**<br>— | **8 · Нифльгейм**<br>— |
| **3 · Йотунгейм**<br>333 | **6 · Свартальвгейм**<br>6 | **9 · Асгард**<br>999 |

## Крок 3. Дев’ять світів
''' + md[sq.end():]
md = md.replace('у переліку. Крок 4. Як читати кількість', 'у переліку.\n\n## Крок 4. Як читати кількість')
order += 1
write(f'{order:02d}-runa-narodzhennia', {'module': 4, 'order': order, 'num': '', 'title': 'Руна народження та енергетичний паспорт', 'subtitle': 'Завершальний урок курсу', 'kind': 'final', 'days': days, 'questions': qs}, md)
print('ok', order)
