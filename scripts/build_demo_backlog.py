#!/usr/bin/env python3
"""Build src/data/demo-backlog.json: closed Apache Kafka issues that stand in for a team's own past work.

Every issue resolved as Duplicate in the window that links to an older Kafka issue is included, so duplicates
are over-represented on purpose (a blind test needs some to score). The rest are drawn at random with a fixed
seed. Nothing was chosen by how Tally does on it. Issues.apache.org keys, URLs and "duplicate of" remarks are
stripped from the text; the source key is kept only for citation.
"""
import json, random, re, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

BASE = 'https://issues.apache.org/jira/rest/api/2/search?'
FIELDS = 'summary,description,issuetype,created,priority,resolution,issuelinks'
PRIORITY = {'Blocker': 'Highest', 'Critical': 'High', 'Major': 'Medium', 'Minor': 'Low', 'Trivial': 'Lowest'}
TESTED, POOL, SEED = 40, 100, 2026

def page(jql, start=0, n=100):
    q = urllib.parse.urlencode({'jql': jql, 'startAt': start, 'maxResults': n, 'fields': FIELDS})
    req = urllib.request.Request(BASE + q, headers={'Accept': 'application/json', 'User-Agent': 'research-script'})
    return json.load(urllib.request.urlopen(req, timeout=40))

def fetch(jql):
    first = page(jql)
    with ThreadPoolExecutor(4) as ex:
        rest = list(ex.map(lambda s: page(jql, s)['issues'], range(100, first['total'], 100)))
    return first['issues'] + [i for r in rest for i in r]

num = lambda k: int(k.split('-')[1])

def older_duplicate(i):
    for l in i['fields'].get('issuelinks') or []:
        if l['type']['name'] == 'Duplicate':
            o = (l.get('outwardIssue') or l.get('inwardIssue'))['key']
            if o.startswith('KAFKA-') and num(o) < num(i['key']):
                return o
    return None

def clean(t):
    t = (t or '').replace('\r\n', '\n')
    t = re.sub(r'https?://\S+', '[link removed]', t)
    t = re.sub(r'[^.\n]*\b(duplicates?|dupe|dup) of\b[^.\n]*', ' ', t, flags=re.I)
    t = re.sub(r'[^.\n]*\b(in favou?r of|superseded by)\b[^.\n]*', ' ', t, flags=re.I)
    return re.sub(r'\bKAFKA-\d+\b', '[issue]', t).strip()

def row(i, dup=None):
    f = i['fields']
    return {'id': 'B' + format(num(i['key']) * 7919 % 1000003, '06d'), 'sourceKey': i['key'], 'summary': clean(f['summary'])[:240],
            'description': clean(f['description'])[:1500], 'priority': PRIORITY.get(f['priority']['name'], 'Medium'),
            'created': f['created'][:10], **({'duplicateOf': dup} if dup else {})}

rng = random.Random(SEED)
window = fetch('project = KAFKA AND statusCategory = Done AND created >= "2024-06-01" AND created < "2025-01-01" ORDER BY created ASC')
earlier = fetch('project = KAFKA AND statusCategory = Done AND created >= "2024-01-01" AND created < "2024-06-01" ORDER BY created ASC')
dups = {i['key']: older_duplicate(i) for i in window if (i['fields']['resolution'] or {}).get('name') == 'Duplicate' and older_duplicate(i)}
targets = sorted({t for t in dups.values()}, key=num)
dups = {k: t for k, t in dups.items() if k not in targets}
by = {i['key']: i for i in window + earlier}
missing = [t for t in targets if t not in by]
if missing:
    for i in page('key in (%s)' % ','.join(missing))['issues']: by[i['key']] = i
dups = {k: t for k, t in dups.items() if t in by}
targets = sorted(set(dups.values()), key=num)
plain = [i['key'] for i in window if i['key'] not in dups and i['key'] not in targets and not older_duplicate(i)]
tested = sorted(list(dups) + rng.sample(plain, TESTED - len(dups)), key=num)
fill = [i['key'] for i in earlier if i['key'] not in targets and not older_duplicate(i)]
pool = sorted(targets + rng.sample(fill, POOL - len(targets)), key=num)
ids = {k: row(by[k])['id'] for k in pool}
issues = [row(by[k]) for k in pool] + [row(by[k], ids.get(dups.get(k))) for k in tested]
assert len({x['id'] for x in issues}) == len(issues)
json.dump({'project': 'KAFKA', 'source': 'Apache Software Foundation public Jira, https://issues.apache.org/jira', 'fetchedAt': datetime.now(timezone.utc).isoformat(timespec='seconds'),
           'seed': SEED, 'pool': len(pool), 'tested': len(tested), 'duplicates': len(dups), 'issues': issues}, open('src/data/demo-backlog.json', 'w'), ensure_ascii=False, indent=0)
print(len(issues), 'issues,', len(dups), 'linked duplicates')
for k, t in dups.items(): print(k, '->', t, '|', by[k]['fields']['summary'][:70], '||', by[t]['fields']['summary'][:70])
