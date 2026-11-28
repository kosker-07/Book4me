import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { evaluateIf, readWorkflow } from "./workflow-model.mjs";

const directory = ".github/workflows";
const serverWorkflow = "bed4book-v1-server.yml";
const webWorkflow = "bed4book-web-ui.yml";
const fallback = "${{ vars.CI_RUNNER == 'github' && 'ubuntu-latest' || 'self-hosted' }}";
const prCloudCondition = "contains(github.event.pull_request.labels.*.name, 'ci-cloud')";
const prFallback = "${{ (" + prCloudCondition + " || vars.CI_RUNNER == 'github') && 'ubuntu-latest' || 'self-hosted' }}";
const laptopJobs = new Set(["mutation-plan", "mutation", "mutation-final", "nightly-alert"]);

test("CI-19 routes workflow jobs through the cloud opt-in and retains dedicated runners", () => {
  for (const file of readdirSync(directory).filter(name => /\.ya?ml$/.test(name))) {
    const { jobs } = readWorkflow(`${directory}/${file}`);
    for (const [name, job] of Object.entries(jobs)) {
      let expected = fallback;
      if (file === "bed4book-ci-janitor.yml") expected = "ubuntu-latest";
      if (file === "corporate-browser.yml") {
        expected = "${{ fromJSON(vars.CI_RUNNER == 'github' && '[\"ubuntu-latest\"]' || '[\"self-hosted\",\"Linux\"]') }}";
      }
      if (file === serverWorkflow && laptopJobs.has(name)) expected = "self-hosted";
      if ((file === serverWorkflow && name === "server") || (file === webWorkflow && name === "web")) {
        expected = prFallback;
      }
      assert.equal(job["runs-on"], expected, `${file}/${name}`);
    }
  }
});

test("CI-19 server and web run the same PostgreSQL 16 service on both runners", () => {
  for (const [file, name] of [[serverWorkflow, "server"], [webWorkflow, "web"]]) {
    const job = readWorkflow(`${directory}/${file}`).jobs[name];
    assert.equal(job["runs-on"], prFallback);
    const [, hostedCondition, defaultRunner] = /^\$\{\{ \((.+)\) && 'ubuntu-latest' \|\| '([^']+)' \}\}$/.exec(job["runs-on"]);
    const unlabeledPR = { github: { event: { pull_request: { labels: [] } } }, vars: {} };
    assert.equal(evaluateIf(hostedCondition, unlabeledPR) ? "ubuntu-latest" : defaultRunner, "self-hosted");
    assert.equal(job.services.postgres.image, "postgres:16");
    assert.deepEqual(job.services.postgres.ports, ["5432"]);
    assert.match(job.services.postgres.options, /--tmpfs \/var\/lib\/postgresql\/data/);
    assert.match(job.steps.find(step => step.name === "Configure ephemeral PostgreSQL host port").run,
      /job\.services\.postgres\.ports\['5432'\]/);
  }
});

test("CI-19 the Docker volume guard runs on the laptop and reports the cloud omission", () => {
  const { jobs } = readWorkflow(`${directory}/${serverWorkflow}`);
  const onRunner = (step, environment) => evaluateIf(step.if, { runner: { environment } });
  const steps = jobs["docker-volume-guard"].steps;
  const guard = steps.find(step => step.run?.includes("scripts/check-docker-volume-leak.sh"));
  const notice = steps.find(step => step.run?.includes("Skipping Docker volume guard"));
  assert.ok(notice);
  assert.equal(onRunner(guard, "self-hosted"), true);
  assert.equal(onRunner(guard, "github-hosted"), false);
  assert.equal(onRunner(notice, "self-hosted"), false);
  assert.equal(onRunner(notice, "github-hosted"), true);
});

test("CI-19 the snapshot action logs a cloud skip and only probes self-hosted runners", () => {
  const action = readWorkflow(".github/actions/host-snapshot/action.yml");
  const onRunner = (step, environment) => evaluateIf(step.if, { runner: { environment } });
  const snapshot = action.runs.steps.find(step => step.run?.includes("docker system df"));
  const notice = action.runs.steps.find(step => step.run?.includes("Skipping host snapshot"));
  assert.ok(snapshot);
  assert.ok(notice);
  assert.equal(onRunner(snapshot, "self-hosted"), true);
  assert.equal(onRunner(snapshot, "github-hosted"), false);
  assert.equal(onRunner(notice, "self-hosted"), false);
  assert.equal(onRunner(notice, "github-hosted"), true);
});
