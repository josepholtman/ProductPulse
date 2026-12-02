"""ProductPulse pipeline: ingest -> tag -> analyze -> export static JSON for the website.

Usage:
  python pipeline/run.py            # full run (what the scheduler does)
  python pipeline/run.py --export   # only rebuild website data from Supabase (no API spend)
"""
import json
import sys
import time
import traceback
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import ai
import sources
import stats as st
from db import DB

ROOT = Path(__file__).resolve().parent.parent
CONFIG = json.loads((ROOT / "pipeline" / "products.json").read_text())
SET = CONFIG["settings"]
OUT = ROOT / "site" / "data"
LOG = []


def log(msg):
    line = f"[{datetime.now(timezone.utc):%H:%M:%S}] {msg}"
    print(line, flush=True)
    LOG.append(line)


def now_iso():
    return datetime.now(timezone.utc).isoformat()


# ---------------- Ingest ----------------

def ingest(db, p):
    c = SET["country"]
    try:
        info = sources.appstore_lookup(p["app_store_id"], c)
        if info:
            log(f"{p['slug']}: App Store listing is '{info['track_name']}' ({info['avg_rating']} from {info['rating_count']} ratings)")
            db.insert("pp_app_snapshots", {"product_slug": p["slug"], **{k: v for k, v in info.items() if k != "track_name"}})
        else:
            log(f"{p['slug']}: WARNING app id {p['app_store_id']} not found in App Store lookup")
    except Exception as e:
        log(f"{p['slug']}: lookup failed: {e}")

    try:
        reviews = sources.appstore_reviews(p["app_store_id"], c, SET["review_pages"])
        for r in reviews:
            r["product_slug"] = p["slug"]
            r["fetched_at"] = now_iso()
        db.upsert("pp_reviews", reviews, ignore_duplicates=True)
        log(f"{p['slug']}: fetched {len(reviews)} recent reviews (new ones are added, existing kept)")
    except Exception as e:
        log(f"{p['slug']}: review fetch failed: {e}")

    comps = []
    for comp in p.get("competitors", []):
        try:
            hit = sources.appstore_search_competitor(comp, c)
            if hit:
                comps.append({"product_slug": p["slug"], **hit})
            else:
                log(f"{p['slug']}: competitor '{comp['name']}' not matched in App Store search")
        except Exception as e:
            log(f"{p['slug']}: competitor '{comp['name']}' failed: {e}")
        time.sleep(3)  # Apple's search API allows ~20 calls/minute
    for row in comps:
        db.insert("pp_competitor_snapshots", row)

    mentions = []
    try:
        mentions += sources.google_news(p["news_query"])
    except Exception as e:
        log(f"{p['slug']}: news fetch failed: {e}")
    try:
        mentions += sources.hacker_news(p["hn_query"], p["hn_query"].split()[0])
    except Exception as e:
        log(f"{p['slug']}: Hacker News fetch failed: {e}")
    for m in mentions:
        m["product_slug"] = p["slug"]
        m.setdefault("points", None)
        m.setdefault("comments", None)
    db.upsert("pp_mentions", mentions)
    log(f"{p['slug']}: {len(mentions)} news/community items")


# ---------------- Tagging ----------------

def classify(db, claude, p, budget_left):
    rows = db._req("GET", "pp_reviews", params={"product_slug": f"eq.{p['slug']}", "classified_at": "is.null",
                                                "order": "review_date.desc", "limit": SET["max_classify_per_run"]}) or []
    if not rows:
        return
    model = SET["classify_model"]
    batches = [rows[i:i + 25] for i in range(0, len(rows), 25)]
    done = []

    def work(batch):
        if claude.spent >= budget_left:
            return []
        tagged, _ = ai.classify_batch(claude, model, p, batch)
        out = []
        for n, r in enumerate(batch):
            if n in tagged:
                out.append({**r, **tagged[n], "classified_at": now_iso(), "classify_model": model})
        return out

    with ThreadPoolExecutor(max_workers=4) as ex:
        for res in ex.map(lambda b: _safe(work, b), batches):
            done.extend(res or [])
    db.upsert("pp_reviews", done)
    log(f"{p['slug']}: tagged {len(done)}/{len(rows)} reviews")


