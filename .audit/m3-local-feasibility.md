# M3 local verification feasibility

The installed Convex CLI was inspected without provisioning or pushing anything.

- `convex codegen --help` states it generates local API files and does not modify deployed code. It supports `--typecheck disable`; do not use `--init`, which can replace config/README files.
- `convex dev --help` states that ordinary dev pushes code to the selected deployment. Never run it against the shared configuration by accident.
- Installed `node_modules/convex/src/cli/configure.ts` supports `CONVEX_AGENT_MODE=anonymous` for a separate local deployment. The new M3 worktree has no deployment env configured. A future implementation can use an explicitly isolated local configuration, clearing inherited deployment selectors, instead of a shared cloud project. Provisioning has not been tested yet.
- The official [Agent Mode documentation](https://docs.convex.dev/cli/agent-mode) describes local backends requiring no login/deploy key and persisting their state locally. This can provide a real local HTTP/persistence check beyond `convex-test`, subject to the installed CLI's actual behavior.

No backend was started, no credential was copied, and no generated file was changed during these checks. Any local runtime test must document its actual target and must not be described as cloud deployment proof.
