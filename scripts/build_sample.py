#!/usr/bin/env python3
"""Build Tally's real sample bundle from Apache's public Jira (runs once, on a PC).

  python3 scripts/build_sample.py --survey            # print counts for candidate projects
  python3 scripts/build_sample.py --project KAFKA     # write src/data/sample.json + scripts/SAMPLE.md

Test set: issues created in the test window; duplicates are those resolved Duplicate
with a Duplicate-type link to an EARLIER issue in the same project (that issue is the
answer). History set: earlier issues, including every duplicate target, with their
real priority, status and resolution visible. Original keys and URLs are stripped from
all imported text and live only in `answers` (for README citations).
"""
import argparse
import collections
import hashlib
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SOURCES = [
    ("https://issues.apache.org/jira", "Apache Software Foundation Jira"),
    ("https://jira.atlassian.com", "Atlassian public Jira"),
]
PRIORITY_MAP = {
    "Blocker": "Highest", "Critical": "High", "Major": "Medium", "Minor": "Low", "Trivial": "Lowest",
    # JRACLOUD fallback already uses these names
    "Highest": "Highest", "High": "High", "Medium": "Medium", "Low": "Low", "Lowest": "Lowest",
}
LEVELS = ["Lowest", "Low", "Medium", "High", "Highest"]
FIELDS = "summary,description,priority,issuetype,components,created,status,resolution,issuelinks"
DESC_MAX = 1500
ROOT = Path(__file__).resolve().parent.parent


def get(base, path, params):
    url = f"{base}/rest/api/2/{path}?{urllib.parse.urlencode(params)}"
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "tally-sample-builder"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001 - retry any network error
            if attempt == 3:
                raise
            print(f"  retry {attempt + 1} after {e}", file=sys.stderr)
            time.sleep(2 * (attempt + 1))


def search(base, jql, fields=FIELDS, limit=1000):
    out, start = [], 0
    while len(out) < limit:
        page = get(base, "search", {"jql": jql, "startAt": start, "maxResults": min(100, limit - len(out)), "fields": fields})
        out += page["issues"]
        start += len(page["issues"])
        if not page["issues"] or start >= page["total"]:
            break
    return out


def count(base, jql):
    return get(base, "search", {"jql": jql, "maxResults": 0})["total"]


def pick_source():
    for base, name in SOURCES:
        try:
            count(base, "project=KAFKA" if "apache" in base else "project=JRACLOUD")
            return base, name
        except Exception as e:  # noqa: BLE001
            print(f"{base} unreachable: {e}", file=sys.stderr)
    sys.exit("Both sources unreachable; stopping (spec: stop if both fail).")


def dup_target(issue, created_of):
    """Key of the earlier issue this one duplicates, or None."""
    me = issue["fields"]["created"]
    for link in issue["fields"].get("issuelinks", []):
        if link["type"]["name"] != "Duplicate":
            continue
        other = link.get("outwardIssue") or link.get("inwardIssue")
        if not other:
            continue
        key = other["key"]
        if key.split("-")[0] != issue["key"].split("-")[0]:
            continue
        oc = created_of(key)
        if oc and oc < me:
            return key
    return None


def survey(base, projects, start, end):
    for p in projects:
        win = f"project={p} AND created>='{start}' AND created<='{end}'"
        total = count(base, win)
        dups = search(base, f"{win} AND resolution=Duplicate", fields="created,issuelinks")
        cache = {}

        def created_of(k):
            if k not in cache:
                try:
                    cache[k] = get(base, f"issue/{k}", {"fields": "created"})["fields"]["created"]
                except Exception:  # noqa: BLE001
                    cache[k] = None
            return cache[k]

        clean = sum(1 for d in dups if dup_target(d, created_of))
        pri = collections.Counter()
        for name in ["Blocker", "Critical", "Major", "Minor", "Trivial"]:
            pri[PRIORITY_MAP[name]] = count(base, f"{win} AND priority={name} AND resolution!=Duplicate")
        n = sum(pri.values()) or 1
        top = pri.most_common(1)[0][0]
        within = sum(v for k, v in pri.items() if abs(LEVELS.index(k) - LEVELS.index(top)) <= 1)
        print(f"{p}: {total} issues in window, {len(dups)} Duplicate, {clean} with a Duplicate link to an earlier issue; "
              f"priority {dict(pri)}; majority={top} exact {pri[top] / n:.0%}, within-one {within / n:.0%}")


KEY_RE = None


