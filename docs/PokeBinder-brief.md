# PokéBinder brief

Updated January 1, 2027, for version 1.5.1 (Android build 26). This replaces the earlier brief and its v4 fix list.

## What it is

A free Android app that scans or finds Pokémon cards, shows prices by printing, and keeps the collection on the phone. No ads, accounts, limits, subscriptions or servers, and no API key needed.

## What it does

- **Look, "Holo":** near-black with frosted glass. The pink, violet and blue foil is kept for main buttons, selections and a thin line on each page's main panel. A card's page is lit by its own blurred picture. The Binder and Browse titles, the floating bottom bar and pop-ups blur what is behind them. Phones before Android 12 get nearly solid panels, and Settings can turn live blur off. Colors are in `src/ui/theme.ts`, glass in `src/ui/glass.tsx`.
- **Scan:** watches live video, draws a steady outline on the edge of the card at any angle (violet while looking, mint once scanned), and matches its picture against 27,790 stored fingerprints. It needs no connection. Two or three frames must agree. When cards share the same art, the printed number decides, and if that can't be read the app asks. A white flash, a shutter sound and a green "Scanned" banner confirm each card. The sound can be turned off in Settings, under Scanning, and stays quiet when the phone is on silent or vibrate. In Singles, the default at every start, a card already on the scan list is not added again and a quiet message says so. In Bulk each copy adds to the card's count, with Undo on the banner. Two copies in a row need about a second out of view between them. The queue is reviewed before saving, and "Add another version" there makes a second row for another printing or condition. Cards already in the Binder don't affect any of this.
- **Browse:** 35,160 English and Japanese cards offline. Japanese cards can be found by English Pokémon name. Set pages show what is owned and missing.
- **Prices:** TCGplayer (USD) and Cardmarket (EUR) through TCGdex, for the exact printing. Price history builds up on the phone from the first day of use.
- **Lookup:** a third scan mode, for card shows. A scanned card opens a price panel and nothing is added. With a JustTCG key it shows all five conditions at once, for one lookup. The asking price is compared with the condition's price, or with the market price when there is none. "I bought it" adds the card with that printing, condition and cost. Cards looked at stay on a list for 24 hours, even if the app closes, and seeing one again in that time uses no lookup. The list is never in a backup. Unlike Bulk, Lookup is still on when the app opens again.
- **Grids:** the Binder, search results and the wishlist each show as a grid or a list, grid first, and each remembers its own choice. A search tile has an add button and the price. A wishlist tile has a heart that takes the card off, and its price turns green at or under the target. Settings, "Cards in a grid", chooses between the price alone (the default) and the name, number and price over the picture. The code is in `src/ui/tiles.tsx`.
- **Prices for every condition on a card's page:** a price tag button, beside the set and artist on a card page and beside "Edit card" on a Binder card. It opens the Lookup panel on that card's printing (and, in the Binder, its condition), for one JustTCG lookup, or none within 24 hours.
- **Prices in Browse:** every card in a set and every search result has a price tag. Tapping it opens the Lookup panel without the asking price, with "Add to binder" carrying over the printing and condition. That is one JustTCG lookup, or none within 24 hours. A Prices button in a set shows each card's lowest market price ("from" when it has several printings). Those come from TCGdex, need no key, and load only for the cards on screen and the next two rows.
- **One-handed layout:** every page's buttons, Back included, are in a row right above the tabs. Only the title stays at the top. The Binder's filters, sorting and search box slide out sideways in that row, and so do the scan modes. A choice left open closes by itself after 8 seconds. The row tucks away while scrolling down and comes back while scrolling up. While typing, it sits right above the keyboard. Pop-ups can be pulled down to close.
- **Card page:** a large picture with the card's details, a price panel with eBay and TCGplayer blocks, then purchases and prices found. Card details and the trash can are in the bottom row, and removing always asks first.
- **Card facts:** beside the picture on a card's page are the set, number, set symbol, printing, condition and artist. The artist comes from the built-in catalog (97% of English cards, 84% of Japanese). Symbols load from TCGdex and stay in the picture cache: 142 English sets, or 87% of English cards, and only 4 Japanese sets. Where one is missing, nothing is shown. The list is `src/core/symbols.json`; to rebuild it after new sets, run the "Set symbols" workflow (`.github/symbols.py`) and carry its sizes over.
- **Price graph:** under the price panel on each card's page. The green line is the market price for the exact printing, gold dots are prices the user found for the same condition or grade, and a dotted line is the average paid. Drag or tap to read a day. 1M, 3M, 6M, 1Y and All appear once the history is long enough to fill them. Graded cards show only the prices found for that grade. One currency per graph. The code is in `src/core/graph.ts` and `src/ui/graph.tsx`.
- **Swiping between cards:** on a card opened from the Binder, swipe left or right for the next or previous one, in the order the Binder was showing, with its sort, group and search. The top shows the place, like "12 of 148". The order is fixed until the user goes back, so a new price doesn't move a card mid-swipe. Going back scrolls the Binder to the last card seen. Dragging on the price graph reads prices instead, and inspect has no swiping, by the user's choice. Cards opened from Home or Browse don't swipe. The code is in `src/core/pager.ts` and `src/ui/pager.tsx`.
- **Card inspect:** tapping the picture on a card's page, or holding a card in the Binder grid, opens it on a dark stage. Drag to tilt in 3D, pinch or double-tap to zoom up to 3x, drag to move around when zoomed. Holo and reverse holo printings get a drawn foil effect, not the card's real pattern. Built with react-native-gesture-handler and react-native-reanimated in `src/ui/Inspect.tsx`.
- **Prices by condition:** no free source gives these without a key, so by default the user looks them up. "See prices on TCGplayer" opens the card's own page set to its printing and condition, and "See sold prices on eBay" opens a sold search. On return the app asks what was found. Saving or skipping are both fine. Each answer is kept with its condition or grade, source and date.
- **Daily dollar prices:** a GitHub job (`.github/workflows/daily-prices.yml`) collects TCGplayer's market prices once a night from TCGCSV and keeps one 0.3 MB file on the project's `prices` branch. The app downloads it when it updates prices, at most once an hour and only when there is a newer one. It is used wherever TCGdex has no dollar price or an older one, so about 99% of English and 75% of Japanese cards have one. Euros remain the fallback, prices typed in or taken from a lookup are never changed, and the last file works offline. Browse price tags come straight from it. These are market prices, not prices by condition. No server and no key. If the job or TCGCSV stops, the last file stays in use, then TCGdex alone. This widens the rule that the app talks to TCGdex directly, which the user agreed to on December 31, 2026. When TCGdex doesn't answer for a card, the day's dollar price on the phone is used anyway.
- **JustTCG key (optional):** Settings has a place for the user's own free key. With one, raw cards in the binder get a button such as "Get Lightly Played price". It shows the price for that exact printing and condition, and the card changes only after "Use this price". A price typed by hand is named before it is replaced. If more than one JustTCG price could fit, the app says so and picks none. The key is encrypted on the phone and is never in the database, a backup or an export. A restored card that used a JustTCG price goes back to the market price.
- **Cards without a listing number:** TCGdex has no TCGplayer number for 867 English and 7,012 Japanese cards. The app comes with numbers for 747 and 4,913 of them (`assets/listings.json`), including every delta species card in Delta Species, matched from TCGplayer's catalog when the file was made. They are added to the card list on the phone at the first start, never replace a number TCGdex gives, and keep the sets the user fetched. For the rest, the app searches JustTCG and accepts a result only if exactly one card has the same name, number and set. That takes one lookup, or two when the set isn't found by name. Japanese cards with no English name in the catalog, mostly Trainers, can't be searched for. From Team Rocket Returns to Power Keepers, the logo-stamped printing gets the Reverse Holofoil price, because every reverse holo in those sets has the stamp.
- **Binder:** grid or list, conditions, graded cards, storage location, notes, and a separate record for every purchase. Filters, search and sorting open from the bottom row. It opens as a grid (three across on a phone) and remembers a switch to the list. Under each picture: price, a colored condition or grade badge, and the printing. The art is never covered except by a count for duplicates and a mark on cards to check. "market" next to a price means a played card only has the general market price.
- **Home:** value, profit or loss, value over time, biggest movers, cards to check.
- **Trade calculator:** opened from a button on Home, not a tab. It compares two sides with a percentage for each. Scan review shows an offer percentage.
- **Wishlist:** target prices, checked at each price update while the app is open.
- **Move in and out:** CSV import from other apps, CSV export, full backup and restore.

