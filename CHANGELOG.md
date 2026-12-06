# Changelog

## Unreleased

- Demo: refreshed color palette and typography (navy, ranking green and drop red with Lato).
- HTML report: cool neutral background and matching signal colors.
- Demo: icons now come from Lucide.

## 0.1.0 · 2026-12-04

First release.

- Redirect tracer with loop detection on the first repeated URL and a hop limit.
- Thirteen checks: loops, too many hops, broken and missing redirects, wrong targets, canonical mismatches,
  noindex, unexpected status, network errors, chains, temporary redirects, missing canonicals and broken links.
- `_redirects` parser and matcher with `:placeholders` and `*` splats; JSON rules.
- Inventory parser for CSV, JSON and plain text, plus `inventory` from an old site tree.
- Fixture loader with scenarios and site overlays, in-memory transport and `serve` command.
- Text, JSON, Markdown and self-contained HTML reports; request graph with cycles.
- Seeded `acme-outdoors` fixture, Astro demo with an in-browser lab, and a case study.
