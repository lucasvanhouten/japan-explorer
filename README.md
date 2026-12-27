# Japan Trip Kit

Plan a trip to Japan with your AI assistant: where to go, where to sleep each night, how long every move takes, and where to eat and shop. It suits travellers who will spend on small inns and good food. [Start with one line.](#start)

<p><picture><source media="(min-width: 601px) and (prefers-color-scheme: dark)" srcset="images/trip-page-dark.jpg"><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="images/trip-page-phone-dark.jpg"><source media="(max-width: 600px)" srcset="images/trip-page-phone.jpg"><img src="images/trip-page.jpg" width="100%" alt="A finished plan called Autumn in Japan: a map from Tokyo through Izu to Kyoto and Nara, a calendar showing where each night is spent, then each journey and place to stay, with prices and photographs of an inn"></picture></p>

*The first two stops of a finished 10-night plan. The page goes on to list every journey and stay, with prices.*

## Start

Paste this into Claude on a phone or computer, or into Claude Code, Cowork, Codex or another assistant that can download files:

```
Download this to plan my Japan trip:
github.com/lucasvanhouten/japan-explorer
```

Your assistant sets the kit up and starts by asking about your trip. You don't need to install or open anything yourself.

**If your assistant can't download it,** save [JAPAN-TRIP-KIT.md](JAPAN-TRIP-KIT.md) with the download arrow at the top of that page, attach it to a chat and ask it to plan your trip. You get the same routes and places to stay, as tables instead of the Route Explorer. This uses at least twice as much of a subscription's limit; here is [how to stay under it](guides/token-guide.md).

**If something breaks,** say "Check your copy of the kit and fix it." The kit has [a self-test and repair steps](guides/if-something-breaks.md) for your assistant to follow.

## Changing the route

As you plan, your assistant opens the Route Explorer for you: nine routes to start from, each with stops to add, take off or stay longer in.

<p><picture><source media="(min-width: 601px) and (prefers-color-scheme: dark)" srcset="images/route-explorer-dark.jpg"><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="images/route-explorer-phone-dark.jpg"><source media="(max-width: 600px)" srcset="images/route-explorer-phone.jpg"><img src="images/route-explorer.jpg" width="100%" alt="The Route Explorer on the Kanazawa Loop: 12 nights and 9 hours 5 minutes of travel, a map from Tokyo through Yudanaka and Kanazawa to Kyoto with other places marked by a plus sign, and the list of stops with Swap and Remove buttons"></picture></p>

*A picture of the Route Explorer. In the real one, the map and the travel time change with every stop.*

## On the street

Once you know where you're staying, your assistant can make two things for your phone from the kit's restaurants, cafés, bars and shops, plus anything you've booked or saved.

**Out and about** is a page with what's open near you, how far it is on foot, and what is on each day of your trip.

<p><picture><source media="(min-width: 601px) and (prefers-color-scheme: dark)" srcset="images/out-and-about-dark.jpg"><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="images/out-and-about-phone-dark.jpg"><source media="(max-width: 600px)" srcset="images/out-and-about-phone.jpg"><img src="images/out-and-about.jpg" width="100%" alt="Out and about near a Kyoto hotel on a Saturday evening: a list of open places from 4 minutes' walk, each with a line on what it serves and when it closes, beside a street map with rings at 5, 10 and 15 minutes"></picture></p>

**Near me now** is an iPhone Home Screen widget with the nearest open places, wherever you are standing.

<p><img src="images/near-me-now.png" width="342" alt="The widget in central Kyoto: a small dark street map with lettered pins, then five open places from 4 minutes' walk, the nearest lit up with what it is, its hours and a link to Google Maps"></p>

*Both are made for your own trip and stay private to you. The list is longest in Tokyo, Fukuoka, Kagoshima, Kyoto and Osaka. The widget needs iOS 26.4 or later and the Claude app.*

## What it covers

- **[Nine routes](stages/3-where-to-go.md)** of 7 to 20 nights, from the classic Tokyo–Kyoto line to Kyushu and Hokkaido.
- **[822 travel times](data/transit-legs.md)** between places, with waits and train changes counted.
- **[78 inns and 51 city hotels](stages/4-where-to-stay.md)** chosen for those routes. Two people typically pay $230–390 a night at a city hotel, $600–1,000 at an inn with dinner and breakfast; the most sought-after inns, like Asaba in the plan above, cost more. For photos, scores and more inns, see [ryokancatalog.com](https://ryokancatalog.com).
- **[1,372 restaurants, cafés and bars](guides/dining/index.md)** in Tokyo, Kyoto, Osaka, Fukuoka, Kagoshima and more: what each is like, prices, hours and how to book.
- **[246 shops and galleries and 17 arcades](guides/shops-and-arcades.md)** in Tokyo, Fukuoka, Kagoshima and Yufuin: clothing, craft, knives, records, cameras, books, manga and toys.
- **For your phone:** a map of your places, a calendar with bookings and deadlines, and a page that works offline with addresses in Japanese to show a taxi driver.

## Good to know

- **It can't book for you.** It says what to book and roughly when, and links to the places that take reservations.
- **It knows winter best.** Advice for the other seasons is thinner.
- **Check before you pay.** Prices and hours date from autumn and winter 2026. Where the kit isn't sure, it says so.

## Credits and licence

The inn research rests on the FlyerTalk thread [*Japan Luxury Ryokans – A Primer + Impressions*](https://www.flyertalk.com/forum/34617783-post1.html), above all on the first-hand reviews by its author, who writes as KI-NRT, and on the many members who added their own stays. Restaurant research leans on [Tabelog](https://tabelog.com/en/), Japan's main restaurant review site. Inn photographs belong to the properties.

This is an independent project, not connected to any tourist board, railway or property. Documents and data are CC BY-NC-SA 4.0: share and adapt them for non-commercial use, with credit, under the same terms. The code is MIT. Full text in [LICENSE](LICENSE).