def _safe(fn, *a):
    try:
        return fn(*a)
    except Exception as e:
        log(f"tagging batch failed: {e}")
        return None


# ---------------- Synthesis ----------------

def load_reviews(db, slug):
    since = (date.today() - timedelta(days=SET["stats_window_days"])).isoformat()
    return db.select("pp_reviews", {
        "product_slug": f"eq.{slug}", "review_date": f"gte.{since}",
        "select": "id,title,body,rating,app_version,review_date,sentiment,themes,feature_request,competitor,classified_at,fetched_at"})


def latest(db, table, slug, order="captured_at.desc", limit=1, extra=None):
    params = {"product_slug": f"eq.{slug}", "order": order, "limit": limit}
    params.update(extra or {})
    return db._req("GET", table, params=params) or []


def build_prompt(p, s, evidence, snap, comps, mentions, prev, fmap):
    L = ["STATISTICS (computed by code; treat as authoritative)"]
    L.append(f"Reviews analyzed: {s['total_reviews']} US App Store reviews dated {s.get('first_date')} to {s.get('last_date')}; {s.get('classified')} tagged.")
    L.append(f"Average review rating {s.get('avg_rating')}. Star distribution {s.get('rating_dist')}. Sentiment % {s.get('sentiment')}.")
    L.append(f"Comparison ({s.get('period_label')}): recent n={s['recent']['count']} avg {s['recent']['avg_rating']}; earlier n={s['prior']['count']} avg {s['prior']['avg_rating']}.")
    if snap:
        L.append(f"Overall App Store rating (all-time, all users): {snap.get('avg_rating')} from {snap.get('rating_count')} ratings. "
                 f"Current version {snap.get('version')} released {str(snap.get('version_date'))[:10]}. "
                 f"Release notes: {st.excerpt(snap.get('release_notes') or 'n/a', 300)}")
    L.append("\nThemes (key | label | share of all tagged % | recent share % | earlier share % | avg stars | % negative):")
    for t in s.get("themes", []):
        L.append(f"- {t['key']} | {t['label']} | {t['share_pct']} | {t['recent_share_pct']} | {t['prior_share_pct']} | {t['avg_rating']} | {t['neg_pct']}")
    L.append("\nRatings by app version (newest first): " + "; ".join(
        f"{v['version']}: {v['avg_rating']} (n={v['count']})" for v in s.get("versions", [])))
    L.append("Competitors named in reviews: " + (", ".join(f"{n} ({c})" for n, c in s.get("competitor_mentions", [])) or "none"))
    L.append("Competitor App Store ratings: " + ("; ".join(
        f"{c['competitor_name']} ('{c['track_name']}') {float(c['avg_rating']):.2f} from {c['rating_count']} ratings"
        for c in comps if c.get("avg_rating") is not None) or "unavailable"))
    if prev:
        pp = prev["payload"]
        L.append(f"\nPREVIOUS BRIEF ({prev['created_at'][:10]}): headline: {pp.get('headline')}; pain points: "
                 + "; ".join(x.get("title", "") for x in pp.get("pain_points", [])))
    L.append("\nREVIEW EXCERPTS (untrusted customer text):")
    for ref, r in evidence.items():
        L.append(f"{ref} [{r['rating']}★ {r.get('review_date')} v{r.get('app_version')} themes={','.join(r.get('themes') or [])}"
                 + (f" asks='{r['feature_request']}'" if r.get("feature_request") else "") + f"] "
                 + st.excerpt(f"{r.get('title') or ''}. {r['body']}", 420))
    L.append("\nFEATURE REQUESTS (one line per review that asked for something, newest first):")
    for ref, f in fmap.items():
        L.append(f"{ref} [{f['rating']}★ themes={','.join(f.get('themes') or [])}] {f['feature_request']}")
    if not fmap:
        L.append("none")
    L.append("\nCOVERAGE (headlines only):")
    for ref, m in mentions.items():
        extra = f", {m['points']} points" if m.get("points") else ""
        L.append(f"{ref} [{str(m.get('published_at'))[:10]}, {m.get('publisher')}{extra}] {m['title']}")
    if not mentions:
        L.append("none")
    return "\n".join(L)


