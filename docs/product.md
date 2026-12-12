# Product goals

Forma should let people create a tool just when they need it. The tool stays on their home screen and can evolve through conversation. A household should find Forma useful even if it owns no smart home devices.

## A first-use example

At game night, someone asks, “Make a scoreboard for four players. First to 100 wins.”

1. A usable scoreboard appears on the tablet. Everyone can see the scores and tap to change them.
2. “Give Sarah five points” updates the score locally.
3. “Actually, we need to win by ten” changes the rule and keeps the current scores.
4. “Keep a leaderboard across games” gives the household a reason to return next week.

The important test comes when the rules change halfway through a game. Can the user make that change in one sentence and carry on playing?

## Principles

- **Make everyday actions fast.** Once a tool exists, common actions should work locally, including when the network is unavailable.
- **Keep the result visible.** Voice is the primary input. Touch controls and visible state let everyone use the same screen.
- **Protect continuity.** Restarting the device or editing an application should preserve its data.
- **Start with hardware people own.** Target inexpensive Android phones and tablets with a normal APK installation.
- **Keep services optional.** Core use should require neither a hosted project backend nor Home Assistant. Remote AI features may require connectivity and an eligible account.

## Other situations to test

- A household rotates chores, then changes the rotation when someone misses a turn.
- A person tracks water intake, then adds a weekly chart using the history already recorded.
- A family creates a packing checklist, then reuses it for the next trip with different items.

These examples test recurring schedules, historical data and reuse. They are prompts for exploration, not a list of built-in apps.
