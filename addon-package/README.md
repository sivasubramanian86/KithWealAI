# Alexa+ Add-on Packaging Preparation

This directory contains draft metadata and a media checklist only. It is not a deployed or certified Alexa+ add-on, an Agent Skill, or an official Amazon integration.

Amazon's current MCP QuickStart uses `alexa-ai new mcp` to generate `addon-package/addon.json`, then validates and deploys through the Alexa AI CLI. This repository's `addon.json` is a hand-written partial draft, not CLI-generated or validated. It has placeholder policy URLs and lacks the current required manifest, integration, and media fields. Generate and validate the package through the current CLI after a reachable HTTPS MCP endpoint and developer account are available; do not submit these placeholders.

The server also needs Alexa+ account-linking support before exposing household-specific read/write tools. Amazon's current checklist requires OAuth 2.1 authorization code with PKCE S256, protected-resource metadata, and bearer-token validation. This repository does not implement those controls. For custom visuals, return MCP Apps resources using the supported `ui://` metadata; the simulator's `_ui` JSON payload alone is not an Alexa+ widget.

See [MEDIA_ASSETS.md](MEDIA_ASSETS.md). Do not submit placeholder URLs or media without verified rights.
