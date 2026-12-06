import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildPoseidon } from "circomlibjs";
import * as snarkjs from "snarkjs";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const generatedDir = path.join(packageDir, "generated-artifacts");
const circuitDir = path.join(generatedDir, "circuits");
const keyDir = path.join(generatedDir, "keys");
const outputDir = path.join(generatedDir, "proof-tests");
const chainId = 4663n;
const addressField = (address) => BigInt(address);
const value = (input) => BigInt(input).toString();
const poseidon = await buildPoseidon();
const hash2 = (left, right) => poseidon.F.toObject(poseidon([BigInt(left), BigInt(right)]));

async function runWitness(circuitName, inputPath, outputPath) {
  const generatedCircuitDir = path.join(circuitDir, `${circuitName}_js`);
  const temporaryDir = await mkdtemp(path.join(tmpdir(), "nullpools-witness-"));
  const generator = path.join(temporaryDir, "generate_witness.cjs");
  const calculator = path.join(temporaryDir, "witness_calculator.cjs");
  const wasm = path.join(generatedCircuitDir, `${circuitName}.wasm`);

  try {
    const generatorSource = await readFile(
      path.join(generatedCircuitDir, "generate_witness.js"),
      "utf8",
    );
    const calculatorSource = await readFile(
      path.join(generatedCircuitDir, "witness_calculator.js"),
      "utf8",
    );
    await writeFile(generator, generatorSource.replaceAll(
      "witness_calculator.js",
      "witness_calculator.cjs",
    ));
    await writeFile(calculator, calculatorSource);

    await new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        [generator, wasm, inputPath, outputPath],
        { cwd: temporaryDir, stdio: "inherit" },
      );
      child.once("error", reject);
      child.once("exit", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Witness generation failed for ${circuitName} with status ${code}`));
      });
    });
  } finally {
    await rm(temporaryDir, { recursive: true, force: true });
  }
}

function asStringArray(values) {
  return values.map((entry) => BigInt(entry).toString());
}

function packageInput(genuineIndex, asset, vault) {
  const packageNonce = 984230984230984230984230984230984230984230984230984230984230n;
  const genuine = Array.from({ length: 21 }, (_, index) => index === genuineIndex ? 1n : 0n);
  const ownerSecret = Array.from({ length: 21 }, (_, index) => 700000n + BigInt(index * 17 + 1));
  const nullifierSecret = Array.from({ length: 21 }, (_, index) => 900000n + BigInt(index * 29 + 3));
  return {
    packageRoot: "0",
    asset: value(asset),
    chainId: value(chainId),
    vault: value(vault),
    packageNonce: value(packageNonce),
    genuine: asStringArray(genuine),
    ownerSecret: asStringArray(ownerSecret),
    nullifierSecret: asStringArray(nullifierSecret),
  };
}

function tokenLeaf(input, slot) {
  const fields = [
    213743452034235429347870254682760481724437362374603122578111011n,
    BigInt(input.packageNonce),
    BigInt(slot),
    BigInt(input.genuine[slot]),
    BigInt(input.asset),
    BigInt(input.chainId),
    BigInt(input.vault),
    BigInt(input.ownerSecret[slot]),
    BigInt(input.nullifierSecret[slot]),
  ];
  return poseidon.F.toObject(poseidon(fields));
}

function merkleRoot21(leaves) {
  let nodes = [...leaves.map(BigInt), ...Array(11).fill(0n)];
  while (nodes.length > 1) {
    const next = [];
    for (let index = 0; index < nodes.length; index += 2) next.push(hash2(nodes[index], nodes[index + 1]));
    nodes = next;
  }
  return nodes[0];
}

function metadataLeaf({ packageRoot, asset, amount, creator, poolId, chainId: currentChainId, vault }) {
  const h = [
    5490348534093485934859304859348593401234848n,
    BigInt(packageRoot),
    BigInt(asset),
    BigInt(amount),
    BigInt(creator),
    BigInt(poolId >> 128n),
    BigInt(poolId & ((1n << 128n) - 1n)),
    BigInt(currentChainId),
    BigInt(vault),
  ];
  return h.slice(1).reduce((acc, next) => hash2(acc, next), h[0]);
}

function oneLeafTree(leaf) {
  const pathElements = [];
  const treeIndexBits = [];
  let current = BigInt(leaf);
  let zero = 0n;
  for (let level = 0; level < 32; level++) {
    pathElements.push(value(zero));
    treeIndexBits.push("0");
    current = hash2(current, zero);
    zero = hash2(zero, zero);
  }
  return { root: current, pathElements, treeIndexBits };
}

await mkdir(outputDir, { recursive: true });
const asset = addressField("0x00000000000000000000000000000000000000a1");
const vault = addressField("0x00000000000000000000000000000000000000b2");
const creator = addressField("0x00000000000000000000000000000000000000c3");
const recipient = addressField("0x00000000000000000000000000000000000000d4");
const amount = 1234567890123n;
const poolId = 0x1234n;

for (let genuineIndex = 0; genuineIndex < 21; genuineIndex += 1) {
  const input = packageInput(genuineIndex, asset, vault);
  input.packageRoot = value(merkleRoot21(Array.from({ length: 21 }, (_, slot) => tokenLeaf(input, slot))));
  const inputPath = path.join(outputDir, `package-${genuineIndex}.json`);
  const witnessPath = path.join(outputDir, `package-${genuineIndex}.wtns`);
  await writeFile(inputPath, JSON.stringify(input));
  await runWitness("NullTokenPackageValidity", inputPath, witnessPath);
  if (genuineIndex === 13) {
    const { proof, publicSignals } = await snarkjs.plonk.fullProve(
      input,
      path.join(circuitDir, "NullTokenPackageValidity_js", "NullTokenPackageValidity.wasm"),
      path.join(keyDir, "NullTokenPackageValidity.zkey"),
    );
    const vkey = JSON.parse(await readFile(path.join(keyDir, "NullTokenPackageValidity.vkey.json"), "utf8"));
    if (!await snarkjs.plonk.verify(vkey, publicSignals, proof)) {
      throw new Error("Package proof failed for genuine slot 13.");
    }
  }
}

const spendPackage = packageInput(13, asset, vault);
spendPackage.packageRoot = value(merkleRoot21(
  Array.from({ length: 21 }, (_, slot) => tokenLeaf(spendPackage, slot)),
));
const metadata = metadataLeaf({
  packageRoot: BigInt(spendPackage.packageRoot),
  asset,
  amount,
  creator,
  poolId,
  chainId,
  vault,
});
const tree = oneLeafTree(metadata);
let selectedNullifierSecret = BigInt(spendPackage.nullifierSecret[13]);
let packageNullifier = [
  893409328973430093284093402934832309480234093234n,
  BigInt(spendPackage.packageRoot),
  selectedNullifierSecret,
  asset,
  chainId,
  vault,
].slice(1).reduce((acc, next) => hash2(acc, next), 893409328973430093284093402934832309480234093234n);
const authorization = [
  319820394829349284092840293840923840203948n,
  BigInt(spendPackage.ownerSecret[13]),
  packageNullifier,
  asset,
  amount,
  creator,
  poolId >> 128n,
  poolId & ((1n << 128n) - 1n),
  recipient,
  chainId,
].slice(1).reduce((acc, next) => hash2(acc, next), 319820394829349284092840293840923840203948n);

const spendInput = {
  globalRoot: value(tree.root),
  packageRoot: spendPackage.packageRoot,
  asset: value(asset),
  grossAmount: value(amount),
  creator: value(creator),
  poolIdHigh: value(poolId >> 128n),
  poolIdLow: value(poolId & ((1n << 128n) - 1n)),
  recipient: value(recipient),
  chainId: value(chainId),
  vault: value(vault),
  packageNullifier: value(packageNullifier),
  spendAuthorization: value(authorization),
  packageNonce: spendPackage.packageNonce,
  genuine: spendPackage.genuine,
  ownerSecret: spendPackage.ownerSecret,
  nullifierSecret: spendPackage.nullifierSecret,
  treeIndexBits: tree.treeIndexBits,
  pathElements: tree.pathElements,
};

const spendInputPath = path.join(outputDir, "unshield.json");
const spendWitnessPath = path.join(outputDir, "unshield.wtns");
await writeFile(spendInputPath, JSON.stringify(spendInput));
await runWitness("NullTokenUnshield", spendInputPath, spendWitnessPath);
const { proof, publicSignals } = await snarkjs.plonk.fullProve(
  spendInput,
  path.join(circuitDir, "NullTokenUnshield_js", "NullTokenUnshield.wasm"),
  path.join(keyDir, "NullTokenUnshield.zkey"),
);
const unshieldVkey = JSON.parse(await readFile(path.join(keyDir, "NullTokenUnshield.vkey.json"), "utf8"));
if (!await snarkjs.plonk.verify(unshieldVkey, publicSignals, proof)) {
  throw new Error("Unshield ownership proof did not verify.");
}

const tamperedSignals = [...publicSignals];
const recipientSignalIndex = 7;
tamperedSignals[recipientSignalIndex] = value(recipient + 1n);
if (await snarkjs.plonk.verify(unshieldVkey, tamperedSignals, proof)) {
  throw new Error("Unshield proof remained valid after changing the authorized recipient.");
}

console.log("Package proofs verified for six randomized genuine positions.");
console.log("Unshield proof verified; recipient substitution was rejected.");
