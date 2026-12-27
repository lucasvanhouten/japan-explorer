# If something breaks

For the assistant running the kit. The person planning the trip should never have to debug it, and rarely needs to hear about it: repair your copy, or finish the plan another way.

**What must survive any fault:** the itinerary table (stops, nights, a place to stay, sourced travel times), every answer they have given, and travel times nobody made up. The route page, the trip page and the map help; the plan is complete without them.

## 1. Test it

```
node builder/check.js
```

It tests each part in under a minute, changes nothing, and names what to use instead of a broken one. Run it at the start, after an update, after any repair, and when a command gives a surprising answer.

## 2. Repair it, in this order

1. **Read the message.** The route tool names the option, place or route it did not recognise and lists the ones it knows. Most failures are a spelling. A message ending *a fault in the program* gives the file and line instead: go to step 2. `node builder/route.js places` lists every place.
2. **Restore the file.** `check.js` lists files that are missing or differ from the release. In a git copy, `git checkout -- <file>` puts it back, and works offline; if the change was committed, `git log -- <file>` finds the version before it. Ask first if someone changed it on purpose. Otherwise download the kit again into a new folder.
3. **Fix the code here.** The tools are plain Node.js with nothing to install, and yours to change. Find the cause, make the smallest change, then run the checks in part 4. Never "fix" a number by typing one in.
4. **Go round it.** After two failed attempts, use the fallback below and carry on with the trip.

| What you see | Usual cause | Do this |
|---|---|---|
| `node: command not found` | No Node.js | Offer once to install the current version. On a no, use the tables in `data/` |
| `unknown option` or an unknown place | Spelling, or an option from another command | Use the list in the message |
| A leg says *to confirm* | No researched time for that pair | Search `data/transit-legs.md` both ways round, then look it up live and label it an estimate |
| The route page is blank or shows other stops | A missing file, an old address, or a page left open from before | Run `check.js` first. Then make it again with `--page route.html`, which carries its own route |
| The route page address won't open | The server is not running, or it took another port | `node builder/serve.js` prints the right one. Open the `--page` file instead if it still fails |
| An artifact or preview refuses the page | Size limit, or scripts are blocked | Send the file for them to open in a browser, or paste the itinerary table |
| `places.js` finds nothing | The filters are too tight, or the guide doesn't cover that town | Loosen the filter it names. For a town it doesn't hold, search live |
| The calendar or map file won't import | It was opened, not imported, or the phone app can't import | Import it on a computer: Google Calendar's Settings, or google.com/mymaps |
| `out-and-about.js` stops, or the page or widget looks wrong | A stay without a position, a town the guide doesn't cover, or no internet for its streets | `out-and-about.md` has its own table of faults |
| A photo or map is missing on the trip page | No internet, or the address moved | Leave it out; never swap in another place's photo |
| A web page the kit links to is gone | Places close and sites move | Search for the place by its Japanese name, say what you found, and offer the runner-up |
| `git pull` refuses | Your own changes are in the way | Commit them first, or skip the update and plan with what you have |

**If a part cannot be repaired:** routes are in `data/spines.md`, places to stay in `data/inns.md` and `data/hotels.md`, travel times in `data/corridors.md` and `data/transit-legs.md`, restaurants in `guides/dining/index.md`, shops in `guides/shops-and-arcades.md`. Add up travel by hand, with the sum shown.

## 3. Changing it to suit them

- **Any stops, any order:** no change needed. `plan "<place>:<nights>,…"` prices any list.
- **A hotel or inn they like:** put it straight in the itinerary table with its link. To have `stays` print it too, copy a similar entry in `builder/shortlist.json`.
- **The look of the trip page:** change the finished page rather than the template.
- **The page and widget for walking around:** `guides/out-and-about-template.html` and `builder/near-me-now.js`, then run `out-and-about.js` again.
- **Travel times:** `builder/route-data.js` holds them. Change one only from a timetable, and note which.

## 4. Before you call it fixed

- [ ] `node builder/check.js` ends with *Everything works.* If you changed a kit file on purpose, it should be the only one listed as different.
- [ ] The command that failed now works, with their real route.
- [ ] The nights add up to their trip, and the travel total equals its legs, airports included.
- [ ] The page shows their stops in their order, with no `undefined`, `NaN` or empty box. Open it and look. Remove a stop and put it back: the totals move and return.
- [ ] It reads at phone width without scrolling sideways.
- [ ] Every answer they gave before the fault is still in the plan.

If you cannot open a page to look at it, say you have not seen it.

## 5. Tell the project

If the fault is in the kit rather than your copy, offer to report it at https://github.com/lucasvanhouten/japan-explorer/issues, and send it only with their OK. Give the command, the message and the `built` date from `MANIFEST.json`. Leave out their dates, names, bookings and route.
