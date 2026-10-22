# Open-Source Companion Plan

## Proposed artifact

**Working name:** `kithweal-covenant-kit` (name and package availability not checked).

A small standalone TypeScript package and example app for writing, validating, and replaying household covenant scenarios locally. It should help other builders create explainable household coordination experiences without requiring KithWealAI's hosted service, AWS account, model key, or MCP client.

**Status:** Published as a standalone public MIT-licensed GitHub repository at [https://github.com/sivasubramanian86/household-covenant-schema](https://github.com/sivasubramanian86/household-covenant-schema) on 2026-10-22. Contains canonical covenant and mission schemas, deterministic replay verification, test suite, and consumer README with zero AWS/cloud runtime dependencies. Ready for Devpost Open Source Mini-Challenge submission.

## MVP contents

- Standalone runtime schemas for covenant drafts, mission events, meal context, and meal paths.
- Deterministic covenant validation and mission replay utilities that do not require a model or cloud database.
- Sample fictional household scenarios and fixtures; no personal or household data.
- TypeScript and JavaScript usage examples, API reference, setup guide, limitations, and contribution guide.
- Contract tests that run offline.
- Clearly marked extension points for optional model providers, persistence, and MCP adapters; keep those adapters outside the core package.

## Proposed public API

```ts
import { validateCovenantDraft, replayMission } from "kithweal-covenant-kit";

const validation = validateCovenantDraft(proposal);
const replay = replayMission(initialMission, events, alternatePath);
```

Final names and exports should follow a small reviewed API. Do not expose Bedrock, DynamoDB, household identity, or Alexa-specific runtime dependencies from this package.

## Repository and release shape

1. Create a separate public repository/package after confirming the hackathon's mini-challenge requirements and package name.
2. Extract the scaffold's source, tests, README, and license into that repository; preserve the workspace as the main project's current source dependency until a release is cut.
3. Keep AWS, MCP server, React, and simulator dependencies out of the package's runtime dependency graph.
4. Add CI for typecheck, lint, tests, package build, and clean consumer install.
5. Add license, contribution guide, security contact, changelog, versioning policy, and a maintainer before publication.
6. Publish only after owner review of license, dependency licenses, package contents, and mini-challenge eligibility.

## License and governance

An MIT license file and `license: MIT` package metadata now exist. Confirm repository ownership and contributor rights before external publication. Add dependency notices, maintainers, issue triage, and a vulnerability-reporting path in the separate public repository.

## Acceptance checks for the mini-challenge artifact

- [ ] Separate public repository exists and has a confirmed package name and reviewed license ownership.
- [ ] Install and example work from a clean directory without AWS credentials.
- [x] Core schemas and deterministic validation/replay have offline unit tests in this workspace.
- [ ] No credentials, personal data, private test fixtures, or generated secrets are included.
- [ ] Dependency/license and security checks are documented.
- [ ] Documentation states what is live, optional, simulated, and out of scope.
- [ ] Demo proves another developer can reuse the artifact independently of this application.

## Out of scope for first release

Hosted service, family accounts, Alexa skill certification, cloud deployment, recipe generation, device ingestion, provider marketplace, and public household data collection.
