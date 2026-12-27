# PokéBinder brief

Updated December 27, 2026, for version 1.0.0. This replaces the earlier brief and its v4 fix list.

## What it is

A free Android app that scans or finds Pokémon cards, shows prices by printing, and keeps the collection on the phone. No ads, accounts, limits, subscriptions, servers or API keys.

## What it does

- **Scan:** reads the name and number on the phone and matches them against a built-in card list, so it needs no connection. Two reads must agree before a card is queued. The queue is reviewed before saving.
- **Browse:** 35,160 English and Japanese cards offline. Japanese cards can be found by English Pokémon name. Set pages show what is owned and missing.
- **Prices:** TCGplayer (USD) and Cardmarket (EUR) through TCGdex, for the exact printing. Price history builds up on the phone from the first day of use.
- **Binder:** list or 9-pocket pages, conditions, graded cards, storage location, notes, and a separate record for every purchase.
- **Home:** value, profit or loss, value over time, biggest movers, cards to check.
- **Trade:** compares two sides with a percentage for each. Scan review shows an offer percentage.
- **Wishlist:** target prices, checked at each price update while the app is open.
- **Move in and out:** CSV import from other apps, CSV export, full backup and restore.

## Rules the code keeps

- A price is used only when it can belong to that exact printing. Otherwise it shows "No price".
- Low, mid and discounted prices never stand in for market price.
- Currencies are never added together.
- A typed price is never overwritten. A last known price is never erased.
- Graded cards never take a raw card's price.
- Anything uncertain is marked for checking, not guessed.
- Migrations keep a copy of the old table.

## Tested

- 27 automated tests pass on a real SQLite engine with the real card list.
- The release APK builds on GitHub.
- On an Android 14 emulator, a build of the same code opened in about a second, searched offline, loaded a live TCGplayer price, a live Cardmarket price and the card picture, saved a card, kept it after a restart, ran the camera screen and exported a CSV. No crashes.

## Not tested yet

- The app has not run on a physical phone.
- Scanning has not been tried on a real card. The camera and text reader run, and the matching was tested with typed text.
- CSV import has not been tried with a real file exported from Collectr or Sorted.

## Known limits

- No free source gives prices by condition or grade, so those need a typed price.
- Text scanning struggles with glare, sleeves and stylized full-art names. Collectr recognizes pictures, which is faster on those cards.
- Pokémon cards only.
- Wishlist targets don't send notifications.
- There is no cloud sync, so backups matter.

## Open questions

- Before sharing it publicly: may the marketplace prices in TCGdex be redistributed, and is the name PokéBinder safe to use?
