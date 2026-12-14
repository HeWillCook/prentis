#!/usr/bin/env python3
"""Build the feature sift page from the survey and workflow markdown."""
import html, json, re, sys

survey_path, spec_path, template_path, out_path = sys.argv[1:5]
survey = open(survey_path).read()
spec = open(spec_path).read()

AREAS = {
    'X': 'Primitives', 'CO': 'Product & demand', 'MA': 'Math & stats',
    'PH': 'Physics, chem, eng', 'LS': 'Life sci & medicine', 'CS': 'Computing',
    'HU': 'Humanities & writing', 'LA': 'Languages', 'SO': 'Social, econ, law',
    'TP': 'Test prep', 'LX': 'Learning sci & access',
}

def strip_md(t):
    t = re.sub(r'\[([^\]]+)\]\([^)]+\)', r'\1', t)
    return t.replace('**', '').replace('`', '').strip()

def parse_effort(t):
    m = re.search(r'\b(S–M|M–L|S|M|L)\b\s*$', t.strip())
    return m.group(1) if m else ''

def bucket(e):
    return {'S–M': 'M', 'M–L': 'L'}.get(e, e)

def parse_cost(t):
    t = t.lower()
    for c in ('mixed', 'teacher', 'fast', 'local'):
        if c in t:
            return c
    return ''

def parse_check(t):
    for c in ('✓', '◐', '✗'):
        if c in t:
            return c
    return '—'

items = []

# Part A primitives: "### X1 ★ Title" sections.
sec_re = re.compile(r'^### (X\d+)( ★)? (.+?)$\n(.*?)(?=^### |^---|\Z)', re.M | re.S)
for m in sec_re.finditer(survey):
    xid, star, title, body = m.group(1), bool(m.group(2)), m.group(3), m.group(4)
    bullets = [l for l in body.splitlines() if l.startswith('- ') or l.startswith('  - ')]
    first = next((l for l in body.splitlines() if l.strip()), '')
    desc = first[2:] if first.startswith('- ') else first
    desc = re.sub(r'^\*\*[^*]+:\*\*\s*', '', desc)
    em = re.search(r'Effort(?::\*\*)?\s*(S–M|M–L|S|M|L)\b', body) or re.search(r'framework (S|M|L)\b', body)
    cm = re.search(r'\*\*Cost(?:/Check)?:\*\*\s*([^.]+)', body)
    ev = re.search(r'\*\*Evidence:\*\*\s*(.+)', body)
    items.append({
        'id': xid, 'area': 'X', 'star': star, 'title': strip_md(title),
        'what': desc.strip(), 'shape': 'primitive',
        'cost': parse_cost(cm.group(1)) if cm else 'mixed',
        'check': parse_check(body), 'effort': em.group(1) if em else '',
        'evidence': ev.group(1).strip() if ev else '',
        'warn': '⚠' in body, 'mine': False,
        'detail': '\n'.join(bullets[:24]),
    })

X_SUMMARY = {
 'X1': ('Your formula bank, generalized: formulas, constants, tables, definitions, rules. `/f name` lookup, confirm-before-keep capture, source page on every entry.', 'mixed'),
 'X2': ('Spaced review over cards, checkpoints and bank entries, served with fresh numbers. Workload ceiling and deferral instead of streaks.', 'local'),
 'X3': ('Every diagnosed slip is logged; three repeats propose a watch-for note with the attempts attached.', 'local'),
 'X4': ('Answer field that accepts quantities and checks units, dimensions and sig figs locally, with specific feedback.', 'local'),
 'X5': ('Per-subject notation, sign conventions, constant values, rounding, essay frame and citation style, obeyed by both the teacher and the checker.', 'mixed'),
 'X6': ('Press 1–3 for how sure you are before checking; a plain table shows "sure and wrong" patterns. Never feeds mastery.', 'local'),
 'X7': ('6–10 items from 3+ topics with no labels; you pick the method first. Interleaving had d = 0.83 in a WWC-rated trial.', 'local'),
 'X8': ('Three guess-first questions before a lesson; a guess is never an attempt.', 'mixed'),
 'X9': ('One problem worked fully, then with the last step hidden, then the last two, then setup only; hidden steps checked locally.', 'local'),
 'X10': ('Shipped simulators and solvers (circuits, titration, supply/demand, DFA, morphology) driven by declarative parameters, with predict gates.', 'local'),
 'X11': ('Item = stem, key, per-distractor reasons, type tag. Sitting = timed run under real exam rules. Foundation for all test prep.', 'local'),
 'X12': ('Highlight, tag and note on uploaded pages; any highlight can become a bank entry, quote, card or question.', 'local'),
 'X13': ('Every wrong option carries the named reason it is wrong, shown instantly and logged.', 'mixed'),
 'X14': ('Sandboxed runner for the learner\'s own code (Pyodide, no network). Unlocks most of computing. Needs its own ADR.', 'local'),
 'X15': ('The learner\'s essay, lab report, brief or proof as a versioned desk card, with feedback-only coaches and a ghostwriting guard.', 'mixed'),
 'X16': ('One next step with why and how long, a backward plan from the exam date, and return dates for parked work and errors.', 'local'),
}
for it in items:
    if it['id'] in X_SUMMARY:
        it['what'], it['cost'] = X_SUMMARY[it['id']]

