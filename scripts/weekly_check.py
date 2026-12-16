#!/usr/bin/env python3
"""能市周更核查：逐条核源仓库存在/star/更新时间，输出报告。不改数据。"""
import json, os, urllib.request, urllib.error, datetime, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
data = json.loads((ROOT / "data/skills.json").read_text())
tok = os.environ.get("GITHUB_TOKEN", "")
seen, report = {}, {"checked_at": datetime.date.today().isoformat(), "dead": [], "stale": [], "ok": 0}
for s in data["skills"]:
    repo = s["repo"]
    if repo not in seen:
        req = urllib.request.Request(f"https://api.github.com/repos/{repo}",
            headers={"Accept": "application/vnd.github+json", **({"Authorization": "Bearer " + tok} if tok else {})})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                d = json.loads(r.read())
            seen[repo] = {"stars": d["stargazers_count"], "pushed_at": d["pushed_at"][:10], "archived": d["archived"]}
        except urllib.error.HTTPError as e:
            seen[repo] = {"error": e.code}
    info = seen[repo]
    if "error" in info or info.get("archived"):
        report["dead"].append({"id": s["id"], "repo": repo, "info": info})
    elif info["pushed_at"] < (datetime.date.today() - datetime.timedelta(days=90)).isoformat():
        report["stale"].append({"id": s["id"], "repo": repo, **info})
    else:
        report["ok"] += 1
(ROOT / "data/weekly-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
print(f"ok={report['ok']} stale={len(report['stale'])} dead={len(report['dead'])}")