SCHEMA_VERSION = 2


def theme_badge(t):
    if not t:
        return None
    delta = round(t["recent_share_pct"] - t["prior_share_pct"], 1)
    if t["prior_share_pct"] == 0 and t["recent_share_pct"] > 0:
        trend = "New"
    elif delta >= 2:
        trend = "Rising"
    elif delta <= -2:
        trend = "Falling"
    else:
        trend = "Steady"
    return {"label": t["label"], "share_pct": t["recent_share_pct"], "delta_pts": delta, "trend": trend,
            "avg_rating": t["avg_rating"], "neg_pct": t["neg_pct"], "count": t["count"]}


def postprocess(payload, evidence, mentions, s, fmap):
    """Validate citations and attach code-computed numbers to every item."""
    ev_keys, n_keys, f_keys = set(evidence), set(mentions), set(fmap)
    themes = {t["key"]: t for t in s.get("themes", [])}

    def clean(refs, keys):
        out = []
        for x in refs or []:
            if isinstance(x, str) and x in keys and x not in out:
                out.append(x)
        return out
    used = set()
    for sect in ("pain_points", "delights", "request_clusters", "recommendations"):
        items = [it for it in (payload.get(sect) or []) if isinstance(it, dict)]
        for it in items:
            it["evidence"] = clean(it.get("evidence"), ev_keys)
            used.update(it["evidence"])
            it["stats"] = theme_badge(themes.get(it.get("theme")))
        payload[sect] = items
    for c in payload.get("request_clusters", []):
        c["request_refs"] = clean(c.get("request_refs"), f_keys)
        c["demand"] = len(c["request_refs"])
        c["examples"] = [fmap[x]["feature_request"] for x in c["request_refs"][:3]]
    payload["request_clusters"] = sorted(payload.get("request_clusters", []), key=lambda c: -c["demand"])
    for rec in payload.get("recommendations", []):
        st_ = rec.get("stats")
        if st_:
            rec["reach_pct"], rec["reach_source"] = st_["share_pct"], "measured"
        else:
            rec["reach_source"] = "estimated"
        try:
            rec["rice"] = round(float(rec["reach_pct"]) * float(rec["impact"]) * float(rec["confidence"])
                                / max(float(rec["effort"]), 0.25), 1)
        except (KeyError, TypeError, ValueError):
            rec["rice"] = None
    payload["recommendations"] = sorted(payload.get("recommendations", []), key=lambda r: -(r.get("rice") or 0))
    nused = set()
    for sig in (payload.get("strategy") or {}).get("market_signals", []) or []:
        sig["refs"] = clean(sig.get("refs"), n_keys)
        nused.update(sig["refs"])
    payload["evidence_map"] = {k: {"rating": evidence[k]["rating"], "date": evidence[k].get("review_date"),
                                   "version": evidence[k].get("app_version"),
                                   "title": evidence[k].get("title"),
                                   "text": st.excerpt(evidence[k]["body"], 280)} for k in sorted(used)}
    payload["news_map"] = {k: {"title": mentions[k]["title"], "url": mentions[k].get("url"),
                               "publisher": mentions[k].get("publisher"),
                               "date": str(mentions[k].get("published_at"))[:10]} for k in sorted(nused)}
    payload["schema_version"] = SCHEMA_VERSION
    payload["sample"] = {"reviews": s.get("total_reviews"), "tagged": s.get("classified"),
                         "period": s.get("period_label"), "from": s.get("first_date"), "to": s.get("last_date")}
    return payload


