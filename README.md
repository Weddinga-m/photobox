# Wedding photobox

Guest photo page, couple album, challenge editor and a Cloudflare Worker (R2) backend. App code only: keys and tokens are Worker secrets and are never stored here.

- index.html: guest page (camera, challenges, upload queue)
- album.html: couple and sister album (token in link)
- challenges.html: challenge editor (token in link)
- worker.js, wrangler.toml: Cloudflare Worker with R2 bucket binding
- mock.mjs: local stand-in server for tests
