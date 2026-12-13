# HUB Bot development and deployment

- Treat production as a deployment target. Never edit application source there.
- Start each change from `main` in a new `feature/`, `fix/`, or `refactor/` branch.
- Run `npm ci`, `npm run build`, and `npm test` before pushing.
- Commit and push the branch, open a pull request, and wait for the CI check to pass before merging into `main`.
- Deploy only the tested commit from `main`. The deployment must stop if the production working tree is dirty; investigate and preserve changes before repairing it.
- Keep `.env`, tokens, passwords, database URIs, SSH keys, and other secrets out of Git. Configure production values on the server and GitHub Actions secrets in repository settings.
- After deployment, verify the Git commit and clean status, PM2 status, recent logs, and relevant bot flows.

## HUB web and Telegram

- Use the existing services in `src/services` for operations shared by both clients. The HTTP boundary is in `src/api`, Telegram interactions are in `src/handlers`, and the Next.js application is in `web`.
- Check the affected actor and a user without the required access. Test changes from one interface through a fresh read from the other. Keep incomplete dialog state separate from persisted business data.
- For API changes run `npm run typecheck:api`. For web changes run `npm ci`, `npm run typecheck`, `npm run lint` and `npm run build` inside `web`. Open the relevant flows at phone and desktop sizes and check error and empty states.
- Use isolated test data and a Telegram test double for payment, support and broadcast checks. Report which deliveries were simulated and which were verified.
