# TinyASR WebAssembly builds

Unmodified files from https://github.com/dkaraush/tinyasr (Apache-2.0, see LICENSE).

- Commit: `c2e03f26442ab2e4b9e14c3919a85eede2f86d84`
- `web/tinyasr-relaxed.wasm`: SHA-256 `02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d`
- `web/tinyasr.wasm`: SHA-256 `feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7`

The relaxed build is faster and is used when Node supports relaxed SIMD.
Model files are not bundled; `src/speech/models.ts` pins and downloads them.
