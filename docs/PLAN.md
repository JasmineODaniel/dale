# Development plan

The repository started with a licence and nothing else, so there is no existing stack to
preserve. This is the plan the first playable version is built to.

## Stack

| Concern | Choice | Why |
| --- | --- | --- |
| Language | TypeScript, strict | The simulation is a large web of linked records; types catch broken links. |
| Simulation | Plain TypeScript, no DOM, no framework | Must run headless in tests, in a browser, and one day on a server. |
| Interface | React | Dashboards are ordinary forms and lists. |
| World view | Canvas 2D, isometric | Runs on modest hardware. Sits behind an interface so a 3D renderer can replace it. |
| Saves | IndexedDB plus file export | A populated country is larger than localStorage allows. |

## Rules the code follows

1. **One state object.** The whole country is a plain, serialisable `GameState`.
2. **Two ways to change it.** Time passes (`tick`) or somebody acts (`dispatch` a command).
3. **Deterministic.** Same seed plus same commands gives the same world. This is what makes
   saves, tests and future multiplayer possible.
4. **The player is a person.** The player's character is an ordinary `Person` record. The systems
   that move money, health and relationships do not have a separate version for the player.
5. **No dead buttons.** An action appears in the interface only when a command implements it.

## Order of work

1. Core: seeded randomness, calendar, types, configuration.
2. World: settlements, districts, lots, institutions.
3. People: families, households, appearances, personalities, relationships.
4. Systems: economy, employment, education, health, households, property, business, finance.
5. Independent lives: NPC decisions, life events, crime, births, deaths, inheritance.
6. Player: dice, weekly plan, commands, life events with choices.
7. View: isometric districts, country map, dashboards, saves.
8. Balance by running decades headless, then playtesting in a browser.
