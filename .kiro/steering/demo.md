# KithWealAI — Demo Steering

## Demo Goal

The demo must show KithWealAI functioning end-to-end as a voice-first household covenant engine. The judges must be able to see:

1. Voice input being processed
2. Covenant rules being evaluated deterministically
3. Mission state transitions happening and being audited
4. A natural, voice-appropriate spoken response
5. A structured visual response alongside the voice response
6. At least one escalation path completing
7. At least one Bedrock-assisted summarization (labeled clearly)
8. The counterfactual replay feature

---

## Demo Format

**Primary demo format:** Screen-recorded video walkthrough using the simulator UI.

**Simulator URL:** The simulator is a static web app (Vite/React) deployed to GitHub Pages or Amplify Hosting. It must be reachable during the judging window.

**MCP Server URL:** The Lambda Function URL must be reachable during the judging window. Include the endpoint in the README and submission form.

**Clear disclaimer on simulator:** The UI must display:

> "KithWealAI Household Simulator — Built for the Amazon Developer Hackathon. Not an official Amazon or Alexa product."

---

## Three Required Demo Scenarios

### Scenario A — Kitchen Sink Leak (Safety Mission)

**Trigger:** User speaks: "Hey, there's water on the floor near the kitchen sink."

**Expected flow:**
1. Simulator captures voice input via Web Speech API
2. MCP tool `openMission` called with `missionClass: 'safety'`, `trigger: 'water-leak'`
3. Covenant engine checks: is there an active plumbing covenant for this family?
4. Mission opens in `TRIAGING` state
5. Tool `advanceMission` called with triage checklist step 1: "Is the shut-off valve accessible?"
6. User responds: "Yes."
7. Mission advances to `ACTIVE`
8. Bedrock generates voice summary: "Good. I've opened a Safety Mission for the kitchen sink. Your next step is to close the valve under the sink. Should I record that you've done it?"
9. User confirms: "Done."
10. Mission closes with `CLOSED` state
11. Audit log visible in UI

**Counterfactual shown:** "What if the plumbing covenant required immediate contractor escalation instead of self-triage?" → Replay shows escalation would have fired at step 3.

---

### Scenario B — Elder Medication Escalation (Care Mission)

**Trigger:** User speaks: "Check whether Grandma took her Cardiozol this evening."

**Expected flow:**
1. MCP tool `checkIn` called for care profile `grandma`
2. No check-in recorded for today's evening dose window
3. Care Dignity Mode active: system sends gentle reminder voice output first
4. Voice: "It looks like the evening dose window has passed. I'll send a quiet reminder — no alerts to the family yet."
5. Tool `remindMedication` called — reminder recorded in audit log
6. Simulated wait → user speaks: "She says she forgot."
7. Tool `escalateCare` called — escalation step 1: notify designated family contact
8. Voice: "Understood. I've noted this and will let [designated contact] know, as your care covenant specifies. No emergency contact yet — the covenant allows one missed dose before that step."
9. Audit log shows: `REMINDER_SENT` → `DOSE_MISSED_CONFIRMED` → `FAMILY_NOTIFIED`

**Key Care Dignity demonstration:** Show that the language never says "Grandma forgot again" or uses diminishing framing.

---

### Scenario C — Dinner Delay and Meal Re-planning (Harmony Mission)

**Trigger:** User speaks: "I'm going to be 45 minutes late for dinner tonight."

**Expected flow:**
1. MCP tool `replanMeal` called with `lateBy: 45`, `member: 'Alex'`
2. Burden Balancing check: who has handled the last three dinner decisions?
3. Burden score shows the same person has handled all three — system flags this
4. Tool `suggestReassignment` called — suggests reassigning tonight's decision to another member
5. Meal Peace Mode proposes a low-conflict path: "Given Alex is late and Jordan has handled the last three dinners, I'd suggest Sam takes the lead tonight. The pantry has ingredients for pasta or stir-fry. Pasta takes 20 minutes — that lines up well with Alex's arrival. Want me to set that as the plan?"
6. User: "Yes, pasta works."
7. Tool `recordMealDecision` called — decision recorded with burden attribution to Sam
8. Audit log shows burden scores updated

**Key differentiation shown:** Burden balancing is invisible but working. The system naturally distributed fairly without the user asking.

---

## Demo Video Requirements

- Screen record the full browser session (simulator UI + voice output playing)
- Show the DynamoDB audit log table at least once (AWS Console screenshot is fine)
- Show the Lambda Function URL being hit in the network panel at least once
- Narrate each scenario in 2–3 sentences before running it
- Total video length: aim for 5–8 minutes
- End with a brief counterfactual replay demo (30–60 seconds)

---

## Keeping Demo Endpoints Live Through Judging

The judging window runs after the Oct 23 deadline. The following must stay up:

| Endpoint | Service | Keep alive via |
|---|---|---|
| MCP server | Lambda Function URL | Lambda has no idle cost — stays live |
| Simulator UI | GitHub Pages or Amplify | Static hosting — stays live indefinitely |
| DynamoDB | AWS DynamoDB | Provisioned capacity set to minimum; no auto-delete on tables |

**Add a `DEMO_MODE=true` environment variable** to the Lambda that prevents any destructive seed data resets during judging.

---

## Product Feedback Documentation (Mandatory)

Create `docs/feedback/` with:

- `kiro-feedback.md` — feedback on using Kiro IDE as the primary development environment
- `bedrock-feedback.md` — feedback on Bedrock model behavior, latency, and prompt engineering experience
- `alexa-mcp-feedback.md` — feedback on building for the Alexa+ MCP platform (simulator constraints, transport spec, tool design)

Each feedback doc must contain:
- What worked well
- What was confusing or missing
- Specific feature requests or bug reports
- Honest assessment of the developer experience

This is mandatory for hackathon submission. Do not skip it.

---

## README Requirements

The project README must include:
- One-sentence product description
- Architecture diagram (Mermaid or image)
- Live demo URLs (simulator + MCP server)
- How to run locally
- How to run tests
- Link to companion OSS package (`household-covenant-schema`)
- Product feedback links
- Hackathon track declarations (Alexa+, AWS Builder, Open Source)
- Disclaimer that this is not an official Amazon product
