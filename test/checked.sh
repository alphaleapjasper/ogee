#!/bin/sh
# Builds the kernel with array-bounds, shift and division checks, then runs every example and the fuzzer on it. Any trap is a memory bug.
set -e; cd "$(dirname "$0")/.."; D=$(mktemp -d)
clang --target=wasm32 -O1 -g -msimd128 -mbulk-memory -mnontrapping-fptoint -msign-ext -ffast-math -fno-builtin-memset -fno-math-errno -nostdlib -fvisibility=hidden -w \
  -fsanitize=bounds,shift-exponent,integer-divide-by-zero -fsanitize-trap=all -Wl,--no-entry -Wl,--export-memory -Wl,--initial-memory=8388608 -Wl,--max-memory=2147483648 -Wl,-z,stack-size=65536 -Wl,--stack-first -o "$D/ogee.wasm" kernel/ogee.c
OGEE_WASM="$D/ogee.wasm" node test/fuzz.mjs "${1:-30}" "${2:-1}"; rm -r "$D"
