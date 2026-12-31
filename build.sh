#!/bin/sh
# kernel -> dist/ogee.wasm. Needs clang + wasm-ld; wasm-opt optional.
set -e; cd "$(dirname "$0")"
clang --target=wasm32 ${OPT:--O2 -fno-unroll-loops -fno-vectorize -fno-slp-vectorize} -msimd128 -mbulk-memory -mnontrapping-fptoint -msign-ext -ffast-math -fno-builtin-memset -fno-math-errno -nostdlib -fvisibility=hidden -Wall -Wno-unused-function -Wno-misleading-indentation -Wno-parentheses -Wno-unused-variable \
  -Wl,--no-entry -Wl,--strip-all -Wl,--export-memory -Wl,--initial-memory=8388608 -Wl,--max-memory=2147483648 -Wl,-z,stack-size=65536 $CF -o dist/ogee.wasm kernel/ogee.c
O=${WASM_OPT:-$(command -v wasm-opt || ls bench/node_modules/.bin/wasm-opt 2>/dev/null || true)}; [ -n "$O" ] && $O -O3 --enable-simd --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --strip-producers --strip-debug dist/ogee.wasm -o dist/ogee.wasm || true
echo "wasm $(wc -c <dist/ogee.wasm) B, gzip $(gzip -9c dist/ogee.wasm|wc -c) B"
