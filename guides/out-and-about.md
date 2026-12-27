# Out and about, and the widget that goes with it

Two things for their phone, made from their own trip by one command:

- **Out and about**, a page for the street: what is open near them, how far on foot, a map, their days, and a card for each place with its hours, price, Japanese address and Google Maps link.
- **Near me now**, an iPhone Home Screen widget with the nearest open places on a small map.

**Goal:** both are on their phone before they fly, show their hotels and their saved places, and you have looked at each one yourself.

Offer it once the stays are booked. It needs Node.js and this whole kit.

## 1. Fill in the trip file

It is the same file the map and calendar come from. If they have one, use it.

```
node builder/places.js save --example > my-trip.json
```

Replace everything in it with their trip.

| Part | What to put |
|---|---|
| `stays` | Every hotel, with `from` and `to`. Many hotels in the guide fill in their own position. The command names any that don't: give those `"position": "35.6591,139.7006"`, latitude then longitude, from Google Maps or OpenStreetMap |
| `places` | What they have booked and what they like. `"place"` for one in the guide, by its whole name. For any other, `"name"` and `"position"`, and also a `"kind"` (restaurant, cafe, bar or shop; an arcade counts as a shop; or what else it is, such as museum), a `"note"` of up to 38 letters that says what it is and what sets it apart, in plain English (“dipping ramen”, not “tsukemen”; no hours in it), and `"hours"`. Add its Google Maps link as `"map"`: without one, the page searches Google Maps for its name. These start out under Saved. `"booked": true` with a date and time puts it on that day |
| `trains`, `flights`, `deadlines` | As on their tickets. They appear under Days. A flight needs the city at each end: ask for their home city |

`"hours": "Thu-Mon 10:00-17:00, Sat 10:00-15:00"` names the days a place is open. A day left out is closed. With two sittings: `"Tue-Sun 11:30-14:00 17:30-22:00"`. It also works on a `"place"` the guide has no hours for. Take the hours from the place's own page. The page says "usually" with them, because one source can be out of date.

Never guess a position, an hour or a booking. Leave out what you don't know: the page says so.

## 2. Make both

```
node builder/out-and-about.js my-trip.json --out phone
```

It writes `phone/out-and-about.html` and the folder `phone/near-me-now/`. It prints how many places each town has and which kinds the guide lacks there ("no shops"): add some if they would like them. It also checks the finished widget against the guide, and lists under `Check:` anything to fix in the trip file.

The guide covers Tokyo, Kyoto, Osaka, Fukuoka, Kagoshima and some smaller cities. In a town it doesn't cover, find six to ten good places yourself and add them to `places` with a position, kind, note and hours. Without hours a place can never show as open, and the town looks empty. Take a position from Google Maps where OpenStreetMap has none. Hours in a directory are often old: if a place has no page of its own, use its Google Maps hours. Mark your own suggestions `"saved": false`, so that Saved holds only what the travellers chose.

Tastes (“we like jazz bars”) are not places. Show them five or six from the guide that fit, with `node builder/places.js find --city tokyo --text "jazz"`, and add the ones they pick.

Check on its own page that every sight and shop they named is open on their dates: museums close for months at a time. The streets of such a town come from OpenStreetMap while the command runs, so it needs the internet once.

## 3. Look at it

Open the page at phone width and check:

- [ ] It opens near their first hotel on their first evening. During the trip it opens on now, in Japan's time.
- [ ] The nearest open place leads, and the walking minutes grow down the list.
- [ ] The map shows streets and the pins stand on them.
- [ ] Change moves the start to another hotel, a station or a sight, and to another day and time. Try each city.
- [ ] Days shows every hotel, train and booking on its date.
- [ ] Saved holds what they asked for.
- [ ] Three places picked at random match their Google Maps page: hours, and the pin in the right street.

If you cannot open a page to look at it, say you have not seen it.

## 4. Put the page on their phone

