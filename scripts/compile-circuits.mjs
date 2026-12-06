import { cp, mkdir, realpath } from "node:fs/promises";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.join(packageDir, "generated-artifacts", "circuits");
const circomlibSource = await realpath(path.join(packageDir, "node_modules", "circomlib", "circuits"));
const libraryRoot = path.join(packageDir, "generated-artifacts", "vendor");
await cp(circomlibSource, path.join(libraryRoot, "circomlib", "circuits"), { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });

for (const circuit of ["NullTokenPackageValidity", "NullTokenUnshield"]) {
  const args = [
    "exec",
    "circom2",
    `circuits/${circuit}.circom`,
    "--r1cs",
    "--wasm",
    "--sym",
    "--output",
    outputDir,
    "-l",
    libraryRoot,
  ];
  await new Promise((resolve, reject) => {
    const child = spawn("pnpm", args, { cwd: packageDir, stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`circom2 exited with status ${code} for ${circuit}`));
    });
  });
}
