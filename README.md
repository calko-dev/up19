# UP19 set times

**https://calko-dev.github.io/up19/**

Unofficial, offline-first set times for Universo Paralello 19. Plain HTML, CSS and JS: no build step, no backend, no trackers.

## Put it on GitHub Pages

1. Push the contents of this folder to a repo.
2. In the repo, go to Settings > Pages > Deploy from a branch > `main`, `/ (root)`.

Keep the address once people use it. Favorites are tied to the domain, and shared links to the full URL.

To run it locally: `npm start`, then open http://localhost:8080. Opening `index.html` as a file won't work.

## Change times or add a stage

Export a CSV in the same format as the original (`Title, Stage, Start Date, Start Time, End Date, End Time, Time Zone`) and run:

    node tools/import-csv.js new-times.csv --dry    # preview
    node tools/import-csv.js new-times.csv          # write

Commit `data/` and push. Phones pick it up the next time they open the app online.

- **Only stages in the file are touched.** For those stages the file must be complete: sets missing from it are removed.
- **New stages are added for you**, using the emoji at the start of the title and a spare color. Change the emoji, color or column order in `data/stages.json`.
- **IDs stay put** when a set moves, changes stage, gets a small spelling fix, or a TBA slot gets a name. Check the `Added` / `Removed` lines in the preview. If one artist shows up in both (a big rename, say), edit that title in `data/sets.csv` by hand instead, leaving its ID alone.

You can also edit `data/sets.csv` directly. Never change or reuse an ID. For a new row leave the ID blank, then run `node tools/import-csv.js` to fill it in. Removed sets are kept in `data/retired.csv` so their IDs are never reused.

## Languages

English (US) and Portuguese (BR). The app starts in the phone's language, or Portuguese if the phone uses neither (`DEFAULT_LANGUAGE` in `i18n.js`), and the flag in the header changes it. Each person's choice is remembered on their device. All text is in `i18n.js`; the note at the top says how to add another language. Stage names and set titles come from the data and aren't translated.

## Change the app itself

After editing html, css, js or icons, change `VERSION` in `sw.js`. Otherwise phones keep the saved copy.

## Share links

`https://calko-dev.github.io/up19/#name=Ana&picks=bcd-fgh-jkm`

The part after `#` stays in the browser and isn't sent to the server. Opening a link only ever adds favorites, and unknown IDs are skipped.

## Good to know

- A festival day runs 06:00 to 06:00, so a 03:30 set is listed under the night before.
- On iPhone, add the app to the Home Screen and open it once online. Safari can clear a site's saved data after a week without visits, and the home-screen version keeps its own favorites. Use "Paste link" there to bring picks over.

`npm test` checks links, clashes, IDs and the data. The font is Anybody (SIL Open Font License, see `fonts/LICENSE.txt`).