def scrub(text, project):
    if not text:
        return ""
    t = re.sub(rf"https?://\S*", "[link removed]", text)
    t = re.sub(rf"\b{project}-\d+\b", "[issue]", t)
    t = re.sub(r"\{code[^}]*\}.*?\{code\}", "[code block]", t, flags=re.S)
    t = re.sub(r"\{noformat\}.*?\{noformat\}", "[log block]", t, flags=re.S)
    t = re.sub(r"\n{3,}", "\n\n", t).strip()
    return t[:DESC_MAX] + ("…" if len(t) > DESC_MAX else "")


def sid(prefix, key):
    return prefix + hashlib.sha256(key.encode()).hexdigest()[:8]


def slim(issue, project, prefix, with_outcome):
    f = issue["fields"]
    rec = {
        "sampleId": sid(prefix, issue["key"]),
        "summary": scrub(f["summary"], project)[:250],
        "description": scrub(f.get("description"), project),
        "type": f["issuetype"]["name"],
        "components": [c["name"] for c in f.get("components") or []],
        "created": f["created"][:10],
    }
    if with_outcome:
        rec["priority"] = PRIORITY_MAP.get((f.get("priority") or {}).get("name"), "Medium")
        rec["status"] = f["status"]["name"]
        rec["resolution"] = (f.get("resolution") or {}).get("name")
    return rec


