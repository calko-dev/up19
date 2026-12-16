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
- **New stages are added for you**, using the emoji at the start of the title and a spare color. Change the emoji, color or column order in `data/stages.json`. To rename a stage, change its name there and in `data/sets.csv`, and list the old name under `formerly` so files that still use it match.
- **IDs stay put** when a set moves, changes stage, gets a small spelling fix, or a TBA slot gets a name. Check the `Added` / `Removed` lines in the preview. If one artist shows up in both (a big rename, say), edit that title in `data/sets.csv` by hand instead, leaving its ID alone.

You can also edit `data/sets.csv` directly. Never change or reuse an ID. For a new row leave the ID blank, then run `node tools/import-csv.js` to fill it in. Removed sets are kept in `data/retired.csv` so their IDs are never reused.

## Group picks

The app asks for a group code on the first visit. `#group=<code>` at the end of the address fills it in. With the code, people join under a name and can see how many of the group favorited each set, and who. Their favorites then sync on their own.

The code `nogroup` opens the app without a group, for friends who only want to pick sets and send them with "Share my picks". Nothing they do reaches the server. Opening `#group=nogroup` on a phone that was in the group stops the sync there; the person stays on the group's list until removed.

Set it up once, with a free Cloudflare account:

    cd worker
    npx wrangler@latest login
    npx wrangler@latest deploy        # also creates the database; prints the Worker's address
    CODE=yourcode        # letters and numbers, lowercase, 3 or more
    echo "$CODE" | npx wrangler@latest secret put GROUP_CODE
    echo "https://calko-dev.github.io/up19/#group=$CODE"

Put the Worker's address in `config.js`, change `VERSION` in `sw.js`, and push. The last line above printed the invite link. Don't commit the code: this repo is public.

- **The code is the key.** Anyone who has it, or guesses it, can see names and favorites, and could change them. A long random code is safest. To change it, set a new `GROUP_CODE`: phones already in the group ask for the new one and carry on as before.
- **Hide someone** from the list and the counts, keeping their picks: `npx wrangler@latest d1 execute DB --remote --command "UPDATE members SET hidden = 1 WHERE name = 'Ana'"`. They won't notice, and `hidden = 0` brings them back. A database made before this existed needs `ALTER TABLE members ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0` once, before the Worker is deployed.
- **Delete someone** for good: the same with `DELETE FROM members WHERE name = 'Ana'`. They can join again if they have the code.
- **Delete everything after the festival:** `npx wrangler@latest delete`, then delete the database in the Cloudflare dashboard.
- **No signal:** phones show the last counts they got and send changes later. Two phones of the same person merge.
- The group holds up to 100 people (`MAX_MEMBERS` in `worker/index.js`).

## Languages

English (US) and Portuguese (BR). The app starts in the phone's language, or Portuguese if the phone uses neither (`DEFAULT_LANGUAGE` in `i18n.js`), and the settings menu changes it. Each person's choice is remembered on their device. All text is in `i18n.js`; the note at the top says how to add another language. Stage names and set titles come from the data and aren't translated.

## Change the app itself

After editing html, css, js or icons, change `VERSION` in `sw.js`. Otherwise phones keep the saved copy.

## Updates

Phones get a new version when the app is opened or brought back to the front, as long as `VERSION` in `sw.js` changed. If nobody is in the middle of something, the page reloads by itself; otherwise it waits for the next time. "Update app" in the settings menu does it right away. Neither touches favorites, names or the group.

## Search

One box finds sets by name, day, time, or a mix: `alok`, `22h`, `wed 10pm`, `30 dez madrugada`. It reads English and Portuguese, ignores accents, suggests names for typos, and includes stages that are turned off. The rules are in `parseQuery` in `lib.js`, with examples in `tests/search.test.js`.

## Share links

`https://calko-dev.github.io/up19/#name=Ana&picks=bcd-fgh-jkm`

The part after `#` stays in the browser and isn't sent to the server. Opening a link only ever adds favorites, and unknown IDs are skipped.

## Good to know

- A festival day runs 06:00 to 06:00, so a 03:30 set is listed under the night before.
- On iPhone, the settings menu shows how to add the app to the Home Screen. That version keeps its own storage, so people pick their name there to get their favorites back. The shortcut carries the group code because `app.js` leaves the manifest out on iPhone, where Safari then saves the current address. If it gets lost, the app asks for the code.

`npm test` checks links, clashes, IDs and the data. The font is Anybody (SIL Open Font License, see `fonts/LICENSE.txt`).
