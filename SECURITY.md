# Security

**Report privately:** open the repository's [Security tab](https://github.com/alphaleapjasper/ogee/security) and choose *Report a vulnerability*. Please do not open a public issue.

Fixes land in the newest version only.

## What counts

- A `.ogb` file, `.og` source or imported mesh that hangs the page, runs script, or reads or writes outside the kernel's memory in a way that reaches the host.
- The CLI or MCP server reading or writing files it was not asked to.
- Anything in `dist/` that does not match the source.

The kernel runs inside WebAssembly, so a memory error there cannot reach the page's memory, but we still treat it as a bug. `sh test/checked.sh` fuzzes a build that traps on any out-of-bounds access.

## Known limits

- A valid scene can be very heavy. If you render scenes from strangers, compile them yourself, cap `instances` from the compiler's result, and use `worker: true` so that you can stop them.
- `mesh "file"` reads that file at compile time, relative to the scene. Do not compile untrusted source on a server without a sandbox.
