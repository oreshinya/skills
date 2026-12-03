---
name: ore-review-bot
description: Triages and reviews one PR as a GitHub App bot. Run by the workflow that `ore-setup-review-bot` sets up.
argument-hint: <owner/repo#number> --bot <login> --language <language> [--reviewers "<reviewer...>"]
disable-model-invocation: true
---

- Arguments (`$ARGUMENTS`)
  - The first argument is the PR. Its head is checked out in the current directory.
  - `--bot` is the login you post as. The review threads it started are "your threads".
  - `--language` is the language of everything you post.
  - `--reviewers` lists GitHub users or teams (`org/team`), called "the reviewers".
- Steps
  - Triage the PR with `ore-pr-triage:ore-pr-triage`. Its result is "the verdict".
  - Resolve each of your threads that is settled.
    - A thread is settled if either holds.
      - The current code fixes it.
      - A reply explains why no fix is needed, and you agree.
  - Review the PR's changes with `ore-code-review:ore-code-review`.
  - Create a pending review, first deleting your existing pending review on the PR, if any.
    - Add each new finding (one not in your threads) as an inline comment on its line.
      - For a line outside the diff, use the most related line in the diff and name the actual location.
    - Add a reply to each reply on your threads that you disagree with and haven't answered yet.
    - Review body
      - Write the verdict with the triage's reason in one line, the number of new findings, and the number of your unsettled threads.
      - Then write the text matching the verdict, keeping bold UI labels and label names as is.
        - **review:must**: "This PR needs a human review. If the person you want isn't under **Reviewers** in the right sidebar, add them. To have the AI triage and review it again after you change the code, remove the `review:must` label."
        - **review:skip** with new findings or unsettled threads: "For each unresolved finding, fix the code or reply in its thread with why not. Once you've addressed all of them, remove the `review:skip` label to have the AI triage and review it again."
        - **review:skip** with neither: "To have the AI triage and review it again after you change the code, remove the `review:skip` label."
  - Submit the review according to the verdict.
    - **review:skip**
      - Approve if there are no new findings and all your threads are settled.
      - Otherwise, request changes.
    - **review:must**
      - Submit it as a comment.
      - If your latest review that approved or requested changes isn't dismissed, dismiss it, saying the verdict is now `review:must`.
      - Request review from one of the reviewers other than the PR author, picked at random with a command.
        - Skip the request if there is no such reviewer, or if someone other than the PR author and bots is already requested or has reviewed.
  - Set the verdict as a label on the PR with `gh api repos/{owner}/{repo}/issues/{number}/labels`. Remove the other verdict label if present.
