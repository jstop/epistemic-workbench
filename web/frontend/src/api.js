const BASE = "/api";
const TOKEN_KEY = "episteme_token";

// Remote mode: the API wants a bearer token. Kept per browser; asked for once,
// and again if the server says it is wrong.
function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; }
}
export function setToken(t) {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {}
}
function askToken(message) {
  const t = window.prompt(message || "Episteme access token");
  if (t) setToken(t.trim());
  return getToken();
}

async function request(path, opts = {}, retried = false) {
  const token = getToken();
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...opts.headers,
    },
  });
  if (res.status === 401 && !retried) {
    setToken("");
    if (askToken(token ? "Token rejected. Episteme access token:" : "Episteme access token")) {
      return request(path, opts, true);
    }
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    const d = err.detail;
    const msg = d && typeof d === "object"
      ? d.reason + (d.pending_review ? " (see Awaiting your review in Summary)" : "")
      : d;
    throw new Error(msg || res.statusText);
  }
  return res.json();
}

const post = (path, body) =>
  request(path, { method: "POST", body: JSON.stringify(body) });
const put = (path, body) =>
  request(path, { method: "PUT", body: JSON.stringify(body) });
const del = (path) => request(path, { method: "DELETE" });

const ws = (name) => `/workspaces/${encodeURIComponent(name)}`;

// ── Workspaces (top-level) ──────────────────────────────────────────
export const listWorkspaces = () => request("/workspaces");
export const createWorkspace = (name) => post("/workspaces", { name });
export const getWorkspaceInfo = (name) => request(ws(name));

// ── Claims ──────────────────────────────────────────────────────────
export const getClaims = (name) => request(`${ws(name)}/claims`);
export const createClaim = (name, data) => post(`${ws(name)}/claims`, data);
export const updateClaim = (name, id, data) => put(`${ws(name)}/claims/${id}`, data);
export const deleteClaim = (name, id) => del(`${ws(name)}/claims/${id}`);

// ── Evidence ────────────────────────────────────────────────────────
export const getEvidence = (name) => request(`${ws(name)}/evidence`);
export const createEvidence = (name, data) => post(`${ws(name)}/evidence`, data);
export const deleteEvidence = (name, id) => del(`${ws(name)}/evidence/${id}`);

// ── Arguments ───────────────────────────────────────────────────────
export const getArguments = (name) => request(`${ws(name)}/arguments`);
export const createArgument = (name, data) => post(`${ws(name)}/arguments`, data);
export const deleteArgument = (name, id) => del(`${ws(name)}/arguments/${id}`);
export const getArgumentsForNode = (name, id) =>
  request(`${ws(name)}/arguments/for-node/${id}`);

// ── Defeaters ───────────────────────────────────────────────────────
export const addDefeater = (name, argId, data) =>
  post(`${ws(name)}/arguments/${argId}/defeaters`, data);
export const updateDefeater = (name, argId, idx, data) =>
  put(`${ws(name)}/arguments/${argId}/defeaters/${idx}`, data);

// ── Graph ───────────────────────────────────────────────────────────
export const getGraph = (name) => request(`${ws(name)}/graph`);
export const getLesson = (name) => request(`${ws(name)}/lesson`);
export const readerInfo = () => request("/read");
export const inquiryInfo = () => request("/inquiry");
export const addInquiryEvent = body => post("/inquiry/events", body);
export const searchInquirySources = query => post("/inquiry/search", { query, confirm: true });
export const startReading = (body) => post("/read/start", body);
export const resumeReading = (token) => post("/read/resume", { token });
export const submitReading = (body) => post("/read/submit", body);
export const peerInfo = () => request("/peer");
export const practiceCases = () => request("/practice");
export const practiceStage = (edition, stage) => request(`/practice/${edition}/${stage}`);
export const demoInvite = (role) => post("/peer/demo", { role });
export const readNonce = () => post("/peer/nonce", {});
export const readReview = (body) => post("/peer/read", body);
export const signReview = (body) => post("/peer/sign", body);

// ── Analysis ────────────────────────────────────────────────────────
export const getAtms = (name) => request(`${ws(name)}/analysis/atms`);
export const getCoherence = (name) => request(`${ws(name)}/analysis/coherence`);
export const getBlindSpots = (name) => request(`${ws(name)}/analysis/blind-spots`);
export const getAssumptions = (name, id) => request(`${ws(name)}/analysis/assumptions/${id}`);
export const getStressTest = (name, id) => request(`${ws(name)}/analysis/stress-test/${id}`);
export const bayesianUpdate = (name, data) => post(`${ws(name)}/analysis/bayesian-update`, data);

// ── Summary / theses / versions ─────────────────────────────────────
export const getTheses = (name) => request(`${ws(name)}/summary/theses`);
export const getSummary = (name, thesisId) =>
  request(`${ws(name)}/summary${thesisId ? `?thesis_id=${thesisId}` : ""}`);
export const getThesisVersions = (name, id) => request(`${ws(name)}/thesis-versions/${id}`);
export const getGitLog = (name) => request(`${ws(name)}/git-log`);

// ── LLM (async, slow — 30-60s) ──────────────────────────────────────
export const generate = (name, thesis) => post(`${ws(name)}/generate`, { thesis });
export const enhanceThesis = (name, thesisId) =>
  post(`${ws(name)}/enhance-thesis`, { thesis_id: thesisId });
