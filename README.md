# Apex Line

Mobile portrait motorsport career simulator. The browser prototype covers the garage, qualifying, and a full 60-lap race at the fictional Kızıl Vadi GP.

Requires Node 22+. Run `npm install`, then `npm start` and open <http://localhost:3000>. Use `npm test` to build the project and run the race-engine tests.

The Turkish interface supports touch and keyboard. Press Space or Enter for timing inputs. During DRS, hold Space or Enter and press an arrow key to simulate a swipe. Race state is saved in the current browser. Changing tabs pauses the race and resets any unfinished timing attempt so it can be replayed on return.

See [engine design](docs/ENGINE.md) and the [game design document](https://chatgpt.com/space/page_f65590cb817481918edb8ea9497dc014).

## Android and iOS

TypeScript is the shared language for the simulation and the touch UI. The race engine stays independent from the DOM and can be tested under Node. `npm run build` produces a self-contained web app in `dist/`, the directory to use as Capacitor’s `webDir` when native shells are added.

The browser prototype uses local storage. Verify save recovery and touch latency on actual Android and iOS devices before release. Mobile packaging and native lifecycle/storage integrations are future work.
