"""Minimal Supabase (PostgREST) client using plain HTTP."""
import os
import time
import requests


class DB:
    def __init__(self, url=None, key=None):
        self.url = (url or os.environ["SUPABASE_URL"]).rstrip("/") + "/rest/v1"
        key = key or os.environ["SUPABASE_SERVICE_KEY"]
        self.headers = {"apikey": key, "Content-Type": "application/json"}
        # Legacy keys are JWTs and also go in Authorization. New sb_secret_ keys go only in apikey.
        if not key.startswith("sb_"):
            self.headers["Authorization"] = f"Bearer {key}"

    def _req(self, method, table, params=None, json=None, extra_headers=None):
        headers = dict(self.headers, **(extra_headers or {}))
        for attempt in range(4):
            r = requests.request(method, f"{self.url}/{table}", params=params,
                                 json=json, headers=headers, timeout=60)
            if r.status_code < 500:
                break
            time.sleep(2 * (attempt + 1))
        if r.status_code >= 300:
            raise RuntimeError(f"Supabase {method} {table} failed {r.status_code}: {r.text[:500]}")
        return r.json() if r.text else None

    def select(self, table, params=None, page=1000):
        """Select all matching rows, paging through results."""
        params = dict(params or {})
        rows, offset = [], 0
        while True:
            params.update({"limit": page, "offset": offset})
            batch = self._req("GET", table, params=params)
            rows.extend(batch)
            if len(batch) < page:
                return rows
            offset += page

    def upsert(self, table, rows, on_conflict="id", ignore_duplicates=False, chunk=500):
        if not rows:
            return
        resolution = "ignore-duplicates" if ignore_duplicates else "merge-duplicates"
        for i in range(0, len(rows), chunk):
            self._req("POST", table, params={"on_conflict": on_conflict},
                      json=rows[i:i + chunk],
                      extra_headers={"Prefer": f"resolution={resolution},return=minimal"})

    def insert(self, table, row, returning=False):
        prefer = "return=representation" if returning else "return=minimal"
        out = self._req("POST", table, json=row, extra_headers={"Prefer": prefer})
        return out[0] if returning and out else None

    def update(self, table, match, values):
        params = {k: f"eq.{v}" for k, v in match.items()}
        self._req("PATCH", table, params=params, json=values,
                  extra_headers={"Prefer": "return=minimal"})