## How printings are decided

1. The built-in catalog's printing list for the card, when TCGdex has one.
2. TCGplayer's price listings. A priced reverse holo proves that printing exists, so it is added.
3. With neither, all the standard printings are offered and none is picked.

TCGdex has no printing data for about 3,000 English cards, mostly XY and Sun & Moon, and answers "Normal" for them. That answer is ignored. An "Other" button covers anything the sources miss.

## Opening the app

- The loading page uses the "Original" art from the user's "Card binder splash screen" design: the binder in the Holo foil colors on near-black, in the Fredoka font. Android's own launch picture is the same binder in the same place.
- Prices update on every start, with real progress on the page. The app opens after 5 seconds at most and the rest carries on behind it. A tap skips the wait, and a failed connection ends it.
- Every raw card is checked on the first start of each day, so the price graph has no gaps on days the app is opened. After that, cards checked in the last 12 hours are skipped.
- A card with a typed price is looked up too, for its graph. Its value never changes from that.
- An update that was cut off is finished on the next start.
- "Update prices" on Home always checks every card. Requests go out about 9 a second, to stay polite to TCGdex.
- Settings can turn the update on start off.
- The app icon is the same binder. `scripts/build-art.py` makes the icons and launch picture from `src/ui/art.ts`.

## How looked-up prices work

