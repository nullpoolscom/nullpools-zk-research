# Nullpools ZK Research

Archived Circom experiments related to earlier Nullpools privacy designs.

## Research context

This repository preserves earlier Circom research alongside the Starknet STRK20 privacy-account architecture. It provides reproducible circuit sources for developers studying the evolution of Nullpools' privacy design.

## Contents

- Circuit source under `circuits/`.
- Reproducibility and proof-test scripts under `scripts/`.
- No generated proving keys, test proofs, or compiled circuit artifacts are checked in.

## Reproduce locally

Requirements: Node.js 20 or newer and pnpm 10.

```sh
pnpm install
pnpm run compile:circuits
pnpm run setup:proving-keys
pnpm run test:proofs
```

The trusted setup is an explicit security boundary. Never treat locally generated setup material as production-ready without an independently reviewed ceremony and pinned verification artifacts.
