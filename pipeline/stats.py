"""Pure-Python statistics over stored reviews. No AI here: every number is computed."""
from collections import Counter, defaultdict
from datetime import date, timedelta


def _d(s):
    return date.fromisoformat(s) if s else None


def _avg(xs):
    return round(sum(xs) / len(xs), 2) if xs else None


def split_periods(reviews, today):
    """Recent vs prior comparison. Prefer 30d vs previous 30d; fall back to halves by date."""
    recent = [r for r in reviews if r["_d"] and r["_d"] > today - timedelta(days=30)]
    prior = [r for r in reviews if r["_d"] and today - timedelta(days=60) < r["_d"] <= today - timedelta(days=30)]
    if len(recent) >= 20 and len(prior) >= 20:
        return recent, prior, "last 30 days vs the 30 days before"
    dated = sorted([r for r in reviews if r["_d"]], key=lambda r: r["_d"])
    half = len(dated) // 2
    early, late = dated[:half], dated[half:]
    if early and late:
        label = (f"{late[0]['_d']:%b %d}–{late[-1]['_d']:%b %d} vs "
                 f"{early[0]['_d']:%b %d}–{early[-1]['_d']:%b %d}")
    else:
        label = "insufficient history"
    return late, early, label


def compute(product, reviews, today=None):
    today = today or date.today()
    for r in reviews:
        r["_d"] = _d(r.get("review_date"))
    reviews = sorted(reviews, key=lambda r: (r["_d"] or date.min, r["id"]))
    n = len(reviews)
    out = {"total_reviews": n}
    if not n:
        return out
    dated = [r for r in reviews if r["_d"]]
    out["first_date"] = dated[0]["_d"].isoformat() if dated else None
    out["last_date"] = dated[-1]["_d"].isoformat() if dated else None
    ratings = [r["rating"] for r in reviews]
    out["avg_rating"] = _avg(ratings)
    out["rating_dist"] = {str(k): ratings.count(k) for k in range(1, 6)}
    classified = [r for r in reviews if r.get("classified_at")]
    out["classified"] = len(classified)
    sc = Counter(r.get("sentiment") for r in classified)
    out["sentiment"] = {k: round(100 * sc[k] / max(len(classified), 1)) for k in ("pos", "neu", "neg")}

    recent, prior, label = split_periods(reviews, today)
    out["period_label"] = label
    out["recent"] = {"count": len(recent), "avg_rating": _avg([r["rating"] for r in recent])}
    out["prior"] = {"count": len(prior), "avg_rating": _avg([r["rating"] for r in prior])}

    # Themes
    def theme_counts(rows):
        c = Counter()
        for r in rows:
            for t in r.get("themes") or []:
                c[t] += 1
        return c
    rc_all, rc_recent, rc_prior = theme_counts(classified), theme_counts([r for r in recent if r.get("classified_at")]), theme_counts([r for r in prior if r.get("classified_at")])
    n_rec = max(sum(1 for r in recent if r.get("classified_at")), 1)
    n_pri = max(sum(1 for r in prior if r.get("classified_at")), 1)
    by_theme = defaultdict(list)
    for r in classified:
        for t in r.get("themes") or []:
            by_theme[t].append(r)
    themes = []
    for key, label_t in product["themes"].items():
        rows = by_theme.get(key, [])
        if not rows:
            continue
        themes.append({
            "key": key, "label": label_t, "count": len(rows),
            "share_pct": round(100 * len(rows) / max(len(classified), 1), 1),
            "recent_share_pct": round(100 * rc_recent[key] / n_rec, 1),
            "prior_share_pct": round(100 * rc_prior[key] / n_pri, 1),
            "avg_rating": _avg([r["rating"] for r in rows]),
            "neg_pct": round(100 * sum(r.get("sentiment") == "neg" for r in rows) / len(rows)),
            "pos_pct": round(100 * sum(r.get("sentiment") == "pos" for r in rows) / len(rows)),
        })
    themes.sort(key=lambda t: -t["count"])
    out["themes"] = themes

    # Feature requests and competitor mentions
    frs = [r for r in reversed(classified) if r.get("feature_request")]
    out["feature_request_count"] = len(frs)
    out["competitor_mentions"] = Counter(r["competitor"] for r in classified if r.get("competitor")).most_common(8)

    # Versions (most recent first by first-seen date)
    vers = defaultdict(list)
    for r in reviews:
        if r.get("app_version"):
            vers[r["app_version"]].append(r)
    vlist = sorted(vers.items(), key=lambda kv: max((x["_d"] or date.min) for x in kv[1]), reverse=True)[:8]
    out["versions"] = [{"version": v, "count": len(rs), "avg_rating": _avg([x["rating"] for x in rs]),
                        "first_seen": min((x["_d"] for x in rs if x["_d"]), default=None).isoformat()
                        if any(x["_d"] for x in rs) else None} for v, rs in vlist]

    # Time series: daily buckets for short spans, weekly otherwise
    if dated:
        span = (dated[-1]["_d"] - dated[0]["_d"]).days
        weekly = span > 45
        buckets = defaultdict(list)
        for r in dated:
            k = r["_d"] - timedelta(days=r["_d"].weekday()) if weekly else r["_d"]
            buckets[k].append(r["rating"])
        out["series"] = {"granularity": "week" if weekly else "day",
                         "points": [{"date": k.isoformat(), "avg": _avg(v), "count": len(v)}
                                    for k, v in sorted(buckets.items())]}
    out["barcode"] = [r["rating"] for r in reviews[-300:]]
    for r in reviews:
        r.pop("_d", None)
    return out


def pick_evidence(product, reviews, stats, limit=45):
    """Choose representative review excerpts for the AI and give them refs R1..Rn."""
    classified = [r for r in reviews if r.get("classified_at")]
    classified.sort(key=lambda r: (r.get("review_date") or "", r["id"]), reverse=True)
    chosen, used = [], set()

    def take(rows, k):
        for r in rows:
            if k <= 0:
                return
            if r["id"] in used or not 40 <= len(r["body"]) <= 1500:
                continue
            used.add(r["id"])
            chosen.append(r)
            k -= 1

    for t in stats.get("themes", [])[:7]:
        rows = [r for r in classified if t["key"] in (r.get("themes") or [])]
        take([r for r in rows if r.get("sentiment") == "neg"], 3)
        take([r for r in rows if r.get("sentiment") == "pos"], 1)
    take([r for r in classified if r.get("feature_request")], 8)
    take([r for r in classified if r.get("competitor")], 4)
    chosen = chosen[:limit]
    return {f"R{i + 1}": r for i, r in enumerate(chosen)}


def excerpt(text, n=300):
    text = " ".join(text.split())
    if len(text) <= n:
        return text
    cut = text[:n].rsplit(" ", 1)[0]
    return cut + "…"
