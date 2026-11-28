import * as fs from "fs";
import * as path from "path";
import type {ObservedVersion} from "./settings-writer";
import type {InstalledWorkflowLocation} from "./installed-workflow-location";

export interface ExecutionHistoryPolicy {
  schemaVersion: 1;
  retainResolvedExecutions: boolean;
  vault: string;
  installationDirectory: string;
  runtimeDirectory: string;
  vaultIdentity:string;
  installationIdentity:string;
  runtimeIdentity:string;
}

export function historyDirectoryIdentity(directory:string):string {
  const stat=fs.lstatSync(directory);
  if(!stat.isDirectory() || stat.isSymbolicLink())throw new Error("Unsafe execution history directory");
  return `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
}
export function captureExecutionHistoryPolicy(catalog: unknown, location: InstalledWorkflowLocation): ExecutionHistoryPolicy {
  return {schemaVersion:1, retainResolvedExecutions:resolveExecutionHistoryRetention(catalog),
    vault:location.vault, installationDirectory:location.installationDirectory, runtimeDirectory:location.runtimeDirectory,
    vaultIdentity:historyDirectoryIdentity(location.vault),installationIdentity:historyDirectoryIdentity(location.installationDirectory),
    runtimeIdentity:historyDirectoryIdentity(location.runtimeDirectory)};
}

// This preference is installation/catalog scoped, not a task log projection or
// a Page preference. Never infer a fresh installation from a failed read.
export function resolveExecutionHistoryRetention(catalog: unknown): boolean {
  if (!catalog || typeof catalog !== "object" || Array.isArray(catalog)) throw new Error("Invalid AutoOC history configuration");
  const value = (catalog as {retainResolvedExecutions?: unknown}).retainResolvedExecutions;
  if (Object.prototype.hasOwnProperty.call(catalog, "retainResolvedExecutions")) {
    if (typeof value !== "boolean") throw new Error("Invalid resolved execution retention preference");
    return value;
  }
  return true; // Existing installations preserve their previous behavior.
}

export function resolveLoadedHistoryRetention(catalog: unknown, file: string | undefined, version?: ObservedVersion): boolean {
  if (catalog !== null && catalog !== undefined) return resolveExecutionHistoryRetention(catalog);
  // JSON null is not a missing file. The reader's observed bytes distinguish it.
  if (file && (!version || version.textHash !== null)) throw new Error("Invalid AutoOC history configuration");
  if (file) {
    const directory = path.dirname(file), name = path.basename(file);
    const stat = fs.lstatSync(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Unsafe history configuration directory");
    const entries = fs.readdirSync(directory);
    if (entries.some(entry => entry === name || entry.startsWith(name + "."))) {
      throw new Error("Configuration missing or changed with existing evidence; inspect settings recovery before creating a catalog");
    }
    if (entries.includes("runtime")) {
      const runtime = path.join(directory, "runtime"), st = fs.lstatSync(runtime);
      if (!st.isDirectory() || st.isSymbolicLink() ||
          fs.readdirSync(runtime).some(entry => entry !== "execution.lock")) {
        throw new Error("Configuration missing with existing runtime evidence; inspect settings recovery before creating a catalog");
      }
    }
  }
  return false;
}
