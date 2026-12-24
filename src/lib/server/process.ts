import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

/** An error whose message is safe and useful to show in the UI. */
export class JobError extends Error {}

type RunOptions = {
  signal: AbortSignal;
  timeoutMs: number;
  onLine?: (line: string) => void;
  onData?: (chunk: Buffer) => void;
};

/** Runs a binary without a shell. Resolves with stdout, rejects with the stderr tail. */
export function run(command: string, args: string[], options: RunOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      signal: options.signal,
      timeout: options.timeoutMs,
      killSignal: "SIGKILL",
    });
    const out: Buffer[] = [];
    let stderr = "";

    if (options.onLine) {
      createInterface({ input: child.stdout }).on("line", options.onLine);
    } else {
      child.stdout.on("data", (chunk: Buffer) => {
        if (options.onData) options.onData(chunk);
        else out.push(chunk);
      });
    }
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-6000);
    });
    child.on("error", reject);
    child.on("close", (code, killSignal) => {
      if (code === 0) resolve(Buffer.concat(out).toString("utf8"));
      else reject(new Error(stderr.trim() || `${command} stopped (${killSignal ?? `exit code ${code}`})`));
    });
  });
}
