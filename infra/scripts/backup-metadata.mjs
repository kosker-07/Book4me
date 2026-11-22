#!/usr/bin/env node
// Backup archive metadata and retention (PRODUCTION_READINESS §3.2–3.3, S1-125).
// The weekly restore drill keeps every dump with its sha256 sidecar and a small JSON record
// (timestamp, server version, size, sha256, drill result) so a drill is auditable months later.
//
//   node infra/scripts/backup-metadata.mjs record <archive-dir> <dump-file> \
//     --timestamp <ISO> --server-version <version> --result passed|failed
//   node infra/scripts/backup-metadata.mjs prune <archive-dir> --keep 30
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const DUMP_NAME = /^bed4book-.+\.dump$/;
const SIDECARS = [".sha256", ".json"];

export function record(archiveDir, dumpFile, options = {}) {
  const bytes = statSync(dumpFile).size;
  const sha256 = createHash("sha256").update(readFileSync(dumpFile)).digest("hex");
  const name = basename(dumpFile);
  const metadata = {
    file: name,
    bytes,
    sha256,
    timestamp: options.timestamp ?? new Date().toISOString(),
    postgresVersion: options.serverVersion ?? "unknown",
    result: options.result ?? "unknown",
  };
  writeFileSync(`${dumpFile}.sha256`, `${sha256}  ${name}\n`);
  writeFileSync(`${dumpFile}.json`, `${JSON.stringify(metadata, null, 2)}\n`);
  return metadata;
}

export function prune(archiveDir, keep = 30) {
  if (!Number.isInteger(keep) || keep < 1) throw new Error("--keep must be a positive integer");
  const dumps = readdirSync(archiveDir)
    .filter(name => DUMP_NAME.test(name))
    .map(name => ({ name, mtime: statSync(join(archiveDir, name)).mtimeMs }))
    .sort((left, right) => right.mtime - left.mtime || right.name.localeCompare(left.name));
  const removed = dumps.slice(keep).map(entry => entry.name);
  for (const name of removed) {
    for (const suffix of ["", ...SIDECARS]) {
      try {
        unlinkSync(join(archiveDir, name + suffix));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
  }
  return removed;
}

const parseArgs = argv => {
  const positional = [];
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) options[argv[i].slice(2)] = argv[++i];
    else positional.push(argv[i]);
  }
  return { positional, options };
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const { positional, options } = parseArgs(process.argv.slice(2));
  const [command, archiveDir, dumpFile] = positional;
  try {
    if (!archiveDir) throw new Error("usage: record <archive-dir> <dump-file> | prune <archive-dir> --keep N");
    if (command === "record") {
      if (!dumpFile) throw new Error("record needs the dump file path");
      const metadata = record(archiveDir, dumpFile, {
        timestamp: options.timestamp,
        serverVersion: options["server-version"],
        result: options.result,
      });
      console.log(JSON.stringify(metadata));
    } else if (command === "prune") {
      const removed = prune(archiveDir, options.keep === undefined ? 30 : Number(options.keep));
      console.log(JSON.stringify({ removed }));
    } else {
      throw new Error(`unknown command: ${command}`);
    }
  } catch (error) {
    console.error(`backup-metadata: ${error.message}`);
    process.exit(2);
  }
}