- The app never reads prices off TCGplayer or eBay pages. Their terms don't allow it, so the user types them.
- A saved price changes a card only when printing, condition and grade all match. "Only keep a record" saves it without using it.
- A copy added later takes the newest saved price for its exact version, with the date it was looked up.
- If a card's printing or condition is edited, a looked-up price stays behind with the old version. A price typed on the card itself stays with the card.
- The question is stored on the phone for two hours, so it still appears if Android closes the app.
- About 96% of English cards and 49% of Japanese ones open their exact TCGplayer page. The rest open a search.
- JustTCG's free plan is for personal, non-commercial use, and its guide says the free plan isn't for apps shipped to other users. Each person therefore adds a key of their own. A paid version of the app would need a paid JustTCG plan. Its terms give rights to store prices only on paid plans, so the app keeps just the latest one per card, plus a day's worth of Lookup answers, and leaves them out of the graph, backups and exports. The terms don't mention short-term saving on the free plan.

## How scanning works

- `modules/card-ocr/android/src/main/cpp/vision.h` finds the card's edges, straightens it and compares a 64-byte fingerprint of the picture. The same file is used by the tests in `vision/`. It also works out where the card itself ends, for the outline only. Matching and reading don't use that.
- `steady.h`, next to it, decides how the outline moves: it blends looks together, holds still while the card does, slides to the next card, and fades. `vision/steady.py` measures it.
- `src/core/tray.ts` decides what a repeat does to the scan list in Singles and in Bulk.
- `src/core/decide.ts` turns frames into one card, waits for the number on look-alikes, and never adds a card twice while it stays in view.
- Cards with no stored picture (about 1,600 English and 5,800 Japanese) are still read by name and number.
- Japanese cards follow stricter rules (`src/core/careful.ts`), because 42% have no stored picture, and about 9 in 10 from sets since June 2025. A picture is enough alone only when it is almost exact (0.08 or less) and no unpictured card of the same era shares its name. Otherwise the printed name and number decide, out of every card. Text that only the text supports must be read twice. If the text points to a card whose picture should have matched and didn't, the app asks. "Pick match" lists cards that fit the text first. English cards still use the older rules in `src/core/decide.ts`.
- `src/core/pictured.json` lists which Japanese cards have a stored picture. Rebuild it together with `assets/fingerprints.bin`; a test fails if they differ.
- TCGplayer's pictures can't fill the gap: its terms forbid scraping, and using its content in other products, without written permission.
- `assets/fingerprints.bin` holds fingerprints only. To rebuild it after new sets: update the catalog, run the "Collect pictures" workflow, then "Test picture matching", and copy the file from the `picture-results` branch.