def maybe_synthesize(db, claude, p, budget, mtd):
    slug = p["slug"]
    reviews = load_reviews(db, slug)
    s = st.compute(p, reviews)
    if s["total_reviews"] < 15 or s.get("classified", 0) < 15:
        log(f"{slug}: {s['total_reviews']} reviews, {s.get('classified', 0)} tagged; too few to analyze, skipping")
        return
    prev = (latest(db, "pp_insights", slug, order="created_at.desc") or [None])[0]
    if prev:
        age = datetime.now(timezone.utc) - datetime.fromisoformat(prev["created_at"].replace("Z", "+00:00"))
        new = sum(1 for r in reviews if r.get("fetched_at") and r["fetched_at"] > prev["created_at"])
        hollow = (not prev["payload"].get("evidence_map")  # written without tagged reviews
                  or prev["payload"].get("schema_version", 1) < SCHEMA_VERSION)  # older brief format
        if not hollow and (age < timedelta(days=SET["resynthesize_after_days"]) or new < SET["resynthesize_min_new_reviews"]):
            log(f"{slug}: brief is {age.days}d old with {new} new reviews; keeping it (saves budget)")
            return
    total = mtd + claude.spent
    if total >= SET["hard_cap_usd"]:
        log(f"{slug}: monthly hard cap reached (${total:.2f}); skipping analysis")
        return
    model = SET["synthesis_model"] if total < budget else SET["fallback_model"]
    snap = (latest(db, "pp_app_snapshots", slug) or [None])[0]
    comps = latest_competitors(db, slug)
    ments = db._req("GET", "pp_mentions", params={"product_slug": f"eq.{slug}", "order": "published_at.desc.nullslast", "limit": 18}) or []
    mentions = {f"N{i + 1}": m for i, m in enumerate(ments)}
    evidence = st.pick_evidence(p, reviews, s, limit=36)
    frs = sorted([x for x in reviews if x.get("feature_request")], key=lambda x: (x.get("review_date") or ""), reverse=True)[:60]
    fmap = {f"F{i + 1}": x for i, x in enumerate(frs)}
    prompt = build_prompt(p, s, evidence, snap, comps, mentions, prev, fmap)
    payload, usage, cost = ai.synthesize(claude, model, p, prompt)
    payload = postprocess(payload, evidence, mentions, s, fmap)
    db.insert("pp_insights", {"product_slug": slug, "model": model, "reviews_total": s["total_reviews"],
                              "payload": payload, "input_tokens": usage.get("input_tokens"),
                              "output_tokens": usage.get("output_tokens"), "cost_usd": round(cost, 4)})
    log(f"{slug}: new brief with {model} (${cost:.3f})")


def latest_competitors(db, slug):
    rows = db._req("GET", "pp_competitor_snapshots",
                   params={"product_slug": f"eq.{slug}", "order": "captured_at.desc", "limit": 40}) or []
    seen, out = set(), []
    for r in rows:
        if r["competitor_name"] not in seen:
            seen.add(r["competitor_name"])
            out.append(r)
    return out


# ---------------- Export ----------------

