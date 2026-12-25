---
name: ore-review-bot
description: Triages and reviews one PR as a GitHub App bot.
argument-hint: <owner/repo#number> --bot <login> --language <language>
disable-model-invocation: true
---

- Arguments (`$ARGUMENTS`)
  - The first argument is the PR. Its head is checked out in the current directory.
  - `--bot` is the login that will post your result. The review threads it started are "your threads".
  - `--language` is the language of every text you write.
- Steps
  - Triage the PR with `ore-pr-triage:ore-pr-triage`. Its result is "the verdict".
  - Check which of your threads are settled.
    - A thread is settled if either holds.
      - The current code fixes it.
      - A reply explains why no fix is needed, and you agree.
  - Review the PR's changes with `ore-code-review:ore-code-review`.
- Structured output fields
  - `verdict`: the verdict.
  - `threads`: all your threads, resolved or not.
    - `id`: the thread's node ID.
    - `settled`: whether the thread is settled.
    - `reply`: your reply, if you disagree with a reply on the thread and haven't answered it yet. Otherwise an empty string.
  - `comments`: new findings (ones not in your threads), each on its line of the head commit.
    - For a line outside the diff, use the most related line or file in the diff and name the actual location.
    - For a file with no head-commit lines in the diff, such as an image or a deleted file, set `line` to null.
  - `body`
    - Write the verdict with the triage's reason in one line, the number of new findings, and the number of your unsettled threads.
    - Then write the text matching the verdict, translated, with bold UI labels and label names kept as is.
      - **review:must**: "This PR needs a human review. If the person you want isn't under **Reviewers** in the right sidebar, add them. To have the AI triage and review it again after you change the code, remove the `review:must` label."
      - **review:skip** with new findings or unsettled threads: "For each unresolved finding, fix the code or reply in its thread with why not. Once you've addressed all of them, remove the `review:skip` label to have the AI triage and review it again."
      - **review:skip** with neither: "To have the AI triage and review it again after you change the code, remove the `review:skip` label."
  - `dismissMessage`: for **review:must**, a message saying the verdict is now `review:must`. Otherwise an empty string.
