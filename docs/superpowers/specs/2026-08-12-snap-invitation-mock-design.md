# Snap Invitation — Clickable Mock Design

Date: 2026-08-12

## Problem

Organizing small events (day trips, dinners) in group chats is awkward: inviting
everyone publicly pressures people; DMing individuals is tedious. Goal: host drops
one card link in chat, each friend answers a 5-second survey privately, overlap
emerges automatically.

## Scope

Single-file clickable HTML mock (`prototype/index.html`). No backend; state in
memory, seeded with fake respondents. Purpose: feel the flow, demo it, decide
next direction.

## Flow (screens)

1. **Chat** — iMessage-style thread. Host's snap card sits in the thread
   (title, emoji, "N answered" badge). Tapping the card opens the survey.
   A "New snap" action opens the create screen.
2. **Create** — title, emoji, pick candidate days (chips), time window.
   Produces a new card in the chat.
3. **Survey** — drag-paint availability grid (day columns x time rows), mark
   free blocks. Below the grid: In / Maybe / Out + name. Send returns to chat
   and adds the response.
4. **Results** — heatmap of overlap (sequential single-hue ramp, darker = more
   people free), attendee chips with RSVP state, auto-highlighted best window,
   "Lock it in" button.
5. **Locked** — confirmed card posted back into the chat ("Sat 9a-12p - 4 in").

## Design decisions

- Survey style: paint-grid (user-selected over host-proposed slots).
- Seed data: 3 fake friends' availability so results feel alive immediately.
- Heatmap color: sequential indigo ramp, light -> dark = 0 -> all free;
  cell tooltip shows "k of n free". Best window gets an outline, not a new hue.
- Touch + mouse drag support; phone frame on desktop for demo feel.
- No persistence, no routing, no build step.

## Out of scope (future directions live in docs/brainstorm.md)

Real links/backend, auth, calendar integration, notifications, group chat bots.
