import os
import subprocess  # nosec B404
import time
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[3]
BASE_URL = "http://127.0.0.1:4173"
MCP_URL = "http://127.0.0.1:3000/healthz"


def wait_for_url(process: subprocess.Popen[bytes], url: str, label: str) -> None:
    if not (url.startswith("http://127.0.0.1:") or url.startswith("http://localhost:")):
        raise ValueError("Untrusted URL target")
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError("Simulator dev server exited before becoming ready")
        try:
            urllib.request.urlopen(url, timeout=1).close()  # nosec B310
            return
        except (urllib.error.URLError, TimeoutError):
            time.sleep(0.25)
    raise TimeoutError(label + " did not become ready at " + url)


def stop(process: subprocess.Popen[bytes]) -> None:
    process.terminate()
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()


def main() -> None:
    npm = "npm.cmd" if os.name == "nt" else "npm"
    mcp_server = subprocess.Popen(  # nosec B603
        [npm, "run", "dev", "--workspace", "@kithweal/mcp-server"],
        cwd=ROOT,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.STDOUT,
    )
    simulator = subprocess.Popen(  # nosec B603
        [
            npm,
            "run",
            "dev",
            "--workspace",
            "@kithweal/simulator-ui",
            "--",
            "--host",
            "127.0.0.1",
            "--port",
            "4173",
            "--strictPort",
        ],
        cwd=ROOT,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.STDOUT,
    )
    try:
        wait_for_url(mcp_server, MCP_URL, "MCP fixture server")
        wait_for_url(simulator, BASE_URL, "Simulator")
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1365, "height": 1000})
            page.goto(BASE_URL)
            expect(page.get_by_role("heading", name="A little more in sync.")).to_be_visible()
            expect(page.get_by_text("Independent simulator")).to_be_visible()

            page.get_by_label("Say or type what you need").fill(
                "Can someone check the kitchen sink?"
            )
            page.get_by_role("button", name="Send").click()
            expect(page.get_by_role("status")).to_contain_text(
                "recorded the medium leak"
            )

            page.get_by_role("button", name="How decisions are made").click()
            expect(page.get_by_role("dialog")).to_contain_text("Why this next step?")
            page.get_by_role("button", name="Close reasons").click()

            page.get_by_role("button", name="Medication check-in").click()
            page.get_by_label("Say or type what you need").fill(
                "Did Dad take his evening medication?"
            )
            page.get_by_role("button", name="Send").click()
            expect(page.get_by_role("status")).to_contain_text(
                "household task still underway"
            )
            page.get_by_role("button", name="Record that the dose was taken").click()
            expect(page.get_by_role("status")).to_contain_text(
                "recorded that the dose was taken"
            )

            page.get_by_role("button", name="Dinner ran late").click()
            expect(page.get_by_role("heading", name="Dinner, with room to breathe.")).to_be_visible()
            page.get_by_label("Say or type what you need").fill(
                "Maya will be late; help us choose dinner."
            )
            page.get_by_role("button", name="Send").click()
            expect(page.locator(".meal-options")).to_contain_text("Tomato pasta")
            expect(page.locator(".meal-foot")).to_contain_text(
                "Dinner planning moved from Sam to Jordan"
            )
            page.get_by_role("button", name="Compare another agreement").click()
            expect(page.get_by_text("Recorded READY → CANCELLED")).to_be_visible()

            page.locator('input[role="switch"]').check()
            expect(page.get_by_role("status")).to_contain_text(
                "Interpretation is unavailable"
            )
            browser.close()
    finally:
        stop(simulator)
        stop(mcp_server)


if __name__ == "__main__":
    main()
