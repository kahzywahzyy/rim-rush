# Rim Rush

Miami Vice retro 1v1 basketball in a single HTML file. Play the CPU, shoot around in Freestyle, or play a trusted friend online.

Codex, returning from break? Read [docs/catch-up-for-codex.md](docs/catch-up-for-codex.md) first.

## Play online

1. Host opens **Play online → ROOM CODE → CREATE ROOM**.
2. Host sends the six-character code, or taps **COPY INVITE LINK** and sends that link.
3. Friend opens the game, enters the code, and taps **JOIN ROOM**. An invite link pre-fills the code.

If room codes cannot connect, use **MANUAL INVITE** in the same menu: host creates an invite, friend pastes it and sends back the reply, host pastes the reply.

Room codes use the public PeerJS signaling service only to introduce the two browsers. Gameplay then connects directly between the players, so each player can see the other's IP address. Only play online with someone you trust. No accounts, database, or stored IP addresses; settings and locker choices are saved on this device only.

## GitHub Pages (free hosting)

1. Create a GitHub repository and upload the contents of this folder, keeping `index.html` at the repository root.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select the `main` branch and `/ (root)`, then save.
4. GitHub shows the public Pages URL after deployment. Send that URL to your friend; room-code invite links are built from it automatically.

No build step or server is required. `index.html` contains the game, Three.js, and PeerJS inline.

## Features

- Codex-base court, shading, locker room, difficulty, and win-by-two rules
- Dynamic shot meter: green window shrinks with distance, defense, movement, and fadeaway contest
- Fadeaway jumper with movement locked during the shot
- Three-bar reach-in stamina: stealing costs a bar, chance drops but never reaches zero, bars regenerate
- Freestyle solo shootaround
- Keyboard, touch, Xbox/XInput, and PlayStation DualSense / DualSense Edge controller support
- Online room codes with manual invite/reply fallback


Specs and design notes are in `docs/`; the original Codex upload is preserved as `original-codex.html`.

## Builds

Shipped builds are saved and labeled in [`builds/`](builds/). The current
build is **1.19** (see [`VERSION`](VERSION)); every shipped build after that
increments: 1.6, 1.7, 1.8, ... Rules and the build index are in
[`builds/README.md`](builds/README.md).

## Credits

- Basketball model reference: “Low Poly Cartoon Basketball Ball Free” by chroma3d, [Sketchfab](https://sketchfab.com/3d-models/low-poly-cartoon-basketball-ball-free-555627427c054e3fa163a57f540e1b34), CC BY 4.0.
- Dribble sound: Blankened, [Freesound](https://freesound.org/people/Blankened/sounds/505628/), CC0.


[Team locations and future court ideas](docs/team-locations.md)
