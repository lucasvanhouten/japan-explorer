# Japan Trip Kit

Plan a trip to Japan with your AI assistant: where to go, where to sleep each night, how long every move takes, and where to eat and shop. It suits travellers who will spend on small inns and good food, and it knows winter better than the other seasons.

<p><img src="images/route-map.png" width="412" alt="A dark red map of Japan with a white line from Tokyo through the Hakone area to Kyoto and Nara, and other places marked with a plus sign that could be added">&nbsp; <picture><source media="(prefers-color-scheme: dark)" srcset="images/route-explorer-dark.png"><img src="images/route-explorer.png" width="412" alt="Two cards from the list of stops: Nara, with its train time, buttons to change the nights and a Remove button, and Osaka with an Add button"></picture></p>

*The route page: add a stop or take one off, on the map or in the list. A plus marks a place this trip doesn't include yet.*

## Start

Paste this into Claude on a phone or computer, or into Claude Code, Cowork, Codex or another assistant that can download files:

```
Download this to plan my Japan trip:
github.com/lucasvanhouten/japan-explorer
```

Your assistant sets the kit up and starts by asking about your trip. You don't need to install or open anything yourself.

**If your assistant can't download it,** save [JAPAN-TRIP-KIT.md](JAPAN-TRIP-KIT.md) with the download arrow at the top of that page, attach it to a chat and ask it to plan your trip. You get the same routes and places to stay, as tables instead of the route page. This uses at least twice as much of a subscription's limit; here is [how to stay under it](guides/token-guide.md).

**If something breaks,** say "Check your copy of the kit and fix it." The kit has [a self-test and repair steps](guides/if-something-breaks.md) for your assistant to follow.

## A finished plan

Each stop has a place to stay, and usually an alternate, with the move between stops.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="images/trip-page-dark.jpg"><img src="images/trip-page.jpg" width="480" alt="Part of a finished plan: the train from Kyoto to Nara, then two nights at an inn, with its dates, price, an alternate and a photograph"></picture></p>

*The last stop of a finished 12-night plan. Prices are a night for two people. Typical on the kit's list: $230–390 for a city hotel, $600–1,000 for an inn with dinner and breakfast.*

## What it covers

- **[Nine routes](stages/3-where-to-go.md)** of 7 to 20 nights, from the classic Tokyo–Kyoto line to Kyushu and Hokkaido.
- **[822 travel times](data/transit-legs.md)** door to door, with train changes.
- **[78 inns and 51 city hotels](stages/4-where-to-stay.md)** chosen for those routes. For photos, scores and more inns, see [ryokancatalog.com](https://ryokancatalog.com).
- **[1,372 restaurants, cafés and bars](guides/dining/index.md)** in Tokyo, Kyoto, Osaka, Fukuoka, Kagoshima and more: what each is like, prices, hours and how to book.
- **[246 shops and galleries and 17 arcades](guides/shops-and-arcades.md)** in Tokyo, Fukuoka, Kagoshima and Yufuin: clothing, craft, knives, records, cameras, books, manga and toys.
- **For your phone:** a map of your places, a calendar with bookings and deadlines, and a page that works offline with addresses in Japanese to show a taxi driver.

## Good to know

- **It can't book for you.** It says what to book and roughly when, and links to the places that take reservations.
- **Check before you pay.** Prices and hours date from autumn and winter 2026. Where the kit isn't sure, it says so.

## Credits and licence

The inn research rests on the FlyerTalk thread [*Japan Luxury Ryokans – A Primer + Impressions*](https://www.flyertalk.com/forum/34617783-post1.html), above all on the first-hand reviews by its author, who writes as KI-NRT, and on the many members who added their own stays. Restaurant research leans on [Tabelog](https://tabelog.com/en/), Japan's main restaurant review site. Inn photographs belong to the properties.

This is an independent project, not connected to any tourist board, railway or property. Documents and data are CC BY-NC-SA 4.0: share and adapt them for non-commercial use, with credit, under the same terms. The code is MIT. Full text in [LICENSE](LICENSE).
