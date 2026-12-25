# Neural Frontier 3D

**[Open the live site](https://neural-frontier-3d.vercel.app)**

An interactive 3D machine-learning textbook. Eight ideas are eight places you can explore. Each has a guided lesson, a free-play sandbox and a quiz, and every picture is drawn from the real algorithm running in your browser.

It is written for beginners: you see an idea and play with it before it gets a name, and the maths stays folded away until you ask for it.

![The home map](docs/screenshots/home.png)

|  |  |
|---|---|
| ![Neural Network Cathedral](docs/screenshots/neural-network.png) | ![Attention Observatory](docs/screenshots/attention.png) |
| ![Clustering Islands](docs/screenshots/clustering.png) | ![Reinforcement Maze World](docs/screenshots/reinforcement-learning.png) |

## Run it

Needs Node.js 20.9 or newer. There is no backend and there are no API keys.

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

| Command | What it does |
|---|---|
| `npm run check` | Type check, lint, unit tests and production build |
| `npm test` | Unit tests only |
| `npx playwright install chromium` | Once, before the first browser test |
| `npm run build && npm run e2e` | Browser tests on desktop and phone sizes |

## Deploy to Vercel

The live site deploys by itself on every push to `main`. To deploy your own copy, the defaults work, because every page is static.

1. Open [vercel.com/new](https://vercel.com/new) and import this repository.
2. Leave the framework preset (Next.js), build command and output settings as they are. Add no environment variables.
3. Press Deploy.

Or from a terminal: `npx vercel`, then `npx vercel --prod`.

## The places

| Place | Route | What you do there |
|---|---|---|
| Gradient Descent Valley | `/learn/gradient-descent` | Roll a ball down four landscapes, make it diverge, add momentum |
| Neural Network Cathedral | `/learn/neural-network` | Draw a digit, follow the signal, inspect any neuron, teach it a new answer |
| Federated Archipelago | `/learn/federated-learning` | Train one model across islands that never share their data |
| Attention Observatory | `/learn/attention` | Type a sentence and see which words look at which |
| Overfitting Garden | `/learn/overfitting` | Raise a curve's complexity and watch training and test error part ways |
| Clustering Islands | `/learn/clustering` | Run k-means step by step, from good and bad starts |
| Decision Boundary Terrain | `/learn/decision-boundary` | Plant points and compare three classifiers |
| Reinforcement Maze World | `/learn/reinforcement-learning` | Edit a maze and let an explorer learn it by Q-learning |

There is also a glossary at `/glossary`, and progress with achievements at `/progress`.

## Architecture

```
src/lib/ml/          The algorithms. Pure TypeScript: no React, no three.js, no DOM.
src/lib/engine/      One three.js engine: camera, frame loop, adaptive quality, clean-up, shared parts.
src/lib/state/       Progress and settings in localStorage, the simulation loop, shareable links.
src/components/      The lesson shell, viewport, quiz, charts and controls every module uses.
src/modules/<name>/  One folder per place: component, 3D scene, flat 2D view, quiz.
src/content/         Module list, glossary, achievements, trained digit weights.
tests/               Unit tests for the algorithms and shared logic.
e2e/                 Browser tests for every module.
scripts/             Digit training, measuring, screenshots.
```

Three rules hold it together:

- **Algorithms are pure functions over immutable state.** A module calls `step(state, settings)` and gets a new state. The 3D scene, the flat view, the charts and the lesson tasks all read that same state, so none of them can show something the algorithm did not do.
- **Random numbers are seeded.** The generator's position is part of the state, so a seed replays the same run on every machine.
- **Scenes only draw.** Each module has a 3D scene and a flat canvas view of the same state. If WebGL is missing or fails, the flat view takes over and the lesson carries on.

## Algorithm notes

Every number on screen comes from these. They are written out in `src/lib/ml/` and tested against hand-worked answers, numerical gradients or known properties.

- **Gradient descent.** Exact gradients on four landscapes, with optional momentum: `v = βv − ηg`, then `x = x + v`. Divergence is real: the ball leaves the map when the step size is too large.
- **Neural network.** 196 inputs, hidden layers of 32 and 16 ReLU units, and 10 softmax outputs: 7,002 parameters. Trained offline with Adam on 8,500 MNIST digits with small random turns, slants, stretches and changes of thickness. It gets 96.1% of 1,500 unseen digits right. The same code runs backpropagation live when you teach it.
- **Federated learning.** Sample-weighted FedAvg over a 2-8-4 tanh network (60 numbers), trained by mini-batch SGD on 400 made-up points in four curved arms. The pooled-data comparison is really trained for the same number of epochs. A lost boat still counts its download, and if every boat is lost the model stays as it was.
- **Attention.** Standard scaled dot-product attention with four heads and key size 25, with switches for the causal mask, temperature, scaling and word order. **The query and key matrices are made by hand** from named word features so that each head has a job you can check. They are not learned, and the module says so. The output is a plain average of the heads.
- **Overfitting.** Least squares with polynomials of degree 1 to 14 in a Legendre basis, solved by a one-sided Jacobi SVD, with optional ridge. When there are more coefficients than points it takes the smallest solution, so the double descent you can find is real. Error is RMSE on the training points and on 30 separate test points.
- **Clustering.** Lloyd's k-means split into its assign and move halves, starting at random or with k-means++. An empty centre jumps to the furthest point. The elbow chart keeps the best of at least 30 runs for each k.
- **Classifiers.** Logistic regression, a tanh network with one or two hidden layers, and brute-force k-nearest neighbours. The first two use full-batch gradient descent on cross-entropy. The terrain is the predicted probability on a 65 × 65 grid, and the border is its 0.5 contour.
- **Q-learning.** Tabular, ε-greedy, with no look-ahead value from an ending tile. Values start at 0, which is optimistic because every move costs a little. A walk is cut off after 280 moves. Breadth-first search is used only to show the shortest route for comparison; the explorer never sees it.

## Keyboard and accessibility

Tab to the scene first. Then:

| Key | Action |
|---|---|
| Arrow keys, `+`, `-`, `0` | Turn, zoom and reset the camera |
| `Space`, `N`, `R` | Play or pause, one step, reset |
| `W A S D`, `Enter` | Move a marker and place or choose, in scenes where you can |

Everything you can do by tapping a scene also has a control in the panel. The status line is read to screen readers, colour is never the only signal, and the system setting for reduced motion is respected and can be overridden in Settings. Automated accessibility checks (axe) run on every tab of every module. They do not replace testing with real assistive technology, which has not been done.

## Performance

Measured on the production build with `scripts/measure.mts`: headless Chromium on an Apple M4, one route at a time. "Before" is the build at the end of phase 6 and "after" is the build at the end of phase 7. The raw numbers are in [`docs/measurements`](docs/measurements).

| Route | JavaScript before the scene loads (KB, before → after) | JavaScript in total with 3D (KB, before → after) | Draw calls (before → after) | CPU per frame (ms, before → after) | FPS (before → after) |
|---|---|---|---|---|---|
| `/` | 376 → 208 | 376 → 368 | 169 → 71 | 1.5 → 1.1 | 60 → 60 |
| `/learn/gradient-descent` | 340 → 178 | 340 → 342 | 8 → 8 | 0.5 → 0.6 | 60 → 60 |
| `/learn/neural-network` | 362 → 200 | 362 → 364 | 31 → 33 | 0.6 → 0.7 | 60 → 60 |
| `/learn/federated-learning` | 346 → 183 | 346 → 348 | 68 → 68 | 1.2 → 1.4 | 60 → 60 |
| `/learn/attention` | 347 → 184 | 347 → 349 | 83 → 85 | 1.0 → 1.1 | 60 → 60 |
| `/learn/overfitting` | 345 → 181 | 345 → 346 | 12 → 15 | 0.6 → 0.6 | 60 → 60 |
| `/learn/clustering` | 345 → 182 | 345 → 347 | 25 → 25 | 0.8 → 0.8 | 60 → 60 |
| `/learn/decision-boundary` | 345 → 183 | 345 → 346 | 15 → 15 | 1.8 → 2.1 | 60 → 60 |
| `/learn/reinforcement-learning` | 346 → 184 | 346 → 348 | 25 → 24 | 0.6 → 0.5 | 60 → 60 |

JavaScript is compressed size. The table is for a 1440 × 860 window at two pixels per point. With nothing moving, frames drawn per second went from about 60 to 0 or 1 on every route. Draw calls are read at the end of a short run, so a difference of a few only means the run had got to a different point; the change on the home page is real.

**What changed**

- **three.js loads after the page.** Text and controls no longer wait for it, and the flat view never downloads it. The total with 3D is almost the same.
- **Drawing stops when nothing moves.** Before, every page redrew about 60 times a second even when still.
- **Home models are merged by material**, which cut the draw calls there by more than half.

**What did not improve.** Frame rate was already at the 60 FPS cap of the test browser, so it could not show a gain. CPU time per frame did not go down; most of it is small and varies between runs.

**What this does not tell you.** The graphics chip's own time is not measured. The phone rows in the raw data use a phone-size screen on the same computer, not a phone, so no claim is made about real phones. On slower devices the engine lowers pixel density, then turns off shadows, when the frame rate drops.

## Added beyond the original plan

- **Lesson tasks that check themselves.** A task is ticked only when the running algorithm really reaches the goal.
- **Shareable setups.** Any sandbox can be copied as a link that reopens it with the same settings and seed, for use in class.
- **Compare with your last run.** The valley keeps the previous path and loss curve on screen.
- **Look inside a neuron.** Tap one to see its weights as a picture.
- **Teach the network.** Run real training steps on your own drawing and see what it does to 20 other digits.
- **Trained or random weights.** Switch between them to see what training changed.
- **"Other harvests".** Refit the garden's curve on fresh data to see variance directly.
- **Clustering restarts.** A list of earlier runs with their scores, and a switch to show the real groups.
- **Accuracy for every k**, and held-out points, in Decision Boundary Terrain.
- **Read the explorer's mind.** Look up the learned values of any tile, and send it on test walks with exploring turned off.
- **Pooled-data comparison and accuracy per island** in the archipelago.
- **An attention table** that screen readers can read, next to the picture.
- **A flat 2D view for every module**, which also works as a clearer diagram.
- **Glossary, achievements, and a home map** where tapping open land drops a ball that rolls by gradient descent.
- **Fonts chosen for reading.** Body text is set in Atkinson Hyperlegible Next, designed by the Braille Institute.

## Known limits

No planned module was cut. These are the rough edges:

- Attention's word features and matrices are made by hand, as said above. One head splits "it" evenly between two nouns on purpose.
- The digit network always answers, so it can be confidently wrong about a scribble that is not a digit.
- The garden cuts off curves that leave the plot; the status line gives their true reach. Its "best" degree is chosen on the test points, which a real project should not do.
- "Lowest inertia" in Clustering Islands is the best of many runs, not a proof.
- In the archipelago the traffic is larger than the raw data, because both are tiny. The lesson names secure aggregation and differential privacy, but they are not simulated.
- Points you plant by hand are not included in a shared link. An edited maze is.
- The maze is always 10 × 7 tiles.
- With 11 or 12 words, attention labels are small on a phone.
- It has not been tried on physical phones or with real screen readers.

## Credits

The digit network was trained on handwritten digits from MNIST (Y. LeCun, C. Cortes, C. Burges), taken from the [`mnist`](https://www.npmjs.com/package/mnist) npm package. To train it again: `npm install --no-save mnist && npx tsx scripts/train-digits.mts 50`.

Code is under the [MIT licence](LICENSE).
