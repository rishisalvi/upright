<p align="center"><img src="resources/icon/icon.png" width="128" alt=""></p>
<h1 align="center">Upright</h1>
<p align="center">A posture coach for the Mac menu bar, starring an 8-bit spring that squashes when you slouch.</p>

<p align="center">
  <img src="docs/sitting-well.png" width="300" alt="Menu bar panel: the spring stands tall and smiles. It says Sitting well, 60 cm from the screen.">
  <img src="docs/slouching.png" width="300" alt="Menu bar panel: the spring is squashed. It says Slouching, your head has dropped toward your shoulders.">
</p>

Upright watches how you sit through your webcam and compares you with your own good posture, which you record in about a minute. The video never leaves your Mac.

## What it does

- **Notices slouching and leaning in.** The menu bar icon turns orange right away. After 10 seconds you get a notification.
- **Reacts the way you choose.** For each problem: nothing, the icon only, a notification, or a full-screen lock.
- **Always lets you out of the lock.** Sit well for 3 seconds, or hold Esc for 3 seconds. It also ends by itself after 2 minutes.
- **Knows when to be quiet.** Work, Game, TV and Meeting modes, plus snooze.
- **Helps you set up your desk,** using OSHA's workstation guidance.
- **Reminds you to move** every 30 minutes, if you like.

| Light | Dark |
|---|---|
| ![Main window by day: a pixel landscape with a sleeping spring beside a computer](docs/day.png) | ![The same window at sunset](docs/sunset.png) |

| Desk setup | Lock screen |
|---|---|
| ![Side view of a desk with advice to raise the screen by 13 cm](docs/desk.png) | ![Pixel silhouette inside a dashed outline, with the text Good, hold it there](docs/lock.png) |

## Install

You need a Mac with Apple silicon. Upright was built and tested on macOS 15. There is no download yet, so build it with [Node.js](https://nodejs.org) 24:

```sh
git clone https://github.com/rishisalvi/upright.git
cd upright
npm ci
npm run dist
```

Open the `.dmg` in `dist/installer`, drag Upright to Applications and open it from there. Allow the camera and notifications when macOS asks, then click **Calibrate**.

No alerts? Go to **Settings > Send a test**.

## Privacy

- Everything runs on your Mac. No accounts, analytics or uploads.
- Pictures are never saved. Upright stores only your settings, calibration numbers and 7 days of posture totals, and one button deletes them.
- The app blocks its own network requests, and a test checks that.
- Pausing turns the camera off completely.

## Good to know

- **It is not a medical device.** It does not diagnose, treat or prevent anything. No single posture is proven best, and moving often matters more than a high score.
- **Accuracy has not been measured yet** on real people at known distances. If it calls your normal posture a slouch, recalibrate, or pick a lower sensitivity in Settings.
- **It cannot see your spine.** A webcam shows only your head and shoulders, so Upright measures how far you drift from your own baseline.

## Development

```sh
npx install-electron   # once, after npm ci
npm start              # run from source
npm test               # unit tests
npm run test:app       # app tests, with a fake camera and no visible windows
```

Built with Electron, React, TypeScript and [MediaPipe](https://ai.google.dev/edge/mediapipe).

## License

[MIT](LICENSE). The MediaPipe library and the models in `resources/models` are by Google, under Apache 2.0. The [Jersey 10](https://github.com/scfried/soft-type-jersey) font is under the SIL Open Font License.
