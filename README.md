# Dale

**Roll the dice, join a family, and live a whole life in a country that carries on without you.**

Dale is an isometric life simulation. It mixes the daily lives of The Sims, the property of
Monopoly and the long-range planning of chess. The country is invented and so is everybody in it.

![A neighbourhood in Dale, with residents walking between home, school and work](docs/images/street.jpg)

Around 1,400 people live here when you arrive. Each one has a family, a temperament, a home, money,
health and a reason to get up in the morning. They look for jobs, open shops, fall in love, move
house, get ill and die, whether or not you ever meet them.

## Play it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/JasmineODaniel/dale.git
cd dale
npm install
npm run dev
```

Open the address it prints, usually <http://localhost:5173>.

To make a copy that needs no server, run `npm run build:single` and open `dist-single/index.html`.

## How a game goes

1. **Roll.** Eight dice decide your age, class, family, support, fortune and the kind of place you
   live in. The game then finds the child already living in the country who fits best.
2. **Settle in.** You may change your age (10 to 17), first name and looks once. The family stays as it is.
3. **Plan your week.** You have 168 hours. Sleep, lessons, study, work, friends and family all come
   out of them. Hours you leave free pay for everything else, from talking to your mother to
   applying for a job.
4. **Press play.** Weeks pass and things happen. Some arrive as letters that want an answer.
5. **Live with it.** When your character dies, you see how the life went on six separate scales.
   There is no total. You can carry on as a child, grandchild or other relative.

| Control | What it does |
| --- | --- |
| Drag, scroll, arrow keys, `+` `-` | Move and zoom the street |
| Press a person or a building | See who or what it is, and act on it |
| `Space` | Pause or play |
| `1` `2` `3` | Speed |
| `Esc` | Go back, or close the page |

## What you can do

| | |
| --- | --- |
| **Home** | Share a house with family, pay board, rent, buy, choose how well to live, move town |
| **School** | State and private schools, fees, scholarships, tutors, exams, repeating a year, dropping out, trade diplomas, eight university subjects, student loans |
| **Work** | 48 roles on career ladders, interviews, pay talks, promotions, part-time hours, redundancy, freelancing |
| **Business** | 14 industries. Set prices, pay, staff, stock, advertising and equipment. Take on partners, win contracts, borrow, buy rivals, merge, or go bust |
| **Property** | Every building has an owner. Make offers, get a mortgage, let, repair, extend, build on empty plots, and collect a whole street block for higher rents |
| **Money** | Savings, loans, credit, bonds, and shares in listed companies. Business accounts are separate from yours |
| **Health** | 16 conditions, state and private treatment, insurance, stress, sleep and fitness |
| **People** | Friends, partners, marriage, children, feuds, favours, divorce. Everyone remembers how you treat them |
| **Events** | 51 kinds, from a party the night before a test to burglary, fraud and kidnapping |
| **The country** | 8 settlements and 21 neighbourhoods, a business cycle, inflation, interest rates, elections and news |

![The education page, showing what is helping and what is holding a student back](docs/images/school.jpg)

Money helps, but it does not win the game, because nothing does.

## Saving

The game saves to your browser twice a year, when you leave, and when you ask it to. You can also
download a save as a file and open it on another computer.

## More than one player

Up to four people can live in the same country and take turns at one screen (Menu, then *Add a
player*). Online play is not built yet. The simulation is ready for it: see
[the architecture notes](docs/ARCHITECTURE.md#multiplayer).

## Change the country

The name is a field on the title page. Everything else that names the world, such as the currency,
starting year and population, is in [`src/sim/core/config.ts`](src/sim/core/config.ts).

## For developers

| Command | What it does |
| --- | --- |
| `npm run dev` | Play with live reload |
| `npm test` | Run the tests |
| `npm run build` | Check types and build to `dist/` |
| `npm run build:single` | Build one HTML file to `dist-single/` |
| `npm run sim` | Run the country for decades with nobody playing, and print its statistics |
| `npm run play -- 3 steady` | Have a simple bot live three lives (`steady`, `random` or `lazy`) |

- [Architecture](docs/ARCHITECTURE.md): how the pieces fit together
- [Status](docs/STATUS.md): what is finished, what is limited, what comes next

## Licence

MIT. See [LICENSE](LICENSE).
