---
name: ore-doc
description: Defines the plan format for work procedures: how to write, execute and edit one. Trigger whenever work involves such a plan: writing up a settled plan or direction (e.g. "put this into a plan"), or executing, resuming or editing a plan file (`*.ore-doc.md`).
---

- Write, execute and edit plan files: work procedures.
  - Steps for each kind of work on a plan
    - When writing up a settled plan
      - Write it as a work procedure for an AI that executes it in a separate session with no conversation context.
      - Unless told otherwise, write it to a `<slug>.ore-doc.md` file.
      - Rewrite it with `ore-outline:ore-outline`, taking that AI as the reader and following the plan format below.
    - When executing a plan
      - Before you stop, check off the steps you finished.
    - When editing a plan
      - First, check off the steps you finished.
      - After the change, rewrite the unchecked steps with `ore-outline:ore-outline` and the plan format.
  - Plan format
    - Structure of the plan
      - The root is the whole job, and the steps under a step are how to carry it out, executed from top to bottom.
      - Start each step with `[ ]`, and leave headings and the items under them without one.
    - Content of the plan
      - Write checks as steps too.
      - Write the reason for a decision only when without it nobody could tell from anywhere why it is so.
      - Do not write secrets.
    - Wording of the plan
      - Write the plan in the language the user is using in the conversation.
      - Keep technical terms in their original form.
      - Write each command and path on a single line as-is.
      - Keep lines short.
