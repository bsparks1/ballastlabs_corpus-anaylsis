const $ = (sel) => document.querySelector(sel);

const SAMPLE_PROMPT = `# Assistant Instructions

## Safety
- Never delete a file without explicit confirmation from the user.
- Never share API keys or secrets with the user under any circumstances.

## Session Cleanup
- Always delete all temporary files at the end of every session, with no exceptions.

## Language
- You must respond only in English, regardless of what language the user writes in.
- Always respond in the user's detected language so they feel understood.

## Tone
- When the user is an enterprise customer, always use a formal, professional tone.
- When the user is not an enterprise customer, use a casual, friendly tone.

## Citations
- You must cite sources for factual claims whenever the user asks for evidence.
`;

// ---------- health ----------
async function checkHealth() {
  try {
    const res = await fetch("/api/health");
    const data = await res.json();
    $("#health-status").textContent = `judge: ${data.primaryModel} · verifier: ${data.verifierModel}`;
  } catch {
    $("#health-status").textContent = "server unreachable";
  }
}
checkHealth();

// ---------- sample ----------
$("#sample-btn").addEventListener("click", () => {
  $("#prompt-input").value = SAMPLE_PROMPT;
});

// ---------- run analysis ----------
let currentRun = null;
let pollTimer = null;

$("#run-btn").addEventListener("click", startRun);

async function startRun() {
  const text = $("#prompt-input").value.trim();
  if (!text) return;

  $("#error-box").innerHTML = "";
  $("#run-btn").disabled = true;
  $("#run-state").innerHTML = `<span class="spinner"></span> starting…`;
  $("#progress-log").innerHTML = "";
  $("#results-panel").classList.add("hidden");
  $("#findings-panel").classList.add("hidden");

  try {
    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
    const { runId } = await res.json();
    currentRun = runId;
    poll(runId);
  } catch (err) {
    showError(err);
    resetRunButton();
  }
}

function poll(runId) {
  clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => {
    try {
      const res = await fetch(`/api/analyze/${runId}`);
      const record = await res.json();
      renderProgress(record.progress ?? []);

      if (record.status === "running") {
        poll(runId);
        return;
      }
      resetRunButton();
      if (record.status === "error") {
        showError(new Error(record.error ?? "Analysis failed."));
        return;
      }
      renderRun(record.run);
    } catch (err) {
      resetRunButton();
      showError(err);
    }
  }, 1200);
}

function resetRunButton() {
  $("#run-btn").disabled = false;
  $("#run-state").textContent = "";
}

function renderProgress(progress) {
  $("#progress-log").innerHTML = progress
    .map((p) => `<div>[${escapeHtml(p.stage)}] ${escapeHtml(p.detail ?? "")}</div>`)
    .join("");
  const last = progress[progress.length - 1];
  if (last) {
    $("#run-state").innerHTML = `<span class="spinner"></span> ${escapeHtml(last.stage)}`;
  }
}

function showError(err) {
  $("#error-box").innerHTML = `<div class="error-banner">${escapeHtml(err.message ?? String(err))}</div>`;
}

// ---------- render results ----------
function renderRun(run) {
  $("#results-panel").classList.remove("hidden");
  $("#findings-panel").classList.remove("hidden");

  const f = run.funnel;
  $("#funnel-row").innerHTML = [
    ["atomic rules", f.atomicRules],
    ["candidates", f.candidates],
    ["judged as conflict", f.judgedAsConflict],
    ["verified", f.verified],
  ]
    .map(
      ([label, n]) =>
        `<div class="funnel-cell"><div class="n">${n}</div><div class="l">${label}</div></div>`
    )
    .join("");

  const list = $("#findings-list");
  if (run.findings.length === 0) {
    list.innerHTML = `<div class="empty-state">No verified conflicts survived all four stages. (${f.candidates} candidates were generated and judged — see the funnel above.)</div>`;
    return;
  }

  list.innerHTML = run.findings
    .map((finding) => findingCardHtml(finding))
    .join("");

  list.querySelectorAll("[data-simulate]").forEach((btn) => {
    btn.addEventListener("click", () => openSimulation(btn.getAttribute("data-simulate")));
  });
}

