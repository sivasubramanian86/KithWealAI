// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const callMcpToolMock = vi.fn();
const connectMcpMock = vi.fn();

vi.mock("./mcp-client.js", () => ({
  callMcpTool: (...args: unknown[]) => callMcpToolMock(...args),
  connectMcp: (...args: unknown[]) => connectMcpMock(...args),
}));

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function toggleCheckbox(input: HTMLInputElement, checked: boolean) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "checked",
  )?.set;
  setter?.call(input, checked);
  input.dispatchEvent(new Event("click", { bubbles: true }));
}

describe("simulator UI App", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.resetModules();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    callMcpToolMock.mockReset();
    connectMcpMock.mockReset();
  });

  it("renders, switches scenarios, invokes MCP tools, handles replay, modals, outage, and voice", async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;

    const root = document.createElement("div");
    root.id = "root";
    document.body.appendChild(root);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        json: async () => ({ mode: "fixture" }),
      })),
    );
    connectMcpMock.mockResolvedValue(undefined);
    callMcpToolMock.mockImplementation(async (tool: string) => {
      if (tool === "triage_kitchen_leak") {
        return {
          voice: "Leak task ready.",
          data: {
            ok: true,
            result: {
              mission: { missionId: "leak-1", state: "READY" },
              event: { requestId: "req-1" },
            },
            explanation: { code: "KITCHEN_LEAK_TRIAGED" },
          },
        };
      }
      if (tool === "get_active_missions") {
        return {
          voice: "One medication task.",
          data: {
            ok: true,
            result: { missions: [] },
            explanation: { code: "ACTIVE_MISSIONS_LISTED" },
          },
        };
      }
      if (tool === "confirm_medication_taken") {
        return {
          voice: "Dose confirmed.",
          data: {
            ok: true,
            result: { mission: { state: "COMPLETED" } },
            explanation: { code: "MEDICATION_CONFIRMATION_RECORDED" },
          },
        };
      }
      if (tool === "replan_family_meal") {
        return {
          voice: "Dinner paths ready.",
          data: {
            ok: true,
            result: {
              decisionOwner: "jordan",
              burdenReduction: {
                relievedRole: "parent",
                assignedRole: "co-resident",
              },
              paths: [
                {
                  mealName: "Tomato pasta",
                  strategy: "QUICK_RELIEF",
                  prepMinutes: 15,
                  effortTradeoff: "2/5",
                  timingTradeoff: "Eat in 15m",
                  harmonyTradeoff: "Calm",
                },
                {
                  mealName: "Vegetable rice bowls",
                  strategy: "EAT_TOGETHER",
                  prepMinutes: 25,
                  effortTradeoff: "3/5",
                  timingTradeoff: "Eat in 30m",
                  harmonyTradeoff: "Together",
                },
              ],
            },
            explanation: { code: "PEACE_FIRST_MEAL_PATHS_RANKED" },
          },
        };
      }
      if (tool === "replay_covenant_scenario") {
        return {
          voice: "Replayed.",
          data: {
            ok: true,
            result: { originalState: "READY", replayedState: "CANCELLED" },
            explanation: { code: "REPLAY_PATH_DIVERGED" },
          },
        };
      }
      if (tool === "audit_household_burden") {
        return {
          voice: "Burden audited.",
          data: {
            ok: true,
            result: { totalMissions: 7 },
            explanation: { code: "BURDEN_ASYMMETRY_DETECTED" },
          },
        };
      }
      return {
        voice: "Handover ready.",
        data: {
          ok: true,
          result: { careRecipient: "Grandma" },
          explanation: { code: "CAREGIVER_HANDOVER_COMPILED" },
        },
      };
    });

    await act(async () => {
      await import("./main.js");
    });
    await flush();

    expect(document.body.textContent).toContain("MCP fixture");

    const findButton = (text: string) =>
      Array.from(document.querySelectorAll("button")).find((b) =>
        b.textContent?.includes(text),
      )!;

    // Replay before leak sets gentle reminder
    await act(async () => {
      findButton("Compare another agreement").click();
    });
    expect(document.body.textContent).toContain(
      "Share a kitchen leak first to replay its saved mission.",
    );

    // Empty form submit does nothing
    const form = document.querySelector("form.voice-composer")!;
    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    expect(callMcpToolMock).not.toHaveBeenCalled();

    // Submit leak via input + form submit
    const input = document.getElementById("need-input") as HTMLInputElement;
    await act(async () => {
      setInputValue(input, "Check under the sink");
    });
    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    await flush();
    expect(document.body.textContent).toContain("Leak task ready.");

    // Replay alternate then return to tonight's agreement
    await act(async () => {
      findButton("Return to tonight").click();
    });
    await flush();
    expect(document.body.textContent).toContain("Sam can help");

    await act(async () => {
      findButton("Compare another agreement").click();
    });
    await flush();
    expect(document.body.textContent).toContain("Recorded READY → CANCELLED");

    // Attribution drawer open/close via backdrop and close button
    await act(async () => {
      findButton("How decisions are made").click();
    });
    const backdrop = document.querySelector(".drawer-backdrop") as HTMLElement;
    const drawer = document.querySelector(".attribution-drawer") as HTMLElement;
    await act(async () => {
      drawer.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(document.querySelector(".drawer-backdrop")).not.toBeNull();
    await act(async () => {
      backdrop.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(document.querySelector(".drawer-backdrop")).toBeNull();

    await act(async () => {
      findButton("See what shaped this").click();
    });
    await act(async () => {
      findButton("×").click();
    });
    await act(async () => {
      findButton("See the reasons").click();
    });
    await act(async () => {
      findButton("×").click();
    });
    await act(async () => {
      findButton("Your household, your say").click();
    });
    await act(async () => {
      findButton("×").click();
    });

    // Fullscreen mission view open/close & actions
    await act(async () => {
      findButton("Open full view").click();
    });
    await act(async () => {
      findButton("Close view").click();
    });
    await act(async () => {
      document
        .querySelector<HTMLButtonElement>(
          'button[aria-label="Open full mission view"]',
        )!
        .click();
    });
    await act(async () => {
      findButton("Explore the reasons").click();
    });
    await act(async () => {
      findButton("×").click();
    });
    await act(async () => {
      findButton("Open full view").click();
    });
    await act(async () => {
      findButton("Pause this suggestion").click();
    });
    await act(async () => {
      findButton("Open full view").click();
    });
    await act(async () => {
      document
        .querySelector<HTMLButtonElement>(
          'button[aria-label="Close mission view"]',
        )!
        .click();
    });

    // Voice unavailable branch
    await act(async () => {
      document
        .querySelector<HTMLButtonElement>(
          'button[aria-label="Speak your request"]',
        )!
        .click();
    });
    expect(document.body.textContent).toContain(
      "Voice input isn’t available in this browser",
    );

    // Voice available with SpeechRecognition + onresult + onerror
    const recognitionState: {
      lang: string;
      onresult: (e: {
        results: ArrayLike<ArrayLike<{ transcript: string }>>;
      }) => void;
      onerror: () => void;
      start: ReturnType<typeof vi.fn>;
    } = {
      lang: "",
      onresult: () => undefined,
      onerror: () => undefined,
      start: vi.fn(),
    };
    class FakeSpeech {
      set lang(value: string) {
        recognitionState.lang = value;
      }
      set onresult(
        fn: (e: {
          results: ArrayLike<ArrayLike<{ transcript: string }>>;
        }) => void,
      ) {
        recognitionState.onresult = fn;
      }
      set onerror(fn: () => void) {
        recognitionState.onerror = fn;
      }
      start = recognitionState.start;
    }
    (
      window as Window & { webkitSpeechRecognition?: unknown }
    ).webkitSpeechRecognition = FakeSpeech;
    await act(async () => {
      document
        .querySelector<HTMLButtonElement>(
          'button[aria-label="Speak your request"]',
        )!
        .click();
    });
    expect(document.body.textContent).toContain("I’m listening.");
    await act(async () => {
      recognitionState.onresult({ results: [[{ transcript: "Voice check" }]] });
    });
    await flush();
    await act(async () => {
      recognitionState.onresult({ results: [] });
    });
    await act(async () => {
      recognitionState.onerror();
    });
    expect(document.body.textContent).toContain("I didn’t catch that.");

    // Medication scenario
    await act(async () => {
      findButton("Medication check-in").click();
    });
    await act(async () => {
      findButton("Run Medication check-in tool").click();
    });
    await flush();
    await act(async () => {
      findButton("Record dose taken").click();
    });
    await flush();
    await act(async () => {
      findButton("How decisions are made").click();
    });
    await act(async () => {
      findButton("×").click();
    });
    await act(async () => {
      findButton("Open full view").click();
    });
    await act(async () => {
      findButton("Close view").click();
    });

    // Meal scenario (including non-jordan owner branch)
    await act(async () => {
      findButton("Dinner ran late").click();
    });
    await act(async () => {
      findButton("Run Dinner ran late tool").click();
    });
    await flush();
    expect(document.body.textContent).toContain(
      "Dinner planning moved from Sam to Jordan",
    );

    callMcpToolMock.mockResolvedValueOnce({
      voice: "Alt owner.",
      data: {
        ok: true,
        result: {
          decisionOwner: "alex",
          burdenReduction: { relievedRole: "parent", assignedRole: "parent" },
          paths: [],
        },
        explanation: { code: "OK" },
      },
    });
    await act(async () => {
      findButton("Run Dinner ran late tool").click();
    });
    await flush();
    expect(document.body.textContent).toContain("another available member");

    await act(async () => {
      findButton("How decisions are made").click();
    });
    await act(async () => {
      findButton("×").click();
    });
    await act(async () => {
      findButton("Open full view").click();
    });
    await act(async () => {
      findButton("Close view").click();
    });

    // Burden & Handover scenarios
    await act(async () => {
      findButton("Burden equity audit").click();
    });
    await act(async () => {
      findButton("Run Burden equity audit tool").click();
    });
    await flush();

    await act(async () => {
      findButton("Caregiver handover").click();
    });
    await act(async () => {
      findButton("Run Caregiver handover tool").click();
    });
    await flush();

    // Outage toggle on + tool call during outage + tool call error + outage toggle off
    const outageSwitch = document.querySelector(
      'input[role="switch"]',
    ) as HTMLInputElement;
    await act(async () => {
      toggleCheckbox(outageSwitch, true);
    });
    expect(document.body.textContent).toContain(
      "Interpretation is unavailable",
    );

    await act(async () => {
      findButton("Run Caregiver handover tool").click();
    });
    await flush();
    expect(document.body.textContent).toContain(
      "Saved household rules are still available.",
    );

    callMcpToolMock.mockRejectedValueOnce(new Error("disconnected"));
    await act(async () => {
      findButton("Run Caregiver handover tool").click();
    });
    await flush();
    expect(document.body.textContent).toContain(
      "The local simulator isn’t connected.",
    );

    await act(async () => {
      toggleCheckbox(outageSwitch, false);
    });
    expect(document.body.textContent).toContain("Interpretation is back.");
  });

  it("shows MCP connected mode and falls back to offline on startup error, plus leak missing payload", async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;

    const root = document.createElement("div");
    root.id = "root";
    document.body.appendChild(root);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        json: async () => ({ mode: "configured" }),
      })),
    );
    connectMcpMock.mockResolvedValue(undefined);
    callMcpToolMock.mockResolvedValueOnce({
      voice: "Leak without mission object.",
      data: { ok: true, result: null, explanation: { code: "OK" } },
    });

    await act(async () => {
      await import("./main.js");
    });
    await flush();
    expect(document.body.textContent).toContain("MCP connected");

    const runLeak = Array.from(document.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Run Kitchen leak tool"),
    )!;
    await act(async () => {
      runLeak.click();
    });
    await flush();

    // Offline fallback on startup failure
    document.body.innerHTML = "";
    vi.resetModules();
    const root2 = document.createElement("div");
    root2.id = "root";
    document.body.appendChild(root2);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await act(async () => {
      await import("./main.js");
    });
    await flush();
    expect(document.body.textContent).toContain("offline");
  });
});
