---
name: ore-outline
description: Rewrites a document or conversation into an outline. Trigger when asked to outline or structure a document.
---

- Rewrite the material into a tree for its reader and purpose.
  - Rules for the tree
    - Include everything in the material that the reader needs.
    - Leave out anything the reader would understand and not go wrong without.
    - Put one element on each line.
    - Write every action as the reader's own action.
      - Write an action handed to someone else as "do X with Y", not "have Y do X".
    - Make each parent say what its children are together, and repeat no detail stated anywhere below it.
    - Make the children of one parent answer the same question about it.
    - Order the children of one parent by time, structure or importance.
    - When information of different kinds falls under one parent, split it by kind under headings.
      - Word each heading to say the kind of information and what it applies to.
  - Steps to write the tree
    - List the elements to convey, starting from the reader and purpose.
      - Take only the content from the material, and decide its order and grouping anew from the reader and purpose.
      - Change the material's wording only where it breaks the rules for the tree.
    - Group the elements and add a parent for each group.
      - Keep going until nothing more can be grouped.
    - Unless told otherwise, write the tree as a nested `- ` list.
      - Write headings as list items at every depth.
      - Write a multi-line template or code as a child item that starts with a code block right after `- `.
    - Fix every place in the written tree that breaks the rules for the tree.
