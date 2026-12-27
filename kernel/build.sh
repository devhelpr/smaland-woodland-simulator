#!/bin/sh
# Rebuilds src/kernel/forest-kernel.wasm. Needs Rust with the wasm32-unknown-unknown target; wasm-opt is optional.
set -e
cd "$(dirname "$0")"
# Keeps the paths of the build machine out of the binary.
export RUSTFLAGS="--remap-path-prefix=$HOME=~ --remap-path-prefix=$PWD=kernel"
cargo build --release --target wasm32-unknown-unknown
built=target/wasm32-unknown-unknown/release/forest_kernel.wasm
if command -v wasm-opt >/dev/null; then
  wasm-opt -O3 --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals \
    --enable-reference-types --enable-multivalue "$built" -o ../src/kernel/forest-kernel.wasm
else
  cp "$built" ../src/kernel/forest-kernel.wasm
fi
