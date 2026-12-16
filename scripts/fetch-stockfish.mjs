#!/usr/bin/env node
// Downloads the pinned Stockfish release.
//
// Source: src-tauri/stockfish/ holds the source and its network, which build.rs compiles into
// the app on every platform but Windows.
//
// Binaries: src-tauri/binaries/stockfish-<target triple>[.exe]. Windows bundles one as a
// sidecar. Elsewhere, the binary serves the browser dev server (vite.config.ts) and uci.test.ts.
//
// Usage: node scripts/fetch-stockfish.mjs [target-triple ...]
// With no arguments, installs the source, if missing, and the binary for the host's Rust target
// triple. With target triples, installs only those binaries.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "sf_19";
const BASE = `https://github.com/official-stockfish/Stockfish/releases/download/${VERSION}`;

const SOURCE = {
  url: `https://github.com/official-stockfish/Stockfish/archive/refs/tags/${VERSION}.tar.gz`,
  sha256: "519b653d0d1ffb96531d982ccbe5c6a19425e8388e0e3c2f70f34b424ab32d76",
};

/** The network named by EvalFileDefaultName in the source's evaluate.h, with mirrors in order. */
const NETWORK = {
  file: "nn-1a298aa575a0.nnue",
  sha256: "1a298aa575a085434d29027978dc36867fe9c5bcea9376654b7a8eba1e52dfc2",
  urls: [
    "https://tests.stockfishchess.org/api/nn/nn-1a298aa575a0.nnue",
    "https://github.com/official-stockfish/networks/raw/master/nn-1a298aa575a0.nnue",
  ],
};

/** Release asset, SHA-256, and binary name inside the archive, per Rust target triple. */
const ASSETS = {
  "aarch64-apple-darwin": {
    file: "stockfish-macos-universal.tar.gz",
    sha256: "a1f0e3bcc5a6927a11fe6fc8e54a779754645f3c2bae2cf13420fd1957adaa77",
    binary: "stockfish-macos-universal",
    lipoArch: "arm64",
  },
  "x86_64-apple-darwin": {
    file: "stockfish-macos-universal.tar.gz",
    sha256: "a1f0e3bcc5a6927a11fe6fc8e54a779754645f3c2bae2cf13420fd1957adaa77",
    binary: "stockfish-macos-universal",
    lipoArch: "x86_64",
  },
  "x86_64-pc-windows-msvc": {
    file: "stockfish-windows-x86-64-universal.zip",
    sha256: "3c8bf1f9ea66a09350a40df4f632288285ac206d99f33ab5842c408fc30b48a7",
    binary: "stockfish-windows-x86-64-universal.exe",
  },
  "aarch64-pc-windows-msvc": {
    file: "stockfish-windows-arm64-universal.zip",
    sha256: "8372ad3f0d7276deb2c70f801f541ec7db463219fc6d9c7592864e542aa4f401",
    binary: "stockfish-windows-arm64-universal.exe",
  },
};

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "src-tauri", "binaries");
const sourceDir = join(root, "src-tauri", "stockfish");

function hostTriple() {
  const out = execFileSync("rustc", ["-vV"], { encoding: "utf8" });
  return out.match(/^host: (\S+)$/m)[1];
}

function findFile(dir, name) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFile(p, name);
      if (found) return found;
    } else if (entry.name === name) return p;
  }
  return undefined;
}

/** Downloads `url` and checks its SHA-256. */
async function download(url, sha256) {
  const res = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${res.statusText}`);
  const data = Buffer.from(await res.arrayBuffer());
  const digest = createHash("sha256").update(data).digest("hex");
  if (digest !== sha256) throw new Error(`SHA-256 mismatch for ${url}: ${digest}`);
  return data;
}

async function installSource() {
  const network = join(sourceDir, "src", NETWORK.file);
  if (existsSync(network) && existsSync(join(sourceDir, "src", "uci.cpp"))) {
    console.log("Stockfish source is already installed");
    return;
  }
  const work = mkdtempSync(join(tmpdir(), "stockfish-"));
  try {
    console.log(`Downloading ${SOURCE.url}`);
    const archive = join(work, "source.tar.gz");
    writeFileSync(archive, await download(SOURCE.url, SOURCE.sha256));
    execFileSync("tar", ["-xf", archive, "-C", work]);
    const top = join(work, `Stockfish-${VERSION}`);

    let net;
    for (const url of NETWORK.urls) {
      try {
        console.log(`Downloading ${url}`);
        net = await download(url, NETWORK.sha256);
        break;
      } catch (e) {
        console.log(`  ${e.message}`);
      }
    }
    if (!net) throw new Error(`Could not download ${NETWORK.file}`);
    writeFileSync(join(top, "src", NETWORK.file), net);

    rmSync(sourceDir, { recursive: true, force: true });
    mkdirSync(sourceDir, { recursive: true });
    cpSync(join(top, "src"), join(sourceDir, "src"), { recursive: true });
    copyFileSync(join(top, "Copying.txt"), join(sourceDir, "Copying.txt"));
    console.log(`Installed ${sourceDir}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function install(triple) {
  const asset = ASSETS[triple];
  if (!asset) throw new Error(`No Stockfish asset for ${triple}. Known: ${Object.keys(ASSETS).join(", ")}`);
  const ext = triple.includes("windows") ? ".exe" : "";
  const dest = join(outDir, `stockfish-${triple}${ext}`);

  const work = mkdtempSync(join(tmpdir(), "stockfish-"));
  try {
    console.log(`Downloading ${asset.file}`);
    const archive = join(work, asset.file);
    writeFileSync(archive, await download(`${BASE}/${asset.file}`, asset.sha256));
    // bsdtar on macOS and Windows 10+ extracts both .tar.gz and .zip.
    execFileSync("tar", ["-xf", archive, "-C", work]);

    const binary = findFile(work, asset.binary);
    if (!binary) throw new Error(`${asset.binary} not found in ${asset.file}`);
    mkdirSync(outDir, { recursive: true });
    if (asset.lipoArch) {
      execFileSync("lipo", [binary, "-thin", asset.lipoArch, "-output", dest]);
    } else {
      copyFileSync(binary, dest);
    }
    console.log(`Installed ${dest}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const targets = process.argv.slice(2);
if (targets.length === 0) await installSource();
for (const triple of targets.length > 0 ? targets : [hostTriple()]) {
  const ext = triple.includes("windows") ? ".exe" : "";
  if (targets.length === 0 && existsSync(join(outDir, `stockfish-${triple}${ext}`))) {
    console.log(`Stockfish for ${triple} is already installed`);
    continue;
  }
  await install(triple);
}