**Publish it as a private artifact, unchanged, from its file path** (in Claude, a page with its own link). Where the tool asks for a served name, that is `index.html`. They open the link on their phone and can keep it on the Home Screen. When the plan changes, run step 2 again and publish to the same artifact, so the link stays.

- Inside Claude the page usually can't see where they are. They press Change and type a station, or press a street on the map. The widget does know where they are.
- A place they save on the phone stays on that phone, and some phones forget it. To keep it for good, add it to the trip file.
- No artifacts? Send the file. It is one page that loads nothing, so it also works offline.

## 5. Put the widget on their iPhone

It needs iOS 26.4 or later and the newest Claude app, signed in to the account that publishes it.

**If you are Claude and have a skill called `iphone-widget-builder`,** load it and publish the folder:

1. The folder is a finished widget. Skip the skill's steps for inventing a look, and don't edit `widget.js`. The check may tidy `widget.json` by itself.
2. Run the skill's `check.mjs` on the folder. It must say `Kind: design only`, or that nothing is left. Its `design(` lines are part of this look: leave them, also when the command ends with an error code because of them. Any other line, such as `broken(`, `cut(` or `layout(`, is a real fault: go to "If something is wrong".
3. Look at the pictures it draws. If it says it can make none, it still leaves an `.svg` for each size: open those in a browser. No browser either? Read what it says each size shows. They show the first hotel, because the check does not run in Japan. For each other hotel, add `--hotel 2` (or 3) to the command in step 2 and run the check on the extra folder it writes. Look at that copy, but publish `near-me-now`.
4. Run it with `--page`. It prints which tool to call and which files to send: follow that, one new private artifact, and never the `index.html` it writes unless it says so. Then give them its list of steps for adding the widget.

**If you don't have that skill,** send them `widget.js` and `widget.json` and these words to paste, with both files attached, in the Claude app on their iPhone:

```
Make this my Home Screen widget. The two files are finished: keep the code and
the look, run your widget check on them, and publish them.
```

**When the plan changes,** run step 2 again and publish to the same widget, never a second one. **To take it off the phone,** they remove it like any widget.

**On Android** the page works the same. The widget is made for iPhone; Claude builds Android widgets in another format, so an Android user's Claude would have to rebuild it from this folder. That has not been tried.

## If something is wrong

Change the source, then run step 2 again. Never edit what it writes.

| What you see | Do this |
|---|---|
| "no position for …" | Add `position` to that stay |
| "… has 3 places" under `Check:`, or an empty town | The guide holds little there. Add your own, with hours (step 2) |
| Pins but no streets | The street map couldn't be fetched. Run it again with the internet on; `--no-fetch` skips it |
| Wrong hours or a closed place | Correct that place in `builder/eat-and-shop.json` after checking its own page, and tell them |
| `the guide has "…", not "…"` | Only part of the name matched, and it may be another place. Compare the address before you use either |
| A `broken(` or `cut(` line | Usually a long name or note of theirs. Shorten it: a name to 22 letters, a note to 38 |
| "looks shut on …" under `Check:` | The booking falls on a day or hour the guide has as closed. Tell them, and check with the restaurant: a booking can be right and the usual hours wrong |
| "Check hours" on their own places | Add `hours` (step 1) |
| The widget shows a hotel, not where they are | Location is off, or they are not in Japan yet. In Japan: allow location for Claude's widgets and turn on Exact location |
| They want other colours, or another order | The page is `guides/out-and-about-template.html`, the widget `builder/near-me-now.js`. Read `design-principles.md` first, and look at the result at phone width, light and dark |
| `unknown name` or a fault in the program | `node builder/check.js`, then `if-something-breaks.md` |

## Done

- [ ] The command ran with nothing left under `Check:`, or you told them what is left.
- [ ] You looked at the page in each city, light and dark, and at the widget's pictures.
- [ ] They have the page's link and the steps for the widget, and nothing is shared with anyone else.