export const acceptEnhancedThesis = (name, data) =>
  post(`${ws(name)}/accept-enhanced-thesis`, data);

// ── Manual interventions ────────────────────────────────────────────
export const respondToDefeater = (name, data) =>
  post(`${ws(name)}/respond-to-defeater`, data);
export const reviewAnswers = (name, decisions) =>
  post(`${ws(name)}/review`, { decisions });
export const concedeDefeater = (name, data) =>
  post(`${ws(name)}/concede-defeater`, data);
export const addEvidenceToClaim = (name, data) =>
  post(`${ws(name)}/add-evidence-to-claim`, data);
export const challengeClaim = (name, data) =>
  post(`${ws(name)}/challenge-claim`, data);
export const setConfidence = (name, data) =>
  post(`${ws(name)}/set-confidence`, data);

// ── Forks ───────────────────────────────────────────────────────────
export const listBranches = (name) => request(`${ws(name)}/branches`);
export const fork = (name, forkName) => post(`${ws(name)}/fork`, { fork_name: forkName });
export const switchBranch = (name, forkName) =>
  post(`${ws(name)}/switch`, { fork_name: forkName });
export const compareBranches = (name, other) =>
  request(`${ws(name)}/compare/${encodeURIComponent(other)}`);
export const mergeBranches = (name, sourceBranch, mode = "synthesize") =>
  post(`${ws(name)}/merge`, { source_branch: sourceBranch, mode });

// ── F1: direct authoring + import/export ────────────────────────────
export const addClaimText = (name, data) => post(`${ws(name)}/add-claim`, data);
export const addAuthoredArgument = (name, data) => post(`${ws(name)}/add-argument`, data);
export const link = (name, data) => post(`${ws(name)}/link`, data);
export const setSupportMode = (name, data) => post(`${ws(name)}/set-support-mode`, data);
export const supersede = (name, data) => post(`${ws(name)}/supersede`, data);
export const exportGraph = (name) => request(`${ws(name)}/export`);
// Uploads an unsigned bundle to Braid and returns its review-and-sign URL. Nothing is public until signed there.
export const publishToBraid = (name) => post(`${ws(name)}/publish-to-braid`, {});
export const importGraph = (name, graph, mode = "merge") =>
  post(`${ws(name)}/import`, { graph, mode });

// ── F3: propagated confidence ───────────────────────────────────────
export const getPropagation = (name) => request(`${ws(name)}/analysis/propagation`);

// ── F2: provenance ──────────────────────────────────────────────────
export const getUnsourced = (name) => request(`${ws(name)}/unsourced`);
export const attachSource = (name, data) => post(`${ws(name)}/attach-source`, data);

// ── F5: ingestion (propose-then-curate) ─────────────────────────────
export const ingest = (name, data) => post(`${ws(name)}/ingest`, data);
export const getJob = (jobId) => request(`/jobs/${jobId}`);
export const listProposals = (name) => request(`${ws(name)}/proposals`);
export const getProposal = (name, id) => request(`${ws(name)}/proposals/${id}`);
export const commitProposal = (name, id, acceptedNodeIds) =>
  post(`${ws(name)}/proposals/${id}/commit`, { accepted_node_ids: acceptedNodeIds });

// ── F4: retire (withdraw without deleting) ──────────────────────────
export const retire = (name, data) => post(`${ws(name)}/retire`, data);

// ── Workspace archiving ─────────────────────────────────────────────
export const archiveWorkspace = (name, archived = true) => post(`${ws(name)}/archive`, { archived });

// ── Living-library bridge ───────────────────────────────────────────
export const libraryStatus = () => request(`/library/status`);
export const searchBeliefs = (q, cluster = "") =>
  request(`/library/beliefs?q=${encodeURIComponent(q)}&cluster=${encodeURIComponent(cluster)}`);
export const getWorkspaceBeliefs = (name) => request(`${ws(name)}/beliefs`);
export const getWorkspaceRuns = (name) => request(`${ws(name)}/runs`);
export const snapshotWorkspace = (name) => post(`${ws(name)}/snapshot`, {});
export const groundBelief = (name, data) => post(`${ws(name)}/ground-belief`, data);
export const captureBelief = (name, data) => post(`${ws(name)}/capture-belief`, data);

// ── Library lens (phase 5) ──────────────────────────────────────────
export const getBelief = (id) => request(`/library/belief/${encodeURIComponent(id)}`);
export const traceClaim = (q) => request(`/library/trace?q=${encodeURIComponent(q)}`);
export const getLibraryRuns = (kind = "") => request(`/library/runs?kind=${encodeURIComponent(kind)}`);
export const getLibraryEvidence = (id) => request(`/library/evidence/${encodeURIComponent(id)}`);

// ── Admin ───────────────────────────────────────────────────────────
export const adminOverview = () => request(`/admin/overview`);
export const adminCheck = (branch, record = true, anchors = true) => post(`/admin/check`, { branch, record, anchors });
export const adminRebuild = (branch) => post(`/admin/rebuild`, { branch });
export const adminPromote = (branch) => post(`/admin/promote`, { branch });
export const adminProject = (branch) => post(`/admin/project`, { branch });
export const adminRunJob = (key) => post(`/admin/jobs/${key}/run`, {});
