# Lifestyle-studio reel (30 s, original soundtrack)

Generates `public/lifestyle/video/lifestyle-home.mp4` and `poster.jpg`. Not part of the site build.

1. Fonts: convert the Tel Aviv woff2 files to TTF (needs `pip install fonttools brotli`):
   `python3 -c "from fontTools.ttLib import TTFont; f=TTFont('public/fonts/TelAviv-BrutalistBold.woff2'); f.flavor=None; f.save('/tmp/vid/TelAviv-Bold.ttf')"` (same for Regular / Light).
2. Soundtrack (numpy + scipy, marketing / tech-promo style, 120 BPM 4/4, one bar = 2.0 s): `python3 audio.py` writes `/tmp/vid/audio2.wav`. `audio-7-8-alt.py` is the earlier unconventional 7/8 track (different grid, does not sync with video.py).
3. Picture (OpenCV + Pillow with raqm for Hebrew): `VH=1350 python3 video.py full /tmp/vid/video45_silent.mp4` (4:5, the shape of the home hero arch)
   or `python3 video.py full ...` for 9:16 (1080x1920). `python3 video.py still out.jpg 1.0 5.0 ...` renders test frames.
4. Mux: loudnorm `audio2.wav` to -14 LUFS, then two-pass x264 at 720 wide (about 1.5 Mb/s) so the file stays near 6 MB.
Prices, names and photos are hard-coded in `video.py` (PRICES, CORNERS, FLURRY): change them there when the page prices change.
