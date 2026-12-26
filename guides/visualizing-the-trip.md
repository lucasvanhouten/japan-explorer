# Showing the trip on one page

One command draws the finished plan as a web page: the route on a map, the nights as a strip of
dates, every journey and stay in order, the inns' photos, and the totals in one line.

```
node builder/trip-page.js "tokyo:5,hakone:1,kyoto:5,nara:1" --in HND --out KIX --start 2027-10-20 \
  --stay "tokyo=K5|The Okura" --stay "nara=Tsukihitei|Fufu Nara" --out-file japan-trip-plan.html
```

Take the stop string, airports and date from the plan the traveller agreed. `route.js` supplies every
time, date and total, so there is nothing to work out or type. **Do not open the template or read the
finished page back**: the command prints the file, the totals, and anything it could not match.

| option | what it does |
|---|---|
| a second stop string | draws two versions on one page: a side-by-side table, both maps to one scale, and only what differs shown in full the second time; three is the most |
| `--stay "place=A\|B"` | the chosen stay, then the alternate, by name; a second visit is `"tokyo@2=..."` |
| `--start YYYY-MM-DD` | fills in the dates |
| `--title "..."` | the page's title; without it, "Japan in October" |
| `--watch "a>b=..."` | one sentence of warning inside that journey (see below) |
| `--no-photos` | a page of about 30 KB; photos add about 250 KB per inn |
| `--out-file` | where to write it, ending in `.html` |

A stay on the kit's shortlist gets its price band, "room only" or "dinner and breakfast", and two links:
"Map" (its Google Maps listing) and "About the inn" (its page on ryokancatalog.com) or "About the hotel"
(the hotel's own site). An inn in the catalogue but not on the shortlist gets the same, without a price. Any
other name is printed as given, with a Google Maps search as its "Map" link and "Meals and price not known yet;
ask the hotel". An alternate in another town says which town. A stop with no stay is headed by its town and says
none is chosen yet. Every link opens a new tab. Inns have photos, fetched large from ryokancatalog.com while the
page is made, a bath or a room first; city hotels have none, and a card is complete either way.
If the command says a name could be two places, run it again with the full name.

## When to draw it

Draw it; don't offer it.

- **At the close of Stage 4**, once the stops have their stays.
- **Again at the close of Stage 5**, and whenever a stop, a night or a stay changes. It is one command, so
  never leave an old page standing.
- **When two routes are still open**, give both stop strings and show them on one page.
- Not before the itinerary table exists, and never in place of it.

## Showing it

1. **As an artifact, wherever you have that tool** (a page inside the chat; it opens on a phone too). The
   page is one file that loads nothing from the network, photos included. Publish it from its file path
   if the tool allows. If you must paste the page in, make it with `--no-photos` first.
2. **Otherwise send them the file** and say: "open it in a browser; there is nothing to install."
3. Never hand over a link to a path on your machine, or a page that needs a server.

Say what it is in one line, then stop. If the command prints a problem with the route itself (a stop over
its usual nights, a leg to confirm), raise it in the chat; the page does not carry it.

## A watch line

Most plans need none, and two is the most for a page. Use one only where a journey could cost them a day:
the day needs a car, it is a ferry, the bus must be reserved, or the road or line closes or slows in winter.
Snow and ice only for winter dates: between mid-April and mid-November the command prints a CAUTION and names
the date. Reword the line to what is true then, keeping the useful half, and run it again: not "it runs slow
in snow" in April but "trains out of Nikkō run about once an hour; check the time the night before".
The sentence comes from that leg's own note in the tables. Booking terms, diets, shuttles and prices to
check go in the plan, never on the page.

## Changing something by hand

Change the command and run it again: that covers stops, nights, stays, dates, title and warnings. Edit the
HTML only for wording the command has no option for, with a find-and-replace on that line. When you do:

- Add nothing that is not in the plan or the kit's tables: no time, price, coordinate or line of atmosphere.
- Leave the `<style>` block alone, and add no script, web font or outside image: an artifact blocks them.
- Dates read `Wed 20 Oct`, everywhere. Times read as words (`2 hr 45 min`), and the total is the sum of the times
  as printed. A journey names what it is made on, in order (`Ferry, then train`). An airport journey says which
  station its time is counted from. A journey nobody has researched says `Travel time not known yet`, stays
  out of the total, and makes the total read `at least`. A price the kit does not hold reads
  `Price not known yet; ask the inn`.
- A card is headed by the place they sleep, never numbered. In the strip and on the card's edge, near-black is a
  city night, dark red is an inn night, grey is a night in a smaller town that is not at an inn. Nothing else on
  the page is coloured to look nice; links are plain ink, underlined.
- On the map, solid is a journey on the ground and dashed is a flight. A thin line joins a name to its dot.
- No to-do list, day-by-day cards, icons or hidden text.

**No Node.js, or only the single-file kit?** Fill `guides/trip-visual-template.html` by hand: it is the same
page, already filled with the sample trip. Five EDIT marks show what to change, and the notes at its top give the map
arithmetic. Take the photos out if it will be an artifact, because the template loads them from the web.

## Before you hand it over

Look at it once if you can, at phone width. The first stop's name and the total on the page match the plan,
every stay is the one they chose, and no two map labels touch (the command says so if it was too crowded).
