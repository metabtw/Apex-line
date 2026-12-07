# Sprint 1 — headless race engine (v0.1)

Apex Line is a single-player portrait mobile racing career game. The engine has no UI dependencies.

- `createRace(seed, grid, tyre, skill, condition)`: 20 drivers, player ID 0.
- `step`: advances one lap only in racing phase. Stops on pending critical event. Finishes at lap 60.
- `resolve`: applies normalized minigame score 0–1; false start adds 5 seconds, apex error removes 15 percentage points of tyre life, pit stop adds 20s transit + 2.1–4.8s service. Stay-out skips pit.
- `standings` sorts accumulated time; `save` and `restore` preserve RNG and pending events. UI must persist serialized state separately.
- Weather is a seeded per-lap transition, 3.5% chance; wet/dry tyre mismatch penalizes pace. AI uses basic automatic pit strategy.
- Balancing values are provisional; no lapping, collisions, multi-stage weather, individual driver skills, qualifying, career rewards or UI yet.

Local verification: TypeScript 5.8.3 / Node 22, six test cases passed, including 100 seeds replayed twice. No mobile or CI tests yet.

Next: qualifying, accessible touch UI, four visual minigames, pause/resume integration, further event and weather tests. 
