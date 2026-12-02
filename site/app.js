(function () {
  "use strict";
  var main = document.getElementById("main");
  var owner = (window.PP_CONFIG && window.PP_CONFIG.ownerName) || "";
  document.querySelectorAll("[data-owner]").forEach(function (el) { el.textContent = owner; });
  var cache = {};

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function load(url) {
    if (!cache[url]) {
      cache[url] = fetch(url, { cache: "no-cache" }).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      });
      cache[url].catch(function () { delete cache[url]; });
    }
    return cache[url];
  }
  function d(s) { return s ? new Date(String(s).length <= 10 ? s + "T00:00:00Z" : s) : null; }
  function fmtDate(s, withYear) {
    var x = d(s); if (!x || isNaN(x)) return "";
    var o = { month: "short", day: "numeric", timeZone: "UTC" };
    if (withYear) o.year = "numeric";
    return x.toLocaleDateString("en-US", o);
  }
  function num(n) { return n == null ? "–" : Number(n).toLocaleString("en-US"); }
  function fix(n, k) { return n == null || isNaN(n) ? "–" : Number(n).toFixed(k == null ? 1 : k); }
  function stars(n) {
    n = Math.round(n || 0);
    return '<span class="stars" aria-label="' + n + ' out of 5 stars">' + "★★★★★".slice(0, n) + '<span aria-hidden="true" style="opacity:.3">' + "★★★★★".slice(0, 5 - n) + "</span></span>";
  }
  function barcode(ratings, big) {
    if (!ratings || !ratings.length) return "";
    var lo = ratings.filter(function (r) { return r <= 2; }).length;
    var hi = ratings.filter(function (r) { return r >= 4; }).length;
    var label = "Last " + ratings.length + " reviews, oldest to newest: " + Math.round(100 * hi / ratings.length) +
      "% four or five stars, " + Math.round(100 * lo / ratings.length) + "% one or two stars";
    return '<div class="barcode' + (big ? " big" : "") + '" role="img" aria-label="' + esc(label) + '">' +
      ratings.map(function (r, i) { return '<i class="r' + r + '"' + (big ? ' style="--i:' + i + '"' : "") + "></i>"; }).join("") + "</div>";
  }
  var legend = '<div class="legend" aria-hidden="true"><span>Each stroke is one review</span>' +
    [1, 2, 3, 4, 5].map(function (n) { return '<span><i class="r' + n + '"></i>' + n + "★</span>"; }).join("") + "</div>";

  function setNav(hash) {
    document.querySelectorAll(".topnav a").forEach(function (a) {
      var h = a.getAttribute("href");
      if ((h === "#" && (hash === "" || hash === "#")) || h === hash) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }

  // ---------- Home ----------
  function home() {
    document.title = "ProductPulse: live customer insight briefs";
    load("data/index.json").then(function (idx) {
      var rows = idx.products.map(function (p) {
        var head = p.headline ? '<p class="prow-head">' + esc(p.headline) + "</p>"
          : '<p class="prow-head pending">First brief arrives after the next scheduled refresh.</p>';
        return '<li class="prow"><a href="#' + esc(p.slug) + '">' +
          '<div><div class="prow-name">' + esc(p.name) + '</div><div class="prow-kind">' + esc(p.kind) + "</div></div>" +
          '<div class="prow-bar">' + barcode(p.barcode) + head + "</div>" +
          '<div class="prow-score"><b>' + fix(p.app_store_rating) + "</b><span>App Store rating</span></div></a></li>";
      }).join("");
      main.innerHTML =
        '<section class="intro"><h1>What customers are telling five product teams right now</h1>' +
        "<p>Every few days this site pulls fresh App Store reviews and news, tags every review, and has Claude write a brief a product team could act on: what is breaking, what people want, and what to build next.</p>" +
        (owner ? '<p class="byline">A project by ' + esc(owner) + ". Last refreshed " + fmtDate(idx.generated_at, true) + ".</p>" : "") +
        "</section>" + legend + '<ul class="plist">' + rows + "</ul>";
    }).catch(emptyState);
  }

  function emptyState() {
    main.innerHTML = '<div class="empty"><h1>No data yet</h1><p>The pipeline has not finished its first run. Once it does, briefs for all five products appear here automatically.</p></div>';
  }

  // ---------- Product ----------
  function product(slug) {
    load("data/" + slug + ".json").then(function (data) { renderProduct(data); }).catch(function () {
      main.innerHTML = '<div class="empty"><h1>That brief does not exist</h1><p><a href="#">See all briefs</a></p></div>';
    });
  }

  function quote(ev, ref) {
    var q = ev && ev[ref]; if (!q) return "";
    return '<blockquote class="q">“' + esc(q.text) + '”<footer>' + stars(q.rating) + " App Store review, " +
      fmtDate(q.date, true) + (q.version ? ", version " + esc(q.version) : "") + "</footer></blockquote>";
  }
  function quotes(ev, refs) {
    refs = (refs || []).filter(function (r) { return ev && ev[r]; });
    if (!refs.length) return "";
    var first = quote(ev, refs[0]);
    var rest = refs.slice(1).map(function (r) { return quote(ev, r); }).join("");
    return first + (rest ? '<details class="more"><summary>' + (refs.length - 1) + " more " + (refs.length === 2 ? "quote" : "quotes") + "</summary>" + rest + "</details>" : "");
  }

  function renderProduct(data) {
    var p = data.product, s = data.stats || {}, ins = data.insight, app = data.app_store || {};
    document.title = p.name + " brief | ProductPulse";
    var recent = s.recent || {}, prior = s.prior || {};
    var dl = (recent.avg_rating != null && prior.avg_rating != null) ? recent.avg_rating - prior.avg_rating : null;
    var delta = dl == null || Math.abs(dl) < 0.05 ? "" :
      '<span class="delta ' + (dl > 0 ? "up" : "down") + '">' + (dl > 0 ? "+" : "−") + Math.abs(dl).toFixed(2) + "</span>";

    var html = '<a class="back" href="#">All briefs</a>' +
      '<header class="phead"><h1>' + esc(p.name) + '</h1><div class="pmeta">' + esc(p.company) + ", " + esc(p.category.toLowerCase()) + ". " + esc(p.kind) + ".</div>";
    if (ins) {
      html += '<p class="pheadline">' + esc(ins.headline) + "</p>";
      if (ins.health) html += '<span class="status ' + esc(ins.health.status) + '">' + esc(ins.health.status) + '</span><span class="status-why">' + esc(ins.health.rationale) + "</span>";
    }
    html += "</header>";
    if (s.barcode && s.barcode.length) {
      html += legend + barcode(s.barcode, true) + '<div class="barcode-cap"><span>Oldest of the last ' + s.barcode.length + "</span><span>Newest</span></div>";
    }
    html += '<div class="figures">' +
      fig(num(s.total_reviews), "Reviews analyzed" + (s.first_date ? " since " + fmtDate(s.first_date, true) : "")) +
      fig(fix(recent.avg_rating, 2) + delta, "Average rating, recent period", s.period_label) +
      fig(fix(app.avg_rating), "App Store rating from " + num(app.rating_count) + " ratings") +
      fig((s.sentiment ? s.sentiment.neg : "–") + "%", "Reviews with negative sentiment") + "</div>";
    if (s.period_label) html += '<p class="rice-note" style="margin-top:12px">Recent period compares ' + esc(s.period_label) + ".</p>";

    if (ins) html += lenses(ins, data);
    else html += '<section class="block"><h2>The brief is being prepared</h2><p class="sub">Reviews are collected. The first AI brief is written on the next scheduled run.</p></section>';

    html += themesBlock(s);
    html += trendBlock(s);
    if (ins) html += vocBlock(ins);
    html += coverageBlock(data.coverage);
    if (ins) html += '<p class="prov">Brief written ' + fmtDate(ins.created_at, true) + " by " + esc(ins.model) + " from " + num(s.total_reviews) +
      " reviews. Every number above is computed by code, not the model. Quotes are verbatim review excerpts; the model can only cite reviews it was shown, and citations are checked before publishing. <a href=\"#method\">How it works</a>.</p>";
    main.innerHTML = html;
    wireTabs();
  }

  function fig(big, label, title) {
    return '<div class="fig"' + (title ? ' title="' + esc(title) + '"' : "") + "><b>" + big + "</b><span>" + esc(label) + "</span></div>";
  }

  function lenses(ins, data) {
    var tabs = [["brief", "Executive brief"], ["backlog", "Product backlog"], ["strategy", "Strategy"]];
    var h = '<section class="block"><h2>The brief</h2><p class="sub">Three views of the same evidence: what a leader needs to know, what the product team should build, and where the product stands in its market.</p>' +
      '<div class="tabs" role="tablist" aria-label="Brief view">' + tabs.map(function (t, i) {
        return '<button role="tab" id="tab-' + t[0] + '" aria-controls="panel-' + t[0] + '" aria-selected="' + (i === 0) + '" tabindex="' + (i === 0 ? 0 : -1) + '">' + t[1] + "</button>";
      }).join("") + "</div>";
    h += panel("brief", true, briefPanel(ins));
    h += panel("backlog", false, backlogPanel(ins));
    h += panel("strategy", false, strategyPanel(ins, data));
    return h + "</section>";
  }
  function panel(id, show, inner) {
    return '<div class="panel" role="tabpanel" id="panel-' + id + '" aria-labelledby="tab-' + id + '"' + (show ? "" : " hidden") + ">" + inner + "</div>";
  }

  function briefPanel(ins) {
    var e = ins.executive_brief || {};
    var h = '<dl class="scr"><dt>Situation</dt><dd>' + esc(e.situation) + "</dd><dt>Complication</dt><dd>" + esc(e.complication) +
      "</dd><dt>Resolution</dt><dd>" + esc(e.resolution) + "</dd></dl>";
    if (e.top_actions && e.top_actions.length) h += '<div class="actions"><h3>Do next</h3><ol>' + e.top_actions.map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("") + "</ol></div>";
    if (ins.changes_since_last && ins.changes_since_last.length) h += '<div class="changes"><b>Changed since the previous brief</b><ul>' + ins.changes_since_last.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") + "</ul></div>";
    return h;
  }

  function backlogPanel(ins) {
    var ev = ins.evidence_map;
    var h = '<p class="rice-note">Ranked by RICE: reach (share of reviews affected) × impact × confidence ÷ effort in person-months. Reach comes from the review data; impact, confidence and effort are the model’s estimates and should be validated with the team.</p>';
    h += (ins.recommendations || []).map(function (r, i) {
      return '<details class="rec"' + (i === 0 ? " open" : "") + "><summary>" +
        '<div class="rec-score">' + (r.rice == null ? "–" : fix(r.rice, 1)) + "<small>RICE</small></div>" +
        '<div><div class="rec-title">' + esc(r.title) + '</div><div class="rec-prob">' + esc(r.problem) + "</div></div>" +
        '<span class="horizon">' + esc(r.horizon) + "</span></summary>" +
        '<div class="rec-body"><div><h4>Proposal</h4><p>' + esc(r.proposal) + "</p></div>" +
        '<div class="rice-parts"><span>Reach <b>' + esc(r.reach_pct) + "%</b></span><span>Impact <b>" + esc(r.impact) + "</b></span><span>Confidence <b>" +
        Math.round((r.confidence || 0) * 100) + "%</b></span><span>Effort <b>" + esc(r.effort) + " person-months</b></span></div>" +
        "<div><h4>Success metric</h4><p>" + esc(r.success_metric) + "</p></div>" +
        "<div><h4>Risk or trade-off</h4><p>" + esc(r.risks) + "</p></div>" +
        quotes(ev, r.evidence) + "</div></details>";
    }).join("");
    if (ins.feature_requests && ins.feature_requests.length) {
      h += '<h3 class="h3">Feature requests as jobs to be done</h3><ul class="jtbd">' + ins.feature_requests.map(function (f) {
        return "<li><h3>" + esc(f.title) + '</h3><p class="job">' + esc(f.jtbd) + '</p><p class="demand">' + esc(f.demand) + "</p></li>";
      }).join("") + "</ul>";
    }
    return h;
  }

  function strategyPanel(ins, data) {
    var st = ins.strategy || {}, h = "";
    if (st.positioning) h += '<p class="positioning">' + esc(st.positioning) + "</p>";
    var obs = {};
    (st.competitors || []).forEach(function (c) { obs[(c.name || "").toLowerCase()] = c; });
    var rows = (data.competitors || []).slice().sort(function (a, b) { return (b.rating_count || 0) - (a.rating_count || 0); });
    var app = data.app_store || {};
    h += '<h3 class="h3">Competitive set</h3><div class="table-wrap"><table class="comp-table"><thead><tr><th scope="col">App</th><th scope="col">App Store rating</th><th scope="col">Ratings</th><th scope="col">What the evidence says</th></tr></thead><tbody>';
    h += '<tr class="self"><td>' + esc(data.product.name) + '</td><td class="num">' + fix(app.avg_rating, 2) + '</td><td class="num">' + num(app.rating_count) + "</td><td></td></tr>";
    var shown = {};
    rows.forEach(function (c) {
      var o = obs[(c.competitor_name || "").toLowerCase()];
      shown[(c.competitor_name || "").toLowerCase()] = 1;
      h += "<tr><td>" + esc(c.competitor_name) + '</td><td class="num">' + fix(c.avg_rating, 2) + '</td><td class="num">' + num(c.rating_count) + "</td><td>" +
        (o ? esc(o.observation) + (o.implication ? " <span class=\"imp\">" + esc(o.implication) + "</span>" : "") : "") + "</td></tr>";
    });
    (st.competitors || []).forEach(function (c) {
      if (shown[(c.name || "").toLowerCase()]) return;
      h += "<tr><td>" + esc(c.name) + '</td><td class="num">–</td><td class="num">–</td><td>' + esc(c.observation) + " " + esc(c.implication) + "</td></tr>";
    });
    h += "</tbody></table></div>";
    var sw = st.swot || {};
    var q = [["strengths", "Strengths"], ["weaknesses", "Weaknesses"], ["opportunities", "Opportunities"], ["threats", "Threats"]];
    h += '<h3 class="h3">SWOT</h3><div class="swot">' + q.map(function (k) {
      return "<div><h3>" + k[1] + "</h3><ul>" + (sw[k[0]] || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul></div>";
    }).join("") + "</div>";
    if (st.market_signals && st.market_signals.length) {
      var nm = ins.news_map || {};
      h += '<h3 class="h3">Market signals</h3><ul class="signals">' + st.market_signals.map(function (m) {
        var src = (m.refs || []).map(function (r) { var n = nm[r]; return n ? '<a href="' + esc(n.url) + '" target="_blank" rel="noopener">' + esc(n.publisher || "Source") + "</a>" : ""; }).filter(Boolean).join(", ");
        return "<li><div>" + esc(m.signal) + (src ? " (" + src + ")" : "") + '</div><div class="imp">' + esc(m.implication) + "</div></li>";
      }).join("") + "</ul>";
    }
    if (ins.watch_metrics && ins.watch_metrics.length) h += '<h3 class="h3">Metrics to watch</h3><ul>' + ins.watch_metrics.map(function (m) { return "<li>" + esc(m) + "</li>"; }).join("") + "</ul>";
    return h;
  }

  function themesBlock(s) {
    var th = (s.themes || []).filter(function (t) { return t.key !== "other"; }).sort(function (a, b) { return b.recent_share_pct - a.recent_share_pct; }).slice(0, 10);
    if (!th.length) return "";
    var max = Math.max.apply(null, th.map(function (t) { return Math.max(t.recent_share_pct, t.prior_share_pct); })) || 1;
    var rows = th.map(function (t) {
      var dlt = t.recent_share_pct - t.prior_share_pct;
      return '<div class="theme"><div class="theme-name">' + esc(t.label) + "<small>" + fix(t.avg_rating, 1) + "★ average, " + t.neg_pct + "% negative</small></div>" +
        '<div class="track" role="img" aria-label="' + esc(t.label + ": " + t.recent_share_pct + "% of recent reviews, " + t.prior_share_pct + "% earlier") + '">' +
        '<div class="fill" style="width:' + (100 * t.recent_share_pct / max) + '%"></div><div class="mark" style="left:' + (100 * t.prior_share_pct / max) + '%"></div></div>' +
        '<div class="theme-num">' + fix(t.recent_share_pct, 0) + "%" + (Math.abs(dlt) >= 1 ? ' <span class="delta shift" title="change in percentage points versus the earlier period">' + (dlt > 0 ? "+" : "−") + Math.abs(dlt).toFixed(0) + " pts</span>" : "") + "</div></div>";
    }).join("");
    return '<section class="block"><h2>What reviews are about</h2><p class="sub">Share of recent reviews touching each theme. A review can touch up to three themes. The figure on the right is the recent share and its change in percentage points.</p>' +
      '<div class="theme-legend"><span><i style="width:14px;height:10px;background:var(--accent);border-radius:2px"></i>Recent period</span><span><i style="width:2px;height:14px;background:var(--ink)"></i>Earlier period</span></div>' +
      '<div class="themes">' + rows + "</div></section>";
  }

  function trendBlock(s) {
    var pts = (s.series && s.series.points) || [];
    if (pts.length < 2) return "";
    var W = 1000, H = 280, L = 40, R = 16, T = 16, B = 34;
    var t0 = d(pts[0].date).getTime(), t1 = d(pts[pts.length - 1].date).getTime();
    var x = function (p) { return L + (W - L - R) * (t1 === t0 ? 0.5 : (d(p.date).getTime() - t0) / (t1 - t0)); };
    var y = function (v) { return T + (H - T - B) * (5 - v) / 4; };
    var maxC = Math.max.apply(null, pts.map(function (p) { return p.count; }));
    var bw = Math.max(2, Math.min(24, (W - L - R) / pts.length * 0.6));
    var g = "";
    [1, 2, 3, 4, 5].forEach(function (v) {
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--rule)" stroke-width="1"/>' +
        '<text x="' + (L - 10) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + "★</text>";
    });
    pts.forEach(function (p) {
      var hgt = (H - T - B) * 0.32 * p.count / maxC;
      g += '<rect x="' + (x(p) - bw / 2) + '" y="' + (H - B - hgt) + '" width="' + bw + '" height="' + hgt + '" fill="var(--accent)" opacity=".16"><title>' + p.count + " reviews</title></rect>";
    });
    var path = pts.map(function (p, i) { return (i ? "L" : "M") + x(p).toFixed(1) + " " + y(p.avg).toFixed(1); }).join(" ");
    g += '<path d="' + path + '" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>';
    pts.forEach(function (p) {
      g += '<circle cx="' + x(p) + '" cy="' + y(p.avg) + '" r="3.5" fill="var(--surface)" stroke="var(--accent)" stroke-width="2"><title>' + fmtDate(p.date, true) + ": " + p.avg + "★ from " + p.count + " reviews</title></circle>";
    });
    [0, Math.floor((pts.length - 1) / 2), pts.length - 1].forEach(function (i, k, arr) {
      if (k && arr[k] === arr[k - 1]) return;
      g += '<text x="' + x(pts[i]) + '" y="' + (H - 10) + '" text-anchor="' + (k === 0 ? "start" : k === 2 ? "end" : "middle") + '">' + fmtDate(pts[i].date, true) + "</text>";
    });
    var label = "Average rating per " + s.series.granularity + " from " + fmtDate(pts[0].date, true) + " to " + fmtDate(pts[pts.length - 1].date, true);
    return '<section class="block"><h2>Rating trend</h2><p class="sub">Average star rating per ' + esc(s.series.granularity) + " (line) and review volume (bars). History deepens with every refresh.</p>" +
      '<div class="chart"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(label) + '">' + g + "</svg></div></section>";
  }

  function vocBlock(ins) {
    var ev = ins.evidence_map;
    var pains = (ins.pain_points || []).map(function (x) {
      return '<div class="item"><div class="item-top"><h4>' + esc(x.title) + '</h4><span class="tag ' + esc(x.severity) + '">' + esc(x.severity) + ", " + esc((x.trend || "").toLowerCase()) + "</span></div><p>" + esc(x.insight) + "</p>" + quotes(ev, x.evidence) + "</div>";
    }).join("");
    var good = (ins.delights || []).map(function (x) {
      return '<div class="item"><h4>' + esc(x.title) + "</h4><p>" + esc(x.insight) + "</p>" + quotes(ev, x.evidence) + "</div>";
    }).join("");
    return '<section class="block"><h2>Voice of the customer</h2><p class="sub">The problems and delights behind the numbers, each backed by real reviews.</p>' +
      '<div class="voc"><div class="voc-col"><h3>Pain points</h3>' + pains + '</div><div class="voc-col"><h3>What customers love</h3>' + good + "</div></div></section>";
  }

  function coverageBlock(items) {
    if (!items || !items.length) return "";
    return '<section class="block"><h2>Recent coverage</h2><p class="sub">Latest news and community discussion, used as market context for the brief.</p><ul class="coverage">' +
      items.slice(0, 8).map(function (m) {
        return '<li><time datetime="' + esc(m.date) + '">' + fmtDate(m.date, true) + '</time><div><a href="' + esc(m.url) + '" target="_blank" rel="noopener">' + esc(m.title) +
          "</a> <span>" + esc(m.publisher || "") + (m.points ? ", " + m.points + " points" : "") + "</span></div></li>";
      }).join("") + "</ul></section>";
  }

  function wireTabs() {
    var list = main.querySelector('[role="tablist"]'); if (!list) return;
    var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
    function select(t) {
      tabs.forEach(function (b) {
        var on = b === t;
        b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
        document.getElementById(b.getAttribute("aria-controls")).hidden = !on;
      });
      t.focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { select(t); });
      t.addEventListener("keydown", function (e) {
        if (e.key === "ArrowRight") select(tabs[(i + 1) % tabs.length]);
        if (e.key === "ArrowLeft") select(tabs[(i - 1 + tabs.length) % tabs.length]);
      });
    });
  }

  // ---------- Method ----------
  function method() {
    document.title = "How it works | ProductPulse";
    main.innerHTML = '<article class="method"><h1>How it works</h1>' +
      "<p>ProductPulse is a small, fully automated insight pipeline. It runs on a schedule without anyone touching it, and costs a few dollars a month in AI usage.</p>" +
      "<h2>The pipeline</h2><ol class=\"steps\">" +
      "<li><b>Collect.</b> Every three days a scheduled GitHub Actions job pulls the most recent US App Store reviews for each product, its current App Store rating and version, competitor ratings, Google News headlines and Hacker News discussions.</li>" +
      "<li><b>Store.</b> Everything lands in a Supabase Postgres database. Reviews are de-duplicated, so history accumulates run after run.</li>" +
      "<li><b>Tag.</b> Claude Haiku tags each new review in batches: sentiment, up to three themes from a fixed product-specific taxonomy, any feature request, and any competitor named. A fixed taxonomy keeps counts comparable over time.</li>" +
      "<li><b>Measure.</b> Plain code computes every statistic: theme shares, recent versus earlier periods, ratings by app version and the trend line. The model never produces a number on its own.</li>" +
      "<li><b>Analyze.</b> Claude Sonnet receives those statistics, a code-selected sample of real review excerpts and the latest headlines, and writes the brief: an executive summary in Situation, Complication, Resolution form, a RICE-ranked backlog, feature requests framed as jobs to be done, and a strategy view with competitors and SWOT.</li>" +
      "<li><b>Verify.</b> Every citation is checked against the excerpts the model was shown. Unknown references are dropped, and quotes on the page are pulled from the database, not written by the model.</li>" +
      "<li><b>Publish.</b> The job exports the results and redeploys this site on GitHub Pages.</li></ol>" +
      "<h2>Cost control</h2><p>A new brief is only written when there is enough new evidence or the last one is about a week old. A monthly budget guard switches to a cheaper model, then pauses analysis, before spend can run away.</p>" +
      "<h2>Limitations</h2><ul>" +
      "<li>App Store reviewers are self-selected and skew toward strong opinions. These briefs describe what vocal customers say, not the whole user base.</li>" +
      "<li>Apple’s public feed only exposes the most recent reviews per app. For very popular apps that covers days, not months, so their trend lines grow as the history accumulates.</li>" +
      "<li>Only US English reviews are included. Android reviews are excluded because Google Play has no reliable free source.</li>" +
      "<li>RICE impact, confidence and effort are model estimates meant to start a team discussion, not replace one.</li></ul>" +
      "<h2>Stack</h2><p>GitHub Actions, Python, Supabase, the Claude API and a dependency-free static site on GitHub Pages.</p></article>";
  }

  function route(initial) {
    var h = location.hash || "";
    setNav(h === "#method" ? "#method" : h ? "" : "#");
    if (!h || h === "#") home();
    else if (h === "#method") method();
    else product(h.slice(1).replace(/[^a-z0-9-]/gi, ""));
    if (!initial) { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
  }
  window.addEventListener("hashchange", function () { route(false); });
  route(true);
})();
