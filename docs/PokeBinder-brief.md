# PokéBinder brief

Updated December 27, 2026, for version 1.1.0. This replaces the earlier brief and its v4 fix list.

## What it is

A free Android app that scans or finds Pokémon cards, shows prices by printing, and keeps the collection on the phone. No ads, accounts, limits, subscriptions, servers or API keys.

## What it does

- **Scan:** reads the name and number on the phone and matches them against a built-in card list, so it needs no connection. Two reads must agree before a card is queued. A white flash, a shutter sound and a green "Scanned" banner confirm each card. The sound can be turned off on the Scan screen and stays quiet when the phone is on silent or vibrate. The queue is reviewed before saving.
- **Browse:** 35,160 English and Japanese cards offline. Japanese cards can be found by English Pokémon name. Set pages show what is owned and missing.
- **Prices:** TCGplayer (USD) and Cardmarket (EUR) through TCGdex, for the exact printing. Price history builds up on the phone from the first day of use.
- **Binder:** list or 9-pocket pages, conditions, graded cards, storage location, notes, and a separate record for every purchase.
- **Home:** value, profit or loss, value over time, biggest movers, cards to check.
- **Trade:** compares two sides with a percentage for each. Scan review shows an offer percentage.
- **Wishlist:** target prices, checked at each price update while the app is open.
- **Move in and out:** CSV import from other apps, CSV export, full backup and restore.

## How printings are decided

1. The built-in catalog's printing list for the card, when TCGdex has one.
2. TCGplayer's price listings. A priced reverse holo proves that printing exists, so it is added.
3. With neither, all the standard printings are offered and none is picked.

TCGdex has no printing data for about 3,000 English cards, mostly XY and Sun & Moon, and answers "Normal" for them. That answer is ignored. An "Other" button covers anything the sources miss.

## Rules the code keeps

- A price is used only when it can belong to that exact printing. Otherwise it shows "No price".
- Low, mid and discounted prices never stand in for market price.
- Currencies are never added together.
- A typed price is never overwritten. A last known price is never erased.
- Graded cards never take a raw card's price.
- Anything uncertain is marked for checking, not guessed.
- Migrations keep a copy of the old table.

## Tested

- 31 automated tests pass on a real SQLite engine with the real card list.
- The release APK builds on GitHub.
- On an Android 14 emulator, a build of the same code opened in about a second, searched offline, loaded a live TCGplayer price, a live Cardmarket price and the card picture, saved a card, kept it after a restart, ran the camera screen and exported a CSV. No crashes.
- Version 1.1.0, same emulator: Bounsweet 18/149 and Torracat 25/149 offer Normal and Reverse Holo with separate live prices, and the scan banner and sound play.

## Not tested yet

- The owner has scanned four real cards successfully. Full-art, sleeved and Japanese cards are untried.
- The white flash has not been seen in a test, because it is shorter than the emulator's screenshots.
- CSV import has not been tried with a real file exported from Collectr or Sorted.

## Known limits

- No free source gives prices by condition or grade, so those need a typed price.
- Text scanning struggles with glare, sleeves and stylized full-art names. Collectr recognizes pictures, which is faster on those cards.
- Pokémon cards only.
- Wishlist targets don't send notifications.
- There is no cloud sync, so backups matter.

## Open questions

- Before sharing it publicly: may the marketplace prices in TCGdex be redistributed, and is the name PokéBinder safe to use?
