import { randomUUID } from "node:crypto";

export type Stage = "loading" | "rules" | "keyboard" | "dialogs" | "report";
export type JobState = "running" | "done" | "failed" | "cancelled";
export type Job = {
  id: string;
  kind: "page" | "site";
  state: JobState;
  stage: Stage;
  tabs?: number;
  pagesDone: number;
  pagesTotal?: number;
  error?: string;
  reportId: string;
  dir: string;
  settled: Promise<void>;
};
export type Runner = (
  signal: AbortSignal,
  onProgress: (
    stage: Exclude<Stage, "loading"> | "visited",
    tabs?: number,
  ) => void,
) => Promise<unknown>;

/** Another scan is running. Chromium is heavy, so the server runs one at a time. */
export class BusyError extends Error {
  constructor(public jobId: string) {
    super(
      "Trwa inny skan / Another scan is running: " +
        jobId +
        ". Sprawdź go przez get_scan_status albo przerwij przez cancel_scan / Check it with get_scan_status or stop it with cancel_scan.",
    );
  }
}

const kept = 50;

/** Scans run in the background, one at a time. Their state lives only in this process. */
export class Jobs {
  private all = new Map<string, Job>();
  private running?: { job: Job; controller: AbortController };

  active() {
    return this.running?.job;
  }
  get(id: string) {
    return this.all.get(id);
  }

  start(spec: {
    kind: Job["kind"];
    reportId: string;
    dir: string;
    pagesTotal?: number;
    timeoutMs: number;
    run: Runner;
    onUpdate?: (job: Job) => void;
  }): Job {
    if (this.running) throw new BusyError(this.running.job.id);
    const controller = new AbortController();
    const job: Job = {
      id: randomUUID(),
      kind: spec.kind,
      state: "running",
      stage: "loading",
      pagesDone: 0,
      ...(spec.pagesTotal === undefined ? {} : { pagesTotal: spec.pagesTotal }),
      reportId: spec.reportId,
      dir: spec.dir,
      settled: Promise.resolve(),
    };
    this.running = { job, controller };
    this.all.set(job.id, job);
    for (const old of [...this.all.keys()].slice(
      0,
      Math.max(0, this.all.size - kept),
    ))
      if (this.all.get(old)!.state !== "running") this.all.delete(old);
    const update = () => spec.onUpdate?.(job);
    const timer = setTimeout(() => controller.abort("timeout"), spec.timeoutMs);
    job.settled = (async () => {
      try {
        await spec.run(controller.signal, (stage, tabs) => {
          if (stage === "visited") job.pagesDone++;
          else job.stage = stage;
          if (tabs !== undefined) job.tabs = tabs;
          update();
        });
        controller.signal.throwIfAborted();
        job.state = "done";
      } catch (e) {
        const reason = controller.signal.aborted
          ? controller.signal.reason
          : undefined;
        if (reason === "cancel") job.state = "cancelled";
        else {
          job.state = "failed";
          job.error =
            reason === "timeout"
              ? "Przekroczono limit czasu / Time limit exceeded"
              : String(e).slice(0, 600);
        }
      } finally {
        clearTimeout(timer);
        if (this.running?.job === job) this.running = undefined;
        update();
      }
    })();
    return job;
  }

  /** Resolves when the job ends or after `ms`. A caller that aborts cancels the job. */
  async wait(job: Job, ms: number, signal?: AbortSignal) {
    if (job.state !== "running") return job;
    const stop = () => void this.cancel(job.id);
    if (signal?.aborted) stop();
    signal?.addEventListener("abort", stop, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        job.settled,
        new Promise((done) => (timer = setTimeout(done, Math.max(0, ms)))),
      ]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
    }
    return job;
  }

  async cancel(id: string) {
    const job = this.all.get(id);
    if (!job) return undefined;
    if (this.running?.job === job) this.running.controller.abort("cancel");
    await job.settled;
    return job;
  }
}