# Table rows.
row_re = re.compile(r'^\| ((?:MA|PH|LS|CS|HU|LA|SO|TP|LX|CO)\d+)( ★)? \| (.+)$', re.M)
for m in row_re.finditer(survey):
    rid, star = m.group(1), bool(m.group(2))
    cells = [c.strip() for c in m.group(3).rstrip('|').split(' | ')]
    title, what, meta, evidence = cells[0], cells[1], cells[2], ' | '.join(cells[3:])
    parts = [p.strip() for p in meta.split('·')]
    if rid.startswith('LX'):
        shape, cost_t, check_t, eff = 'behaviour', parts[0], parts[1] if len(parts) > 1 else '', parts[-1]
    else:
        shape = parts[0]
        cost_t = parts[1] if len(parts) > 1 else ''
        check_t = parts[2] if len(parts) > 2 else ''
        eff = parts[-1]
    items.append({
        'id': rid, 'area': re.match(r'[A-Z]+', rid).group(0), 'star': star,
        'title': strip_md(title), 'what': what, 'shape': strip_md(shape),
        'cost': parse_cost(cost_t), 'check': parse_check(check_t),
        'effort': parse_effort(eff) or eff, 'evidence': evidence,
        'warn': '⚠' in m.group(0), 'mine': 'my addition' in m.group(0).lower(),
        'detail': '',
    })

# Hard dependencies come from the Shape column only; other X mentions are "related".
ids = {i['id'] for i in items}
for i in items:
    sh = i['shape']
    hard = set(re.findall(r'\bX\d+\b', sh)) if i['area'] != 'X' else set()
    low = sh.lower()
    if i['area'] != 'X' and re.search(r'\bbank\b', low): hard.add('X1')
    if 'coach' in low: hard.add('X15')
    if i['id'] in ('CS1', 'CS17', 'CS28'): hard.add('X14')
    hard |= set({'MA4': ['X1'], 'CO1': ['X1'], 'HU7': ['X15']}.get(i['id'], []))
    if i['area'] == 'LX' and re.search(r'\bbank\b', i['title'].lower()): hard.add('X1')
    text = ' '.join([i['title'], i['what'], i['evidence'], i['detail']])
    rel = set(re.findall(r'\bX\d+\b', text)) - hard
    hard.discard(i['id']); rel.discard(i['id'])
    i['deps'] = sorted(d for d in hard if d in ids)
    i['related'] = sorted(d for d in rel if d in ids)
    i['effortBucket'] = bucket(i['effort'])

defined = set(re.findall(r'^\| ((?:MA|PH|LS|CS|HU|LA|SO|TP|LX|CO)\d+)', survey, re.M)) | set(re.findall(r'^### (X\d+)', survey, re.M))
assert ids == defined, (sorted(defined - ids), sorted(ids - defined))
assert len(items) == len(ids), 'duplicate ids'
for i in items:
    assert i['effortBucket'] in ('S', 'M', 'L'), (i['id'], i['effort'])
    assert i['cost'] in ('local', 'fast', 'teacher', 'mixed'), (i['id'], i['cost'])

