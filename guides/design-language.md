# The design language

How the Route Explorer and the trip page look, for any other page, card or widget made from a plan. For the trip page
itself, run `builder/trip-page.js` and change nothing: it already looks like this. Whether a design works is judged by
`design-principles.md`.

## Colour: white page, azuki red, near-black ink

White, one deep red-bean red, and ink. **Never cream, beige, tan or terracotta, and no blue.** Those are what a
machine-made page looks like by default; the photographs bring the warmth. Follow the reader's light or dark setting.

| use | light | dark |
|---|---|---|
| page | `#ffffff` | `#15161a` |
| header band | `#5b1a2b`, white text | `#3d101c`, white text |
| recessed panel | `#f3f4f6` | `#24262c` |
| rules, borders | `#e1e4e8` / `#c4c9d0` | `#2f323a` / `#4b505a` |
| text: main, body, secondary | `#14181f` / `#2c323b` / `#4d535e` | `#f0f0f2` / `#d6d8dd` / `#b3b7c0` |
| map: sea, land, coast | `#4a1220` / `#b06a79` / `#d3a0ab` | `#34101a` / `#955464` / `#b9808f` |
| map: route line and stops | `#ffffff` | `#ffffff` |
| ryokan night | `#8f2a45` | `#e08aa0` |
| city night | the ink | the ink |
| night in a smaller town, not at an inn | `#8a909b` | `#8a909b` |
| a time still to confirm | `#b3261e` | `#ff9d8f` |

Colour means something or it isn't there: red for a ryokan night, ink for a city, and the word beside it every time.
Links and buttons are ink, underlined or outlined. No gradients, shadows or seasonal tints.

## Type

`"Helvetica Neue", Helvetica, Arial, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif`, for everything. No second
face, no typewriter face, no web font, no small capitals. Headings are heavy and slightly tight. Nothing under 13px on a
laptop or 14px on a phone.

## Layout

- One column, about 770 to 1,060px wide. A phone gets the same facts in the same order, never fewer.
- Square or nearly square corners, single hairlines, no floating cards. Everything lines up on one left and one right edge.
- Buttons a finger can hit: 44px on a phone.
- The answer comes first: how many nights, how much travel, where. Then the map, then the stops in order.

## The pieces

- **The map** is a drawing of the route on Japan's outline, cropped to the trip. Stops are dots with their names in white
  boxes; no numbers. The land stands clearly apart from the sea. A solid line is a journey on the ground, a dashed one a flight. A trip that flies is drawn close on the side with more
  stops, and the far city is named where its line leaves the map. Names never overlap: a place with no room for its name
  is left to the list, and stops that crowd together get a closer map. Positions come from `guides/trip-visual-stops.json`, never by eye.
- **The strip of nights** has one box per night with its date, coloured by the kind of night, and the place named once
  underneath. The key under it says each colour in words.
- **A stop** is headed by where they sleep, then the town, dates, nights, meals and price. A coloured left edge repeats
  the kind of night. Its photos close the card; a card without photos is complete.
- **A journey** sits between two stops: both ends named, how, how long, how many changes. Warnings go here, as one plain
  sentence.
- **Two versions side by side** use the same rows, in the same order and units.

## Words and numbers

- Times are words, to five minutes: `2 hr 45 min`. The Route Explorer alone writes `2h45`, because its times stand in narrow columns. An estimate says so. A time nobody has researched says `Travel time not
  known yet`, and the total reads `at least`.
- Each fact appears once. No captions that repeat the photo, no notes on how the page was made.
- Nothing hides behind a hover. No emoji, no decorative icons; a symbol explains itself or goes.
- Only facts from the plan or the kit's tables.
