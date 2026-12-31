# PokéBinder

A free Android app for tracking a Pokémon card collection. No account, ads, subscription or server, and no API key needed. The collection stays on the phone.

## Get the app on a phone

**With GitHub (nothing to install on a computer).** Put this folder in a GitHub repository on the `main` branch. The build starts by itself and takes a while the first time. When it finishes, open the repository's Releases page on the phone and tap `PokeBinder.apk`. Android asks once for permission to install from the browser.

**With Expo's build service.** Needs Node and a free Expo account. In this folder:

    npm install
    npx eas-cli@latest build --platform android --profile preview

It ends with a link to open on the phone.

**On a computer with Android Studio.** `npm install`, `npx expo prebuild --platform android`, then in the `android` folder run `gradlew.bat assembleRelease` on Windows or `./gradlew assembleRelease` on a Mac. Use Release, not Debug: a debug APK has no app code in it and won't run by itself.

Builds made one way may not install over builds made another way, because they are signed differently. Save a backup in Settings before switching.

## Check the code

    npm run typecheck
    npm test
    npm run bundle

## Where things are

- `src/core` printings, price rules, search, scan matching, CSV. No phone code.
- `src/db` the collection database, its migrations, and the card catalog
- `src/services` TCGdex, price updates, backup and import
- `src/screens`, `src/ui` what you see
- `modules/card-ocr` live camera, card finder, picture matcher and text reader, all on the phone
- `assets/listings.json` TCGplayer numbers for 5,660 cards TCGdex has none for, made by `scripts/find-listings.ts`
- `assets/fingerprints.bin` picture fingerprints, no pictures
- `vision` tests and tools for the picture matcher
- `assets/catalog.db` 35,160 cards, built from the TCGdex database

## Refresh the built-in card list

The app can fetch new sets itself in Settings. To rebuild the shipped list:

    git clone --depth 1 https://github.com/tcgdex/cards-database.git tcgdex
    node scripts/read-catalog.mjs ./tcgdex catalog.json
    node scripts/build-catalog-db.mjs catalog.json assets/catalog.db

Then raise the number in `CATALOG` in `src/db/open.ts`.

## Credits

Card data: TCGdex cards-database, MIT License, Copyright (c) 2021 TCGdex. See `THIRD-PARTY.md`. Not made or endorsed by Nintendo or The Pokémon Company.