# --- Minimal markdown → HTML for the workflow spec (trusted, authored text). ---
def inline(t):
    t = html.escape(t, quote=True)
    t = re.sub(r'`([^`]+)`', r'<code>\1</code>', t)
    t = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', t)
    t = re.sub(r'(?<![\w*])\*([^*\n]+)\*(?![\w*])', r'<em>\1</em>', t)
    def link(m):
        label, url = m.group(1), html.unescape(m.group(2))
        if url.startswith('#'):
            return f'<a href="#w-{html.escape(url[1:])}">{label}</a>'
        if url.startswith('https://'):
            return f'<a href="{html.escape(url)}">{label}</a>'
        return label
    t = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', link, t)
    return t

def md_to_html(md):
    lines = md.splitlines()
    out, i = [], 0
    def slug(t):
        return re.sub(r'[^a-z0-9]+', '-', strip_md(t).lower()).strip('-')
    while i < len(lines):
        l = lines[i]
        if not l.strip():
            i += 1; continue
        m = re.match(r'^<a id="([\w-]+)"></a>$', l)
        if m:
            out.append(f'<a id="w-{m.group(1)}"></a>'); i += 1; continue
        m = re.match(r'^(#{1,4}) (.+)$', l)
        if m:
            n = len(m.group(1)); txt = m.group(2)
            out.append(f'<h{n+1} id="w-{slug(txt)}">{inline(txt)}</h{n+1}>'); i += 1; continue
        if l.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                rows.append([c.strip() for c in lines[i].strip().strip('|').split(' | ')]); i += 1
            head, body = rows[0], [r for r in rows[2:]]
            h = '<div class="scroll"><table class="stack"><thead><tr>' + ''.join(f'<th>{inline(c)}</th>' for c in head) + '</tr></thead><tbody>'
            for r in body:
                h += '<tr>' + ''.join(f'<td>{inline(c)}</td>' for c in r) + '</tr>'
            out.append(h + '</tbody></table></div>'); continue
        if re.match(r'^(\s*)([-*]|\d+\.) ', l):
            # nested list by indentation
            html_l, stack = [], []
            while i < len(lines) and (re.match(r'^(\s*)([-*]|\d+\.) ', lines[i])):
                mm = re.match(r'^(\s*)([-*]|\d+\.) (.*)$', lines[i])
                ind, mark, txt = len(mm.group(1)), mm.group(2), mm.group(3)
                tag = 'ol' if mark[0].isdigit() else 'ul'
                while stack and stack[-1][0] > ind:
                    html_l.append(f'</li></{stack.pop()[1]}>')
                if not stack or stack[-1][0] < ind:
                    html_l.append(f'<{tag}>'); stack.append((ind, tag))
                else:
                    html_l.append('</li>')
                html_l.append(f'<li>{inline(txt)}')
                i += 1
            while stack:
                html_l.append(f'</li></{stack.pop()[1]}>')
            out.append(''.join(html_l)); continue
        if l.startswith('>'):
            q = []
            while i < len(lines) and lines[i].startswith('>'):
                q.append(lines[i][1:].lstrip() if lines[i] != '>' else ''); i += 1
            out.append('<blockquote>' + md_to_html('\n'.join(q)) + '</blockquote>'); continue
        if l.strip() == '---':
            out.append('<hr>'); i += 1; continue
        para = []
        while i < len(lines) and lines[i].strip() and not re.match(r'^(#{1,4} |\||>|\s*([-*]|\d+\.) |<a id=)', lines[i]):
            para.append(lines[i].strip()); i += 1
        out.append(f'<p>{inline(" ".join(para))}</p>')
    return '\n'.join(out)

spec_html = md_to_html(spec)
data = json.dumps(items, ensure_ascii=False).replace('</', '<\\/')
tpl = open(template_path).read()
page = tpl.replace('/*__DATA__*/[]', data).replace('<!--__SPEC__-->', spec_html)
assert '/*__DATA__*/' not in page and '<!--__SPEC__-->' not in page
open(out_path, 'w').write(page)
from collections import Counter
print(len(items), 'items', Counter(i['area'] for i in items), Counter(i['effortBucket'] for i in items), Counter(i['cost'] for i in items))
