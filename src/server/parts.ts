// What an agent can be reached through, live on and think with, and the coding agents on this machine.
import { execFile } from "node:child_process";
import type { HostId } from "../blueprint/types.ts";
import { FRONTS } from "../guide/known.ts";
import type { Parts } from "./api.ts";
import type { Marks } from "./marks.ts";

/** id, name, whose mark, what it is, what it needs. No price is given: they change, and none has been checked. */
const HOSTS: [HostId, string, string, string, string[]][] = [
  ["azure-container-apps", "Azure Container Apps", "azure", "A container that sleeps when idle", ["An Azure subscription", "The az command"]],
  ["azure-functions", "Azure Functions", "azure", "Runs only when called", ["An Azure subscription", "The az command"]],
  ["aws-lambda", "AWS Lambda", "aws", "Runs only when called", ["An AWS account", "The aws command"]],
  ["aws-ecs", "Amazon ECS", "aws", "A container that is always on", ["An AWS account", "The aws command"]],
  ["aws-agentcore", "Bedrock AgentCore", "amazon-bedrock", "Amazon's own service for agents", ["An AWS account with Bedrock on"]],
  ["gcp-cloud-run", "Google Cloud Run", "google-cloud", "A container that sleeps when idle", ["A Google Cloud project", "The gcloud command"]],
  ["cloudflare", "Cloudflare Workers", "cloudflare", "Runs only when called", ["A Cloudflare account"]],
  ["vercel", "Vercel", "vercel", "Runs only when called", ["A Vercel account"]],
  ["kubernetes", "Kubernetes", "kubernetes", "A Helm chart for a cluster you have", ["A cluster", "The helm command"]],
  ["docker", "Docker", "docker", "One container on any machine", ["Docker"]],
  ["claude-managed-agents", "Claude Managed Agents", "claude", "Anthropic runs it", ["An Anthropic account"]],
  ["local", "This machine", "local", "Runs while this machine is on", ["Node 22"]],
];
const MODELS: [string, string, string][] = [["claude-opus-5-6", "Claude Opus 5.6", "Long jobs with many steps"], ["claude-sonnet-5-6", "Claude Sonnet 5.6", "Most jobs, at lower cost"], ["claude-haiku-5-5", "Claude Haiku 5.5", "Short, simple jobs in great number"]];

export function partsWith(marks: Marks, workers: Parts["workers"]): Parts {
  return {
    fronts: FRONTS.map((f) => ({ id: f.id, name: f.name, logo: marks.of(f.id, f.on), does: f.does, needs: f.needs })),
    hosts: HOSTS.map(([id, name, mark, does, needs]) => ({ id, name, logo: marks.of(mark), does, needs })),
    models: MODELS.map(([id, name, does]) => ({ id, name, logo: marks.of("claude"), does, needs: [] })),
    workers,
  };
}

let looked: Promise<Parts["workers"]> | undefined;
/** Asked once: a program is not put in or taken out often. */
export const workersHere = (again = false): Promise<Parts["workers"]> => (again || !looked ? (looked = look()) : looked);
async function look(): Promise<Parts["workers"]> {
  const ask = (file: string) => new Promise<string | undefined>((done) => { execFile(file, ["--version"], { timeout: 15_000, windowsHide: true }, (e, out) => done(e ? undefined : /\d+(\.\d+)+/.exec(String(out))?.[0] ?? "")); });
  const all = await Promise.all(([["claude", "Claude Code"], ["codex", "Codex"]] as const).map(async ([id, name]) => { const v = await ask(id); return v === undefined ? [] : [{ id, name, ...(v ? { version: v } : {}) }]; }));
  return all.flat().length ? all.flat() : [{ id: "none", name: "None on this machine" }];
}
