# Apex Line

Mobile portrait motorsport career simulator. Create a pilot, learn the controls, and work through three-race seasons from Karting to Apex 1. The prototype uses the fictional Kızıl Vadi GP for each race weekend. Race prizes fund physiotherapy and cornering practice. Race results and the three-question press mini-game change the relationships with the owner, team, and fans. Those relationships unlock owner bonuses, physiotherapy discounts, and sponsor bonuses. During a race, a live 2D view shows the twenty open-wheel cars, with an optional camera that follows the player. Passing opportunities switch to a cockpit view with three successive traffic gaps. The career shop offers permanent car paints for in-game credits.

Requires Node 22+. Run `npm install`, then `npm start` and open <http://localhost:3000>. Use `npm test` to build the project and run the race-engine, career, team, timing, track-view, overtaking, and save-migration tests.

The Turkish interface supports touch and keyboard. Press Space or Enter for timing inputs. During an overtaking intervention, swipe the cockpit view left or right, tap the steering buttons, or use the arrow keys to change lanes. The pilot, career, budget, relationships, training records, and race state are saved in the current browser. Press interviews save progress after each answer. Speaking on the green cue boosts positive effects, and normal answers stay available. Existing race saves are picked up after pilot creation and the introduction. Changing tabs pauses the race and resets any unfinished timing attempt so it can be replayed on return.

Open `/?refleks` for the standalone reaction test. A completed attempt can be shared as a portrait PNG or downloaded. Timing uses browser input timestamps to exclude dispatch delays. The optional measurement readout reports dispatch delay. Hardware latency still needs physical device measurements.

The track uses the engine’s timing order and a compressed visual distance between laps. The picture stops at interventions and when paused. The operating system’s reduced-motion setting changes the view to one static update per lap.

See [engine design](docs/ENGINE.md) and the [game design document](https://chatgpt.com/space/page_f65590cb817481918edb8ea9497dc014).

## Android and iOS

The simulation and touch logic use TypeScript, with plain HTML and CSS for the web interface. The race engine stays independent from the DOM and can be tested under Node. `npm run build` produces a self-contained web app in `dist/`, the directory to use as Capacitor’s `webDir` when native shells are added.

The browser prototype uses local storage. Verify save recovery and touch latency on actual Android and iOS devices before release. Mobile packaging and native lifecycle/storage integrations are future work.