def build(base, source_name, project, start, end, dup_start, hist_start, n_test, n_dup, n_hist):
    win = f"project={project} AND created>='{start}' AND created<='{end}'"
    dwin = f"project={project} AND created>='{dup_start}' AND created<='{end}' AND resolution=Duplicate"
    print(f"Fetching {project} test window {start}..{end}, duplicates from {dup_start}")
    all_test = search(base, f"{win} ORDER BY created ASC", limit=3000)
    dup_pool = search(base, f"{dwin} ORDER BY created ASC", limit=1000)
    by_key = {i["key"]: i for i in all_test + dup_pool}
    hist_cache = {}

    def fetch(k):
        if k in by_key:
            return by_key[k]
        if k not in hist_cache:
            try:
                hist_cache[k] = get(base, f"issue/{k}", {"fields": FIELDS})
            except Exception:  # noqa: BLE001
                hist_cache[k] = None
        return hist_cache[k]

    def created_of(k):
        i = fetch(k)
        return i["fields"]["created"] if i else None

    dups = []
    for i in dup_pool:
        if i["fields"].get("resolution"):
            t = dup_target(i, created_of)
            if t and t not in {d[0]["key"] for d in dups}:  # target must not itself be a test duplicate we picked
                dups.append((i, t))
    dups = dups[-n_dup:]  # the most recent clean duplicates
    dup_keys = {i["key"] for i, _ in dups}
    targets = {t for _, t in dups}

    # Priority set: issues with a final priority, not duplicates, not duplicate targets; spread across the window.
    rest = [i for i in all_test if i["key"] not in dup_keys and i["key"] not in targets
            and (i["fields"].get("resolution") or {}).get("name") not in ("Duplicate", "Invalid", "Not A Problem")
            and i["fields"].get("priority")]
    need = n_test - len(dups)
    step = max(1, len(rest) // need)
    pri_set = rest[::step][:need]
    test = sorted([i for i, _ in dups] + pri_set, key=lambda i: i["fields"]["created"])

    # History: every duplicate target (wherever it falls), plus the most recent earlier issues.
    print(f"Fetching {project} history before {start}")
    test_keys = {i["key"] for i in test}
    hist = [i for i in search(base, f"project={project} AND created>='{hist_start}' AND created<'{start}' ORDER BY created DESC",
                              limit=n_hist + len(test_keys)) if i["key"] not in test_keys][:n_hist]
    hist_keys = {i["key"] for i in hist}
    for t in targets:
        if t not in hist_keys:
            ti = fetch(t)
            if ti:
                hist.append(ti)
                hist_keys.add(t)
    # A target inside the test window is still history to the issue that duplicates it.
    hist = sorted(hist, key=lambda i: i["fields"]["created"])

    answers = {}
    test_out = []
    for i in test:
        rec = slim(i, project, "T", with_outcome=False)
        dup_of = dict((d["key"], t) for d, t in dups).get(i["key"])
        answers[rec["sampleId"]] = {
            "priority": PRIORITY_MAP.get(i["fields"]["priority"]["name"], "Medium"),
            "duplicateOfSampleId": sid("H", dup_of) if dup_of else None,
            "sourceKey": i["key"],
            "duplicateOfSourceKey": dup_of,
        }
        test_out.append(rec)
    hist_out = [slim(i, project, "H", with_outcome=True) for i in hist]
    hist_source = {sid("H", i["key"]): i["key"] for i in hist}

    bundle = {
        "source": {"name": source_name, "base": base, "licence": "Apache Software Foundation public issue data, cited per issue"},
        "project": project,
        "fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "window": {"test": [start, end], "historyFrom": hist_start},
        "history": hist_out,
        "test": test_out,
        "answers": answers,
        "historySourceKeys": hist_source,
    }
    size = write_split(bundle)

    pri = collections.Counter(a["priority"] for a in answers.values())
    top, topn = pri.most_common(1)[0]
    within = sum(v for k, v in pri.items() if abs(LEVELS.index(k) - LEVELS.index(top)) <= 1)
    md = [
        f"# Tally sample: {project} from {source_name}",
        "",
        f"Fetched {bundle['fetchedAt']} from {base} by `scripts/build_sample.py`. Bundle size {size / 1024:.0f} KB.",
        "",
        f"- Test set: {len(test_out)} issues. {len(test_out) - len(dups)} created {start} to {end} with a final maintainer priority; {len(dups)} created {dup_start} to {end}, resolved Duplicate with a Duplicate link to an earlier issue (window widened: only 6 such issues exist in {start}..{end}).",
        f"- History set: {len(hist_out)} earlier issues (from {hist_start}), including all {len(targets)} duplicate targets, with real priority, status and resolution.",
        f"- Priority mapping: Blocker→Highest, Critical→High, Major→Medium, Minor→Low, Trivial→Lowest.",
        f"- Test priorities: {dict(pri)}. Base rate: always '{top}' is exact on {topn}/{len(answers)} ({topn / len(answers):.0%}) and within one level on {within}/{len(answers)} ({within / len(answers):.0%}).",
        f"- Duplicate base rate: {len(dups)}/{len(answers)} ({len(dups) / len(answers):.0%}) of test issues are duplicates.",
        "- Imported text: issue keys and URLs replaced, code and log blocks collapsed, descriptions cut to 1,500 characters. Original keys appear only in `src/data/answer-key.json`, which the app reads only after a call is sealed.",
        "",
        "## Duplicates in the test set (maintainers' decisions)",
        "",
    ]
    for d, t in dups:
        md.append(f"- [{d['key']}]({base}/browse/{d['key']}) duplicates [{t}]({base}/browse/{t})")
    md += ["", "## Source query", "", f"`{win}` and `project={project} AND created>='{hist_start}' AND created<'{start}'`", ""]
    (ROOT / "scripts" / "SAMPLE.md").write_text("\n".join(md))
    print("\n".join(md[:12]))


def write_split(bundle):
    """Issues the agent may see go to sample-issues.json; the maintainers' decisions and original
    keys go to answer-key.json, which only src/reveal.js imports, after a call is sealed."""
    data = ROOT / "src" / "data"
    issues = {k: bundle[k] for k in ("source", "project", "fetchedAt", "window", "history", "test")}
    key = {"project": bundle["project"], "fetchedAt": bundle["fetchedAt"], "answers": bundle["answers"],
           "historySourceKeys": bundle["historySourceKeys"]}
    (data / "sample-issues.json").write_text(json.dumps(issues, ensure_ascii=False, separators=(",", ":")))
    (data / "answer-key.json").write_text(json.dumps(key, ensure_ascii=False, separators=(",", ":")))
    size = sum((data / f).stat().st_size for f in ("sample-issues.json", "answer-key.json"))
    assert size < 2_000_000, f"bundle too big: {size}"
    return size


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--survey", action="store_true")
    ap.add_argument("--split-existing", help="split an existing combined sample.json without refetching")
    ap.add_argument("--projects", default="KAFKA,FLINK,SPARK")
    ap.add_argument("--project", default="KAFKA")
    ap.add_argument("--start", default="2026-07-01")
    ap.add_argument("--end", default="2026-10-15")
    ap.add_argument("--dup-start", default="2025-10-01")
    ap.add_argument("--history-from", default="2025-01-01")
    ap.add_argument("--test", type=int, default=60)
    ap.add_argument("--dups", type=int, default=15)
    ap.add_argument("--history", type=int, default=200)
    a = ap.parse_args()
    if a.split_existing:
        print(f"split, {write_split(json.loads(Path(a.split_existing).read_text()))} bytes")
        return
    base, name = pick_source()
    print(f"Source: {base}")
    if a.survey:
        survey(base, a.projects.split(","), a.start, a.end)
    else:
        build(base, name, a.project, a.start, a.end, a.dup_start, a.history_from, a.test, a.dups, a.history)


if __name__ == "__main__":
    main()
