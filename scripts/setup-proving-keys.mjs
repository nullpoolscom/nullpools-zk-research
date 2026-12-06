import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const generatedDir = path.join(packageDir, "generated-artifacts");
const circuitDir = path.join(generatedDir, "circuits");
const keyDir = path.join(generatedDir, "keys");
const ptauPath = path.join(generatedDir, "powersOfTau28_hez_final_17.ptau");
const ptauUrl = "https://circom.info/powersOfTau28_hez_final_17.ptau";
const expectedBlake2b512 = "6247a3433948b35fbfae414fa5a9355bfb45f56efa7ab4929e669264a0258976741dfbe3288bfb49828e5df02c2e633df38d2245e30162ae7e3bcca5b8b49345";

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("pnpm", ["exec", "snarkjs", ...args], {
      cwd: packageDir,
      stdio: "inherit",
    });
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`snarkjs exited with status ${code}: ${args.join(" ")}`));
    });
  });
}

async function downloadPowersOfTau() {
  if (!await exists(ptauPath)) {
    const response = await fetch(ptauUrl);
    if (!response.ok || !response.body) {
      throw new Error(`Could not download the public Powers of Tau file (HTTP ${response.status}).`);
    }
    await mkdir(generatedDir, { recursive: true });
    await pipeline(Readable.fromWeb(response.body), createWriteStream(ptauPath));
  }

  const digest = createHash("blake2b512");
  for await (const chunk of createReadStream(ptauPath)) digest.update(chunk);
  const actualBlake2b512 = digest.digest("hex");
  if (actualBlake2b512 !== expectedBlake2b512) {
    throw new Error(`Powers of Tau BLAKE2b-512 mismatch: expected ${expectedBlake2b512}, got ${actualBlake2b512}.`);
  }
}

await mkdir(keyDir, { recursive: true });
await downloadPowersOfTau();
await run(["powersoftau", "verify", ptauPath]);

for (const [circuit, verifierName] of [
  ["NullTokenPackageValidity", "NullTokenPackageVerifier"],
  ["NullTokenUnshield", "NullTokenUnshieldVerifier"],
]) {
  const r1csPath = path.join(circuitDir, `${circuit}.r1cs`);
  if (!await exists(r1csPath)) {
    throw new Error(`Missing ${r1csPath}; run compile:circuits first.`);
  }

  const zkeyPath = path.join(keyDir, `${circuit}.zkey`);
  const verifierPath = path.join(keyDir, `${verifierName}.sol`);
  const vkeyPath = path.join(keyDir, `${circuit}.vkey.json`);
  await run(["plonk", "setup", r1csPath, ptauPath, zkeyPath]);
  await run(["zkey", "export", "solidityverifier", zkeyPath, verifierPath]);
  await run(["zkey", "export", "verificationkey", zkeyPath, vkeyPath]);

  let verifier = await readFile(verifierPath, "utf8");
  verifier = verifier.replace("contract Verifier", `contract ${verifierName}`);
  verifier = verifier.replace(
    /^(\/\/ SPDX-License-Identifier:[^\n]+\n)/,
    `$1/*\n    .-==========-.\n  .'   .----.     '.\n /    /      \\\\      \\\\\n|    |  .--.  |      |\n|    | (    ) |      |\n \\\\    \\\\ '--' /      /\n  '.   '----'    .'\n    '-.______.-'\n\n  NULLPOOLS\n  Permissionless privacy pool factory and onchain exchange.\n  Explore. Create. Swap. Shield. Unshield. Earn.\n  https://nullpools.com\n*/\n`,
  );
  const sourcePath = path.resolve(packageDir, "..", "src", `${verifierName}.sol`);
  await writeFile(sourcePath, verifier);
}
