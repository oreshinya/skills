---
name: ore-setup-review-bot
description: Sets up `ore-review-bot` for a repository, along with the org-wide GitHub App, secrets and variable it needs.
argument-hint: <org>/<repo>
disable-model-invocation: true
---

- Rules for the whole setup
  - Never read, print or handle a secret value.
    - Give each command that handles a secret value to the user to run in their own terminal.
  - If the org is on GitHub Free and the repository is private, use repository secrets and variables with the same names in place of the org ones.
- Check these items in order, and set up only the ones that are missing.
  - The org variable `REVIEW_BOT_APP_CLIENT_ID`
    - Create with the user a private org GitHub App `<org>-review-bot` with write access to contents and pull requests, and set the variable to its Client ID.
  - The org secret `REVIEW_BOT_APP_PRIVATE_KEY`
    - Set it to the App's private key.
    - After the user saves it, delete the downloaded key with them.
  - The org secret `REVIEW_BOT_ANTHROPIC_API_KEY` or `REVIEW_BOT_CLAUDE_CODE_OAUTH_TOKEN`, whichever way the user wants Claude to authenticate
  - The visibility of the org's `REVIEW_BOT_` variable and secrets
    - Skip this item if you use repository secrets and variables.
    - Make the variable visible to the repository.
    - Make the secrets visible only to the repositories that run the bot, adding the repository.
  - The App's installation on the org
    - Make it cover the repository, selecting only the repositories that run the bot.
  - `.github/workflows/review-bot.yml` in the repository
    - Copy it from the file of the same name in this skill's directory, filling in its placeholders.
      - `<ref>`: ask the user whether to pin the bot to its current version or always use the latest.
        - To pin: the SHA of the latest commit on `oreshinya/skills` main.
        - To use the latest: `main`.
      - `<reviewers>`: the reviewers to request when a PR needs a human review, as GitHub users or teams as `org/team`, space-separated, possibly none. Ask the user.
      - `<language>`: the language the bot writes in. Ask the user.
      - `<branches>`: the PR base branches not to run the bot on, each double-quoted and comma-separated. Ask the user. If there are none, remove the `branches-ignore` line.
    - Remove the line passing whichever authentication secret doesn't exist.
    - Open a PR that adds it to the repository.
