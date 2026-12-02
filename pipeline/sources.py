"""Free, keyless public data sources."""
import hashlib
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote_plus

import requests

UA = {"User-Agent": "ProductPulse/2.0 (portfolio research project)"}


def _get(url, params=None, as_json=True, tries=3):
    last = None
    for attempt in range(tries):
        try:
            r = requests.get(url, params=params, headers=UA, timeout=30)
            if r.status_code == 200:
                return r.json() if as_json else r.text
            last = f"HTTP {r.status_code}"
        except (requests.RequestException, ValueError) as e:
            last = str(e)
        time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"GET {url} failed: {last}")


# ---------- App Store ----------

def appstore_reviews(app_id, country="us", pages=10):
    """Most recent reviews from Apple's public RSS feed (Apple caps this at ~500)."""
    out, seen = [], set()
    for page in range(1, pages + 1):
        url = (f"https://itunes.apple.com/{country}/rss/customerreviews/"
               f"page={page}/id={app_id}/sortby=mostrecent/json")
        try:
            data = _get(url)
        except RuntimeError:
            break  # later pages sometimes 4xx when there are fewer reviews
        entries = data.get("feed", {}).get("entry", [])
        if isinstance(entries, dict):
            entries = [entries]
        if not entries:
            break
        for e in entries:
            rid = (e.get("id") or {}).get("label")
            body = ((e.get("content") or {}).get("label") or "").strip()
            try:
                rating = int((e.get("im:rating") or {}).get("label"))
            except (TypeError, ValueError):
                continue  # app metadata entry, not a review
            if not rid or not body or not 1 <= rating <= 5:
                continue
            key = f"appstore:{app_id}:{rid}"
            if key in seen:
                continue
            seen.add(key)
            updated = (e.get("updated") or {}).get("label")
            try:
                rdate = datetime.fromisoformat(updated.replace("Z", "+00:00")).date().isoformat()
            except (AttributeError, ValueError):
                rdate = None
            out.append({
                "id": key,
                "title": ((e.get("title") or {}).get("label") or "")[:300],
                "body": body[:4000],
                "rating": rating,
                "app_version": (e.get("im:version") or {}).get("label"),
                "review_date": rdate,
            })
        time.sleep(1)
    return out


def appstore_lookup(app_id, country="us"):
    data = _get("https://itunes.apple.com/lookup", {"id": app_id, "country": country})
    res = data.get("results") or []
    if not res:
        return None
    a = res[0]
    return {
        "track_name": a.get("trackName"),
        "avg_rating": a.get("averageUserRating"),
        "rating_count": a.get("userRatingCount"),
        "version": a.get("version"),
        "version_date": a.get("currentVersionReleaseDate"),
        "release_notes": (a.get("releaseNotes") or "")[:2000],
    }


def appstore_search_competitor(comp, country="us"):
    """Find a competitor app by name and return its public rating stats."""
    data = _get("https://itunes.apple.com/search",
                {"term": comp["term"], "entity": "software", "country": country, "limit": 10})
    for a in data.get("results") or []:
        name = (a.get("trackName") or "").lower()
        base = name.split(":")[0].split(" -")[0].strip()
        if base in [x.lower() for x in comp.get("exact", [])] or \
                any(m in name for m in comp.get("match", [])):
            return {
                "competitor_name": comp["name"],
                "track_name": a.get("trackName"),
                "app_id": str(a.get("trackId")),
                "avg_rating": a.get("averageUserRating"),
                "rating_count": a.get("userRatingCount"),
            }
    return None


# ---------- News & community ----------

def google_news(query, days=60, limit=25):
    url = f"https://news.google.com/rss/search?q={quote_plus(query)}+when:{days}d&hl=en-US&gl=US&ceid=US:en"
    root = ET.fromstring(_get(url, as_json=False))
    items = []
    for it in list(root.iter("item"))[:limit]:
        title = (it.findtext("title") or "").strip()
        link = (it.findtext("link") or "").strip()
        src = it.find("source")
        publisher = src.text.strip() if src is not None and src.text else None
        if publisher and title.endswith(f" - {publisher}"):
            title = title[: -len(publisher) - 3]
        try:
            pub = parsedate_to_datetime(it.findtext("pubDate")).astimezone(timezone.utc).isoformat()
        except (TypeError, ValueError):
            pub = None
        if title:
            items.append({
                "id": "news:" + hashlib.sha1(link.encode()).hexdigest()[:16],
                "source": "news", "title": title[:400], "url": link,
                "publisher": publisher, "published_at": pub,
            })
    return items


def hacker_news(query, must_contain, days=180, limit=30):
    since = int((datetime.now(timezone.utc) - timedelta(days=days)).timestamp())
    data = _get("https://hn.algolia.com/api/v1/search_by_date",
                {"query": query, "tags": "story", "hitsPerPage": limit,
                 "numericFilters": f"created_at_i>{since}"})
    out = []
    for h in data.get("hits", []):
        title = h.get("title") or ""
        if must_contain.lower() not in title.lower():
            continue
        out.append({
            "id": f"hn:{h.get('objectID')}", "source": "hn", "title": title[:400],
            "url": f"https://news.ycombinator.com/item?id={h.get('objectID')}",
            "publisher": "Hacker News", "published_at": h.get("created_at"),
            "points": h.get("points"), "comments": h.get("num_comments"),
        })
    return out
