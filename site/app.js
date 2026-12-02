(function () {
  "use strict";
  var main = document.getElementById("main");
  var CFG = window.PP_CONFIG || {};
  var owner = CFG.ownerName || "";
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var cache = {}, spy = null;

  document.querySelectorAll("[data-owner]").forEach(function (el) { el.textContent = owner; });
  document.querySelectorAll("[data-linkedin]").forEach(function (el) {
    if (CFG.linkedin) { el.href = CFG.linkedin; el.setAttribute("aria-label", owner + " on LinkedIn (opens in a new tab)"); }
  });

  // ---------- helpers ----------
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function load(url) {
    if (!cache[url]) {
      cache[url] = fetch(url, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
      cache[url].catch(function () { delete cache[url]; });
    }
    return cache[url];
  }
  function d(s) { return s ? new Date(String(s).length <= 10 ? s + "T00:00:00Z" : s) : null; }
  function fmtDate(s, yr) {
    var x = d(s); if (!x || isNaN(x)) return "";
    var o = { month: "short", day: "numeric", timeZone: "UTC" }; if (yr) o.year = "numeric";
    return x.toLocaleDateString("en-US", o);
  }
  function num(n) { return n == null ? "–" : Number(n).toLocaleString("en-US"); }
  function fix(n, k) { return n == null || isNaN(n) ? "–" : Number(n).toFixed(k == null ? 1 : k); }
  function stars(n) {
    n = Math.round(n || 0);
    return '<span class="stars" aria-label="' + n + ' out of 5 stars">' + "★★★★★".slice(0, n) + '<span aria-hidden="true">' + "★★★★★".slice(0, 5 - n) + "</span></span>";
  }
  function barcode(r, big) {
    if (!r || !r.length) return "";
    var hi = r.filter(function (x) { return x >= 4; }).length, lo = r.filter(function (x) { return x <= 2; }).length;
    var lab = "Last " + r.length + " reviews, oldest to newest: " + Math.round(100 * hi / r.length) + "% four or five stars, " + Math.round(100 * lo / r.length) + "% one or two stars";
    return '<div class="barcode' + (big ? " big" : "") + '" role="img" aria-label="' + esc(lab) + '">' + r.map(function (x, i) { return '<i class="r' + x + '"' + (big ? ' style="--i:' + i + '"' : "") + "></i>"; }).join("") + "</div>";
  }
  var legend = '<div class="legend" aria-hidden="true">' + [1, 2, 3, 4, 5].map(function (n) { return '<span><i class="r' + n + '"></i>' + n + "★</span>"; }).join("") + "</div>";

  // Count numbers up once when a page renders (a response to navigation).
  function countUp(root) {
    root.querySelectorAll("[data-count]").forEach(function (el) {
      var to = parseFloat(el.getAttribute("data-count")), dec = +el.getAttribute("data-dec") || 0, suf = el.getAttribute("data-suf") || "";
      if (isNaN(to)) return;
      var fmt = function (v) { return (dec ? v.toFixed(dec) : Math.round(v).toLocaleString("en-US")) + suf; };
      if (reduce) { el.firstChild.nodeValue = fmt(to); return; }
      var t0 = performance.now(), dur = 700;
      (function step(t) {
        var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        el.firstChild.nodeValue = fmt(to * e);
        if (p < 1) requestAnimationFrame(step);
      })(t0);
    });
  }
  // Run counters only when they scroll into view.
  var countObs = null;
  function countOnView(root) {
    if (countObs) countObs.disconnect();
    if (reduce || !("IntersectionObserver" in window)) { countUp(root); return; }
    countObs = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        countObs.unobserve(e.target);
        countUp({ querySelectorAll: function () { return [e.target]; } });
      });
    }, { threshold: 0.6 });
    root.querySelectorAll("[data-count]").forEach(function (el) {
      var dec = +el.getAttribute("data-dec") || 0, suf = el.getAttribute("data-suf") || "";
      el.firstChild.nodeValue = (dec ? (0).toFixed(dec) : "0") + suf;
      countObs.observe(el);
    });
  }

  // Sidebar: product directory and on-page sections.
  var currentSlug = null, dirData = null;
  function buildDirectory(products) {
    dirData = products;
    var dir = document.getElementById("side-dir");
    if (!dir) return;
    dir.innerHTML = products.map(function (p) {
      return '<a href="#' + esc(p.slug) + '" data-slug="' + esc(p.slug) + '" title="' + esc(p.name) + '">' + ring((p.barcode || []).slice(-60), 30) + '<span class="sd-name">' + esc(p.name) + '<small>' + esc(p.kind) + '</small></span><span class="sd-rate num">' + fix(p.app_store_rating) + "</span></a>";
    }).join("");
    markDir(currentSlug);
  }
  function markDir(slug) {
    document.querySelectorAll("#side-dir a").forEach(function (a) {
      if (a.getAttribute("data-slug") === slug) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }
  function setSections(slug, list) {
    var wrap = document.getElementById("side-sec-wrap"), nav = document.getElementById("side-sec");
    if (!wrap) return;
    if (!list) { wrap.hidden = true; nav.innerHTML = ""; return; }
    nav.innerHTML = '<span class="sec-ind" aria-hidden="true"></span>' + list.map(function (x) { return '<a href="#' + esc(slug) + "/" + x[0] + '" data-sec="' + x[0] + '">' + x[1] + "</a>"; }).join("");
    wrap.hidden = false;
  }

  function counter(value, dec, suf) {
    if (value == null || isNaN(value)) return "–";
    return '<span data-count="' + value + '" data-dec="' + (dec || 0) + '" data-suf="' + (suf || "") + '">' + (dec ? Number(value).toFixed(dec) : num(Math.round(value))) + (suf || "") + "</span>";
  }

  function setNav(h) {
    document.querySelectorAll(".side-nav a").forEach(function (a) {
      var target = a.getAttribute("href");
      var on = (target === "#method" && h === "#method") || (target === "#" && (h === "" || h === "#"));
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  // Review ring: one tick per review around a circle; length and color encode stars.
  function ring(ratings, size, label, sub) {
    if (!ratings || !ratings.length) return "";
    var small = size <= 40, c = 60, r0 = small ? 20 : 31, n = ratings.length, g = "";
    ratings.forEach(function (v, i) {
      var a = (i / n) * Math.PI * 2 - Math.PI / 2, len = small ? 8 + v * 6 : 4 + v * 4.6;
      var x1 = c + r0 * Math.cos(a), y1 = c + r0 * Math.sin(a), x2 = c + (r0 + len) * Math.cos(a), y2 = c + (r0 + len) * Math.sin(a);
      g += '<line class="t' + v + '" x1="' + x1.toFixed(2) + '" y1="' + y1.toFixed(2) + '" x2="' + x2.toFixed(2) + '" y2="' + y2.toFixed(2) + '" style="--i:' + i + '"/>';
    });
    var hi = ratings.filter(function (v) { return v >= 4; }).length;
    return '<div class="ring" style="width:' + size + 'px;height:' + size + 'px" role="img" aria-label="' + esc("Review ring: last " + n + " reviews, " + Math.round(100 * hi / n) + "% four or five stars") + '">' +
      '<svg viewBox="0 0 120 120" aria-hidden="true"><g class="ring-ticks">' + g + '</g><circle class="ring-core" cx="60" cy="60" r="' + (small ? 16 : 27) + '"/></svg>' +
      (label != null ? '<div class="ring-label"><b class="num">' + label + "</b>" + (sub ? "<span>" + esc(sub) + "</span>" : "") + "</div>" : "") + "</div>";
  }

  // Marquee of real customer quotes; duplicated once so the loop is seamless.
  function ticker(items, title) {
    items = (items || []).filter(function (q) { return q && q.text; });
    if (items.length < 2) return "";
    var one = items.map(function (q) {
      return '<span class="tk-item"><span class="tk-stars r' + Math.round(q.rating || 3) + '-t">' + "★".repeat(Math.round(q.rating || 0)) + "</span>“" + esc(q.text) + "”" + (q.who ? '<span class="tk-who">' + esc(q.who) + "</span>" : "") + "</span>";
    }).join("");
    var dur = Math.max(40, items.length * 9);
    return '<section class="ticker" aria-label="' + esc(title) + '"><div class="tk-label">' + esc(title) + '</div><div class="tk-viewport"><div class="tk-track" style="--dur:' + dur + 's">' + one + '<span aria-hidden="true" class="tk-dup">' + one + "</span></div></div></section>";
  }

  // From signal to decision: reviews -> top theme -> top pain -> top bet.
  function flowChain(s, ins) {
    // Follow one thread: the top pain point, its measured theme, and the best-ranked recommendation for that theme.
    var pain = (ins.pain_points || [])[0], recs = ins.recommendations || [];
    var bet = (pain && recs.filter(function (r) { return r.theme && r.theme === pain.theme; })[0]) || recs[0];
    var t = pain && pain.theme ? (s.themes || []).filter(function (x) { return x.key === pain.theme; })[0] : null;
    if (!t) t = (s.themes || []).filter(function (x) { return x.key !== "other"; }).sort(function (a, b) { return b.recent_share_pct - a.recent_share_pct; })[0];
    var nodes = [
      ["Signal", num(s.total_reviews) + " reviews", "collected and tagged"],
      t ? ["Pattern", t.label, fix(t.recent_share_pct, 0) + "% of recent reviews"] : null,
      pain ? ["Problem", pain.title, (pain.severity || "") + " severity"] : null,
      bet ? ["Decision", bet.title, "RICE " + (bet.rice == null ? "–" : fix(bet.rice, 1)) + ", " + (bet.horizon || "").toLowerCase()] : null
    ].filter(Boolean);
    return '<div class="chain">' + nodes.map(function (n, i) {
      return (i ? '<div class="chain-link" aria-hidden="true"><i></i></div>' : "") +
        '<div class="chain-node"><span class="chain-k">' + n[0] + "</span><b>" + esc(n[1]) + "</b><span class=\"chain-s\">" + esc(n[2]) + "</span></div>";
    }).join("") + "</div>";
  }

  // Impact vs effort matrix for the recommendations; bubble area tracks reach.
  function matrix(recs) {
    recs = (recs || []).filter(function (r) { return r.effort != null && r.impact != null; });
    if (!recs.length) return "";
    var W = 520, H = 340, L = 44, R = 16, T = 16, B = 40;
    var maxE = Math.max(6, Math.max.apply(null, recs.map(function (r) { return +r.effort; })) * 1.15);
    var x = function (e) { return L + (W - L - R) * Math.min(+e, maxE) / maxE; };
    var y = function (im) { return T + (H - T - B) * (1 - Math.min(+im, 3.6) / 3.6); };
    var midX = x(maxE / 2), midY = y(1.8);
    var g = '<rect class="mx-q win" x="' + L + '" y="' + T + '" width="' + (midX - L) + '" height="' + (midY - T) + '"/>';
    g += '<line class="mx-axis" x1="' + midX + '" x2="' + midX + '" y1="' + T + '" y2="' + (H - B) + '"/><line class="mx-axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + midY + '" y2="' + midY + '"/>';
    g += '<rect class="mx-frame" x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '"/>';
    [["Quick wins", L + 10, T + 20], ["Big bets", W - R - 10, T + 20, "end"], ["Fill-ins", L + 10, H - B - 10], ["Money pits", W - R - 10, H - B - 10, "end"]].forEach(function (q) {
      g += '<text class="mx-ql" x="' + q[1] + '" y="' + q[2] + '"' + (q[3] ? ' text-anchor="end"' : "") + ">" + q[0] + "</text>";
    });
    g += '<text class="mx-al" x="' + ((L + W - R) / 2) + '" y="' + (H - 10) + '" text-anchor="middle">Effort, person-months</text>';
    g += '<text class="mx-al" transform="translate(14 ' + ((T + H - B) / 2) + ') rotate(-90)" text-anchor="middle">Impact</text>';
    recs.forEach(function (r, i) {
      var rad = 9 + Math.sqrt(Math.max(+r.reach_pct || 1, 1)) * 2.2;
      g += '<g class="mx-pt" style="--d:' + (0.3 + i * 0.12) + 's"><circle cx="' + x(r.effort) + '" cy="' + y(r.impact) + '" r="' + rad + '"><title>' + esc(r.title + ": impact " + r.impact + ", effort " + r.effort + " person-months, reach " + r.reach_pct + "%") + "</title></circle>" +
        '<text x="' + x(r.effort) + '" y="' + (y(r.impact) + 4.5) + '" text-anchor="middle">' + (i + 1) + "</text></g>";
    });
    var key = '<ol class="mx-key">' + recs.map(function (r, i) { return '<li><span class="mx-n">' + (i + 1) + '</span><span><b>' + esc(r.title) + '</b><small>Impact ' + esc(r.impact) + ", effort " + esc(r.effort) + " mo, reach " + esc(r.reach_pct) + "%</small></span></li>"; }).join("") + "</ol>";
    return '<div class="panel lit matrix"><div class="mx-head"><h3>Impact versus effort</h3><p class="hint">Bubble size shows reach. The shaded corner is where quick wins live.</p></div><div class="mx-body"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Recommendations plotted by impact and effort">' + g + "</svg>" + key + "</div></div>";
  }

  // ---------- Home ----------
  function movingAvg(a, w) {
    return a.map(function (_, i) {
      var s = a.slice(Math.max(0, i - w + 1), i + 1);
      return s.reduce(function (x, y) { return x + y; }, 0) / s.length;
    });
  }
  function pulse(products) {
    var segs = products.filter(function (p) { return p.barcode && p.barcode.length > 8; });
    if (!segs.length) return "";
    var W = 1136, H = 150, gap = 28, top = 10, bot = 28;
    var segW = (W - gap * (segs.length - 1)) / segs.length;
    var y = function (v) { return top + (H - top - bot) * (5 - v) / 4; };
    var g = '<defs><linearGradient id="pg" x1="0" x2="1"><stop offset="0" stop-color="#8e6be8"/><stop offset="1" stop-color="#3e63dd"/></linearGradient></defs>';
    g += '<line class="base" x1="0" x2="' + W + '" y1="' + y(3) + '" y2="' + y(3) + '"/>';
    segs.forEach(function (p, k) {
      var pts = movingAvg(p.barcode, 9), x0 = k * (segW + gap);
      var path = pts.map(function (v, i) { return (i ? "L" : "M") + (x0 + segW * i / (pts.length - 1)).toFixed(1) + " " + y(v).toFixed(1); }).join(" ");
      var delay = 0.5 + k * 0.22;
      g += '<path id="seg' + k + '" class="seg" pathLength="1" d="' + path + '" style="--delay:' + delay + 's"/>';
      if (reduce) g += '<circle class="dot" r="3.5" cx="' + (x0 + segW) + '" cy="' + y(pts[pts.length - 1]) + '"/>';
      else g += '<circle class="dot" r="3.5" style="--delay:' + delay + 's"><animateMotion dur="1.6s" begin="' + delay + 's" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines=".16 1 .3 1"><mpath href="#seg' + k + '"/></animateMotion></circle>';
      g += '<text x="' + x0 + '" y="' + (H - 6) + '">' + esc(p.name) + "</text>";
    });
    return '<div class="panel lit pulse-panel rise" style="--d:.45s"><div class="pulse-head"><h2>The pulse</h2><span>Rolling average stars across each product’s most recent reviews</span></div>' +
      '<svg class="pulse-svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Rolling average star rating of the most recent reviews for each product">' + g + "</svg></div>";
  }

  function home() {
    document.title = "ProductPulse by " + owner;
    currentSlug = null; markDir(null); setSections(null, null);
    load("data/index.json").then(function (idx) {
      var P = idx.products;
      var total = P.reduce(function (a, p) { return a + (p.total_reviews || 0); }, 0);
      var briefs = P.filter(function (p) { return p.headline; }).length;
      var tiles = P.map(function (p) {
        return '<a class="tile" href="#' + esc(p.slug) + '"><div class="tile-top"><div><div class="tile-kind">' + esc(p.kind) + "</div><h3>" + esc(p.name) + "</h3></div>" +
          ring(p.barcode, 92, fix(p.app_store_rating), "App Store") + "</div>" +
          (p.headline ? '<p class="tile-head">' + esc(p.headline) + "</p>" : '<p class="tile-head pending">First brief arrives after the next refresh.</p>') +
          '<div class="tile-foot">' + (p.health ? '<span class="chip ' + esc(p.health) + '">' + esc(p.health) + "</span>" : "<span></span>") + '<span class="glass tile-cta">Open brief</span></div></a>';
      }).join("");
      tiles += '<a class="tile method" href="#method"><div class="tile-kind">Behind the scenes</div><h3>How the pipeline works</h3>' +
        "<p>Scheduled collection, AI tagging, code-computed statistics and verified citations, for a few dollars a month.</p><div class=\"tile-foot\"><span></span><span class=\"glass tile-cta\">See the method</span></div></a>";
      main.innerHTML =
        '<section class="hero"><div class="wrap">' +
        '<div class="eyebrow-line rise"><span class="live"></span>Live, refreshed ' + fmtDate(idx.generated_at, true) + "</div>" +
        '<h1 class="rise" style="--d:.08s">What customers are saying, and what to build next</h1>' +
        '<p class="hero-lede rise" style="--d:.18s">Every few days, ProductPulse reads the newest App Store reviews and news for five well-known products, then turns them into a clear, friendly brief: what people love, what frustrates them, and what the team could do about it.</p>' +
        '<div class="hero-actions rise" style="--d:.28s"><button type="button" class="glass primary" data-scroll="briefs">Explore the briefs</button><a class="glass" href="#method">How it works</a></div>' +
        '<p class="notice rise" style="--d:.34s" role="note"><b>Independent learning project.</b> ProductPulse is a personal portfolio project built to practice product analysis. It is not professional advice or a recommendation, and it is not affiliated with or endorsed by any company shown.</p>' +
        pulse(P) +
        '<div class="panel lit hero-stats rise" style="--d:.6s;padding:0"><div><b class="num">' + counter(total) + '</b><span>Reviews analyzed</span></div><div><b class="num">' + counter(P.length) + "</b><span>Products tracked</span></div>" +
        '<div><b class="num">' + counter(briefs) + '</b><span>AI briefs live</span></div><div><b class="num">3 days</b><span>Refresh cycle</span></div></div>' +
        "</div></section>" +
        ticker([].concat.apply([], P.map(function (p) { return (p.quotes || []).map(function (q) { return { text: q.text, rating: q.rating, who: p.name }; }); })), "Heard from customers") +
        '<div class="wrap"><div class="section-head" id="briefs"><div><h2>The briefs</h2><p>Each ring is a product’s last 120 reviews: one tick per review, longer and greener for more stars. Hover to spin it.</p></div>' + legend + "</div>" +
        '<div class="grid">' + tiles + "</div></div>";
      var sb = main.querySelector("[data-scroll]");
      if (sb) sb.addEventListener("click", function () { document.getElementById("briefs").scrollIntoView({ behavior: reduce ? "auto" : "smooth" }); });
      main.querySelectorAll(".tile").forEach(function (t) {
        t.addEventListener("pointermove", function (ev) { var r = t.getBoundingClientRect(); t.style.setProperty("--mx", (ev.clientX - r.left) + "px"); t.style.setProperty("--my", (ev.clientY - r.top) + "px"); });
      });
      reveal(main);
      countOnView(main);
    }).catch(function () {
      main.innerHTML = '<div class="wrap empty"><h1>No data yet</h1><p>The pipeline has not finished its first run. Briefs for all five products appear here automatically once it does.</p></div>';
    });
  }

  // ---------- Product ----------
  var SECTIONS = [["summary", "At a glance"], ["evidence", "By the numbers"], ["problems", "Highs and lows"], ["reviews", "Read reviews"], ["recommendations", "What to do next"], ["strategy", "Market view"], ["coverage", "In the news"]];

  // Small "What's this?" explainers for product-management jargon.
  function explain(label, text) {
    return '<details class="explain"><summary>' + esc(label) + "</summary><p>" + esc(text) + "</p></details>";
  }

  function product(slug) {
    Promise.all([load("data/" + slug + ".json"), load("data/index.json").catch(function () { return { products: [] }; })])
      .then(function (r) { renderProduct(r[0], r[1].products); })
      .catch(function () { main.innerHTML = '<div class="wrap empty"><h1>That brief does not exist</h1><p><a href="#">See all briefs</a></p></div>'; });
  }

  function quote(ev, ref) {
    var q = ev && ev[ref]; if (!q) return "";
    return '<blockquote class="q">“' + esc(q.text) + "”<footer>" + stars(q.rating) + " App Store review, " + fmtDate(q.date, true) + (q.version ? ", version " + esc(q.version) : "") + "</footer></blockquote>";
  }
  function quotes(ev, refs) {
    refs = (refs || []).filter(function (r) { return ev && ev[r]; });
    if (!refs.length) return "";
    var rest = refs.slice(1).map(function (r) { return quote(ev, r); }).join("");
    return quote(ev, refs[0]) + (rest ? '<details class="more"><summary>' + (refs.length - 1) + " more " + (refs.length === 2 ? "quote" : "quotes") + "</summary>" + rest + "</details>" : "");
  }
  function sec(id, title, sub, inner) {
    return '<section class="psec" id="' + id + '" aria-labelledby="' + id + '-h"><div class="psec-head"><h2 id="' + id + '-h">' + title + "</h2>" + (sub ? "<p>" + sub + "</p>" : "") + "</div>" + inner + "</section>";
  }

  function renderProduct(data, all) {
    var p = data.product, s = data.stats || {}, ins = data.insight, app = data.app_store || {};
    document.title = p.name + " brief | ProductPulse";
    var rec = s.recent || {}, pri = s.prior || {};
    var dl = rec.avg_rating != null && pri.avg_rating != null ? rec.avg_rating - pri.avg_rating : null;
    var delta = dl == null || Math.abs(dl) < 0.05 ? "" : '<span class="delta ' + (dl > 0 ? "up" : "down") + '">' + (dl > 0 ? "+" : "−") + Math.abs(dl).toFixed(2) + "</span>";

    var h = '<section class="phero"><div class="wrap"><div class="pkicker rise">Product brief, updated ' + fmtDate((ins && ins.created_at) || (data.app_store || {}).captured_at, true) + "</div>" +
      '<div class="ptitle rise" style="--d:.05s"><div><h1>' + esc(p.name) + '</h1><div class="pmeta">' + esc(String(p.company).replace(/\.$/, "")) + ". " + esc(p.kind) + ", " + esc(p.category.toLowerCase()) + '.</div></div><div class="pring">' + ring((s.barcode || []).slice(-180), 230, fix(app.avg_rating), "App Store rating") + "</div></div>";
    if (ins) {
      h += '<p class="phead rise" style="--d:.15s">' + esc(ins.headline) + "</p>";
      h += '<p class="ai-label rise" style="--d:.2s" role="note"><span aria-hidden="true">✦</span> AI-generated analysis of public reviews. Not verified by the company.</p>';
      if (ins.health) h += '<div class="phealth rise" style="--d:.25s"><span class="chip ' + esc(ins.health.status) + '">' + esc(ins.health.status) + "</span><span>" + esc(ins.health.rationale) + "</span></div>";
    }
    h += "</div></section>";

    if (ins && ins.evidence_map) h += ticker(Object.keys(ins.evidence_map).map(function (k) { var q = ins.evidence_map[k]; return { text: q.text.length > 170 ? q.text.slice(0, 168) + "…" : q.text, rating: q.rating }; }), "In their words");
    var visible = SECTIONS.filter(function (x) { return ins || ["evidence", "reviews", "coverage"].indexOf(x[0]) >= 0; });
    currentSlug = p.slug; markDir(p.slug); setSections(p.slug, visible);
    h += '<div class="wrap">';

    if (ins) h += sec("summary", "At a glance", "The three things worth knowing, and how the evidence leads to a decision.", summaryHtml(ins, s));

    // Evidence
    var ov = '<div class="kpis">' +
      kpi(counter(s.total_reviews), "Reviews analyzed" + (s.first_date ? " since " + fmtDate(s.first_date, true) : "")) +
      kpi(counter(rec.avg_rating, 2) + delta, "Average rating, recent period") +
      kpi(counter(app.avg_rating, 1), "App Store rating, " + num(app.rating_count) + " ratings") +
      kpi(counter(s.sentiment ? s.sentiment.neg : null, 0, "%"), "Reviews with negative sentiment") + "</div>";
    if (s.period_label) ov += '<p class="period">Recent period compares ' + esc(s.period_label) + ".</p>";
    ov += bigTrend(s) + '<div class="chart-pair">' + distChart(s) + donut(s) + "</div>" + themeDiverging(s) + releaseChart(s);
    if (s.barcode && s.barcode.length) ov += '<div class="panel lit strip"><h3>Every recent review at a glance</h3><p class="hint">One stripe per review, oldest on the left.</p>' + barcode(s.barcode, true) +
      '<div class="strip-cap"><span>Oldest of the last ' + s.barcode.length + "</span>" + legend + "<span>Newest</span></div></div>";
    h += sec("evidence", "By the numbers", "The raw picture before any opinions: how many reviews, how people rate the app, and what they talk about.", ov);

    if (ins) {
      h += sec("problems", "Highs and lows", "What frustrates customers, what they love, and what they keep asking for. Each card shows how often it comes up.", problemsHtml(ins));
      h += sec("reviews", "Read the reviews", "Hear it straight from customers. Filter by stars or topic, or search for a word. Reviews are shown word for word, without names.", reviewsHtml(data));
      h += sec("recommendations", "What to do next", "Suggested improvements, ordered by likely payoff, each with a simple way to test it first.", recsHtml(ins));
      h += sec("strategy", "Market view", "How the product compares with alternatives, and what is happening around it.", strategyHtml(ins, data));
    } else {
      h += sec("reviews", "Read the reviews", "Hear it straight from customers.", reviewsHtml(data));
      h += sec("summary", "The brief is being prepared", "Reviews are collected. The first AI brief is written on the next scheduled run.", "");
    }
    h += coverageHtml(data.coverage);
    if (ins) h += '<p class="prov">Brief written ' + fmtDate(ins.created_at, true) + " by " + esc(ins.model) + " from " + num(s.total_reviews) +
      ' reviews. Every number is computed by code, not the model. Quotes are verbatim review excerpts; the model can only cite reviews it was shown, and citations are checked before publishing. <a href="#method">How it works</a>.</p>';
    else h += '<p class="prov"></p>';
    h += "</div>";
    main.innerHTML = h;
    countOnView(main);
    wireChart();
    wireReviews(data);
    wireSpy(p.slug);
    reveal(main);
  }

  // ---------- Large charts ----------
  function bigTrend(s) {
    var pts = (s.series && s.series.points) || [];
    if (pts.length < 2) return '<div class="panel lit chart-card"><h3>Rating trend</h3><p class="hint">The trend appears once reviews span at least two ' + esc((s.series && s.series.granularity) || "day") + "s.</p></div>";
    var W = 1136, H = 400, L = 46, R = 16, T = 20, B = 40;
    var t0 = d(pts[0].date).getTime(), t1 = d(pts[pts.length - 1].date).getTime();
    var X = pts.map(function (p) { return L + (W - L - R) * (t1 === t0 ? 0.5 : (d(p.date).getTime() - t0) / (t1 - t0)); });
    var y = function (v) { return T + (H - T - B) * (5 - v) / 4; };
    var maxC = Math.max.apply(null, pts.map(function (p) { return p.count; }));
    var bw = Math.max(3, Math.min(26, (W - L - R) / pts.length * 0.6));
    var g = '<defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3e63dd" stop-opacity=".18"/><stop offset="1" stop-color="#3e63dd" stop-opacity="0"/></linearGradient></defs>';
    [1, 2, 3, 4, 5].forEach(function (v) { g += '<line class="grid-l" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 12) + '" y="' + (y(v) + 5) + '" text-anchor="end">' + v + "★</text>"; });
    pts.forEach(function (p, i) { var hh = (H - T - B) * 0.32 * p.count / maxC; g += '<rect class="vol grow" x="' + (X[i] - bw / 2) + '" y="' + (H - B - hh) + '" width="' + bw + '" height="' + hh + '" style="--i:' + i + '"/>'; });
    var line = pts.map(function (p, i) { return (i ? "L" : "M") + X[i].toFixed(1) + " " + y(p.avg).toFixed(1); }).join(" ");
    g += '<path class="area" d="' + line + " L" + X[X.length - 1].toFixed(1) + " " + (H - B) + " L" + X[0].toFixed(1) + " " + (H - B) + ' Z"/><path class="line" pathLength="1" d="' + line + '"/>';
    g += '<line class="cross" x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '"/><circle class="hot" r="6" cx="0" cy="0"/>';
    var ticks = [0, Math.round((pts.length - 1) / 3), Math.round(2 * (pts.length - 1) / 3), pts.length - 1];
    ticks.forEach(function (i, k) { if (k && i === ticks[k - 1]) return; g += '<text x="' + X[i] + '" y="' + (H - 12) + '" text-anchor="' + (k === 0 ? "start" : k === 3 ? "end" : "middle") + '">' + fmtDate(pts[i].date, true) + "</text>"; });
    var data = pts.map(function (p, i) { return [X[i], y(p.avg), p.date, p.avg, p.count]; });
    return '<div class="panel lit chart-card"><div class="cc-head"><div><h3>Rating trend</h3><p class="hint">Average stars per ' + esc(s.series.granularity) + " (line) and review volume (bars). Hover for detail.</p></div></div>" +
      '<div class="chart" data-pts=\'' + esc(JSON.stringify(data)) + '\' data-w="' + W + '"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc("Average rating per " + s.series.granularity) + '">' + g + '</svg><div class="ctip" aria-hidden="true"></div></div></div>';
  }

  function distChart(s) {
    var dist = s.rating_dist || {}, total = 0, k;
    for (k = 1; k <= 5; k++) total += dist[k] || 0;
    if (!total) return "";
    var W = 520, H = 300, B = 46, T = 30, bw = 64, gap = (W - 5 * bw) / 6;
    var max = Math.max.apply(null, [1, 2, 3, 4, 5].map(function (n) { return dist[n] || 0; })) || 1, g = "";
    [1, 2, 3, 4, 5].forEach(function (n, i) {
      var v = dist[n] || 0, hh = (H - T - B) * v / max, x = gap + i * (bw + gap);
      g += '<rect class="bar s' + n + ' grow" x="' + x + '" y="' + (H - B - hh) + '" width="' + bw + '" height="' + Math.max(hh, 1) + '" rx="3" style="--i:' + i * 6 + '"><title>' + v + " reviews</title></rect>";
      g += '<text class="bar-v" x="' + (x + bw / 2) + '" y="' + (H - B - hh - 10) + '" text-anchor="middle">' + Math.round(100 * v / total) + "%</text>";
      g += '<text x="' + (x + bw / 2) + '" y="' + (H - 16) + '" text-anchor="middle">' + n + "★</text>";
    });
    return '<div class="panel lit chart-card"><h3>Star distribution</h3><p class="hint">Share of the ' + num(total) + ' analyzed reviews at each rating.</p><div class="chart"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Star rating distribution">' + g + "</svg></div></div>";
  }

  function donut(s) {
    var se = s.sentiment || {};
    var parts = [["pos", "Positive", "var(--s5)"], ["neu", "Neutral", "var(--s3)"], ["neg", "Negative", "var(--s1)"]];
    var tot = (se.pos || 0) + (se.neu || 0) + (se.neg || 0);
    if (!tot) return "";
    var r = 92, C = 2 * Math.PI * r, off = 0, g = "";
    parts.forEach(function (p, i) {
      var len = C * (se[p[0]] || 0) / tot;
      g += '<circle class="arc" cx="130" cy="130" r="' + r + '" stroke="' + p[2] + '" stroke-dasharray="' + len.toFixed(1) + " " + (C - len).toFixed(1) + '" stroke-dashoffset="' + (-off).toFixed(1) + '" style="--i:' + i + '"/>';
      off += len;
    });
    var legendH = parts.map(function (p) { return '<li><i style="background:' + p[2] + '"></i><span>' + p[1] + '</span><b class="num">' + (se[p[0]] || 0) + "%</b></li>"; }).join("");
    return '<div class="panel lit chart-card"><h3>Sentiment</h3><p class="hint">How tagged reviews read, judged on the text rather than the stars.</p><div class="donut-wrap"><svg viewBox="0 0 260 260" role="img" aria-label="' + esc("Sentiment: " + se.pos + "% positive, " + se.neu + "% neutral, " + se.neg + "% negative") + '"><circle cx="130" cy="130" r="' + r + '" class="arc-bg"/>' + g +
      '<text x="130" y="128" text-anchor="middle" class="donut-big">' + (se.pos || 0) + '%</text><text x="130" y="154" text-anchor="middle" class="donut-sub">positive</text></svg><ul class="donut-legend">' + legendH + "</ul></div></div>";
  }

  function themeDiverging(s) {
    var th = (s.themes || []).filter(function (t) { return t.key !== "other"; }).sort(function (a, b) { return b.share_pct - a.share_pct; }).slice(0, 10);
    if (!th.length) return "";
    var rows = th.map(function (t) { return { t: t, neg: t.share_pct * t.neg_pct / 100, pos: t.share_pct * (t.pos_pct != null ? t.pos_pct : 100 - t.neg_pct) / 100 }; });
    var max = Math.max.apply(null, rows.map(function (r) { return Math.max(r.neg, r.pos); })) || 1;
    var W = 1136, rowH = 38, L = 250, R = 120, H = rows.length * rowH + 40, mid = L + (W - L - R) / 2, half = (W - L - R) / 2 - 8;
    var g = '<line class="mid" x1="' + mid + '" x2="' + mid + '" y1="0" y2="' + (H - 26) + '"/>';
    g += '<text x="' + (mid - 12) + '" y="' + (H - 6) + '" text-anchor="end">Negative reviews</text><text x="' + (mid + 12) + '" y="' + (H - 6) + '">Positive reviews</text>';
    rows.forEach(function (r, i) {
      var yy = i * rowH + 6, wn = half * r.neg / max, wp = half * r.pos / max, dl = r.t.recent_share_pct - r.t.prior_share_pct;
      g += '<text class="lbl" x="0" y="' + (yy + 19) + '">' + esc(r.t.label) + "</text>";
      g += '<rect class="neg growx-l" x="' + (mid - wn) + '" y="' + yy + '" width="' + Math.max(wn, 0.5) + '" height="22" rx="2" style="--i:' + i * 4 + '"><title>' + fix(r.neg, 1) + "% of reviews are negative about " + esc(r.t.label) + "</title></rect>";
      g += '<rect class="pos growx-r" x="' + mid + '" y="' + yy + '" width="' + Math.max(wp, 0.5) + '" height="22" rx="2" style="--i:' + i * 4 + '"><title>' + fix(r.pos, 1) + "% of reviews are positive about " + esc(r.t.label) + "</title></rect>";
      g += '<text class="v" x="' + (mid - wn - 8) + '" y="' + (yy + 16) + '" text-anchor="end">' + fix(r.neg, 0) + "%</text>";
      g += '<text class="v" x="' + (mid + wp + 8) + '" y="' + (yy + 16) + '">' + fix(r.pos, 0) + "%</text>";
      g += '<text class="tr-t" x="' + W + '" y="' + (yy + 16) + '" text-anchor="end">' + (Math.abs(dl) >= 1 ? (dl > 0 ? "↑ " : "↓ ") + Math.abs(dl).toFixed(0) + " pts" : "→ steady") + "</text>";
    });
    return '<div class="panel lit chart-card"><h3>Themes, split by sentiment</h3><p class="hint">Share of all tagged reviews that are negative (left) or positive (right) about each theme. The right column shows how the theme’s share of reviews moved in the recent period.</p>' +
      '<div class="chart"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Themes split into negative and positive review share">' + g + "</svg></div></div>";
  }

  function releaseChart(s) {
    var v = (s.versions || []).filter(function (x) { return x.count >= 3; }).slice(0, 8).reverse();
    if (v.length < 2) return "";
    var W = 1136, H = 300, L = 46, R = 16, T = 30, B = 52, slot = (W - L - R) / v.length, bw = Math.min(70, slot * 0.55);
    var y = function (r) { return T + (H - T - B) * (5 - r) / 4; }, g = "";
    [1, 2, 3, 4, 5].forEach(function (n) { g += '<line class="grid-l" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(n) + '" y2="' + y(n) + '"/><text x="' + (L - 12) + '" y="' + (y(n) + 5) + '" text-anchor="end">' + n + "★</text>"; });
    v.forEach(function (x, i) {
      var cx = L + slot * i + slot / 2, top = y(x.avg_rating || 1), prev = v[i - 1];
      var cls = prev && x.avg_rating - prev.avg_rating <= -0.2 ? "drop" : "ok";
      g += '<rect class="rel ' + cls + ' grow" x="' + (cx - bw / 2) + '" y="' + top + '" width="' + bw + '" height="' + (H - B - top) + '" rx="3" style="--i:' + i * 5 + '"><title>Version ' + esc(x.version) + ": " + fix(x.avg_rating, 2) + "★ from " + x.count + " reviews</title></rect>";
      g += '<text class="bar-v" x="' + cx + '" y="' + (top - 10) + '" text-anchor="middle">' + fix(x.avg_rating, 2) + "</text>";
      g += '<text x="' + cx + '" y="' + (H - 28) + '" text-anchor="middle">v' + esc(x.version) + '</text><text class="sm" x="' + cx + '" y="' + (H - 10) + '" text-anchor="middle">' + x.count + " reviews</text>";
    });
    return '<div class="panel lit chart-card"><h3>Release watch</h3><p class="hint">Average rating of reviews left on each app version, oldest to newest. Red marks a drop of 0.2 stars or more from the previous version, a likely regression.</p>' +
      '<div class="chart"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Average rating by app version">' + g + "</svg></div></div>";
  }

  // ---------- Reviews explorer ----------
  function reviewsHtml(data) {
    var rv = data.reviews || [];
    if (!rv.length) return '<div class="panel"><p class="hint" style="margin:0">Reviews appear after the next refresh.</p></div>';
    var labels = data.theme_labels || {}, used = {};
    rv.forEach(function (r) { (r.themes || []).forEach(function (t) { used[t] = (used[t] || 0) + 1; }); });
    var themeOpts = Object.keys(used).filter(function (t) { return t !== "other"; }).sort(function (a, b) { return used[b] - used[a]; })
      .map(function (t) { return '<option value="' + esc(t) + '">' + esc(labels[t] || t) + " (" + used[t] + ")</option>"; }).join("");
    return '<div class="rx" data-rx>' +
      '<div class="rx-bar panel lit">' +
      '<div class="rx-stars" role="group" aria-label="Filter by stars"><button type="button" class="glass on" data-star="0">All</button>' + [5, 4, 3, 2, 1].map(function (n) { return '<button type="button" class="glass" data-star="' + n + '">' + n + "★</button>"; }).join("") + "</div>" +
      '<label class="rx-field"><span>Theme</span><select data-theme><option value="">All themes</option>' + themeOpts + "</select></label>" +
      '<label class="rx-field"><span>Sort</span><select data-sort><option value="new">Newest first</option><option value="low">Lowest rating first</option><option value="high">Highest rating first</option></select></label>' +
      '<label class="rx-field rx-search"><span>Search</span><input type="search" data-q placeholder="Search review text"></label>' +
      "</div>" +
      '<p class="rx-count" data-rxcount aria-live="polite"></p><div class="rx-list" data-list></div>' +
      '<div class="rx-more"><button type="button" class="glass" data-more>Show more reviews</button></div></div>';
  }

  function wireReviews(data) {
    var root = main.querySelector("[data-rx]"); if (!root) return;
    var rv = data.reviews || [], labels = data.theme_labels || {}, state = { star: 0, theme: "", sort: "new", q: "", shown: 12 };
    var list = root.querySelector("[data-list]"), count = root.querySelector("[data-rxcount]"), more = root.querySelector("[data-more]");
    function card(r) {
      var chips = (r.themes || []).filter(function (t) { return t !== "other"; }).map(function (t) { return '<span class="rx-chip">' + esc(labels[t] || t) + "</span>"; }).join("");
      return '<article class="rx-card s' + r.rating + '"><header><span class="rx-st r' + r.rating + '-t">' + stars(r.rating) + '</span><time>' + fmtDate(r.date, true) + (r.version ? ", v" + esc(r.version) : "") + "</time></header>" +
        (r.title ? "<h4>" + esc(r.title) + "</h4>" : "") + "<p>“" + esc(r.text) + "”</p>" +
        (r.request ? '<p class="rx-ask"><b>Asks for</b> ' + esc(r.request) + "</p>" : "") + (chips ? '<div class="rx-chips">' + chips + "</div>" : "") + "</article>";
    }
    function draw() {
      var q = state.q.toLowerCase();
      var f = rv.filter(function (r) {
        return (!state.star || r.rating === state.star) && (!state.theme || (r.themes || []).indexOf(state.theme) >= 0) &&
          (!q || (r.title + " " + r.text).toLowerCase().indexOf(q) >= 0);
      });
      if (state.sort === "low") f = f.slice().sort(function (a, b) { return a.rating - b.rating || (b.date || "").localeCompare(a.date || ""); });
      if (state.sort === "high") f = f.slice().sort(function (a, b) { return b.rating - a.rating || (b.date || "").localeCompare(a.date || ""); });
      list.innerHTML = f.slice(0, state.shown).map(card).join("") || '<p class="hint">No reviews match these filters.</p>';
      count.textContent = "Showing " + Math.min(state.shown, f.length) + " of " + f.length + " matching reviews (" + rv.length + " most recent in total)";
      more.hidden = f.length <= state.shown;
    }
    root.querySelectorAll("[data-star]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.star = +b.getAttribute("data-star"); state.shown = 12;
        root.querySelectorAll("[data-star]").forEach(function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
        draw();
      });
    });
    root.querySelector("[data-theme]").addEventListener("change", function (e) { state.theme = e.target.value; state.shown = 12; draw(); });
    root.querySelector("[data-sort]").addEventListener("change", function (e) { state.sort = e.target.value; draw(); });
    var tmr; root.querySelector("[data-q]").addEventListener("input", function (e) { clearTimeout(tmr); tmr = setTimeout(function () { state.q = e.target.value.trim(); state.shown = 12; draw(); }, 150); });
    more.addEventListener("click", function () { state.shown += 12; draw(); });
    draw();
  }

  function kpi(big, label) { return '<div class="kpi"><b class="num">' + big + "</b><span>" + esc(label) + "</span></div>"; }

  function trendPanel(s) {
    var pts = (s.series && s.series.points) || [];
    if (pts.length < 2) return '<div class="panel lit"><h3>Rating trend</h3><p class="hint">The trend line appears once reviews span at least two ' + esc((s.series && s.series.granularity) || "day") + "s.</p></div>";
    var W = 640, H = 380, L = 34, R = 10, T = 14, B = 30;
    var t0 = d(pts[0].date).getTime(), t1 = d(pts[pts.length - 1].date).getTime();
    var X = pts.map(function (p) { return L + (W - L - R) * (t1 === t0 ? 0.5 : (d(p.date).getTime() - t0) / (t1 - t0)); });
    var y = function (v) { return T + (H - T - B) * (5 - v) / 4; };
    var maxC = Math.max.apply(null, pts.map(function (p) { return p.count; }));
    var bw = Math.max(2, Math.min(18, (W - L - R) / pts.length * 0.55));
    var g = "";
    [1, 2, 3, 4, 5].forEach(function (v) { g += '<line class="grid-l" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + "★</text>"; });
    pts.forEach(function (p, i) { var hh = (H - T - B) * 0.3 * p.count / maxC; g += '<rect class="vol" x="' + (X[i] - bw / 2) + '" y="' + (H - B - hh) + '" width="' + bw + '" height="' + hh + '" rx="2"/>'; });
    var line = pts.map(function (p, i) { return (i ? "L" : "M") + X[i].toFixed(1) + " " + y(p.avg).toFixed(1); }).join(" ");
    g += '<defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3e63dd" stop-opacity=".18"/><stop offset="1" stop-color="#3e63dd" stop-opacity="0"/></linearGradient></defs><path class="area" d="' + line + " L" + X[X.length - 1].toFixed(1) + " " + (H - B) + " L" + X[0].toFixed(1) + " " + (H - B) + ' Z"/><path class="line" pathLength="1" d="' + line + '"/>';
    g += '<line class="cross" x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '"/><circle class="hot" r="5" cx="0" cy="0"/>';
    [0, pts.length - 1].forEach(function (i, k) { g += '<text x="' + X[i] + '" y="' + (H - 8) + '" text-anchor="' + (k ? "end" : "start") + '">' + fmtDate(pts[i].date, true) + "</text>"; });
    var data = pts.map(function (p, i) { return [X[i], y(p.avg), p.date, p.avg, p.count]; });
    return '<div class="panel lit"><h3>Rating trend</h3><p class="hint">Average stars per ' + esc(s.series.granularity) + ", with review volume as bars. Hover or tap for detail.</p>" +
      '<div class="chart" data-pts=\'' + esc(JSON.stringify(data)) + '\' data-w="' + W + '"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' +
      esc("Average rating per " + s.series.granularity + " from " + fmtDate(pts[0].date, true) + " to " + fmtDate(pts[pts.length - 1].date, true)) + '">' + g + '</svg><div class="ctip" aria-hidden="true"></div></div></div>';
  }

  function wireChart() {
    main.querySelectorAll(".chart[data-pts]").forEach(function (c) {
      var pts = JSON.parse(c.getAttribute("data-pts")), W = +c.getAttribute("data-w");
      var svg = c.querySelector("svg"), tip = c.querySelector(".ctip"), cross = c.querySelector(".cross"), hot = c.querySelector(".hot");
      function show(ev) {
        var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) * W / r.width, best = pts[0];
        pts.forEach(function (p) { if (Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p; });
        cross.setAttribute("x1", best[0]); cross.setAttribute("x2", best[0]);
        hot.setAttribute("cx", best[0]); hot.setAttribute("cy", best[1]);
        tip.innerHTML = "<b>" + Number(best[3]).toFixed(2) + "★</b> from " + best[4] + " reviews<br>" + fmtDate(best[2], true);
        tip.style.left = (best[0] * r.width / W) + "px"; tip.style.top = (best[1] * r.height / svg.viewBox.baseVal.height) + "px";
        c.classList.add("active");
      }
      svg.addEventListener("pointermove", show);
      svg.addEventListener("pointerdown", show);
      svg.addEventListener("pointerleave", function () { c.classList.remove("active"); });
    });
  }

  function themesPanel(s) {
    var th = (s.themes || []).filter(function (t) { return t.key !== "other"; }).sort(function (a, b) { return b.recent_share_pct - a.recent_share_pct; }).slice(0, 8);
    if (!th.length) return '<div class="panel lit"><h3>What reviews are about</h3><p class="hint">Themes appear after reviews are tagged.</p></div>';
    var max = Math.max.apply(null, th.map(function (t) { return Math.max(t.recent_share_pct, t.prior_share_pct); })) || 1;
    return '<div class="panel lit"><h3>What reviews are about</h3><p class="hint">Share of recent reviews touching each theme, and the change in percentage points.</p>' +
      '<div class="theme-key"><span><i style="width:14px;height:8px;background:linear-gradient(90deg,var(--violet),var(--ice))"></i>Recent</span><span><i style="width:1px;height:12px;background:#fff;opacity:.6"></i>Earlier</span></div><div class="themes">' +
      th.map(function (t) {
        var dl = t.recent_share_pct - t.prior_share_pct;
        return '<div class="theme-row"><div class="theme-label" title="' + esc(t.label) + '">' + esc(t.label) + "<small>" + fix(t.avg_rating) + "★</small></div>" +
          '<div class="theme-val num">' + fix(t.recent_share_pct, 0) + "%" + (Math.abs(dl) >= 1 ? "<em>" + (dl > 0 ? "+" : "−") + Math.abs(dl).toFixed(0) + "</em>" : "") + "</div>" +
          '<div class="track" role="img" aria-label="' + esc(t.label + ": " + t.recent_share_pct + "% of recent reviews, " + t.prior_share_pct + "% earlier") + '"><div class="fill" style="--w:' + (100 * t.recent_share_pct / max) + '%"></div><div class="mark" style="left:' + (100 * t.prior_share_pct / max) + '%"></div></div></div>';
      }).join("") + "</div></div>";
  }

  // Code-computed theme stats shown on every item, so claims carry their own evidence.
  function statLine(st, extra) {
    if (!st && !extra) return "";
    var h = '<div class="stat-line">';
    if (st) {
      h += '<span><b class="num">' + fix(st.share_pct, 0) + "%</b> of recent reviews</span>";
      h += '<span class="tr ' + esc(st.trend) + '">' + esc(st.trend) + (st.trend !== "New" && Math.abs(st.delta_pts) >= 1 ? " " + (st.delta_pts > 0 ? "+" : "−") + Math.abs(st.delta_pts).toFixed(0) + " pts" : "") + "</span>";
      h += '<span><b class="num">' + fix(st.avg_rating, 1) + "★</b> average</span>";
    }
    return h + (extra || "") + "</div>";
  }

  function summaryHtml(ins, s) {
    var h = "";
    if (ins.takeaways && ins.takeaways.length) {
      h += '<ol class="takeaways">' + ins.takeaways.map(function (t) { return "<li><p>" + esc(t) + "</p></li>"; }).join("") + "</ol>";
    }
    h += '<h3 class="sub-h">From reviews to a decision</h3>' + flowChain(s, ins);
    h += '<h3 class="sub-h">The short version' + explain("What’s this?", "Written like a consulting summary: the situation today, the complication that makes it urgent, and the recommended resolution.") + "</h3>" + briefHtml(ins);
    var sm = ins.sample;
    if (sm) h += '<p class="period">Based on ' + num(sm.reviews) + " US App Store reviews (" + num(sm.tagged) + " tagged) from " + fmtDate(sm.from, true) + " to " + fmtDate(sm.to, true) + ". Recent period: " + esc(sm.period || "") + ".</p>";
    return h;
  }

  function releaseWatch(s) {
    var v = (s.versions || []).filter(function (x) { return x.count >= 3; }).slice(0, 6);
    if (v.length < 2) return "";
    var rows = v.map(function (x, i) {
      var prev = v[i + 1], dl = prev && x.avg_rating != null && prev.avg_rating != null ? x.avg_rating - prev.avg_rating : null;
      return "<tr><td class=\"name\">" + esc(x.version) + '</td><td class="num">' + (x.first_seen ? fmtDate(x.first_seen, true) : "–") + '</td><td class="num">' + num(x.count) +
        '</td><td><div class="rbar"><span class="num">' + fix(x.avg_rating, 2) + '</span><div class="rbar-t"><div class="rbar-f" style="--w:' + (x.avg_rating ? 100 * x.avg_rating / 5 : 0) + '%"></div></div></div></td><td class="num">' +
        (dl == null ? "–" : '<span class="delta ' + (dl >= 0.05 ? "up" : dl <= -0.05 ? "down" : "") + '">' + (dl > 0 ? "+" : dl < 0 ? "−" : "") + Math.abs(dl).toFixed(2) + "</span>") + "</td></tr>";
    }).join("");
    return '<div class="panel lit release"><h3>Release watch</h3><p class="hint">Average rating of reviews left on each app version. A drop after a release usually points to a regression.</p>' +
      '<div class="table-wrap"><table class="comp"><thead><tr><th scope="col">Version</th><th scope="col">First reviewed</th><th scope="col">Reviews</th><th scope="col">Average rating</th><th scope="col">Change vs prior</th></tr></thead><tbody>' + rows + "</tbody></table></div></div>";
  }

  function problemsHtml(ins) {
    var ev = ins.evidence_map, h = "";
    var pains = (ins.pain_points || []).map(function (x) {
      var trend = x.stats ? "" : (x.trend ? ", " + esc(x.trend.toLowerCase()) : "");
      return '<article class="item"><div class="item-top"><h4>' + esc(x.title) + '</h4><span class="sev ' + esc(x.severity) + '">' + esc(x.severity) + " severity" + trend + "</span></div>" +
        statLine(x.stats) + "<p>" + esc(x.insight) + "</p>" + (x.root_cause ? '<p class="cause"><b>Likely cause</b> ' + esc(x.root_cause) + "</p>" : "") + quotes(ev, x.evidence) + "</article>";
    }).join("");
    h += '<h3 class="sub-h">What frustrates customers</h3><div class="stack-list">' + pains + "</div>";
    var good = (ins.delights || []).map(function (x) {
      return '<article class="item"><h4>' + esc(x.title) + "</h4>" + statLine(x.stats) + "<p>" + esc(x.insight) + "</p>" + quotes(ev, x.evidence) + "</article>";
    }).join("");
    if (good) h += '<h3 class="sub-h">What customers love</h3><div class="pair">' + good + "</div>";
    var reqs = ins.request_clusters || (ins.feature_requests || []).map(function (f) { return { title: f.title, jtbd: f.jtbd, demandText: f.demand, evidence: f.evidence }; });
    if (reqs.length) {
      h += '<h3 class="sub-h">What customers are asking for' + explain("What’s a job to be done?", "Each request is rewritten as the goal behind it: when [situation], I want to [action], so I can [outcome]. It keeps the focus on the need, not a specific feature.") + '</h3><div class="pair">' + reqs.map(function (c) {
        var dem = c.demand != null ? '<span class="demand-n"><b class="num">' + c.demand + "</b> " + (c.demand === 1 ? "review asks" : "reviews ask") + "</span>" : "";
        return '<article class="item req"><div class="item-top"><h4>' + esc(c.title) + "</h4>" + dem + "</div>" + statLine(c.stats) + '<p class="job">' + esc(c.jtbd) + "</p>" +
          (c.examples && c.examples.length ? '<ul class="asks">' + c.examples.map(function (e) { return "<li>“" + esc(e) + "”</li>"; }).join("") + "</ul>" : "") +
          (c.demandText ? '<p class="period">' + esc(c.demandText) + "</p>" : "") + quotes(ev, c.evidence) + "</article>";
      }).join("") + "</div>";
    }
    return h;
  }

  function recsHtml(ins) {
    var ev = ins.evidence_map;
    var h = '<p class="rice-note">Ordered by a RICE score ' + explain("How is this scored?", "RICE = reach × impact × confidence ÷ effort. Reach is how many reviews mention the problem (measured from the data). Impact, confidence and effort are estimates meant to start a team conversation, not settle it.") + "</p>";
    h += matrix(ins.recommendations);
    h += (ins.recommendations || []).map(function (r, i) {
      var reachNote = r.reach_source === "estimated" ? " (est.)" : "";
      return '<details class="rec"' + (i === 0 ? " open" : "") + "><summary>" +
        '<span class="rank">' + (i + 1) + '</span><span class="rice num">' + (r.rice == null ? "–" : fix(r.rice, 1)) + "<small>RICE score</small></span>" +
        '<div><div class="rec-title">' + esc(r.title) + '</div><div class="rec-prob">' + esc(r.problem) + "</div></div>" +
        '<span class="horizon ' + esc(r.horizon) + '">' + esc(r.horizon) + '</span><span class="caret" aria-hidden="true"></span></summary>' +
        '<div class="rec-body"><div><h4>Proposal</h4><p>' + esc(r.proposal) + "</p></div>" +
        '<div class="rice-parts"><div><span>Reach' + reachNote + "</span><b>" + fix(r.reach_pct, 0) + "%</b></div><div><span>Impact</span><b>" + esc(r.impact) + "</b></div><div><span>Confidence</span><b>" +
        Math.round((r.confidence || 0) * 100) + "%</b></div><div><span>Effort</span><b>" + esc(r.effort) + " mo</b></div></div>" +
        (r.hypothesis || r.validation ? '<div class="two"><div><h4>Hypothesis</h4><p>' + esc(r.hypothesis || "–") + "</p></div><div><h4>Validate before building</h4><p>" + esc(r.validation || "–") + "</p></div></div>" : "") +
        '<div class="two"><div><h4>Success metric</h4><p>' + esc(r.success_metric) + "</p></div><div><h4>Risk or trade-off</h4><p>" + esc(r.risks) + "</p></div></div>" +
        quotes(ev, r.evidence) + "</div></details>";
    }).join("");
    var oq = ins.open_questions || [], wm = ins.watch_metrics || [];
    if (oq.length || wm.length) {
      h += '<div class="pair next-steps">';
      if (oq.length) h += '<div class="panel lit"><h3>Questions to ask customers next</h3><ul class="qlist">' + oq.map(function (q) { return "<li>" + esc(q) + "</li>"; }).join("") + "</ul></div>";
      if (wm.length) h += '<div class="panel lit"><h3>Metrics to watch</h3><ul class="qlist">' + wm.map(function (q) { return "<li>" + esc(q) + "</li>"; }).join("") + "</ul></div>";
      h += "</div>";
    }
    return h;
  }

  function briefHtml(ins) {
    var e = ins.executive_brief || {};
    var h = '<div class="scr"><div><h3>Situation</h3><p>' + esc(e.situation) + "</p></div><div><h3>Complication</h3><p>" + esc(e.complication) + "</p></div><div><h3>Resolution</h3><p>" + esc(e.resolution) + "</p></div></div>";
    if (e.top_actions && e.top_actions.length) h += '<div class="panel lit actions"><h3>Do next</h3><ol>' + e.top_actions.map(function (a) { return "<li><span>" + esc(a) + "</span></li>"; }).join("") + "</ol></div>";
    if (ins.changes_since_last && ins.changes_since_last.length) h += '<div class="changes"><b>Changed since the previous brief</b><ul>' + ins.changes_since_last.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") + "</ul></div>";
    return h;
  }

  function backlogHtml(ins) {
    var ev = ins.evidence_map;
    var h = '<p class="rice-note">RICE = reach × impact × confidence ÷ effort. Reach is the share of reviews touching the problem, taken from the data. Impact, confidence and effort are the model’s estimates, meant to start a team discussion.</p>';
    h += matrix(ins.recommendations);
    h += (ins.recommendations || []).map(function (r, i) {
      return '<details class="rec"' + (i === 0 ? " open" : "") + "><summary>" +
        '<span class="rank">' + (i + 1) + '</span><span class="rice num">' + (r.rice == null ? "–" : fix(r.rice, 1)) + "<small>RICE score</small></span>" +
        '<div><div class="rec-title">' + esc(r.title) + '</div><div class="rec-prob">' + esc(r.problem) + "</div></div>" +
        '<span class="horizon ' + esc(r.horizon) + '">' + esc(r.horizon) + '</span><span class="caret" aria-hidden="true"></span></summary>' +
        '<div class="rec-body"><div><h4>Proposal</h4><p>' + esc(r.proposal) + "</p></div>" +
        '<div class="rice-parts"><div><span>Reach</span><b>' + esc(r.reach_pct) + "%</b></div><div><span>Impact</span><b>" + esc(r.impact) + "</b></div><div><span>Confidence</span><b>" +
        Math.round((r.confidence || 0) * 100) + "%</b></div><div><span>Effort</span><b>" + esc(r.effort) + " mo</b></div></div>" +
        '<div class="two"><div><h4>Success metric</h4><p>' + esc(r.success_metric) + "</p></div><div><h4>Risk or trade-off</h4><p>" + esc(r.risks) + "</p></div></div>" +
        quotes(ev, r.evidence) + "</div></details>";
    }).join("");
    if (ins.feature_requests && ins.feature_requests.length) {
      h += '<h3 class="sub-h">Jobs to be done</h3><div class="jtbd">' + ins.feature_requests.map(function (f) {
        return '<div class="panel"><h3>' + esc(f.title) + '</h3><p class="job">' + esc(f.jtbd) + '</p><p class="demand">' + esc(f.demand) + "</p></div>";
      }).join("") + "</div>";
    }
    return h;
  }

  function strategyHtml(ins, data) {
    var st = ins.strategy || {}, h = "";
    if (st.positioning) h += '<p class="positioning">' + esc(st.positioning) + "</p>";
    var obs = {};
    (st.competitors || []).forEach(function (c) { obs[(c.name || "").toLowerCase()] = c; });
    var rows = (data.competitors || []).slice().sort(function (a, b) { return (b.rating_count || 0) - (a.rating_count || 0); });
    var app = data.app_store || {};
    var bar = function (v) { return '<div class="rbar"><span class="num">' + fix(v, 2) + '</span><div class="rbar-t"><div class="rbar-f" style="--w:' + (v ? 100 * v / 5 : 0) + '%"></div></div></div>'; };
    h += '<h3 class="sub-h">Competitive set</h3><div class="panel table-wrap"><table class="comp"><thead><tr><th scope="col">App</th><th scope="col">App Store rating</th><th scope="col">Ratings</th><th scope="col">What the evidence says</th></tr></thead><tbody>';
    h += '<tr class="self"><td class="name">' + esc(data.product.name) + "</td><td>" + bar(app.avg_rating) + '</td><td class="num">' + num(app.rating_count) + '</td><td class="obs"></td></tr>';
    var shown = {};
    rows.forEach(function (c) {
      var k = (c.competitor_name || "").toLowerCase(), o = obs[k]; shown[k] = 1;
      h += '<tr><td class="name">' + esc(c.competitor_name) + "</td><td>" + bar(c.avg_rating) + '</td><td class="num">' + num(c.rating_count) + '</td><td class="obs">' + (o ? esc(o.observation) + " " + esc(o.implication || "") : "") + "</td></tr>";
    });
    (st.competitors || []).forEach(function (c) {
      if (shown[(c.name || "").toLowerCase()]) return;
      h += '<tr><td class="name">' + esc(c.name) + '</td><td>–</td><td>–</td><td class="obs">' + esc(c.observation) + " " + esc(c.implication || "") + "</td></tr>";
    });
    h += "</tbody></table></div>";
    var swot = st.swot || {};
    var q = [["strengths", "Strengths", "var(--s5)"], ["weaknesses", "Weaknesses", "var(--s1)"], ["opportunities", "Opportunities", "var(--ice)"], ["threats", "Threats", "var(--s3)"]];
    h += '<h3 class="sub-h">SWOT</h3><div class="swot">' + q.map(function (k) {
      return '<div class="panel" style="--k:' + k[2] + '"><h3>' + k[1] + "</h3><ul>" + (swot[k[0]] || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul></div>";
    }).join("") + "</div>";
    if (st.market_signals && st.market_signals.length) {
      var nm = ins.news_map || {};
      h += '<h3 class="sub-h">Market signals</h3><div class="signals">' + st.market_signals.map(function (m) {
        var src = (m.refs || []).map(function (r) { var n = nm[r]; return n ? '<a href="' + esc(n.url) + '" target="_blank" rel="noopener">' + esc(n.publisher || "Source") + "</a>" : ""; }).filter(Boolean).join(", ");
        return '<div class="panel"><p>' + esc(m.signal) + '</p><p class="imp">' + esc(m.implication) + "</p>" + (src ? '<p class="src">Source: ' + src + "</p>" : "") + "</div>";
      }).join("") + "</div>";
    }
    return h;
  }

  function vocHtml(ins) {
    var ev = ins.evidence_map;
    var pains = (ins.pain_points || []).map(function (x) {
      return '<div class="item"><div class="item-top"><h4>' + esc(x.title) + '</h4><span class="sev ' + esc(x.severity) + '">' + esc(x.severity) + (x.trend ? ", " + esc(x.trend.toLowerCase()) : "") + "</span></div><p>" + esc(x.insight) + "</p>" + quotes(ev, x.evidence) + "</div>";
    }).join("");
    var good = (ins.delights || []).map(function (x) { return '<div class="item"><h4>' + esc(x.title) + "</h4><p>" + esc(x.insight) + "</p>" + quotes(ev, x.evidence) + "</div>"; }).join("");
    return '<div class="voc"><div class="voc-col" style="--k:var(--s1)"><h3>Pain points</h3>' + pains + '</div><div class="voc-col" style="--k:var(--s5)"><h3>What customers love</h3>' + good + "</div></div>";
  }

  function coverageHtml(items) {
    var inner = items && items.length ? '<div class="panel"><ul class="coverage">' + items.slice(0, 8).map(function (m) {
      return '<li><time datetime="' + esc(m.date) + '">' + fmtDate(m.date, true) + '</time><div><a href="' + esc(m.url) + '" target="_blank" rel="noopener">' + esc(m.title) + '</a><span class="pub">' + esc(m.publisher || "") + (m.points ? ", " + m.points + " points" : "") + "</span></div></li>";
    }).join("") + "</ul></div>" : '<div class="panel"><p class="hint" style="margin:0">No recent coverage found.</p></div>';
    return sec("coverage", "In the news", "Recent articles and discussions about the product.", inner);
  }

  // Highlight the section in view; links use #slug/section so the router can scroll to them.
  function wireSpy(slug) {
    if (spy) spy.disconnect();
    var links = {};
    document.querySelectorAll("#side-sec a").forEach(function (a) { links[a.getAttribute("data-sec")] = a; });
    var ind = document.querySelector("#side-sec .sec-ind");
    function mark(a) {
      Object.keys(links).forEach(function (k) { links[k].classList.toggle("on", links[k] === a); });
      if (ind && a) { ind.style.transform = "translateY(" + a.offsetTop + "px)"; ind.style.height = a.offsetHeight + "px"; }
    }
    spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        if (links[e.target.id]) mark(links[e.target.id]);
      });
    }, { rootMargin: "-30% 0px -60% 0px" });
    wireSpy.refresh = function () { var a = document.querySelector("#side-sec a.on"); if (a) mark(a); };
    var first = links.summary || links.evidence;
    if (first) mark(first);
    if (wireSpy.onScroll) window.removeEventListener("scroll", wireSpy.onScroll);
    wireSpy.onScroll = function () {
      if (window.scrollY < 250 && first) mark(first);
    };
    window.addEventListener("scroll", wireSpy.onScroll, { passive: true });
    main.querySelectorAll(".psec").forEach(function (s) { spy.observe(s); });
  }

  // ---------- Method ----------
  function method() {
    document.title = "How it works | ProductPulse";
    currentSlug = null; markDir(null); setSections(null, null);
    var steps = [
      ["Collect", "A scheduled GitHub Actions job pulls recent US App Store reviews, App Store ratings for each product and its competitors, Google News headlines and Hacker News stories."],
      ["Store", "Everything lands in Supabase Postgres. Reviews are de-duplicated, so history accumulates with every run."],
      ["Tag", "Claude Haiku tags new reviews in batches: sentiment, up to three themes from a fixed taxonomy, feature requests and competitor mentions."],
      ["Measure", "Plain code computes every statistic: theme shares, recent versus earlier periods, ratings by version and the trend line."],
      ["Analyze", "Claude Sonnet turns those statistics, code-selected review excerpts and headlines into a brief: SCR summary, RICE backlog, jobs to be done, competitors and SWOT."],
      ["Verify", "Every citation is checked against the excerpts the model was shown. Quotes on the page come from the database, never from the model."],
      ["Publish", "Results are exported as JSON and this static site redeploys on GitHub Pages."],
      ["Guard costs", "Briefs are rewritten at most every nine days, and a monthly budget cap switches to a cheaper model, then pauses AI calls."]
    ];
    main.innerHTML = '<section class="mhero"><div class="wrap"><h1 class="rise">How ProductPulse works</h1><p class="rise" style="--d:.12s">A small, fully automated insight pipeline. It runs on a schedule without anyone touching it and costs under two dollars a month in AI usage.</p></div></section>' +
      '<div class="wrap"><ol class="flow">' + steps.map(function (s) { return "<li><h3>" + s[0] + "</h3><p>" + s[1] + "</p></li>"; }).join("") + "</ol>" +
      '<div class="mcols"><div class="panel"><h3>Limitations</h3><ul>' +
      "<li>App Store reviewers are self-selected and skew toward strong opinions. Briefs describe what vocal customers say, not the whole user base.</li>" +
      "<li>Apple’s public feed only exposes each app’s most recent reviews. For very popular apps that covers days, so trend lines grow as history accumulates.</li>" +
      "<li>For high-volume apps, themes come from a tagged sample of the newest reviews to keep costs low.</li>" +
      "<li>Only US English reviews are included. Google Play has no reliable free source.</li>" +
      "<li>RICE impact, confidence and effort are model estimates meant to start a discussion, not replace one.</li></ul></div>" +
      '<div class="panel"><h3>Stack</h3><p>Python pipeline on GitHub Actions, Supabase for storage, the Claude API for tagging and analysis, and a dependency-free static site on GitHub Pages.</p>' +
      '<div class="stack"><span>GitHub Actions</span><span>Python</span><span>Supabase</span><span>Claude Haiku</span><span>Claude Sonnet</span><span>GitHub Pages</span></div>' +
      '<p style="margin-top:18px;color:var(--muted)">Built by <a href="' + esc(CFG.linkedin || "#") + '" target="_blank" rel="noopener">' + esc(owner) + "</a>.</p></div></div></div>";
    reveal(main);
  }

  // Fade and lift content in as it scrolls into view; siblings are staggered.
  var revealObs = null;
  function reveal(root) {
    if (revealObs) revealObs.disconnect();
    if (reduce || !("IntersectionObserver" in window)) return;
    var nodes = root.querySelectorAll(".psec-head, .kpis, .overview-grid > .panel, .chart-card, .rx-bar, .stat-line, .sub-h, .strip, .scr, .chain, .matrix, .ticker, .takeaways > li, .release, .next-steps > .panel, .actions, .rec, .jtbd > .panel, .positioning, .table-wrap, .swot, .signals > .panel, .item, .coverage, .tile, .section-head, .flow, .mcols > .panel");
    nodes.forEach(function (n) {
      var sib = Array.prototype.indexOf.call(n.parentNode.children, n);
      n.classList.add("reveal");
      n.style.setProperty("--d", Math.min(sib, 6) * 0.07 + "s");
    });
    revealObs = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); revealObs.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    nodes.forEach(function (n) { revealObs.observe(n); });
  }

  // ---------- Router ----------
  function route(initial) {
    var h = location.hash || "", parts = h.slice(1).split("/");
    setNav(h);
    document.body.classList.remove("side-open");
    var mb = document.querySelector(".menu-btn"); if (mb) mb.setAttribute("aria-expanded", "false");
    if (spy && parts[0] !== currentSlug) { spy.disconnect(); spy = null; }
    if (!parts[0]) { home(); }
    else if (parts[0] === "method") { method(); }
    else {
      var slug = parts[0].replace(/[^a-z0-9-]/gi, ""), target = parts[1];
      var same = currentSlug === slug && document.getElementById("summary") || (currentSlug === slug && document.getElementById("evidence"));
      if (same && target) { var el = document.getElementById(target); if (el) el.scrollIntoView({ behavior: reduce ? "auto" : "smooth" }); return; }
      product(slug);
      if (target) setTimeout(function () { var el = document.getElementById(target); if (el) el.scrollIntoView(); }, 300);
    }
    if (!initial && !(parts[1])) { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
  }
  window.addEventListener("hashchange", function () { route(false); });
  load("data/index.json").then(function (idx) { buildDirectory(idx.products); }).catch(function () {});
  // Sidebar starts collapsed; remember if the visitor expands it.
  var sideToggle = document.querySelector(".side-toggle");
  function setSide(open) {
    document.body.classList.toggle("side-collapsed", !open);
    if (sideToggle) { sideToggle.setAttribute("aria-expanded", open); sideToggle.title = open ? "Collapse menu" : "Expand menu"; }
    document.querySelectorAll(".side-nav a, .li-btn").forEach(function (a) { if (open) a.removeAttribute("title"); else a.title = a.getAttribute("data-tip") || ""; });
    if (open && wireSpy.refresh) setTimeout(wireSpy.refresh, 380);
  }
  var pref = null; try { pref = localStorage.getItem("pp-side"); } catch (e) {}
  setSide(pref === "open");
  if (sideToggle) sideToggle.addEventListener("click", function () {
    var open = document.body.classList.contains("side-collapsed");
    setSide(open);
    try { localStorage.setItem("pp-side", open ? "open" : "closed"); } catch (e) {}
  });
  var menuBtn = document.querySelector(".menu-btn");
  if (menuBtn) menuBtn.addEventListener("click", function () {
    var open = document.body.classList.toggle("side-open");
    menuBtn.setAttribute("aria-expanded", open);
  });

  // Scroll-linked motion: reading progress, gentle parallax on hero elements and the light fields.
  var bar = document.querySelector(".progress i"), aur = document.querySelector(".aurora"), ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY, max = document.documentElement.scrollHeight - window.innerHeight;
    if (bar) bar.style.transform = "scaleX(" + (max > 0 ? Math.min(1, y / max) : 0) + ")";
    if (reduce) return;
    if (aur) aur.style.transform = "translateY(" + Math.max(-y * 0.06, -280) + "px)";
    var hero = main.querySelector(".hero > .wrap, .phero > .wrap, .mhero > .wrap");
    if (hero && y < 900) { hero.style.transform = "translateY(" + y * 0.12 + "px)"; hero.style.opacity = Math.max(0.2, 1 - y / 900); }
    var pr = main.querySelector(".pring .ring");
    if (pr && y < 1000) pr.style.transform = "rotate(" + y * 0.08 + "deg) scale(" + (1 - Math.min(y, 600) / 3000) + ")";
  }
  window.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  route(true);
})();
