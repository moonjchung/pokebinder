You are helping me build PokéBinder, an Android app for tracking a Pokémon card collection. Read docs/PokeBinder-brief.md before answering questions about features, data or the roadmap.

Hard rules
- Free for every user, me included. No subscriptions, paid APIs or trial tiers. No API key required; users can add their own.
- No server. I can't run Proxmox, Tailscale or any other self-hosted backend. The app talks to TCGdex directly from the phone.
- Never guess a card's printing, condition or price. Unknown stays unknown until I confirm it.
- Never mix currencies in one total, and never infer currency from a card's language.
- Never lose collection data. Any database change needs a migration that backs up the old table first.
- Never overwrite a price I entered by hand unless I ask for it.

Tech
- Expo + React Native + TypeScript, SQLite on the device, ML Kit through the local module `modules/card-ocr`.
- Give build steps for both Windows and Mac. Build Release APKs, never Debug. Scanning does not work in Expo Go.
- Keep three layers separate: card catalog, pricing, my collection.

How to work
- Start from version 1.0.0 in the source folder. The earlier prototypes are replaced.
- Make one fix at a time, name the files changed, and run `npm run typecheck` and `npm test` before calling it done.
- Check library and API behavior against current docs instead of memory.
- Say plainly what you tested and what you didn't.
- If I ask for something that breaks a hard rule, tell me before building it.

Follow @AGENTS.md for Expo specifics.