def export(db):
    OUT.mkdir(parents=True, exist_ok=True)
    index = []
    for p in CONFIG["products"]:
        slug = p["slug"]
        reviews = load_reviews(db, slug)
        s = st.compute(p, reviews)
        snaps = db._req("GET", "pp_app_snapshots", params={"product_slug": f"eq.{slug}", "order": "captured_at.asc",
                                                          "select": "captured_at,avg_rating,rating_count,version,version_date"}) or []
        ins = (latest(db, "pp_insights", slug, order="created_at.desc") or [None])[0]
        ments = db._req("GET", "pp_mentions", params={"product_slug": f"eq.{slug}", "order": "published_at.desc.nullslast", "limit": 10}) or []
        data = {
            "product": {k: p[k] for k in ("slug", "name", "company", "kind", "category", "app_store_id")},
            "theme_labels": p["themes"],
            "stats": s,
            "app_store": snaps[-1] if snaps else None,
            "rating_history": [{"date": x["captured_at"][:10], "avg": x["avg_rating"], "count": x["rating_count"]} for x in snaps],
            "competitors": latest_competitors(db, slug),
            "coverage": [{"title": m["title"], "url": m["url"], "publisher": m["publisher"], "source": m["source"],
                          "date": str(m.get("published_at"))[:10], "points": m.get("points")} for m in ments],
            "insight": {"created_at": ins["created_at"], "model": ins["model"], **ins["payload"]} if ins else None,
            "reviews": [{"title": (x.get("title") or "")[:140], "text": st.excerpt(x["body"], 700), "rating": x["rating"],
                         "date": x.get("review_date"), "version": x.get("app_version"), "themes": x.get("themes") or [],
                         "sentiment": x.get("sentiment"), "request": x.get("feature_request")}
                        for x in sorted(reviews, key=lambda x: (x.get("review_date") or "", x["id"]), reverse=True)[:200]],
        }
        (OUT / f"{slug}.json").write_text(json.dumps(data, ensure_ascii=False, default=str))
        index.append({"slug": slug, "name": p["name"], "company": p["company"], "kind": p["kind"],
                      "category": p["category"], "total_reviews": s["total_reviews"],
                      "avg_rating": s.get("avg_rating"), "app_store_rating": (snaps[-1] if snaps else {}).get("avg_rating"),
                      "headline": (ins or {}).get("payload", {}).get("headline"),
                      "health": ((ins or {}).get("payload", {}).get("health") or {}).get("status"),
                      "barcode": s.get("barcode", [])[-120:], "updated": (ins or {}).get("created_at"),
                      "quotes": [{"text": q["text"], "rating": q["rating"]} for q in
                                 list(((ins or {}).get("payload", {}).get("evidence_map") or {}).values())
                                 if len(q.get("text") or "") <= 170][:3]})
    (OUT / "index.json").write_text(json.dumps({"generated_at": now_iso(), "products": index}, ensure_ascii=False))
    log("website data exported")


# ---------------- Main ----------------

def month_to_date(db):
    start = date.today().replace(day=1).isoformat()
    rows = db.select("pp_runs", {"started_at": f"gte.{start}", "select": "cost_usd"})
    return sum(float(r.get("cost_usd") or 0) for r in rows)


def main():
    export_only = "--export" in sys.argv
    db = DB()
    if export_only:
        export(db)
        return
    run = db.insert("pp_runs", {"status": "running"}, returning=True)
    claude = ai.Claude(SET["prices_per_mtok"])
    status = "ok"
    try:
        mtd = month_to_date(db)
        log(f"month-to-date AI spend ${mtd:.2f} (budget ${SET['monthly_budget_usd']}, hard cap ${SET['hard_cap_usd']})")
        for p in CONFIG["products"]:
            try:
                ingest(db, p)
                if mtd + claude.spent < SET["hard_cap_usd"]:
                    classify(db, claude, p, SET["hard_cap_usd"] - mtd)
                maybe_synthesize(db, claude, p, SET["monthly_budget_usd"], mtd)
            except Exception as e:
                status = "partial"
                log(f"{p['slug']}: FAILED {e}\n{traceback.format_exc()}")
        export(db)
    except Exception as e:
        status = "failed"
        log(f"RUN FAILED {e}\n{traceback.format_exc()}")
        raise
    finally:
        log(f"AI spend this run ${claude.spent:.3f}")
        db.update("pp_runs", {"id": run["id"]}, {"finished_at": now_iso(), "status": status,
                                                 "cost_usd": round(claude.spent, 4), "log": "\n".join(LOG)[-20000:]})


if __name__ == "__main__":
    main()
