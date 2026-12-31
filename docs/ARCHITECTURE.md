# Architecture

```
src/
  sim/        The country. No browser, no framework, no drawing.
    core/     Types, seeded randomness, calendar, read-only queries
    data/     Places, industries, job roles, illnesses, family backgrounds
    world/    Generating land, people, employers and the first families
    systems/  Economy, business, jobs, school, health, households, property, crime…
    events/   Life events with choices
    player/   Dice, weekly plan, commands, succession
    engine.ts One week, in order
  render/     Drawing a neighbourhood
  app/        The clock, the running game, saves in the browser
  ui/         React pages
```

Dependencies point one way: `ui → app → sim` and `render → sim`. Nothing in `sim` knows it is
being watched.

## The rules

**One state object.** `GameState` is plain data: arrays of people, households, properties, firms and
so on, linked by index. Saving a game is `JSON.stringify`.

**Two ways to change it.** `tick(g)` passes a week. `dispatch(g, player, command)` carries out
something a player asked for. The interface never writes to the state itself.

**Deterministic.** All chance comes from a generator whose position is stored in the state. The same
seed and the same commands produce the same country. Tests rely on this.

**The player is a resident.** A player's character is an ordinary `Person` with `player` set. The
same code pays their wages, makes them ill and marks their exams. What differs is who decides:
`player/plan.ts` follows the player's week, and `systems/npc.ts` decides for everybody else.

**No dead buttons.** Every button maps to a `Command` or changes what is on screen. If a command
would be refused, the button is off and says why.

## How the systems meet

A week runs in the order in `engine.ts`: the economy moves, firms trade, people work, children
study, bills fall due, loans are repaid, vacancies are filled, players and then everyone else live
their week, and finally births, deaths, crime and events.

The systems share records and do not call each other's internals much. Some chains worth knowing:

- A recession lowers demand, so firms sell less, cut staff and close. Laid-off parents fall behind on
  bills, stress at home rises, and their children's marks drop.
- Hours of sleep, study and work change health and stress. Those change exam marks and job
  performance, which decide promotions, pay, credit and how large a mortgage is on offer.
- Residents' money raises or lowers a neighbourhood's `development`, which moves prices, rents,
  safety and illness there.
- Owning half of a street block lifts rents by 10%, and all of it by 25%.

## Drawing

`render/scene.ts` turns the state into a description of one neighbourhood: buildings, their
condition, and the routes people walk. It says nothing about how to draw them. `render/iso.ts` draws
that on a 2D canvas and implements the `WorldRenderer` interface. A 3D renderer could implement the
same interface and replace it without touching the simulation or the pages.

The people in the street are real. `systems/routine.ts` works out each resident's day from their job,
school and temperament. Passing cars are decoration.

Weeks and street days run on separate clocks. A street day lasts about two minutes at any speed,
because a whole week of walking in seven seconds would be a blur.

## Multiplayer

Today up to four players share one screen. For online play:

1. A server holds the `GameState` and runs `tick` on a timer.
2. Clients send `Command` objects, which are small and already checked by `dispatch`.
3. The server sends each accepted command, in order, with the week it applies to. Because the
   simulation is deterministic, clients can replay these and stay in step. A snapshot from `save.ts`
   brings in a late arrival.

What that still needs: accounts, a transport, a rule for what happens to events while a player is
away, and hiding other players' private details from each client.

## Testing

`tests/` checks the rules of each system, the player's commands, saves, and what the street shows.
`npm run sim` is for balance: it prints population, unemployment, inflation, class sizes and margins
over decades. `npm run play` lives whole lives with a bot, to find crashes and dead ends.
