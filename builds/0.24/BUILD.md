# Rim Rush 0.24

Base: 0.23 (`6386113`, Astra multiplayer parity) + renumber to 0.x.
Index sha256: eda91fbe016e6d0455d3074cafabf02192163eca86367fcbadb7a2476b767e75

Changes:
- Pull-up jumper: 300ms static window removed. RT/turbo held = stepback jumper; RT + right-stick up = fast pull-up (aim 0.36 vs static 0.54); no RT = static planted jumper. Host+guest parity, NET_VERSION 7.
- Court ambience: Delta bed+wind, Sunset bed+train+motel AC, Starlight bed+traffic under music, 1.5s crossfade on court switch, Ambience slider (default 0.6). No reverb. Zero squeak/whistle/chirp.
- Music A-E unchanged (audio/*.mp3.b64), credits in repo README.

QA: pullup-check-v2 ALL PASS host+guest, green standstill 0.54 / fadeaway 0.522 exact, syntax/boot clean, createConvolver grep 0.
