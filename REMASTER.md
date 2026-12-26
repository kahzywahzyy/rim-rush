# Rim Rush • 0.31 remaster

Open remaster.html from the branch root. For the existing audio paths, run python -m http.server 8000 --bind 127.0.0.1 from the repository root and visit http://127.0.0.1:8000/remaster.html. Opening the HTML directly works for graphics, but file URLs may block music. No changes to the archived game or default entry point.

Settings → Graphics cycles Low, Medium, High (default) and Ultra. Scroll for volume fog, ambient occlusion, menu focus and contact dust. Delta film retains the original poster shader. Low uses 70% resolution and skips fog, AO, blur, dust and garment deformation. Higher settings use 85%, 100% and 112% of the original drawing buffer with 8, 12 and 16 depth samples. The new depth target disables the original MSAA, so thin edges can shimmer.

The shader integrates height-dependent density and analytic light shafts along each view ray up to scene depth. Shafts do not sample shadow maps. Screen-space AO misses off-camera objects. Menu focus blurs distant surfaces. The grading pass applies per-court color gains and shadow lift. The original poster pass runs afterward when enabled.

Each player uses four two-bone weighted meshes driven by existing network pose channels. The head and torso retain their original transforms. The jersey uses a generated weave bump texture. Spring lattices simulate radial fabric motion on jersey and shorts with pinned boundaries, without self-collision. Limb capsules intersect the ball to emit dust. The original gameplay volumes govern steals, rebounds and scoring, independent of graphics quality.

## Verification

Run python bench031.py builds/0.31/index.html remaster.html with Python Playwright and Chromium installed. Set CHROME to select the browser executable. The test disables automatic animation frames, starts CPU play and synchronizes each draw with one pixel readback. It also exercises a synthetic precise guest snapshot, forced limb contact and simulated right D-pad adjustment.

Chromium 131 on SwiftShader at 800 × 450, Starlight CPU opening pose, two warmup draws and five timed draws. Median elapsed milliseconds per synchronous draw were 225 for the archive, 98 for Low, 160 for High and 200 for Ultra. Short software-rendered samples include readback stalls. No hardware FPS claim. Real controllers, separate-network play and audio playback remain unverified.
