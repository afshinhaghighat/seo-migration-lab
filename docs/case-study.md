# Case study: the Acme Outdoors relaunch

_A seeded demo. The interactive version with live numbers is at
[afshinhaghighat.github.io/seo-migration-lab/case-study](https://afshinhaghighat.github.io/seo-migration-lab/case-study/)._

![Case study page](images/case-study-v3.png)

## Constraints

- **Same domain, new structure.** `/shop/*.html` becomes `/gear/*`; the dated WordPress blog
  (`/blog/2019/packing-list/`) becomes `/journal/*`.
- **A static host.** Every move must be a `_redirects` rule, evaluated top to bottom, first match wins.
- **A prioritised inventory.** Sixteen entry paths, chosen from analytics and backlinks, must survive.
- **Intentional removals.** The discontinued Alpine 3P tent should answer `410 Gone`.
- **No experiments on production.** Prove the map against a fixture, then against staging with the production domain
  as an alias.

## What the first report found

`seo-migration-lab check -f fixtures/acme-outdoors -s initial --check-links` exits `1`: 6 failing, 4 warning, 6 passing.

| Old URL | Finding | Change |
| --- | --- | --- |
| `/sale.html` | Loop: `/deals → /offers/winter → /deals` (a leftover 302) | All three URLs now go straight to `/offers`. |
| `/shop/packs/summit-30.html` | Broken redirect to `/gear/pack/summit-30` (404) | Fixed the typo: `/gear/packs/summit-30`. |
| `/size-guide.html` | Missing redirect (404) | Added the rule. |
| `/shop/stoves/ember.html` | Wrong destination: the catch-all sends it to `/gear` | Added a specific rule above `/shop/stoves/*`. |
| `/blog/2021/trail-mix/` | Canonical still points at the old blog URL | Fixed the template's canonical. |
| `/stories/basecamp.html` | Destination is `noindex, nofollow` (from staging) | Removed the robots tag. |
| `/about-us.html` | Chain of 3 redirects | One hop to `/company/about`. |
| `/contact.html` | 302 instead of 301 | Changed to 301. |
| `/faq.html` | `/help` has no canonical | Added one. |
| `/shop/sleeping/down-quilt.html` | Destination links to `/gear/sleeping/liner` (404) | Link replaced. |

Two of the six failures (canonical and noindex) returned a healthy `200`: a status-code-only check would have passed
them.

## Evidence

`seo-migration-lab check -f fixtures/acme-outdoors -s repaired --check-links` exits `0`: 16 passing, no loops, longest
chain one redirect. Every destination has a self-referencing canonical. The automated version of this evidence lives in
[`test/fixture.test.ts`](../test/fixture.test.ts):

- the initial report identifies the broken `/shop/packs/summit-30.html` redirect, and the repaired report verifies it
  lands on `/gear/packs/summit-30` with that URL as its canonical;
- the loop fails the check and names `/deals` and `/offers/winter` as the cycle.

## Lessons

- Check page facts, not only status codes.
- Rule order matters in first-match files; specific rules above catch-alls.
- A fixture proves the map; a staging run with `--alias` proves the deployment.
