# Flash search QA, November 18, 2026

## Fixed UX issues

- SEARCH-UX-01: Removed the entire explanatory line about English and best matches. US-facing search does not need an instruction to use English. Keep this wording out of future search UI.
- SEARCH-UX-02: The search field stretched across the catalogue. Limit it to 420px on desktop and available width on smaller screens; reduce the input to 44px high while retaining a 44px clear-button target.

## Verified search behavior

| Query | Results |
| --- | --- |
| paper moth | 1, Bugs 28 |
| forest spirit | 8 related designs |
| blackwork chest tattoo | 6 chest floral designs |
| frog flowers | 0, no design matches both subjects |
| I want a frog tattoo | 0, sentence parsing is not implemented |
| I cannot upload my screenshot, please help | 0 |
| Where is my refund? | 0 |
| My payment failed and I need help | 0 |

## Known limitation, not changed in this UI cleanup

SEARCH-QUERY-01: This is a weighted keyword search, not a chatbot or general natural-language interpreter. All meaningful query tokens must match a design. Consequently, conversational requests such as “I want a frog tattoo” return no matches even though “frog” works. It does not send a message, create a support request, alter bookings, or invent an answer. Unrelated terms show the existing no-results message.

Future sentence support should deliberately extract design intent while retaining rejection of support/payment requests; simply ignoring every unknown word would create misleading matches. No broad algorithm change was requested in this test/compact-field update.

Regression cases cover multiword queries, support-style text, unrelated text, punctuation, markup, emoji, unsupported scripts, bounded long input, exact numbers, plural forms, aliases, filters, clearing and unchanged catalogue settings.