## Rules the code keeps

- A price is used only when it can belong to that exact printing. Otherwise it shows "No price".
- Low, mid and discounted prices never stand in for market price.
- Currencies are never added together.
- A typed price is never overwritten. A last known price is never erased.
- Graded cards never take a raw card's price.
- Anything uncertain is marked for checking, not guessed.
- Migrations keep a copy of the old table.

## Tested

- Version 1.5.1 (build 26): Japanese scanning. 87 logic tests pass, including the matches a user's phone gave for Gastly 047/080, and made-up text for 176 cards without pictures, all found, none wrong. On an Android 14 emulator with a camera video, one card per run: a card with a stored picture, a Gastly that shares its name with unpictured cards, and a made-up card with no stored picture were each scanned once and correctly. Not tried with a real card or a physical phone. An unpictured card's outline stays violet after scanning. The Gastly with a stored picture was asked about once, by a slow test machine, before being added. In the full tour Android 11 passed every step; Android 14 missed two steps through the test itself (it scrolled past the sound switch, and most likely the made-up camera scene was scanned as a card).
- Version 1.5.0 (build 25): grids for search and the wishlist, the "Cards in a grid" setting, and prices for every condition from both card pages. Search boxes keep their own text while typing, because a slow answer could undo letters typed since. 82 logic tests pass. On Android 14, updating from a full collection, every step passed. On Android 11 every new step passed, but in the last run some scan steps failed when the test machine dropped typed letters in "Find a card"; the same steps passed on it earlier that day, and scanning code is unchanged. Typing at full speed went wrong 1 time in 24 before the fix and 0 in 24 after. JustTCG prices came from a stand-in.
- Version 1.4.1 (build 24): restores listing numbers that older versions erased when TCGdex's answer had none, once, by comparing with the shipped card list, and no longer erases them. Also dollar prices without an answer from TCGdex, and a crash on the card details page when a printing without a price was picked while another one's chart was showing. 79 logic tests pass. On Android 14 and 11, with the numbers erased first as an older version left them: the numbers came back, euros became dollars with TCGdex's real answers, a typed price stayed, and the card page no longer closes the app. Always test updates on a card list an older version has used, not only on a fresh install.
- Version 1.4.0 (build 23): daily dollar prices. 76 logic tests pass. On Android 14 and 11, with the real price file: two Dragon Frontiers cards went from euros to dollars, typed prices stayed, a page of price tags filled in without asking TCGdex, and a card never opened before had a price offline. Each phone passed every step at least once with this app code, except the JustTCG steps after Lookup, which passed on Android 11 only. One start on Android 14 crashed in Hermes, a known problem of the x86_64 test machines (facebook/hermes#1873) that isn't expected on phones. On phones that had used an older version it kept showing euros, because those versions had erased the listing numbers.
- Version 1.3.2 (build 22): missing listing numbers. 73 logic tests pass. The matching agreed with TCGdex on 18,401 cards whose number is known and differed on 20. At least 18 of those are mistakes in TCGdex: 11 Radiant Collection cards of Legendary Treasures and 7 Brilliant Stars Trainer Gallery cards carry the number of the same Pokémon's ordinary card, so they can show that card's price. They are not corrected yet. On Android 14 and 11, with a stand-in for JustTCG: delta cards priced by number with one lookup, also after a failed search from the same day, stamped cards, and the search for cards still without a number.
- Version 1.3.1 (build 21): searching for cards without a listing, and logo-stamped reverse holos. 72 logic tests pass. The Japanese name matching was checked against a copy of JustTCG's Japanese card list from another open-source project: of 6,709 cards whose listing is known, it found 4,303, all correct, and none wrong. On Android 14 and 11, with a stand-in for JustTCG: a delta card priced with one lookup, a set with another name priced with two, two possible matches refused, and stamped cards priced. The search has not been tried with a real key. It then failed for Beedrill δ with the user's key, most likely because the set's name was wrong.
- Version 1.3.0 (build 20): prices in Browse. 69 logic tests pass. On Android 14 and 11: tags on a set and in search, live market prices filling in while scrolling and only for the cards on screen, hiding them, the panel with one lookup, opening it again without one, and adding what was picked. JustTCG prices came from a stand-in.
- Version 1.2.0 (build 19): Lookup. 65 logic tests pass. On Android 14 and 11: with and without a key, all five prices from one request, comparing an asking price, an expired price, the eBay question on top of the panel, the wishlist, the list after closing the app, deleting it after a day, and buying. Prices came from a stand-in on the test machine. Cards whose printings are sold under several listings use JustTCG's batch request, which has not been tried with a real key.
- Version 1.1.0 (build 18): the one-handed layout. 61 logic tests pass. On Android 14 and 11: every page, the slide-outs, all five filters, sorting, searching above the keyboard, the row tucking away, pulling a pop-up down, scan modes, and Android's large text. The fast-swipe test loses a swipe or two on slow test machines, and so does 1.0.5 on the same ones.
- Version 1.0.5 (build 17): the optional JustTCG key. 59 logic tests pass. On Android 14 and 11: no key, a wrong key (turned down by JustTCG itself), saving, finding, using and declining a price, an expired price, a typed price, no internet, and removing the key. Prices came from a stand-in on the test machine, in JustTCG's documented format. No real key has been tried.
- Version 1.0.4 (build 16): set symbol, artist and larger text on the card page. Every screen looked at on Android 14 and 11, including a page with the most text it can hold and one with Android's large text. The fast-swipe test passed on a fast test machine and lost a swipe on slow ones, and so did 1.0.3 on slow ones.
- Version 1.0.3 (build 15): Singles and Bulk. On Android 14 and 11, with cards picked by name so the counts are exact: Bulk counts copies, Undo takes one back or removes a new card, Singles leaves the count alone, "Add another version" saves as its own printing, and a card already in the Binder can be scanned again. With a looped camera video on Android 14, Singles stayed at four cards through repeat passes and Bulk counted the repeats. Two real copies scanned one after another haven't been tried on a physical phone.
- Version 1.0.2 (build 14): steadier scan outline. On simulated camera clips made from 40 real card pictures, with the phone held still, the drawn outline moves 0.04 dp per step instead of 2.4, and the edge it follows is about 1% of the card's width from the real one. Matching gave the same results as 1.0.1 on 160 simulated shots, for about 15% more work per look. A camera video on Android 14 scanned all four cards, and every screen was looked at on Android 14 and 11. How it feels on a physical phone hasn't been checked. If one look takes more than two seconds, the outline fades until the next one.
- Version 1.0.1 (build 13): clearer glass, with about half the white haze, and stronger colors in the card glow. Every screen looked at on Android 14 and 11, and the swipe, Binder and inspect tests run again.
- Version 1.0.0 (build 12) on emulators with Android 14 and 11: every screen looked at, all earlier phone tests, and Android accepted it over the published 1.9.0. Drawing a card page while swiping is about a third slower than in 1.9.0 on software graphics. Scrolling with live blur is about four times slower there, which a real graphics chip should handle but hasn't been measured.
- The emulator's usual software graphics (swiftshader_indirect) shuts down when a 1.0 card page is swiped, whatever the glass settings. ANGLE (swangle_indirect) doesn't, so the swipe test uses it. No crash was seen in the app itself.
- Swiping, same slow phone: no swipe lost in about 125, slow and fast. A flick made while the last card was still sliding used to be ignored, in 1.9.0 too, and now counts. A slow drag changes the card after a fifth of the screen.
- 52 automated tests pass on a real SQLite engine with the real card list.
- The release APK builds on GitHub.
- On an Android 14 emulator, a build of the same code opened in about a second, searched offline, loaded a live TCGplayer price, a live Cardmarket price and the card picture, saved a card, kept it after a restart, ran the camera screen and exported a CSV. No crashes.
- Version 1.1.0, same emulator: Bounsweet 18/149 and Torracat 25/149 offer Normal and Reverse Holo with separate live prices, and the scan banner and sound play.
- Picture matching, on simulated photos of real card pictures, one frame each: the right card was offered in 98% at normal distance, 92% with strong motion blur, 85% with heavy glare, 76% when the card fills 30% of the frame's width, and 43% at 22%. Of 2,416 clear matches 2 were wrong, before the check that several frames agree. 400 empty tables gave no matches.
- Version 1.9.0 on the emulator, with real touch events and 61 cards: over 100 swipes, slow and fast, with none lost. Both the grid and the list, the first card's bounce, searching, scrolling the page, dragging the graph, repricing, combining and removing a card while swiping. How smooth it feels still needs a real phone.
- Version 1.8.0 on the emulator: the graph with 400 days of made-up prices, every range, dragging, tapping, and scrolling the page from it. Also a first day, a typed price, a graded card and cards with no prices. Real look-ups on start recorded a typed card's market price without changing its value, and a cut-off update was finished.
- Version 1.7.0 on the emulator: card inspect with holo, reverse holo and normal cards. Tilt, springing back, double-tap, two-finger pinch, moving around, and every way of closing it. How smooth it feels still needs a real phone.
- Version 1.6.0 on the emulator: the new card page with raw, graded, unpriced and unchecked cards, and a price look-up from its blocks. The trash can at the top of a card's page asked first, Cancel kept the card, and Remove took it out.
- Version 1.5.1 on the emulator: the trade calculator opened from Home, kept its trade after closing, and Back returned to Home.
- Version 1.5.0 on the emulator: the Binder opened as a grid for an updated app, with search, sorting, graded and unpriced cards, and the list choice was remembered. No crashes.
- Version 1.4.0 on the emulator: a binder of 60 cards updated on start and carried on after the app opened, a second start fetched nothing, an offline start kept every price, and skipping worked. No crashes.
- Version 1.3.0 on the emulator: left for TCGplayer, came back, saved a price, skipped one, saved one for another condition, and was asked again after Android closed the app. A collection put back to the 1.2 database layout opened with its card and price intact. No crashes.
- Version 1.2.0 on the emulator, with a video of four moving, tilted cards as the camera: all four were scanned, none twice while in view.

## Not tested yet

- How smooth the glass look is on a physical phone.
- The live picture scanner has not been tried on a physical phone or a real card.
- CSV import has not been tried with a real file exported from Collectr or Sorted.

## Known limits

- The price graph starts when a card is added. TCGdex offers no older prices, and days when the app isn't opened have no point.
- Prices by condition or grade have to be looked up and typed in.
- In Android's split screen the app may not notice the return from a price site. "Enter your own price" still works.
- Scanning is weaker with strong glare, very small or distant cards, and backgrounds close to the card's color.
- The scanner can't tell a normal card from a reverse holo.
- Sets added from Settings after the app was built have no fingerprints, so those cards are read by text.
- Pokémon cards only.
- Wishlist targets don't send notifications.
- There is no cloud sync, so backups matter.

## Open questions

- Before sharing it publicly: may the marketplace prices in TCGdex be redistributed, and is the name PokéBinder safe to use?
