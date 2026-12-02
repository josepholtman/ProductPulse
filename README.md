# ProductPulse

Automated customer-insight briefs for five products (Partiful, Notability, WHOOP, Duolingo, Threads).

Every three days a GitHub Actions job:
1. Collects recent US App Store reviews, App Store ratings (product and competitors), Google News headlines and Hacker News stories.
2. Stores them in Supabase (Postgres).
3. Tags each new review with Claude Haiku (sentiment, themes from a fixed taxonomy, feature requests, competitor mentions).
4. Computes all statistics in code.
5. Writes a brief with Claude Sonnet: executive summary (SCR), RICE-ranked backlog, jobs-to-be-done, competitors, SWOT.
6. Verifies citations, exports JSON and deploys the static site to GitHub Pages.

A monthly budget guard limits AI spend. See the site's "How it works" page for methodology and limitations.

## Layout
- `pipeline/` Python pipeline (`run.py` entry point, `products.json` configuration)
- `site/` static website (no build step)
- `supabase/schema.sql` database tables
- `.github/workflows/pipeline.yml` schedule
- `tests/offline_test.py` end-to-end test with fake network, database and AI
