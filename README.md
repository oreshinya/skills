# skills

Custom skills and agents for [Claude Code](https://code.claude.com/docs), distributed as Claude Code plugins.

## Installation

Add this repository as a marketplace, then install the plugins you want:

```
/plugin marketplace add oreshinya/skills
/plugin install <plugin>@oreshinya
```

Installed skills and agents are available as `<plugin>:<name>` (for example, `ore-code-review:bug-finder`).

## Plugins

Each skill is its own plugin, so you can install only the ones you need.

| Plugin | Description | Bundled agents |
| --- | --- | --- |
| `ore-code-review` | Runs problem-finding agents in parallel and reports the narrowed-down findings with suggested fixes | `bug-finder`, `complexity-issue-finder`, `rule-violation-finder`, `performance-issue-finder`, `security-issue-finder`, `comment-finder` |
| `ore-deps` | Updates project dependencies to the latest stable versions | |
| `ore-doc` | Writes, executes and edits plans as work procedures with a checkbox on each step | |
| `ore-grill` | Grills you relentlessly about a plan, decision, or idea | |
| `ore-impl` | Turns a settled plan into an implementation | |
| `ore-outline` | Rewrites a document or conversation into an outline | |
| `ore-parking-lot` | Parks a thought that's unrelated to what's currently being discussed and raises it later at a natural break | |
| `ore-pr-patrol` | Reviews and triages PRs requesting your review in a GitHub org | |
| `ore-pr-triage` | Judges whether a PR needs human review (`review:must`) or can skip it (`review:skip`) | |
| `ore-review-bot` | Triages and reviews a PR as a GitHub App bot from GitHub Actions (set up with `ore-setup-review-bot`) | |
| `ore-security-triage` | Fact-checks security review findings against the code and infrastructure, and sorts them by what a small team should do about them | |
| `ore-setup-review-bot` | Sets up `ore-review-bot` for a repository, along with the org-wide GitHub App, secrets and variable it needs | |
| `ore-setup-wt` | Configures Worktrunk for a repository so that several worktrees can run at once without colliding (depends on the `worktrunk` plugin) | |
| `ore-skill-trim` | Trims a skill's body down to the instructions that change how an agent acts | |

## License

[MIT](LICENSE)