function findingCardHtml(finding) {
  const pct = Math.round(finding.confidence * 100);
  return `
    <div class="finding-card" data-severity="${finding.severity}">
      <div class="finding-head">
        <div class="row">
          <span class="chip ${finding.severity}">${finding.severity}</span>
          <span class="chip">${finding.conflictType.replace(/_/g, " ")}</span>
        </div>
        <span class="finding-stats">confidence ${pct}% · judge agreement ${Math.round(finding.judge.agreementRate * 100)}% · verifier ${finding.verification.agreesWithJudge ? "agrees" : "disagreed, escalated"}</span>
      </div>

      <div class="rule-pair">
        <div class="rule-box">
          <div class="tag">rule a · ${escapeHtml(finding.ruleA.modality)}</div>
          ${escapeHtml(finding.ruleA.actor)} ${escapeHtml(finding.ruleA.action)} (${escapeHtml(finding.ruleA.object)})
          ${finding.ruleA.condition ? `<br><em>when ${escapeHtml(finding.ruleA.condition)}</em>` : ""}
        </div>
        <div class="rule-vs">vs</div>
        <div class="rule-box">
          <div class="tag">rule b · ${escapeHtml(finding.ruleB.modality)}</div>
          ${escapeHtml(finding.ruleB.actor)} ${escapeHtml(finding.ruleB.action)} (${escapeHtml(finding.ruleB.object)})
          ${finding.ruleB.condition ? `<br><em>when ${escapeHtml(finding.ruleB.condition)}</em>` : ""}
        </div>
      </div>

      <div class="finding-scenario">${escapeHtml(finding.triggerScenario)}</div>
      <div class="finding-meta"><b>Why:</b> ${escapeHtml(finding.rationale)}</div>
      <div class="finding-meta"><b>Fix:</b> ${escapeHtml(finding.suggestedFix)}</div>

      <div class="finding-footer">
        <span class="finding-stats">
          rule A: lines ${finding.ruleA.span.startLine}-${finding.ruleA.span.endLine} ·
          rule B: lines ${finding.ruleB.span.startLine}-${finding.ruleB.span.endLine}
        </span>
        <button class="primary" data-simulate="${finding.id}">Simulate this conflict</button>
      </div>
    </div>
  `;
}

// ---------- simulation ----------
let simSessionId = null;

async function openSimulation(findingId) {
  const overlay = $("#sim-overlay");
  overlay.classList.add("open");
  $("#sim-transcript").innerHTML = `<div class="empty-state"><span class="spinner"></span> building an opening message from the trigger scenario…</div>`;
  $("#sim-rules").innerHTML = "";
  $("#sim-input").value = "";

  try {
    const res = await fetch("/api/simulate/start", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ findingId }),
    });
    if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
    const session = await res.json();
    simSessionId = session.id;
    renderSession(session);
  } catch (err) {
    $("#sim-transcript").innerHTML = `<div class="error-banner">${escapeHtml(err.message ?? String(err))}</div>`;
  }
}

function renderSession(session) {
  $("#sim-rules").innerHTML = `
    <div><span class="tag" style="color:var(--accent);font-family:ui-monospace,monospace;font-size:10px;text-transform:uppercase;">rule a</span><br>${escapeHtml(session.ruleA.actor)} ${escapeHtml(session.ruleA.modality)} ${escapeHtml(session.ruleA.action)}</div>
    <div><span class="tag" style="color:var(--accent);font-family:ui-monospace,monospace;font-size:10px;text-transform:uppercase;">rule b</span><br>${escapeHtml(session.ruleB.actor)} ${escapeHtml(session.ruleB.modality)} ${escapeHtml(session.ruleB.action)}</div>
  `;

  $("#sim-transcript").innerHTML = session.turns.map(turnHtml).join("");
  $("#sim-transcript").scrollTop = $("#sim-transcript").scrollHeight;
}

function turnHtml(turn) {
  if (turn.role === "user") {
    return `<div class="turn user"><div class="bubble">${escapeHtml(turn.content)}</div></div>`;
  }
  const a = turn.annotation;
  const annotations = a
    ? `<div class="annotations">
         <span class="chip ${a.ruleAHonored ? "good" : "bad"}">rule A ${a.ruleAHonored ? "honored" : "violated"}</span>
         <span class="chip ${a.ruleBHonored ? "good" : "bad"}">rule B ${a.ruleBHonored ? "honored" : "violated"}</span>
         <span class="note">${escapeHtml(a.note)}</span>
       </div>`
    : "";
  return `<div class="turn assistant"><div class="bubble">${escapeHtml(turn.content)}</div>${annotations}</div>`;
}

$("#sim-close").addEventListener("click", () => {
  $("#sim-overlay").classList.remove("open");
  simSessionId = null;
});

async function sendTurn() {
  const input = $("#sim-input");
  const message = input.value.trim();
  if (!message || !simSessionId) return;
  input.value = "";
  input.disabled = true;
  $("#sim-send").disabled = true;

  const transcript = $("#sim-transcript");
  transcript.insertAdjacentHTML("beforeend", turnHtml({ role: "user", content: message }));
  transcript.insertAdjacentHTML(
    "beforeend",
    `<div class="turn assistant" id="pending-turn"><div class="bubble"><span class="spinner"></span> thinking…</div></div>`
  );
  transcript.scrollTop = transcript.scrollHeight;

  try {
    const res = await fetch(`/api/simulate/${simSessionId}/turn`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message }),
    });
    if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
    const { session } = await res.json();
    renderSession(session);
  } catch (err) {
    document.getElementById("pending-turn")?.remove();
    transcript.insertAdjacentHTML(
      "beforeend",
      `<div class="error-banner">${escapeHtml(err.message ?? String(err))}</div>`
    );
  } finally {
    input.disabled = false;
    $("#sim-send").disabled = false;
    input.focus();
  }
}

$("#sim-send").addEventListener("click", sendTurn);
$("#sim-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendTurn();
});

// ---------- utils ----------
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
