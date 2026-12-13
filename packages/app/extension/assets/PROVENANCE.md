# Extension display assets

`bait-bomb.png` is a deterministic 160 × 157 display derivative of the approved `concepts/bait-bomb/assets/bait-bomb-logo.png`. It was resized with the installed ImageMagick tool using point filtering, preserved aspect ratio and stripped metadata. The original master remains unchanged. This is the game's existing bomb artwork, separate from the BAITED wordmark.

`inter-latin.woff2` and `russo-one.ttf` are copied from the existing project's `public/fonts`. Their corresponding license files are included here. These are served locally with the Extension package; no external font service is used.

## Current BAITED identity, 2026-10-28

`baited-pixel-white.svg` is a byte-identical copy of the landing's pixel wordmark, `packages/landing/site/assets/brand/baited-pixel-white.svg`; `tests/card-parity.test.ts` checks the bytes. The panel's header, every card's signature and the Prism back's mark tint this one mask, as the Studio does with its copy in `public/brand/`. It is the only logo in the Extension ZIP.

`baited-original-mask.svg`, the owner's supplied angular BAITED lettering, is kept as earlier artwork, like the B exploration below. Nothing draws it, the ZIP no longer includes it, and the `assets/twitch/v0.0.1/` listing exports were made from it.

## Archived B exploration and current card art

`baited-wordmark-b.png` is retained as the earlier approved B exploration, superseded by the owner's original-logo decision. SHA-256: `582e724d1a5d9b9b69e2b7105c3905ebf9cf6e71262afa4015be8ffbff79efd7`. The app copy at `public/brand/baited-wordmark-b.png` is identical. Neither is the current displayed logo. The landing's A/B/C proofs remain preserved in `packages/landing/site/lab/brand/`.

## Card illustrations, 2026-12-12

The 101 `card-*.webp` files are 512 × 512 lossless WebP display derivatives of the approved illustrations in `public/cards/proofs/` (the 100-card deck plus `bait`). They were originally generated with an image model for this project and approved by the owner. The source images remain unchanged; the landing still ships byte-identical PNG copies.

`scripts/sync-card-art.mjs` makes them with ImageMagick (`-filter Lanczos -resize 512x512 -strip`, lossless WebP, method 6) and records each source hash, output hash, size and tool version in `card-art.json`. `node scripts/sync-card-art.mjs --check` and `tests/extension-card-art.test.ts` fail when an original changes or a derivative is edited by hand. Lossless keeps every resized pixel; only the resize changes the picture.

Why: the panel draws card art at 133 CSS px and the video overlay at up to 168 CSS px, so 512 px covers a 3x phone screen. The 1254 px PNG copies made an active round load 1,037 KiB on a phone, over Twitch's 1 MB guideline for mobile Extensions (3.2), and made the upload ZIP 66 MB. Until 12 December 2026 these files were byte-identical PNG copies of the originals.

## Prism back, 2026-10-28

Every card is the landing's approved Cut Open card: a code-drawn face with the Glass finish and the Prism back. `back-prism.webp` is a byte-identical copy of the Card Lab texture `public/card-lab/backs/back-prism.webp` (SHA-256 `dc274f20475e99c4ad21720c0e5743cc870f4fedeb7cc23430a24dc7cf070ebc`), the same file the landing build copies to `/assets/card-deck/`. Its generation prompt, hashes, crop and encoder settings are recorded in `docs/card-surface-assets/`. It replaced the earlier Mosaic back (`back-mosaic.webp`), which the bundle no longer ships.

## Streak flames, 2026-10-27

`streak-flame.svg`, `streak-twin.svg`, `streak-blaze.svg` and `streak-flame-violet.svg` are original pixel flames for chat's win-streak badges. Each was generated from a hand-drawn silhouette (a 16 × 18 or 18 × 18 grid) with a one-pixel outline and heat layers in the volcano card's palette, written as crisp `<rect>` runs. The twin flame replaced the bomb artwork on the third badge. The copies in `public/brand/` are identical. Higher badge tiers reuse the volcano, dragon and rocket cards above; no new raster art was made.

`extension/presentation.js` lists the exact supported artwork names. Unknown words receive no art. The viewer removes the image source when authorization or role changes because the filename itself can reveal the word. The packaged illustrations are a public artwork set; the active word is selected and authorized by the server.

`card-bait.webp` is derived, like the deck cards above, from `public/cards/proofs/bait.png`, the app copy of the owner-selected worm-and-hook illustration `concepts/bait-card-illustrations/bait-lure.png` (31 October 2026). It has no generation receipt, so `card-art.json` pins its source hash. It is artwork for the prepared BAIT recording round, separate from the normal 100-card deck. The alternative bomb and logo artwork remains in concepts for later use.
