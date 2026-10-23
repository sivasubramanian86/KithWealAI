import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { callMcpTool, connectMcp } from "./mcp-client.js";
import "./style.css";

type Scenario = "leak" | "medication" | "meal" | "burden" | "handover";
type SimulatorTool =
  | "get_active_missions"
  | "triage_kitchen_leak"
  | "confirm_medication_taken"
  | "replan_family_meal"
  | "replay_covenant_scenario"
  | "audit_household_burden"
  | "generate_caregiver_handover";
type SimulatorResponse = {
  voice: string;
  data: { ok: boolean; result: unknown; explanation: { code: string } };
};
type MealPath = {
  mealName: string;
  strategy: string;
  prepMinutes: number;
  effortTradeoff: string;
  timingTradeoff: string;
  harmonyTradeoff: string;
};

const scenarios: Record<
  Scenario,
  { title: string; need: string; mission: string; state: string; time: string }
> = {
  leak: {
    title: "Kitchen leak",
    need: "There’s water under the sink. Can someone check it?",
    mission: "Check the kitchen sink",
    state: "Ready for a response",
    time: "Just now",
  },
  medication: {
    title: "Medication check-in",
    need: "Did Dad take his evening medication?",
    mission: "Evening medication check-in",
    state: "Waiting for confirmation",
    time: "6:30 PM",
  },
  meal: {
    title: "Dinner ran late",
    need: "Maya is running 30 minutes late. Let’s make a dinner plan.",
    mission: "Make a dinner plan together",
    state: "Plan updated",
    time: "A moment ago",
  },
  burden: {
    title: "Burden equity audit",
    need: "Who has been carrying the invisible mental load this week?",
    mission: "Invisible Labor & Cognitive Load Equity Audit",
    state: "Equity audit complete",
    time: "Rolling 7 days",
  },
  handover: {
    title: "Caregiver handover",
    need: "Prepare an evening care handover briefing for Grandma.",
    mission: "Cross-Generational Caregiver Handover",
    state: "Briefing compiled",
    time: "Rolling 12 hours",
  },
};

