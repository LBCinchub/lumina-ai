# LBC Logo Inventory — same shape, own colours, merged into space

Mister T (2026-12-26): do the Hub treatment for the rest of the logos,
matching their colours — keep the exact shape, remove the black wallpaper
behind it, merge into matching dark space + stars.

## Inventory (checked 2026-12-26)

All distinct LBC logos are the same connected-node mark on black, recoloured
per product. Colours sampled directly from each 1200×1200 source PNG
(centre / branch / side node).

| Logo | Source repo + file | Core | Branch | Side nodes |
|---|---|---|---|---|
| LBC Hub | `LBCinchub/lbc-hub-app` `public/brand/lbc-hub-logo-v2.png` | `#11f6ff` | `#1036d6` | `#300274` |
| LBC Ultra | `LBCinchub/lumina-ai` `public/brand/lbc-builder-teal.v1.1200.png` (+16/32/48/180/192/512/og sizes) | `#39FF14` (laser, 2026-12-26) | `#16c93c` | `#0a5c1e` |
| LBC Auto | `LBCinchub/lbc-auto` `public/brand/lbc-auto-logo-v1.png` (+favicon/icon/social sizes) | `#ff9d00` | `#f95f01` | `#fe3600` |
| LBC Protocol | `LBCinchub/lbc-protocol` `public/lbc-protocol.png` (+favicon/pwa/og) | `#510fda` | `#9a60f0` | `#cca4fe` |

No logo asset found in: `lumina-ultra`, `lbc-ai`, `lbc-network`, `lbc-radar`,
`lbc-hub`, `lbchub`, `lbc-hub-v.2`, `LBC`, `lbc-hub-core`, `LBC-Wallet`
(no `public/brand`, no logo image files; text/CSS marks only). LBC AI and
LBC Network therefore reuse the Ultra/Hub marks above — no separate logo
to blend. Duplicate Hub repos (`lbc-hub`, `lbchub`, `lbc-hub-v.2`) carry no
logo asset; canonical Hub logo is `lbc-hub-app` v2.

## Separation rule (correction, Mister T)

The blue/purple logo is **LBC Hub (lbc-hub.com)** only. **LBC Ultra is not
that colour** — Ultra is laser green (`#39FF14` core, approved 2026-12-26;
source PNG is teal, hue-rotated in CSS). Do not apply Hub
colours to Ultra or Ultra colours to Hub; each product keeps its exact
logo + colours, paired variant + source image together. `BrandLogo`
therefore defaults to `variant='ultra'` with the Ultra asset in this repo;
use `variant='hub'` only with the Hub logo image.

## Treatment

- Transparent PNGs (black removed, shape/glow preserved) and space previews
  for all four: `~/workspace/your_files/lbc-logos/`
  (`lbc-<hub|ultra|auto|protocol>-logo-transparent.png`,
  `lbc-<...>-logo-space-preview.png`, `lbc-all-logos-space-preview.png`).
- Site: `BrandLogo` gains `variant` (`hub|ultra|auto|protocol`) + `src`
  props and `LOGO_VARIANTS` with sampled colours/sources; CSS
  `.brand-logo-variant-*` sets `--logo-core/branch/side/glow/spark`, and
  `.lbc-logo-space-*` paints matching dark space + stars behind the logo.
  Existing screen blend drops the black box everywhere.
- Binary transparent PNGs cannot go through the snapshot push (UTF-8 only),
  so the site keeps CSS screen-blend with existing assets; drop the
  transparent files into each repo's `public/brand/` when publishing there.


## Ultra laser-green update (2026-12-26)

Mister T approved the laser-green preview for LBC Ultra only (lbchub.site): core `#39FF14`, branch `#16c93c`, side `#0a5c1e`, logo blended into dark `#010208` stars with no black box (CSS hue-rotate on the teal source PNG + screen blend; shape unchanged). Hub stays dark blue/purple, Auto orange, Protocol purple. Favicon/OG/manifest PNG binaries remain the teal source until regenerated through a binary-capable push.
