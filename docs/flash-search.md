# Flash search

`app/flash-search-keywords.json` stores English associations by persistent design ID, not the gallery position or old catalog number. Add or adjust terms here without changing titles, prices, limits or booking references.

Weights are editorial relevance, not probabilities: 100 for a direct subject, 80 for a close association, 35 for a loose theme. Intermediate strengths are supported. Titles and flash-set names are also indexed. An exact title outranks related suggestions. Set aliases include Pennsylvania Deutsch/Dutch/German and Adventure Time/Times.

The ranker normalizes case, punctuation and common plurals, requires every query word to match, and sorts by weighted relevance. Prefix and one-character typo matching run only if there are no exact-word results, avoiding accidental matches such as cat/cartoon and moth/mother. Numeric queries use the current permanent visible number. Ties preserve the existing gallery order. An empty query restores the catalogue unchanged. Category and favorites filters apply before ranking.

Run `node tests/flash-search.mjs` for metadata coverage and ranking regressions. The catalogue regression test additionally protects every original setting and the Bugs-first ordering.
