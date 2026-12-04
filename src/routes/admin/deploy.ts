import { Hono } from "hono";

import type { AdminEnv, Bindings } from "~/types/bindings";

type WorkflowRun = {
  id: number;
  status: string;
  conclusion: string | null;
  event: string;
  created_at: string;
  html_url: string;
};

const githubFetch = (env: Bindings, path: string, body?: unknown) =>
  fetch(
    `https://api.github.com/repos/${env.SITE_REPOSITORY}/actions/workflows/${env.SITE_DEPLOY_WORKFLOW}${path}`,
    {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": "api.newt239.dev",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );

const app = new Hono<AdminEnv>();

app.get("/", async (c) => {
  const response = await githubFetch(c.env, "/runs?per_page=5");
  if (!response.ok) {
    return c.json({ message: `GitHub API がエラーを返しました: ${response.status}` }, 502);
  }
  const { workflow_runs: runs } = await response.json<{ workflow_runs: WorkflowRun[] }>();
  return c.json(
    runs.map((run) => ({
      id: run.id,
      status: run.status,
      conclusion: run.conclusion,
      event: run.event,
      createdAt: run.created_at,
      url: run.html_url,
    })),
  );
});

app.post("/", async (c) => {
  const response = await githubFetch(c.env, "/dispatches", { ref: "main" });
  if (!response.ok) {
    return c.json({ message: `GitHub API がエラーを返しました: ${response.status}` }, 502);
  }
  return c.body(null, 202);
});

export default app;
