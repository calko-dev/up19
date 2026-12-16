# UP19 set times

**https://calko-dev.github.io/up19/**

Unofficial, offline-first set times for Universo Paralello 19. Plain HTML, CSS and JS: no build step, no trackers. The optional group feature uses one small Cloudflare Worker; everything else needs no backend.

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

## Group picks

People who open the group link and join can see how many of the group favorited each set, and who. Their favorites then sync on their own. Anyone who hasn't joined sends nothing to the server.

Set it up once, with a free Cloudflare account:

    cd worker
    npx wrangler@latest login
    npx wrangler@latest deploy        # also creates the database; prints the Worker's address
    CODE=$(openssl rand -hex 8)
    echo "$CODE" | npx wrangler@latest secret put GROUP_CODE
    echo "https://calko-dev.github.io/up19/#group=$CODE"

Put the Worker's address in `config.js`, change `VERSION` in `sw.js`, and push. The last line above printed the invite link. Don't commit the code: this repo is public.

- **The link is the key.** Anyone who has it can see names and favorites, and could change them. If it leaks, set a new `GROUP_CODE` and send the new link. Members and picks are kept.
- **Remove someone:** `npx wrangler@latest d1 execute DB --remote --command "DELETE FROM members WHERE name = 'Ana'"`
- **Delete everything after the festival:** `npx wrangler@latest delete`, then delete the database in the Cloudflare dashboard.
- **No signal:** phones show the last counts they got and send changes later. Two phones of the same person merge.
- The group holds up to 100 people (`MAX_MEMBERS` in `worker/index.js`).

## Languages

English (US) and Portuguese (BR). The app starts in the phone's language, or Portuguese if the phone uses neither (`DEFAULT_LANGUAGE` in `i18n.js`), and the flag in the header changes it. Each person's choice is remembered on their device. All text is in `i18n.js`; the note at the top says how to add another language. Stage names and set titles come from the data and aren't translated.

## Change the app itself

After editing html, css, js or icons, change `VERSION` in `sw.js`. Otherwise phones keep the saved copy.

## Share links

`https://calko-dev.github.io/up19/#name=Ana&picks=bcd-fgh-jkm`

The part after `#` stays in the browser and isn't sent to the server. Opening a link only ever adds favorites, and unknown IDs are skipped.

## Good to know

- A festival day runs 06:00 to 06:00, so a 03:30 set is listed under the night before.
- On iPhone, the phone icon in the header shows how to add the app to the Home Screen. That version keeps its own storage, so people pick their name there to get their favorites back. The shortcut carries the group invite because `app.js` leaves the manifest out on iPhone, where Safari then saves the current address. If the invite gets lost, the app asks for the link once.

`npm test` checks links, clashes, IDs and the data. The font is Anybody (SIL Open Font License, see `fonts/LICENSE.txt`).