function App() {
  const [scenario, setScenario] = useState<Scenario>("leak");
  const [outage, setOutage] = useState(false);
  const [showAttribution, setShowAttribution] = useState(false);
  const [showMission, setShowMission] = useState(false);
  const [replay, setReplay] = useState(false);
  const [draft, setDraft] = useState("");
  const [conversation, setConversation] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [runtimeMode, setRuntimeMode] = useState("offline");
  const [toolResponse, setToolResponse] = useState<SimulatorResponse | null>(
    null,
  );
  const [lastMissionId, setLastMissionId] = useState("");
  const [lastRequestId, setLastRequestId] = useState("");
  const [busy, setBusy] = useState(false);
  const active = scenarios[scenario];
  const responseResult = toolResponse?.data.result as
    | {
        mission?: { state?: string };
        missions?: Array<{ missionType?: string; state?: string }>;
        paths?: MealPath[];
        originalState?: string;
        replayedState?: string;
        decisionOwner?: string | null;
        burdenReduction?: { relievedRole: string; assignedRole: string } | null;
        equityIndex?: number;
        lookbackDays?: number;
        totalMissions?: number;
        memberBurden?: Array<{
          memberId: string;
          role: string;
          taskCount: number;
          percentage: number;
        }>;
        cognitiveLoadLeader?: string;
        physicalLoadLeader?: string;
        recommendedAssignee?: string;
        careRecipient?: string;
        periodHours?: number;
        completedCareActions?: Array<{
          missionType: string;
          timestamp: string;
          actor: string;
        }>;
        pendingCareActions?: Array<{ missionType: string; status: string }>;
        unhandledAlerts?: Array<{ alert: string; severity: string }>;
        handoverNotes?: string;
      }
    | undefined;
  const mealPaths = responseResult?.paths;
  const replayOutcome =
    responseResult?.originalState && responseResult.replayedState
      ? `${responseResult.originalState} → ${responseResult.replayedState}`
      : null;

  useEffect(() => {
    Promise.all([
      fetch("/healthz").then((result) => result.json()),
      connectMcp(),
    ])
      .then(([health]) =>
        setRuntimeMode(
          (health as { mode?: string }).mode === "fixture"
            ? "MCP fixture"
            : "MCP connected",
        ),
      )
      .catch(() => setRuntimeMode("offline"));
  }, []);

  const callSimulator = async (tool: SimulatorTool, input: unknown) => {
    setBusy(true);
    try {
      const data = (await callMcpTool(tool, input)) as SimulatorResponse;
      setToolResponse(data);
      setNotice(
        outage
          ? `Saved household rules are still available. ${data.voice}`
          : data.voice,
      );
      return data;
    } catch {
      setNotice(
        "The local simulator isn’t connected. Start it with npm run dev, then try again.",
      );
      return null;
    } finally {
      setBusy(false);
    }
  };

  const submitNeed = async (value = draft) => {
    const spoken = value.trim();
    if (!spoken) return;
    setConversation((items) => [...items, spoken]);
    setDraft("");
    setToolResponse(null);
    if (scenario === "leak") {
      const requestId = crypto.randomUUID();
      const result = await callSimulator("triage_kitchen_leak", {
        familyId: "family-1",
        missionId: `demo-leak-${requestId}`,
        requestId,
        actor: "adult-1",
        leakLocation: "under the sink",
        severity: "medium",
        reportedAt: new Date().toISOString(),
      });
      const payload = result?.data.result as
        | { mission?: { missionId?: string }; event?: { requestId?: string } }
        | undefined;
      setLastMissionId(payload?.mission?.missionId ?? "");
      setLastRequestId(payload?.event?.requestId ?? "");
    } else if (scenario === "medication") {
      await callSimulator("get_active_missions", { familyId: "family-1" });
    } else if (scenario === "meal") {
      await callSimulator("replan_family_meal", mealFixture);
    } else if (scenario === "burden") {
      await callSimulator("audit_household_burden", {
        familyId: "family-1",
        lookbackDays: 7,
      });
    } else if (scenario === "handover") {
      await callSimulator("generate_caregiver_handover", {
        familyId: "family-1",
        careRecipientId: "grandma-1",
        lookbackHours: 12,
        includeOpenAlerts: true,
      });
    }
  };

  const confirmMedication = async () => {
    await callSimulator("confirm_medication_taken", {
      missionId: "med-mission-1",
      expectedVersion: 1,
      requestId: "demo-dose-confirmation-1",
      actor: "adult-1",
      medicationLabel: "evening dose",
      confirmed: true,
      confirmedAt: new Date().toISOString(),
    });
  };

  const replayScenario = async (alternate: boolean) => {
    if (!lastMissionId || !lastRequestId) {
      setNotice("Share a kitchen leak first to replay its saved mission.");
      return;
    }
    await callSimulator("replay_covenant_scenario", {
      familyId: "family-1",
      missionId: lastMissionId,
      alternatePath: alternate ? { [lastRequestId]: "CANCELLED" } : {},
    });
  };

  const mealFixture = {
    context: {
      familyId: "family-1",
      lateByMinutes: 30,
      lateMembers: ["maya"],
      members: [
        {
          memberId: "sam",
          role: "parent",
          available: true,
          hungryNow: true,
          canDecide: true,
          dietaryPreferences: [],
        },
        {
          memberId: "maya",
          role: "parent",
          available: false,
          hungryNow: true,
          canDecide: false,
          dietaryPreferences: [],
        },
        {
          memberId: "jordan",
          role: "co-resident",
          available: true,
          hungryNow: false,
          canDecide: true,
          dietaryPreferences: [],
        },
      ],
      dietaryConstraints: [],
      peacePriority: true,
      recentMeals: [],
      burdenEntries: [],
      recentDecisionOwners: ["sam", "sam", "sam"],
      frictionLevel: "medium",
      asOf: new Date().toISOString(),
    },
    mealOptions: [
      {
        mealCode: "tomato-pasta",
        mealName: "Tomato pasta",
        prepMinutes: 15,
        prepEffort: 2,
        ingredients: ["tomato", "pasta"],
        harmonyFit: "calming",
      },
      {
        mealCode: "vegetable-rice",
        mealName: "Vegetable rice bowls",
        prepMinutes: 25,
        prepEffort: 3,
        ingredients: ["rice", "vegetables"],
        harmonyFit: "calming",
      },
    ],
  };

  const startVoice = () => {
    type Recognition = {
      lang: string;
      onresult: (event: {
        results: ArrayLike<ArrayLike<{ transcript: string }>>;
      }) => void;
      onerror: () => void;
      start: () => void;
    };
    const browser = window as Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Speech) {
      setNotice(
        "Voice input isn’t available in this browser. You can type your request below.",
      );
      return;
    }
    const recognition = new Speech();
    recognition.lang = "en-US";
    recognition.onresult = (event) =>
      submitNeed(event.results[0]?.[0]?.transcript ?? "");
    recognition.onerror = () =>
      setNotice("I didn’t catch that. Try again, or type what you need.");
    recognition.start();
    setNotice("I’m listening. Go ahead.");
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#home" aria-label="KithWeal home">
          <span className="brand-mark">k</span>
          <span>
            Kith<span className="brand-light">weal</span>
          </span>
        </a>
        <div className="home-label">
          <span className="home-dot" /> SAMPLE HOUSEHOLD{" "}
          <span className="label-divider">/</span> DEMO DATA
        </div>
        <div className="independent-badge">
          <span aria-hidden="true">✦</span> Independent simulator ·{" "}
          {runtimeMode}
        </div>
      </header>

      <div className="page-wrap" id="home">
        <section className="welcome-row">
          <div>
            <p className="eyebrow">TONIGHT · ILLUSTRATIVE SCENARIO</p>
            <h1>A little more in sync.</h1>
            <p className="welcome-copy">
              A calmer way to look after the things your household agrees
              matter.
            </p>
          </div>
          <button
            className="text-button"
            onClick={() => setShowAttribution(true)}
          >
            How decisions are made <span aria-hidden="true">↗</span>
          </button>
        </section>

        <section
          className="scenario-strip"
          aria-label="Choose a household scenario"
        >
          <span className="strip-label">TRY A MOMENT</span>
          {(
            ["leak", "medication", "meal", "burden", "handover"] as Scenario[]
          ).map((key) => (
            <button
              key={key}
              className={`scenario-chip ${scenario === key ? "selected" : ""}`}
              onClick={() => {
                setScenario(key);
                setNotice("");
                setToolResponse(null);
              }}
              aria-pressed={scenario === key}
            >
              {scenarios[key].title}
            </button>
          ))}
          <span className="strip-hint">
            Each scene is a self-contained demo
          </span>
        </section>

        <div className="dashboard-grid">
          <section
            className="conversation-card panel"
            aria-labelledby="conversation-title"
          >
            <div className="section-heading">
              <div>
                <span className="section-kicker">
                  INDEPENDENT HOUSEHOLD SIMULATOR
                </span>
                <h2 id="conversation-title">Start with what you need.</h2>
              </div>
              <span className="live-indicator">
                <i /> Ready
              </span>
            </div>
            <div className="conversation-thread" aria-live="polite">
              <div className="assistant-row">
                <div className="assistant-avatar" aria-hidden="true">
                  k
                </div>
                <div className="bubble assistant-bubble">
                  <p>
                    {conversation.length
                      ? "I’m here. What else would help?"
                      : "What would make tonight a little easier?"}
                  </p>
                  <span className="bubble-time">Kithweal · now</span>
                </div>
              </div>
              {conversation.map((line, i) => (
                <div className="person-row" key={`${line}-${i}`}>
                  <div className="bubble person-bubble">
                    <p>“{line}”</p>
                    <span className="bubble-time">You · just now</span>
                  </div>
                  <div className="person-avatar" aria-hidden="true">
                    Y
                  </div>
                </div>
              ))}
              {notice && (
                <div
                  className={`response-note ${outage ? "gentle-warning" : ""}`}
                  role="status"
                >
                  <span aria-hidden="true">{outage ? "◌" : "✧"}</span>
                  <p>{notice}</p>
                </div>
              )}
            </div>
            <form
              className="voice-composer"
              onSubmit={(event) => {
                event.preventDefault();
                submitNeed();
              }}
            >
              <button
                className="mic-button"
                type="button"
                onClick={startVoice}
                aria-label="Speak your request"
              >
                <span aria-hidden="true">◉</span>
              </button>
              <label className="sr-only" htmlFor="need-input">
                Say or type what you need
              </label>
              <input
                id="need-input"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={
                  scenario === "leak"
                    ? "Try “Can someone check the sink?”"
                    : scenario === "medication"
                      ? "Try “Did Dad take his evening medication?”"
                      : scenario === "meal"
                        ? "Try “Maya is running late, let’s plan dinner.”"
                        : scenario === "burden"
                          ? "Try “Who has been carrying the mental load this week?”"
                          : "Try “Prepare care handover briefing for Grandma.”"
                }
              />
              <button
                className="send-button"
                type="submit"
                disabled={(!draft.trim() && !active.need) || busy}
              >
                Send <span aria-hidden="true">↑</span>
              </button>
            </form>
            <div
              className="quick-actions-bar"
              style={{
                display: "flex",
                gap: "10px",
                marginTop: "14px",
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <button
                className="action-pill-btn"
                type="button"
                disabled={busy}
                onClick={() => void submitNeed(active.need)}
              >
                <span className="pill-dot">✦</span> Run {active.title} tool{" "}
                <span aria-hidden="true">→</span>
              </button>
              {scenario === "medication" && conversation.length > 0 && (
                <button
                  className="action-pill-btn secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => void confirmMedication()}
                >
                  <span className="pill-dot">✓</span> Record dose taken{" "}
                  <span aria-hidden="true">→</span>
                </button>
              )}
            </div>
            <p className="privacy-hint">
              <span aria-hidden="true">⌁</span> Sample household data. This demo
              does not affect a real household.
            </p>
          </section>

          <aside className="side-stack">
            <section className="covenant-card" aria-labelledby="covenant-title">
              <div className="card-topline">
                <span className="covenant-icon" aria-hidden="true">
                  ⌂
                </span>
                <span className="status-pill">SAMPLE AGREEMENT</span>
              </div>
              <p className="section-kicker">YOUR HOUSEHOLD AGREEMENT</p>
              <h2 id="covenant-title">Care, shared fairly.</h2>
              <p className="covenant-quote">
                “Check in gently. Share the load. Ask before involving someone
                else.”
              </p>
              <div className="covenant-meta">
                <span>Illustrative rule</span>
                <span>·</span>
                <span>Demo data</span>
              </div>
              <button
                className="card-link"
                onClick={() => setShowAttribution(true)}
              >
                See what shaped this <span aria-hidden="true">→</span>
              </button>
            </section>

            <section
              className="burden-card panel"
              aria-labelledby="burden-title"
            >
              <div className="section-heading compact">
                <div>
                  <p className="section-kicker">SHARED CARE</p>
                  <h2 id="burden-title">The load, lately</h2>
                </div>
                <span className="balance-icon" aria-hidden="true">
                  ◒
                </span>
              </div>
              <div
                className="balance-bar"
                role="img"
                aria-label="Household tasks shared across Alex, Sam, and Jordan"
              >
                <span className="bar-alex" />
                <span className="bar-sam" />
                <span className="bar-jordan" />
              </div>
              <div className="balance-legend">
                <span>
                  <i className="dot-alex" />
                  Alex
                </span>
                <span>
                  <i className="dot-sam" />
                  Sam
                </span>
                <span>
                  <i className="dot-jordan" />
                  Jordan
                </span>
              </div>
              <p className="burden-insight">
                Sample history shows Sam carrying more check-ins. The demo
                balances the next assignment across available household members.
              </p>
            </section>
          </aside>
        </div>

        <section className="mission-section" aria-labelledby="mission-heading">
          <div className="section-heading mission-header">
            <div>
              <p className="section-kicker">TONIGHT’S MOMENT</p>
              <h2 id="mission-heading">A need, met with care.</h2>
            </div>
            <button
              className="text-button"
              onClick={() => setShowMission(true)}
            >
              Open full view <span aria-hidden="true">↗</span>
            </button>
          </div>
          <div className="mission-card panel">
            <div className="mission-summary">
              <div className="mission-art" aria-hidden="true">
                {scenario === "leak"
                  ? "⌁"
                  : scenario === "medication"
                    ? "♡"
                    : scenario === "meal"
                      ? "☼"
                      : scenario === "burden"
                        ? "◒"
                        : "☤"}
              </div>
              <div>
                <span className="mission-state">
                  <i /> {responseResult?.mission?.state ?? active.state}
                </span>
                <h3>{active.mission}</h3>
                <p>
                  From a spoken need to a next step, guided by your agreement.
                </p>
              </div>
              <button
                className="round-arrow"
                aria-label="Open full mission view"
                onClick={() => setShowMission(true)}
              >
                ↗
              </button>
            </div>
            <div className="timeline" aria-label="Mission timeline">
              <div className="timeline-step complete">
                <span className="timeline-marker">✓</span>
                <div>
                  <strong>
                    {scenario === "burden"
                      ? "7-day history gathered"
                      : scenario === "handover"
                        ? "Dose ledger audited"
                        : "Need shared"}
                  </strong>
                  <small>
                    {scenario === "burden"
                      ? "50 domestic missions reviewed"
                      : scenario === "handover"
                        ? "Evening dose logged at 7:15 PM"
                        : active.time}
                  </small>
                </div>
              </div>
              <div className="timeline-step complete">
                <span className="timeline-marker">✓</span>
                <div>
                  <strong>
                    {scenario === "burden"
                      ? "Mental load quantified"
                      : scenario === "handover"
                        ? "Hydration verified"
                        : "Agreement considered"}
                  </strong>
                  <small>
                    {scenario === "burden"
                      ? "Jordan 68% vs Sam 32%"
                      : scenario === "handover"
                        ? "Afternoon hydration recorded"
                        : "Gentle check-in · share the load"}
                  </small>
                </div>
              </div>
              <div
                className={`timeline-step ${scenario === "medication" ? "current" : "complete"}`}
              >
                <span className="timeline-marker">
                  {scenario === "medication" ? "○" : "✓"}
                </span>
                <div>
                  <strong>
                    {scenario === "medication"
                      ? "Waiting for a reply"
                      : scenario === "burden"
                        ? "Fair rotation proposed"
                        : scenario === "handover"
                          ? "Briefing active on Echo Show"
                          : "Next step offered"}
                  </strong>
                  <small>
                    {scenario === "medication"
                      ? "No pressure to answer immediately"
                      : scenario === "burden"
                        ? "Sam takes dinner coordination"
                        : scenario === "handover"
                          ? "Kitchen leak flagged for morning"
                          : "A household response task is ready"}
                  </small>
                </div>
              </div>
            </div>
            <div className="mission-footer">
              <span>
                <span aria-hidden="true">✧</span> Why this path?{" "}
                <button onClick={() => setShowAttribution(true)}>
                  See the reasons
                </button>
              </span>
              <span className="footer-separator" />
              <span className="mission-safety">
                You can change course at any time
              </span>
            </div>
          </div>
        </section>

        <div className="lower-grid">
          <section className="meal-card panel" aria-labelledby="meal-heading">
            <div className="section-heading compact">
              <div>
                <p className="section-kicker">MEAL PEACE MODE</p>
                <h2 id="meal-heading">Dinner, with room to breathe.</h2>
              </div>
              <span className="meal-sparkle" aria-hidden="true">
                ✳
              </span>
            </div>
            <p className="meal-context">
              Maya is 30 minutes away. Two people are hungry. Here are a couple
              of kind options.
            </p>
            <div className="meal-options">
              {mealPaths?.length ? (
                mealPaths.map((path, index) => (
                  <article
                    className={`meal-option ${index === 0 ? "recommended" : ""}`}
                    key={`${path.mealName}-${path.strategy}`}
                  >
                    <div className="option-heading">
                      <span className="option-label">
                        {path.strategy === "QUICK_RELIEF"
                          ? "QUICK RELIEF"
                          : "EAT TOGETHER"}
                      </span>
                      <span className="option-time">
                        {path.prepMinutes} min
                      </span>
                    </div>
                    <h3>{path.mealName}</h3>
                    <p>
                      {path.timingTradeoff} {path.harmonyTradeoff}
                    </p>
                    <div className="option-tradeoff">
                      <span>
                        Effort <b>{path.effortTradeoff}</b>
                      </span>
                      <span>
                        Togetherness{" "}
                        <b>
                          {path.strategy === "EAT_TOGETHER"
                            ? "High"
                            : "Flexible"}
                        </b>
                      </span>
                    </div>
                  </article>
                ))
              ) : (
                <article className="meal-option recommended">
                  <div className="option-heading">
                    <span className="option-label">EASIEST ON TONIGHT</span>
                    <span className="option-time">15 min</span>
                  </div>
                  <h3>Start dinner now</h3>
                  <p>
                    Anyone hungry can eat; save Maya a plate. Less waiting, less
                    pressure.
                  </p>
                  <div className="option-tradeoff">
                    <span>
                      Effort <b>Low</b>
                    </span>
                    <span>
                      Togetherness <b>Later</b>
                    </span>
                  </div>
                </article>
              )}
              {!mealPaths?.length && (
                <article className="meal-option">
                  <div className="option-heading">
                    <span className="option-label">EAT TOGETHER</span>
                    <span className="option-time">30 min</span>
                  </div>
                  <h3>Wait and share</h3>
                  <p>
                    Keep dinner together. Hungry people wait a little longer.
                  </p>
                  <div className="option-tradeoff">
                    <span>
                      Effort <b>Low</b>
                    </span>
                    <span>
                      Togetherness <b>High</b>
                    </span>
                  </div>
                </article>
              )}
            </div>
            <div className="meal-foot">
              <span>
                {responseResult?.burdenReduction
                  ? `Dinner planning moved from Sam to ${responseResult.decisionOwner === "jordan" ? "Jordan" : "another available member"} after Sam’s recent turns.`
                  : "Sample history shows Sam planning dinner repeatedly."}
              </span>
              <span className="rebalanced-tag">
                {responseResult?.burdenReduction
                  ? "Planning shared"
                  : "Recent load"}
              </span>
            </div>
          </section>

          <section
            className="replay-card panel"
            aria-labelledby="replay-heading"
          >
            <div className="section-heading compact">
              <div>
                <p className="section-kicker">WHAT IF?</p>
                <h2 id="replay-heading">Try another agreement.</h2>
              </div>
              <span className="replay-icon" aria-hidden="true">
                ⤾
              </span>
            </div>
            <p>
              Explore how tonight might feel with a different household rule.
              Your current plan stays as it is.
            </p>
            <div className="replay-rule">
              <span className="rule-mark" aria-hidden="true">
                ⌂
              </span>
              <div>
                <small>
                  {replay ? "ALTERNATE AGREEMENT" : "TONIGHT’S AGREEMENT"}
                </small>
                <strong>
                  {replay
                    ? "Check with the nearest available person first"
                    : "Share the load; ask before escalating"}
                </strong>
              </div>
            </div>
            <div
              className={`replay-outcome ${replay ? "alternate" : ""}`}
              aria-live="polite"
            >
              <span className="outcome-icon" aria-hidden="true">
                {replay ? "↗" : "♡"}
              </span>
              <div>
                <strong>
                  {replay
                    ? replayOutcome
                      ? `Recorded ${replayOutcome}`
                      : "Comparing a different next step…"
                    : "Sam can help, with a gentle check-in"}
                </strong>
                <small>
                  {replay
                    ? "Faster response · less balanced this week"
                    : "Keeps the agreement · shares tonight’s effort"}
                </small>
              </div>
            </div>
            <button
              className="replay-button"
              onClick={() => {
                const alternate = !replay;
                setReplay(alternate);
                void replayScenario(alternate);
              }}
            >
              {replay
                ? "Return to tonight’s agreement"
                : "Compare another agreement"}
              <span aria-hidden="true">→</span>
            </button>
            <p className="replay-disclaimer">
              A practice run only. Nothing changes for your household.
            </p>
          </section>
        </div>

        <section
          className="outage-panel"
          aria-label="Simulator availability settings"
        >
          <div className="outage-copy">
            <span className="outage-icon" aria-hidden="true">
              ◌
            </span>
            <div>
              <strong>Model interpretation</strong>
              <p>
                See how the experience responds if interpretation is
                unavailable.
              </p>
            </div>
          </div>
          <label className="switch-label">
            <span>{outage ? "Unavailable" : "Available"}</span>
            <input
              type="checkbox"
              role="switch"
              checked={outage}
              onChange={(event) => {
                setOutage(event.target.checked);
                setNotice(
                  event.target.checked
                    ? "Interpretation is unavailable. Household agreements and saved next steps are still here; you can also type a request."
                    : "Interpretation is back. You can continue with your household agreement.",
                );
              }}
            />
            <span className="switch-track" aria-hidden="true">
              <i />
            </span>
          </label>
        </section>

        <footer className="page-footer">
          <span>Made for the moments that make a household.</span>
          <button onClick={() => setShowAttribution(true)}>
            Your household, your say
          </button>
        </footer>
      </div>

      {showAttribution && (
        <div
          className="drawer-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowAttribution(false);
          }}
        >
          <aside
            className="attribution-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="drawer-title"
          >
            <button
              className="close-button"
              onClick={() => setShowAttribution(false)}
              aria-label="Close reasons"
            >
              ×
            </button>
            <p className="section-kicker">A CLEARER PICTURE</p>
            <h2 id="drawer-title">Why this next step?</h2>
            <p className="drawer-lede">
              The suggestion follows what your household agreed to, while
              keeping everyone’s effort and comfort in view.
            </p>
            <div className="evidence-list">
              <article>
                <span className="evidence-symbol stated">“</span>
                <div>
                  <small>YOU SHARED</small>
                  <strong>{active.need}</strong>
                  <p>Your request is the starting point.</p>
                </div>
              </article>
              <article>
                <span className="evidence-symbol covenant">⌂</span>
                <div>
                  <small>YOUR AGREEMENT</small>
                  <strong>
                    Check in gently. Share the load. Ask before involving
                    someone else.
                  </strong>
                  <p>This guides the next step and who is asked.</p>
                </div>
              </article>
              <article>
                <span className="evidence-symbol observed">◷</span>
                <div>
                  <small>SAMPLE HISTORY</small>
                  <strong>Sam has taken more household check-ins.</strong>
                  <p>Someone else gets a chance to help tonight.</p>
                </div>
              </article>
              <article>
                <span className="evidence-symbol inferred">✧</span>
                <div>
                  <small>WHY THIS PATH</small>
                  <strong>
                    {scenario === "leak"
                      ? "A prompt check can limit damage, with a calm first response."
                      : scenario === "medication"
                        ? "A gentle confirmation leaves room for a reply without pressure."
                        : "A quick option eases hunger while saving a plate for Maya."}
                  </strong>
                  <p>This is a suggestion, not a judgment about anyone.</p>
                </div>
              </article>
            </div>
            <div className="drawer-note">
              <span aria-hidden="true">♡</span> Your household can always pause,
              change, or decline a suggestion.
            </div>
          </aside>
        </div>
      )}

      {showMission && (
        <div
          className="mission-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fullscreen-title"
        >
          <div className="fullscreen-mission">
            <button
              className="close-button"
              onClick={() => setShowMission(false)}
              aria-label="Close mission view"
            >
              ×
            </button>
            <p className="section-kicker">
              HOUSEHOLD MOMENT · {active.time.toUpperCase()}
            </p>
            <div className="fullscreen-title-row">
              <div className="mission-art large" aria-hidden="true">
                {scenario === "leak"
                  ? "⌁"
                  : scenario === "medication"
                    ? "♡"
                    : "☼"}
              </div>
              <div>
                <span className="mission-state">
                  <i /> {active.state}
                </span>
                <h2 id="fullscreen-title">{active.mission}</h2>
                <p>{active.need}</p>
              </div>
            </div>
            <div className="fullscreen-columns">
              <div>
                <h3>What happens next</h3>
                <div className="timeline vertical">
                  <div className="timeline-step complete">
                    <span className="timeline-marker">✓</span>
                    <div>
                      <strong>Need shared</strong>
                      <small>{active.time}</small>
                    </div>
                  </div>
                  <div className="timeline-step complete">
                    <span className="timeline-marker">✓</span>
                    <div>
                      <strong>Household agreement considered</strong>
                      <small>Gentle check-in · share the load</small>
                    </div>
                  </div>
                  <div className="timeline-step current">
                    <span className="timeline-marker">○</span>
                    <div>
                      <strong>
                        {scenario === "medication"
                          ? "Waiting for confirmation"
                          : "Next step ready"}
                      </strong>
                      <small>
                        {scenario === "medication"
                          ? "A family member can reply when ready"
                          : "A household response task is ready"}
                      </small>
                    </div>
                  </div>
                </div>
              </div>
              <div className="why-box">
                <p className="section-kicker">WHY THIS PATH</p>
                <h3>Care, shared fairly.</h3>
                <p>
                  In this sample, Sam has carried more check-ins lately. Asking
                  someone else first shares tonight’s effort.
                </p>
                <button
                  className="card-link"
                  onClick={() => {
                    setShowMission(false);
                    setShowAttribution(true);
                  }}
                >
                  Explore the reasons <span aria-hidden="true">→</span>
                </button>
              </div>
            </div>
            <div className="fullscreen-actions">
              <button
                className="secondary-button"
                onClick={() => setShowMission(false)}
              >
                Close view
              </button>
              <button
                className="primary-button"
                onClick={() => {
                  setShowMission(false);
                  setNotice(
                    "Of course. The household can pause or choose another next step.",
                  );
                }}
              >
                Pause this suggestion
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
