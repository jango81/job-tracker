#!/usr/bin/env bash
# Checks that sharp, a native module, works inside the built api image: Alpine needs its
# musl binary, which the tests on the glibc runner never load. Runs the compiled logo
# normaliser locked down like the api in docker-compose.yml: the image's own user,
# read-only, no capabilities. It needs no network, database or settings.
#
#   bash .github/scripts/check-image-sharp.sh IMAGE
set -euo pipefail

image="${1:?Usage: check-image-sharp.sh IMAGE}"

# Git Bash on Windows would rewrite /tmp to a Windows path.
export MSYS_NO_PATHCONV=1

if ! docker run --rm --read-only --tmpfs /tmp --cap-drop ALL \
  --security-opt no-new-privileges --network none --no-healthcheck \
  "$image" node --input-type=module --eval '
    import assert from "node:assert/strict";

    const { default: sharp } = await import("sharp");
    const { LogoImageNormalizer } = await import(
      "./dist/company-logos/logo-image.normalizer.js"
    );

    // 2 x 2 pixels.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFElEQVR4nGP4z8DAAMIM/////w8AH+4F+7C4l8kAAAAASUVORK5CYII=",
      "base64",
    );
    const svg = Buffer.from(
      "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"2\" height=\"2\"/>",
    );

    // Without this, a build of sharp that cannot read SVG at all would pass below.
    assert.equal((await sharp(svg).metadata()).format, "svg", "the SVG sample is not readable");

    const normalizer = new LogoImageNormalizer();

    const webp = await normalizer.normalize(png);
    assert.ok(webp, "the PNG was refused");
    assert.equal(webp.toString("latin1", 0, 4), "RIFF", "the output is not WebP");
    assert.equal(webp.toString("latin1", 8, 12), "WEBP", "the output is not WebP");

    assert.equal(await normalizer.normalize(svg), null, "the SVG was accepted");
    // The normaliser also refuses SVG by its format, so ask sharp itself about the block.
    await assert.rejects(sharp(svg).metadata(), "the SVG loader is not blocked");

    console.log("sharp " + sharp.versions.sharp + ", libvips " + sharp.versions.vips +
      ": PNG converted to WebP (" + webp.length + " bytes), SVG refused.");
  '; then
  echo "::error::sharp does not work in the api image, so company logos would fail in production"
  exit 1
fi
