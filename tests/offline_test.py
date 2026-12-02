"""Offline end-to-end test with fake network, fake Supabase and fake Claude."""
import json, random, sys, types
from datetime import date, timedelta, datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import run, sources, ai

random.seed(1)
class FakeDB:
    def __init__(self): self.t = {}; self.seq = 0
    def _rows(self, table): return self.t.setdefault(table, [])
    def _filter(self, rows, params):
        out = rows
        for k, v in (params or {}).items():
            if k in ("order", "limit", "offset", "select"): continue
            op, val = v.split(".", 1)
            if op == "eq": out = [r for r in out if str(r.get(k)) == val]
            elif op == "is": out = [r for r in out if r.get(k) is None]
            elif op == "gte": out = [r for r in out if r.get(k) and str(r[k]) >= val]
        if params and "order" in params:
            f, d = params["order"].split(".")[:2]
            out = sorted(out, key=lambda r: str(r.get(f) or ""), reverse=(d == "desc"))
        off = int((params or {}).get("offset", 0)); lim = int((params or {}).get("limit", 10**9))
        return [dict(r) for r in out[off:off+lim]]
    def _req(self, method, table, params=None, **kw): return self._filter(self._rows(table), params)
    def select(self, table, params=None, page=1000):
        p = dict(params or {}); p.pop("limit", None); return self._filter(self._rows(table), p)
    def upsert(self, table, rows, on_conflict="id", ignore_duplicates=False, chunk=500):
        idx = {r["id"]: r for r in self._rows(table)}
        for r in rows:
            if r["id"] in idx:
                if not ignore_duplicates: idx[r["id"]].update(r)
            else:
                self._rows(table).append(dict(r)); idx[r["id"]] = self._rows(table)[-1]
    def insert(self, table, row, returning=False):
        self.seq += 1; r = dict(row, id=self.seq); r.setdefault("created_at", datetime.now(timezone.utc).isoformat())
        r.setdefault("captured_at", r["created_at"]); r.setdefault("started_at", r["created_at"])
        self._rows(table).append(r); return r
    def update(self, table, match, values):
        for r in self._rows(table):
            if all(r.get(k) == v for k, v in match.items()): r.update(values)

phr = ["Love how easy invites are", "App crashes when I open photos", "Please add a dark mode option",
       "Sync lost my notes after the update", "Way too expensive now with the subscription change",
       "Battery life on the band is great", "The new redesign is confusing and slow", "Better than Evite by far"]
def fake_reviews(app_id, country, pages):
    out = []
    for i in range(400):
        d = date.today() - timedelta(days=int(random.random()**1.5 * 120))
        out.append({"id": f"appstore:{app_id}:{i}", "title": random.choice(["Great", "Ugh", "Mixed"]),
                    "body": " ".join(random.sample(phr, 3)) + ".", "rating": random.choice([1,2,3,4,5,5,5]),
                    "app_version": random.choice(["5.1", "5.2", "5.3"]), "review_date": d.isoformat()})
    return out
sources.appstore_reviews = fake_reviews
sources.appstore_lookup = lambda a, c: {"track_name": "Fake", "avg_rating": 4.6, "rating_count": 12345, "version": "5.3", "version_date": "2026-11-20T00:00:00Z", "release_notes": "Bug fixes"}
sources.appstore_search_competitor = lambda comp, c: {"competitor_name": comp["name"], "track_name": comp["name"], "app_id": "1", "avg_rating": 4.2, "rating_count": 999}
sources.google_news = lambda q: [{"id": f"news:{q}{i}", "source": "news", "title": f"Headline {i} about {q}", "url": "https://example.com", "publisher": "Example", "published_at": "2026-11-2%dT00:00:00+00:00" % i} for i in range(5)]
sources.hacker_news = lambda q, m: []
run.time.sleep = lambda s: None

class FakeClaude(ai.Claude):
    def call(self, model, system, user, max_tokens):
        if system is ai.CLASSIFY_SYSTEM:
            n = user.count("\n[")
            keys = [l.split(":")[0].strip() for l in user.split("Allowed theme keys:\n")[1].split("\n\n")[0].splitlines()]
            out = "\n".join(f"{i}|{random.choice(['pos','neg','neu'])}|{','.join(random.sample(keys, 2))}|{random.choice(['-', 'add dark mode'])}|-" for i in range(n))
            return out, {"input_tokens": 5000, "output_tokens": 1500}, 0.001, "end_turn"
        payload = {"headline": "Test headline", "health": {"status": "Mixed", "rationale": "x"},
          "takeaways": ["Takeaway one with 23%", "Takeaway two with 4.1", "Takeaway three with 12 requests"], "changes_since_last": [],
          "executive_brief": {"situation": "s", "complication": "c", "resolution": "r", "top_actions": ["a","b","c"]},
          "pain_points": [{"theme": "reliability", "title": "Crashes", "insight": "i", "root_cause": "Hypothesis: memory", "severity": "High", "evidence": ["R1","R2","R999"]}],
          "delights": [{"theme": "page_design", "title": "Easy", "insight": "i", "evidence": ["R3"]}],
          "request_clusters": [{"theme": "notifications", "title": "Dark mode", "jtbd": "When...", "request_refs": ["F1","F2","F2","F999"], "evidence": ["R4"]}],
          "recommendations": [{"theme": "reliability", "title": "Fix crashes", "problem": "p", "proposal": "q", "hypothesis": "If", "validation": "v", "horizon": "Now", "impact": 2, "confidence": 0.8, "effort": 2, "success_metric": "m", "risks": "r", "evidence": ["R1"]},
                              {"theme": "bogus", "title": "Dark mode", "problem": "p", "proposal": "q", "hypothesis": "If", "validation": "v", "horizon": "Next", "reach_pct": 30, "impact": 1, "confidence": 0.8, "effort": 1, "success_metric": "m", "risks": "r", "evidence": ["R4"]}],
          "strategy": {"positioning": "p", "competitors": [{"name": "Evite", "observation": "o", "implication": "i"}], "swot": {"strengths": ["s"], "weaknesses": ["w"], "opportunities": ["o"], "threats": ["t"]}, "market_signals": [{"signal": "s", "implication": "i", "refs": ["N1", "N77"]}]},
          "open_questions": ["q1"], "watch_metrics": ["m"]}
        self.last_prompt = user
        return "```json\n" + json.dumps(payload) + "\n```", {"input_tokens": 9000, "output_tokens": 3000}, 0.05, "end_turn"

fdb = FakeDB()
run.DB = lambda: fdb
run.ai.Claude = FakeClaude
import tempfile
run.OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.mkdtemp())
run.main()
run.main()  # second run: should skip re-synthesis
d = json.loads((run.OUT / "partiful.json").read_text())
ins = d["insight"]
assert ins["request_clusters"][0]["demand"] == 2, ins["request_clusters"][0]
assert ins["recommendations"][0]["reach_source"] in ("measured", "estimated")
assert ins["pain_points"][0]["stats"]["trend"] in ("New", "Rising", "Falling", "Steady")
assert ins["schema_version"] == 2
print("top rec:", ins["recommendations"][0]["title"], ins["recommendations"][0]["rice"], ins["recommendations"][0]["reach_source"])
assert "R999" not in d["insight"]["pain_points"][0]["evidence"]
assert set(d["insight"]["news_map"]) == {"N1"}
assert d["stats"]["themes"], "themes"
print("runs:", [(r["status"], r["cost_usd"]) for r in fdb.t["pp_runs"]])
print("insights:", len(fdb.t["pp_insights"]), "reviews:", len(fdb.t["pp_reviews"]))
print("OK, output in", run.OUT)
