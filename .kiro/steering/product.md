# KithWealAI — Product Steering

## What KithWealAI Is

KithWealAI is a **household covenant engine** delivered through an Alexa+ voice-first experience.

It is **not** a generic family assistant, recipe app, home dashboard, reminder tool, or booking wrapper.

Its core job is to turn spoken family needs into:
- **Explicit household covenants** — structured operating rules that the family agrees to uphold
- **Safe and permissioned missions** — time-bounded action sequences with deterministic state machines
- **Trackable care and safety workflows** — with auditable state transitions and escalation paths
- **Burden-balanced household coordination** — tracking who carries cognitive and emotional labor
- **Counterfactual household replay** — showing what would have happened under different rules

---

## Differentiated Features

### 1. Covenant Mode
Family promises and expectations become structured household operating rules stored in DynamoDB. A covenant defines:
- Who is bound by the rule
- What the rule requires
- Under what conditions it activates
- What thresholds trigger escalation

Covenants are versioned. Changing a covenant does not erase its history — it creates a new version.

### 2. Care Dignity Mode
Elder care reminders and escalation flows use respectful, non-infantilizing language. Rules:
- Never use language that diminishes autonomy
- Escalation is gradual and privacy-preserving
- The elder is always the first recipient of their own status information unless they have explicitly delegated that right
- Language is reviewed by Bedrock but the final framing rules are policy-enforced, not LLM-inferred

### 3. Burden Balancing
The system tracks which household members have been assigned tasks and missions over a rolling window. Before assigning a new task to a person, the engine:
- Checks their recent burden score
- Flags if the same person is being over-assigned
- Offers an alternative assignee if available

This prevents the system from silently concentrating cognitive and emotional labor on one family member.

### 4. Meal Peace Mode
Reduces the invisible mental load of meal coordination by resolving:
- What to prepare given pantry state and dietary constraints
- When to prepare it given family schedules
- Who will be late and how that changes the plan
- Which low-conflict path best fits the current family mood and energy

Meal Peace does not just suggest recipes. It makes a recommendation with explicit reasoning, distinguishing inferred state from stated state.

### 5. Counterfactual Replay
A household can ask: "What would have happened if we had set the medication reminder threshold to 2 missed doses instead of 1?" The engine replays the stored event log against the hypothetical covenant and shows the divergent outcome.

This is a key differentiator — no competing household assistant offers this.

---

## MVP Scenarios (Hackathon Scope)

These three scenarios must work end-to-end for the demo:

### Scenario A — Kitchen Sink Leak Triage Mission
- User reports water near the kitchen sink via voice
- System opens a Safety Mission
- Covenant rules checked: is there an active plumbing covenant? Who is on call?
- System walks through a triage checklist (shut off valve, assess severity)
- Mission state transitions are audited
- Escalation path invoked if severity threshold exceeded

### Scenario B — Elder Medication and Escalation Mission
- System detects (via voice report or check-in) that a medication dose may have been missed
- Care Dignity Mode is active: language remains respectful and non-alarming
- Covenant rules define who gets notified at what threshold
- Escalation chain proceeds in order: reminder → family member notification → optional external contact
- All transitions are auditable

### Scenario C — Dinner Delay and Meal Re-Planning Mission
- Household member reports they will be late
- System checks active Meal Peace covenant: is there a dinner time rule?
- Burden Balancing checks who has handled the last three dinner decisions
- System proposes a re-plan with explicit reasoning (stated facts vs inferred facts)
- Voice response is natural, concise, and complete in one or two sentences

---

## What Is Out of Scope for MVP

Be explicit about these trade-offs:

| Feature | Reason deferred |
|---|---|
| Smart home device integrations (sensors, locks) | Requires physical hardware not available in hackathon |
| Calendar system integrations (Google, Outlook) | OAuth flows and API contracts are out of time budget |
| Real SMS/push notifications | Requires Twilio or SNS setup; simulate in demo |
| Multi-language voice support | Single-language (English) for MVP |
| Mobile app | Web simulator is sufficient for demo |
| Full pantry inventory management | Simplified static pantry state for Meal Peace demo |

---

## Emotional and UX Principles

- The product must feel emotionally intelligent, not robotic
- Voice responses should sound like a trusted household advisor, not a task manager
- Every response distinguishes: what the user stated, what was observed, what was inferred, what is recommended
- Never present a recommendation as a certainty
- Never use language that demeans, patronizes, or frightens household members
- The burden balancing feature must be invisible to users unless they ask — it should feel like the system naturally distributes fairly
