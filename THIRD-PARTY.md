# Third-party data

assets/catalog.db is derived from https://github.com/tcgdex/cards-database

MIT License

Copyright (c) 2021 TCGdex

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

# Listing numbers

assets/listings.json holds only product numbers, matched by scripts/find-listings.ts to the cards above. The product list came from TCGplayer's catalog as republished by https://tcgcsv.com and https://github.com/jordankmiller/tcgledgr-prices. No prices, names or pictures were taken from it, and the app never contacts either.

# Daily dollar prices

The `prices` branch holds one file of TCGplayer market prices, made every night by .github/workflows/daily-prices.yml from https://tcgcsv.com, a free daily copy. Thank you to TCGCSV. The app downloads that file and never contacts TCGCSV itself.
