# Contributing

Contributions are welcome through focused issues and pull requests. This is a
prototype; discuss large changes before investing in them.

## Local checks

- Use Node.js `>=20.19.0` and npm.
- Run `npm ci` after checkout.
- Before opening a pull request, run `npm test -- --pool=threads --maxWorkers=1`,
  `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm run build`.
- Simulator browser tests require Python, Playwright, and Chromium; see the
  README for setup. AWS-backed tests require separately provisioned AWS
  resources and must not use production household data.

## Pull requests

- Keep changes narrow and explain the user-visible or operational reason.
- Add or update tests for behavior and contract changes.
- Update docs when runtime behavior or claims change.
- Never commit credentials, private household data, generated build output, or
  unverified claims about Alexa+ certification or live AWS behavior.
- Keep simulator fixtures clearly labeled as simulations.
