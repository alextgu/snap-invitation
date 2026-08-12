# Snap Invitation — Product Directions

The prototype validates one loop: card in chat -> 5-second private survey ->
overlap heatmap -> lock. Directions below build on that loop.

## 1. Wedge: where does the card live?

- **Link-first (lowest friction).** A URL with rich preview (OG image showing
  emoji + title + "3 answered"). Works in every chat app, no install. This is
  the obvious v1: Next.js + KV, link unfurls like a Partiful/Spotify card.
- **iMessage / WhatsApp native.** iMessage app extension or WhatsApp Flows =
  card is interactive inside the thread. Highest polish, highest platform cost.
- **Discord/Slack/Telegram bot.** `/snap Banff day trip` posts the card;
  responses via buttons + modal. Great for existing communities; scheduling
  inside servers is a real, underserved pain.

## 2. The private-answer insight (the moat)

The killer feature is not scheduling — it is **removing social pressure**:
- Answers private until quorum. Nobody sees "2 people said no."
- "Quiet decline": out looks identical to not-yet-answered to peers; only the
  host sees the truth (or nobody, just counts).
- Quorum reveal: "Trip unlocks when 4+ are in" — like Kickstarter for plans.
  Flips the dynamic from invite/reject to collective commit.

## 3. Availability sources (kill the grid eventually)

- Calendar read (Google/Apple) pre-paints your free blocks; survey becomes
  one confirmation tap.
- Standing availability profile: "my usual free windows" reused across snaps.
- Learn from history: app knows your Saturdays are usually open.

## 4. Decision mechanics beyond time

Same card pattern generalizes to any lightweight group decision:
- Where: 2-3 venue options, tap to rank.
- Budget bands for trips ("under $200 / $500 / whatever").
- Vibe check before any details exist: "roughly interested in a ski trip
  this winter?" -> gauge before planning.

## 5. Closing the loop

- Lock-in posts back to chat + adds to everyone's calendar (ICS/API).
- Auto-reminders to non-responders (private nudge, not group shame).
- Day-of logistics card: carpool seats, who brings what.

## 6. Growth loop

Every card sent = every recipient sees the product working. Respondents need
no account (magic per-person link); account only to host. Classic
Partiful/Calendly-style viral mechanics but for micro-events.

## 7. Risks / open questions

- Grid-painting on mobile in a hurry: is even that too much? A/B against
  host-proposed slots (the "snappier" variant).
- Group chats already "work" — the product must be 10x lazier, not just neater.
- Platform risk if betting on iMessage/WhatsApp native surfaces.
- Cold-start inside one friend group is fine (single-player host value), but
  retention depends on event frequency; consider recurring snaps ("weekly
  climbing?").

## Suggested next step

Ship the link-first version: Next.js on Vercel, KV storage, magic links,
OG-image card preview. Reuse the prototype's survey + heatmap UI nearly as-is.
