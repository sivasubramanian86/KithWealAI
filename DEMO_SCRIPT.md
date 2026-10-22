# Demo Script — under 3 minutes

**Target runtime:** 2:48. **Format:** English screen recording with calm voiceover. **Use:** independent simulator for the visual story; show its fixture badge. In `npm run dev`, the browser performs MCP `initialize`, `tools/list`, and `tools/call` over Streamable HTTP against fixture-backed local tools. Typed sentences are displayed but not parsed into fields. No AWS calls are made.

| Time      | On screen                                                                                     | Voiceover                                                                                                                                                                                                                                                                 |
| --------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:18 | Open the simulator. Pause on the independent simulator and MCP fixture badge.                 | “Households make agreements all the time, but the hard part is following them when everyone is tired or busy. KithWealAI explores a voice-first way to turn a shared need into a considerate next step. This is an independent simulator, not an official Alexa product.” |
| 0:18–0:43 | Select **Kitchen leak**. Enter or say: “There’s water under the sink. Can someone check it?”  | “The independent simulator displays the words, then sends a typed kitchen leak tool call to its local MCP server over Streamable HTTP. It returns a mission transition using in-memory fixture data; it does not interpret the sentence or call AWS.”                     |
| 0:43–1:08 | Point to the compact covenant card and mission timeline. Open fullscreen mission view.        | “This sample agreement says to check in gently, share the load, and ask before involving someone else. The timeline makes the path visible: what was said, which agreement applied, and what the next step is. The household remains in control.”                         |
| 1:08–1:30 | Open “See the reasons” drawer. Point to spoken need, agreement, recent burden, and inference. | “The attribution view separates what someone said from the agreement, recent history, and the system’s inference. That makes a suggestion easier to question. It is a suggestion, not a judgment.”                                                                        |
| 1:30–1:53 | Scroll to shared-care indicator; point out who has carried more.                              | “Burden balancing can change who gets asked. If Sam has carried more check-ins lately, a fairer available person can be chosen for the next task. The live policy is deterministic; the simulator’s names and bar are illustrative.”                                      |
| 1:53–2:16 | Show Meal Peace Mode comparison.                                                              | “The simulator sends sample household context and meal options through the local MCP tool, then renders its returned paths. It weighs timing, effort, dietary constraints, recent load, and household friction.”                                                          |
| 2:16–2:34 | Click alternate agreement in replay. Show changed outcome, return to current agreement.       | “Counterfactual replay evaluates the mission event from the fixture store with an alternate cancellation path. The MCP response shows the changed outcome; replay is read-only and does not change the mission.”                                                          |
| 2:34–2:48 | Toggle model interpretation unavailable; show fallback message. End on product name.          | “And if interpretation is unavailable, the demo keeps the agreement visible and offers typing as a fallback. This outage switch simulates that experience; it does not disable a live model connection. KithWealAI: care that is easier to share.”                        |

## Optional technical proof (replace, do not append, if strict 3-minute limit)

Show configured server health routes and call the MCP tool list or one tool with non-sensitive fixture values. State what was actually connected. Do not show AWS account identifiers, credentials, real family information, or claim a live integration unless the call succeeded during recording.

## Recording checklist

- Keep the **Independent simulator** label visible at opening.
- Use sample names and fictional household details only.
- Show all three: attribution, burden change, alternate outcome.
- Clearly call out the simulator outage as simulated.
- Avoid saying “Alexa-certified,” “official Alexa,” or “connected to Alexa+.”
- Keep an uncut screen capture or capture timestamps for judging evidence, if required.
