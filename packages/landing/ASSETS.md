# Assets and source

[`Komediruzecki/baited/packages/landing`](https://github.com/Komediruzecki/baited/tree/main/packages/landing) is the canonical runtime landing, including every asset it serves. It was imported from a private upstream snapshot at revision `87bfc5d96bd63c39b30d39c8d7d245bd7252b578`. [IMPORT-MANIFEST.json](IMPORT-MANIFEST.json) records the original file hashes and Git blobs; approved artwork, fonts and videos are preserved byte-for-byte by this migration. The hero film was later rendered again without yellow, then with the original BAITED wordmark replacing its earlier bomb identity; see “Staged hero film”. Hostname allowlists, redirects and HTML canonical metadata were subsequently updated for `baited.maff.app` and `dev.baited.maff.app`; their integration hashes are recorded separately.

The original landing grew from [`packages/app/concepts/bait-v2`](../app/concepts/bait-v2), introduced in the game repository at `d8732aa` with the BAIT v2 local mockup and hero film. That concept directory now preserves design and renderer history; do not synchronize it over this package. Raw HyperFrames sources remain in the private game package. The finished hero films, posters, chapter frames, captions and the island image are tracked here.

The upstream repository's MIT license is preserved verbatim in [LICENSE.upstream](LICENSE.upstream), including its copyright notice. Specific font licenses and the artwork provenance below remain separate; the imported repository license is not a new license grant for every referenced or generated asset.

## Cards and identity

The logo is the owner's BAITED wordmark. The owner supplied it on 26 October 2026 as a charcoal 1186 × 348 transparent PNG (SHA-256 `17826368…cefe8`), and later that day asked for the white version instead, supplied as a 354 × 104 PNG in flat `#e2dbec` (SHA-256 `a89a9406…9f632`). The two outlines match (97% overlap at 354 × 104), so the white files below keep the charcoal file's full-size alpha, trimmed of its transparent edge (1182 × 348), and take the white version's color. Letter interiors, which were 252–254 alpha, are fully opaque. When the navigation became a white bar, the owner asked for the logo there in black.

On 27 October 2026 Paolo asked for a pixel version of the logo in every place the page showed it. `site/pixel-logo.js` holds it as a 37 × 10 grid sampled from the navigation logo, with one hand correction: sampled, the I stepped a column left in its top three rows, so it is a straight three-pixel stem and the T's crossbar starts one column later. `node packages/landing/scripts/build-pixel-logo.mjs` writes the three files below from that grid, and a test checks they still match it.

- `site/assets/brand/baited-pixel-violet.svg`, `baited-pixel-white.svg` and `baited-pixel-black.svg` (370 × 100, one path, `crispEdges`): the pixel logo in the footer's violet `#7721e5`, in white and in the page's ink `#17131e`. Violet is in the navigation and the charcoal footer. White is on the Terms and Privacy pages, the card backs and faces, the stream mock-up and the example chat's emotes. Black is on the selected cards' backs. The navigation also paints the same grid on a canvas for its hover blink (`site/nav.js`).
- `site/assets/brand/bubble-tail.svg` (13 × 15, one path): the tail of the hero's chat bubble, used as a CSS mask in the bubble's own violet. It is a file because the page's content policy allows no `data:` images.
- `site/assets/brand/baited-favicon.svg` (13 × 13 pixels) and `baited-favicon.png` (256 × 256, RGB): the favicon, the pixel logo's B in deep ink `#160033` on the violet `#7721e5`, which Paolo picked on 28 October 2026 from two mock-ups (the other was a violet B on white). The same build script writes both from the grid; browsers that take SVG favicons use the SVG and the rest the PNG, on the landing and both legal pages.

The smooth files below are kept but no longer used by the public pages.

- `site/assets/brand/baited-logo-black.webp` (764 × 225, lossless WebP, SHA-256 `7361d5f0…b42d5`): the former navigation logo. It has the white file's alpha in the page's ink `#17131e`.
- `site/assets/brand/baited-logo-white.webp` (764 × 225, lossless WebP): the former logo on the Terms and Privacy pages, the two animated card backs and the example chat's branded emotes.
- `site/assets/brand/baited-logo-violet-large.webp` (1182 × 348, lossless WebP, SHA-256 `bf710431…15a34`): the former giant logo at the bottom of the white footer. It has the same alpha in the footer's violet `#7721e5`.
- `site/assets/brand/baited-logo.webp` (764 × 225, lossy WebP, quality 88): the charcoal logo, kept for light backgrounds. The page does not use it.

The header's logo with its fan of card backs was removed when the logo moved into the navigation. Its styles and the masks below stay for the development-only brand lab (`site/lab/brand/`).

The default wordmark is the owner's original `1000063284.jpg`, preserved byte-for-byte as `site/assets/brand/baited-original.jpg`. The SVG display mask embeds those same JPEG bytes and converts their luminance to alpha for the existing yellow/lavender ink. It does not redraw or replace the letters. Regenerate the mask with `node packages/landing/scripts/build-original-wordmark.mjs` from the baited workspace root.

The earlier A/B/C proofs were generated with an image model. B (hook in the T) was previously approved for development; the owner chose the supplied original on 26 October 2026. A is a plain redraw and C puts the hook inside the D. All three PNGs remain unchanged at `site/lab/brand/`, which the Worker excludes from production serving. The old B asset at `site/assets/brand/baited-wordmark.png` is also preserved for compatibility and later use.

`site/brand-masks.css` supplies the display framing; CSS provides the ink color. Hashes, dimensions and provenance are in [design/brand-assets.json](design/brand-assets.json), with the generated variants' prompts in [design/brand-prompts.md](design/brand-prompts.md). No new font was added.

`site/cards/proofs/` contains the 18 owner-approved illustrations generated with an image model: banana, penguin, microwave, dragon, volcano, monocle, pizza, robot, rocket, pirate, cactus, jellyfish, telescope, saxophone, octopus, boomerang, narwhal and parachute. The 1254 × 1254 PNGs are unchanged copies of the game package's [`public/cards/proofs/`](../app/public/cards/proofs) files. Prompts, generation references and hashes remain in those manifests. The later 60-card expansion brings the gallery to 78 illustrated targets. Its two additional manifests record the new originals and review notes separately; those files are also copied unchanged. All card text and restriction markers are HTML/CSS, so card styling can change without regenerating art.

`site/assets/bait-bomb-logo.png` is the transparent candidate regenerated with an image model from the owner's supplied bomb screenshot. The original reference and generation record remain with the game package. It is preserved as earlier artwork; the landing's favicon and HTML no longer use it.

Every interface icon is original pixel art drawn for this landing on a small grid (arrows, chat bubble, play, pause, sound and microphone), one SVG path per icon with square pixels. One reference site informed the pixel buttons, the pixel curtain and the floating navigation, and another the centred phone hero and the viewfinder corners around the film; no code, image or icon was copied from either. The footer credit now uses the same Inter type as its navigation. The original Irchiinnuss assets remain preserved for future use:

- `site/assets/irchiinnuss-wordmark.svg`: originally the upstream brand wordmark; the copied SVG is self-contained.
- `site/assets/irchiinnuss-mark.svg`: preserved from the previous landing package, currently unused by v2.
- `design/irch-badge.svg` and `site/irch-badge.js`: the IRCHIINNUSS Design badge, copied unchanged from [design.irchiinnuss.com/badge](https://design.irchiinnuss.com/badge) on 23 December 2026 (`test/irch-badge.test.mjs` holds both hashes). The four footers draw it inline without its title and style attributes, because the site's content policy blocks those attributes; `site/irch-badge.css` sets its size.

## Hero film: the trailer

Since 29 October 2026 `site/media/hero-desktop.*` is the baited trailer, `BaitedTrailer.mp4`, supplied by Paolo (1920 × 1080, 60 fps, 46.7 s, H.264 High with 256 kbps stereo AAC; SHA-256 `32071a96…64532`). It is a staged round: fictional streamer bateoh fishing at sunset, his chat, the secret word BIRTHDAY, a called bait (CAKE) and the slip, closing on “BAITED · Coming to Twitch”. The trailer itself says “Staged round. Fictional streamer, game and chat.” Its voices are a narrator and the streamer, from the script Paolo supplied; `site/media/captions.vtt` follows that script, timed to the words with the app's local Moonshine speech bench.

Encoded with FFmpeg 8.1 (a win64 GPL build). The source audio peaks at +0.2 dBTP, so both deliveries take 1.5 dB off (−11.5 LUFS integrated, −1.1 dBTP); the mix is otherwise unchanged. The MP4 is H.264 High 3.1 at 1280 × 720 and 30 fps (libx264 slow, CRF 26, keyframes at most 4 s apart, `+faststart`) with 160 kbps AAC-LC; CRF 23 looked the same on the chat text and cost 2 MB more. The WebM is AV1 Main (level 4.0, so `av01.0.08M.08`) at the full 1920 × 1080 and 30 fps (SVT-AV1 4.2, preset 4, CRF 40) with 128 kbps Opus. The poster is the first frame and the seven chapter frames are the moments in `site/data.js`, all 1920 × 1080 AVIF (libaom-av1; poster CRF 28, chapters CRF 24). Both films decode fully.

| File | Bytes | SHA-256 |
| --- | --- | --- |
| `hero-desktop.mp4` | 5,548,167 | `1e530a0d…302c8` |
| `hero-desktop.webm` | 5,049,792 | `353f2298…56558` |
| `poster-desktop.avif` | 56,306 | `6783b569…86966` |
| `chapter-01.avif` | 75,869 | `dca31367…60b44` |
| `chapter-02.avif` | 38,237 | `21509be1…3d615` |
| `chapter-03.avif` | 56,763 | `7b78bca0…15b85` |
| `chapter-04.avif` | 46,414 | `713f476a…52186` |
| `chapter-05.avif` | 29,309 | `3f6037dd…591db` |
| `chapter-06.avif` | 18,306 | `d6e6f2b5…e6b28` |
| `chapter-07.avif` | 32,078 | `bbb47b7b…0f986` |
| `captions.vtt` | 1,659 | `4f57bb88…8d0d4` |

## The earlier staged film

Until 29 October 2026 the hero showed the 32-second rendered v2 film at 30 fps, delivered as H.264/AAC MP4 and AV1/Opus WebM at 1280 × 720. Its poster and seven chapter frames were AVIF. English captions were in `site/media/captions.vtt`. At the owner's request phones played this same 16:9 film, with the chat on the right as on desktop. That film, its phone arrangement (720 × 800), stills and captions remain in the concept package's `media/`.

Earlier on 26 October 2026 the film was rendered again without yellow, at the owner's request. Only colors changed in `film.css` and `timeline.js`: the secret word VOLCANO now uses its card's orange `#ff743c` (the chat card, the split screen, the catch tag and box, the celebration and the pick), the face-down card labels are lilac `#c9a8ff`, the confetti is white and the bookend wordmark is `#e2dbec`. The render used HyperFrames 0.8.198 with Playwright's headless Chromium 1243 and FFmpeg 6.1.1 (the README's command, 30 fps, quality `looks`). The audio streams were copied unchanged from the previous delivery, and the timing is identical. The MP4 is H.264 High (libx264, veryfast, CRF 23) and the WebM is AV1 Main (SVT-AV1, preset 8, CRF 46). The poster (quality 40) and chapter frames (quality 62) are AVIF stills from the 1920 × 1080 master at the README's times.

The same day, all earlier bomb and typed `bait!` branding was replaced in the editable source with the owner's original white BAITED wordmark. This covers both bookends, both card backs and all chat emotes. Both layouts were rendered again with HyperFrames 0.8.198 and encoded with FFmpeg 9.0.2. Desktop MP4 uses libx264 veryfast at CRF 23; WebM uses SVT-AV1 preset 8 at CRF 47 and remains within the existing 1.8 MB target. All four desktop/phone videos decode fully and contain 960 frames at 30 fps. AAC and Opus packet hashes match the previous soundtrack. AVIF stills use libaom-av1, poster CRF 28 and chapter CRF 24. Its last landing delivery is listed below.

| File | Bytes | SHA-256 |
| --- | --- | --- |
| `hero-desktop.mp4` | 2,139,296 | `41351401…babb3` |
| `hero-desktop.webm` | 1,766,906 | `595312a6…ab723` |
| `poster-desktop.avif` | 113,448 | `aeee14a5…8005e` |
| `chapter-01.avif` | 135,312 | `644345db…b5cbd` |
| `chapter-02.avif` | 28,439 | `81a2710e…6d8eb` |
| `chapter-03.avif` | 152,405 | `02d66ae4…bd666` |
| `chapter-04.avif` | 165,617 | `3862ff4f…2a165` |
| `chapter-05.avif` | 160,668 | `9b7e35a9…bac68` |
| `chapter-06.avif` | 33,810 | `30f29ad6…3adae` |
| `chapter-07.avif` | 151,896 | `0c37da0d…d6131` |

The film depicts fictional streamer mossbyte and an original island-builder scene, not a real Twitch recording. It uses the approved original BAITED wordmark and volcano artwork plus original AI-generated character/effect sheets and island art. Earlier bomb sources remain archived and are not displayed by the film. The referenced page image is `site/film/art/little-isle.png`. The other film sheets stay in the concept package; only the small crops below are public.

The soundtrack uses the project's existing Sound Lab deal and catch recipes. It has no generated speech or recorded room audio. Sound is off until the visitor chooses it. Renderer source, detailed art provenance, license notices, render settings and hash/decode receipts remain in [`packages/app/concepts/bait-v2/film/`](../app/concepts/bait-v2/film) and [`packages/app/concepts/bait-v2/media/render-status.json`](../app/concepts/bait-v2/media/render-status.json).

## Step-card art

Since 29 October 2026 the “How it plays” cards and the footer tell the trailer's round, with pictures cut from the trailer (above) into `site/assets/why/`:

- `lake.webp` (880 × 495, WebP quality 85, `d2a01fb5…aa78b`): the fishing game at 16.0 s, scaled down. It replaces the island behind step 3's facecam; the volcano's smoke puff has no counterpart and is gone.
- `bateoh-rest.webp`, `bateoh-talk.webp`, `bateoh-shock.webp` (256 × 256, WebP quality 90; `c0ead1ce…4cec7`, `f119d604…9748f`, `1b8f1dc2…a277c`): the same 680 × 680 square of the trailer's large facecam at 30.4 s (mouth shut), 30.6 s (talking) and 31.0 s (“…oh no”). The framing is fixed from 29.4 s to 31.1 s, so rest and talk swap in place in step 3, and the square stops above the trailer's own name chip. Step 4 shows the shock.
- `bateoh-avatar.webp` (320 × 320, WebP quality 90, `6b555790…a443b`): the footer's round picture, a 720 × 720 square of the same facecam at 30.0 s, his whole head with eyes open and laughing, framed for a circle.
- `birthday.webp` (640 × 640, WebP quality 88 with its alpha, `e7fc867a…76b37`): `site/cards/proofs/birthday.png` (`df52828c…f88b0`) for step 1's card, the trailer's BIRTHDAY. Public builds only copy the ten sample cards' PNGs, and BIRTHDAY is not one of them.

The chat lines and names in step 2 are the trailer's chat. The earlier film's crops below remain in place, unused.

The pictures inside the “How it plays” cards used to reuse the earlier film's original art, cropped and resized to WebP in `site/assets/why/`. The source files are unchanged.

- `little-isle.webp` (880 × 495): the whole `site/film/art/little-isle.png` (SHA-256 `3b2aed2d…e695c`), scaled down.
- `moss-talk.webp`, `moss-smug.webp`, `moss-shout.webp` (208 × 208): the talk, smug and shout cells of [`mossbyte-poses.png`](../app/concepts/bait-v2/film/art/mossbyte-poses.png) (SHA-256 `97b4b5c8…3f938`), registered with the film's per-pose offsets so the heads line up.
- `smoke.webp` (128 × 128): the smoke puff from [`effects-sheet.png`](../app/concepts/bait-v2/film/art/effects-sheet.png) (SHA-256 `83f1a929…45946`), trimmed to its alpha. The three earlier hook-bomb crops, `emote-grin.webp`, `emote-smirk.webp` and `emote-laugh.webp` (64 × 64), remain archived in place. The step-card chat now uses the approved white BAITED wordmark instead.

All three sheets are original AI-generated images; their provenance is in [`art-provenance.json`](../app/concepts/bait-v2/film/art-provenance.json). The VOLCANO card in the first step reused `site/cards/proofs/volcano.png` as the deck does, and the footer's round picture reused `moss-shout.webp`.

## Fonts

The display face is Russo One, chosen to echo the BAIT mark's angular shapes. Inter supplies body text. Both bundled files are preserved unchanged:

- `site/assets/russo-one.ttf`: [SIL Open Font License](site/licenses/RussoOne-OFL.txt).
- `site/assets/inter-latin.woff2`: [SIL Open Font License](site/licenses/Inter-OFL.txt).

There are no remote scripts, remote fonts or provider keys. GSAP 3.15.0 (`gsap.min.js` and `ScrollTrigger.min.js`, unchanged from the npm package) is self-hosted in `site/vendor/gsap/` under GreenSock's [Standard “no charge” license](https://gsap.com/standard-license). GSAP was also used in the private film-rendering source. Lenis 1.3.23 (`lenis.min.js` with its source map and `lenis.css`, unchanged from the npm package) is self-hosted in `site/vendor/lenis/` under the MIT license, whose text is kept beside it in `LICENSE`.
