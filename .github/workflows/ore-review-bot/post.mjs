export default async ({ github, context, core }) => {
  const { APP_SLUG, REVIEWERS } = process.env;
  const { number: pull_number, head: { sha }, base: { ref } } = context.payload.pull_request;
  const { owner, repo } = context.repo;
  const labels = ['review:skip', 'review:must'];

  const { verdict, body, comments, replies, resolveIds, unresolveIds, unsettledIds, dismissMessage } = JSON.parse(process.env.RESULT);
  if (!labels.includes(verdict)) throw new Error(`Unknown verdict: ${verdict}`);

  const bot = `${APP_SLUG}[bot]`;

  const { data: pr } = await github.rest.pulls.get({ owner, repo, pull_number });
  if (pr.head.sha !== sha || pr.base.ref !== ref) {
    core.notice('The PR changed after the review. Skipping posting.');
    return;
  }

  const ids = [...new Set([...replies.map((r) => r.threadId), ...resolveIds, ...unresolveIds])];
  for (let i = 0; i < ids.length; i += 100) {
    const { nodes } = await github.graphql(
      `query($ids: [ID!]!) {
        nodes(ids: $ids) {
          ... on PullRequestReviewThread { pullRequest { id } comments(first: 1) { nodes { author { login } } } }
        }
      }`,
      { ids: ids.slice(i, i + 100) },
    );
    if (nodes.some((t) => t.pullRequest?.id !== pr.node_id || t.comments.nodes[0]?.author?.login !== APP_SLUG)) {
      throw new Error('Claude returned a thread that is not this bot\'s thread on this PR.');
    }
  }

  const reviews = await github.paginate(github.rest.pulls.listReviews, { owner, repo, pull_number });
  const botReviews = reviews.filter((r) => r.user?.login === bot);
  const pending = botReviews.find((r) => r.state === 'PENDING');
  if (pending) {
    await github.rest.pulls.deletePendingReview({ owner, repo, pull_number, review_id: pending.id });
  }

  const { data: review } = await github.rest.pulls.createReview({
    owner, repo, pull_number,
    commit_id: sha,
    comments: comments.map(({ path, line, body }) => ({ path, line, side: 'RIGHT', body })),
  });
  for (const { threadId, body } of replies) {
    await github.graphql(
      `mutation($reviewId: ID!, $threadId: ID!, $body: String!) {
        addPullRequestReviewThreadReply(input: {pullRequestReviewId: $reviewId, pullRequestReviewThreadId: $threadId, body: $body}) { comment { id } }
      }`,
      { reviewId: review.node_id, threadId, body },
    );
  }

  for (const threadId of resolveIds) {
    await github.graphql(
      'mutation($threadId: ID!) { resolveReviewThread(input: {threadId: $threadId}) { thread { id } } }',
      { threadId },
    );
  }
  for (const threadId of unresolveIds) {
    await github.graphql(
      'mutation($threadId: ID!) { unresolveReviewThread(input: {threadId: $threadId}) { thread { id } } }',
      { threadId },
    );
  }

  if (verdict === 'review:must') {
    const latest = botReviews
      .filter((r) => ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state))
      .at(-1);
    if (latest && latest.state !== 'DISMISSED') {
      await github.rest.pulls.dismissReview({
        owner, repo, pull_number, review_id: latest.id,
        message: dismissMessage || 'The verdict is now `review:must`.',
      });
    }
  }

  let event = 'COMMENT';
  if (verdict === 'review:skip') {
    event = comments.length === 0 && unsettledIds.length === 0 ? 'APPROVE' : 'REQUEST_CHANGES';
  }
  await github.rest.pulls.submitReview({ owner, repo, pull_number, review_id: review.id, body, event });

  const other = labels.find((l) => l !== verdict);
  try {
    await github.rest.issues.removeLabel({ owner, repo, issue_number: pull_number, name: other });
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  await github.rest.issues.addLabels({ owner, repo, issue_number: pull_number, labels: [verdict] });

  if (verdict === 'review:must') {
    const author = pr.user.login.toLowerCase();
    const candidates = REVIEWERS.split(/\s+/).filter((r) => r && r.toLowerCase() !== author);
    const others = (users) => users.filter((u) => u.login.toLowerCase() !== author && u.type !== 'Bot');
    const engaged =
      pr.requested_teams.length > 0 ||
      others(pr.requested_reviewers).length > 0 ||
      others(reviews.map((r) => r.user).filter(Boolean)).length > 0;
    if (candidates.length > 0 && !engaged) {
      const picked = candidates[Math.floor(Math.random() * candidates.length)];
      const team = picked.split('/')[1];
      await github.rest.pulls.requestReviewers({
        owner, repo, pull_number,
        ...(team ? { team_reviewers: [team] } : { reviewers: [picked] }),
      });
    }
  }
};
