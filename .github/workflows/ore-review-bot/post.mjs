const LABELS = ['review:skip', 'review:must'];

export default async ({ github, context, core }) => {
  const { APP_SLUG, REVIEWERS } = process.env;
  const { number: pull_number, head: { sha }, base: { ref } } = context.payload.pull_request;
  const pull = { ...context.repo, pull_number };

  const { verdict, body, comments, replies, resolveIds, unresolveIds, unsettledIds, dismissMessage } = JSON.parse(process.env.RESULT);
  if (!LABELS.includes(verdict)) throw new Error(`Unknown verdict: ${verdict}`);

  const { data: pr } = await github.rest.pulls.get(pull);
  if (pr.head.sha !== sha || pr.base.ref !== ref) {
    core.notice('The PR changed after the review. Skipping posting.');
    return;
  }

  const threadIds = [...new Set([...replies.map((r) => r.threadId), ...resolveIds, ...unresolveIds])];
  await assertOwnThreads(github, threadIds, pr.node_id, APP_SLUG);

  const reviews = await github.paginate(github.rest.pulls.listReviews, pull);
  const botReviews = reviews.filter((r) => r.user?.login === `${APP_SLUG}[bot]`);
  await deletePendingReview(github, pull, botReviews);

  const review = await createPendingReview(github, pull, sha, comments);
  for (const reply of replies) {
    await replyToThread(github, review.node_id, reply.threadId, reply.body);
  }
  for (const threadId of resolveIds) {
    await resolveThread(github, threadId);
  }
  for (const threadId of unresolveIds) {
    await unresolveThread(github, threadId);
  }
  if (verdict === 'review:must') {
    await dismissPreviousVerdict(github, pull, botReviews, dismissMessage);
  }
  await submitReview(github, pull, review.id, body, reviewEvent(verdict, comments, unsettledIds));

  await setVerdictLabel(github, pull, verdict);

  if (verdict === 'review:must' && !othersEngaged(pr, reviews)) {
    const reviewer = pickReviewer(REVIEWERS, pr.user.login);
    if (reviewer) {
      await requestReviewer(github, pull, reviewer);
    }
  }
};

async function assertOwnThreads(github, threadIds, prId, appSlug) {
  for (let i = 0; i < threadIds.length; i += 100) {
    const { nodes } = await github.graphql(
      `query($ids: [ID!]!) {
        nodes(ids: $ids) {
          ... on PullRequestReviewThread { pullRequest { id } comments(first: 1) { nodes { author { login } } } }
        }
      }`,
      { ids: threadIds.slice(i, i + 100) },
    );
    if (nodes.some((t) => t.pullRequest?.id !== prId || t.comments.nodes[0]?.author?.login !== appSlug)) {
      throw new Error('Claude returned a thread that is not this bot\'s thread on this PR.');
    }
  }
}

async function deletePendingReview(github, pull, botReviews) {
  const pending = botReviews.find((r) => r.state === 'PENDING');
  if (pending) {
    await github.rest.pulls.deletePendingReview({ ...pull, review_id: pending.id });
  }
}

async function createPendingReview(github, pull, sha, comments) {
  const { data: review } = await github.rest.pulls.createReview({
    ...pull,
    commit_id: sha,
    comments: comments.map(({ path, line, body }) => ({ path, line, side: 'RIGHT', body })),
  });
  return review;
}

async function replyToThread(github, reviewId, threadId, body) {
  await github.graphql(
    `mutation($reviewId: ID!, $threadId: ID!, $body: String!) {
      addPullRequestReviewThreadReply(input: {pullRequestReviewId: $reviewId, pullRequestReviewThreadId: $threadId, body: $body}) { comment { id } }
    }`,
    { reviewId, threadId, body },
  );
}

async function resolveThread(github, threadId) {
  await github.graphql(
    'mutation($threadId: ID!) { resolveReviewThread(input: {threadId: $threadId}) { thread { id } } }',
    { threadId },
  );
}

async function unresolveThread(github, threadId) {
  await github.graphql(
    'mutation($threadId: ID!) { unresolveReviewThread(input: {threadId: $threadId}) { thread { id } } }',
    { threadId },
  );
}

async function dismissPreviousVerdict(github, pull, botReviews, message) {
  const latest = botReviews
    .filter((r) => ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state))
    .at(-1);
  if (latest && latest.state !== 'DISMISSED') {
    await github.rest.pulls.dismissReview({
      ...pull, review_id: latest.id,
      message: message || 'The verdict is now `review:must`.',
    });
  }
}

function reviewEvent(verdict, comments, unsettledIds) {
  if (verdict === 'review:must') return 'COMMENT';
  return comments.length === 0 && unsettledIds.length === 0 ? 'APPROVE' : 'REQUEST_CHANGES';
}

async function submitReview(github, pull, reviewId, body, event) {
  await github.rest.pulls.submitReview({ ...pull, review_id: reviewId, body, event });
}

async function setVerdictLabel(github, pull, verdict) {
  const issue = { owner: pull.owner, repo: pull.repo, issue_number: pull.pull_number };
  const other = LABELS.find((l) => l !== verdict);
  try {
    await github.rest.issues.removeLabel({ ...issue, name: other });
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  await github.rest.issues.addLabels({ ...issue, labels: [verdict] });
}

function othersEngaged(pr, reviews) {
  const author = pr.user.login.toLowerCase();
  const isOther = (u) => u.login.toLowerCase() !== author && u.type !== 'Bot';
  return pr.requested_teams.length > 0 ||
    pr.requested_reviewers.some(isOther) ||
    reviews.some((r) => r.user && isOther(r.user));
}

function pickReviewer(reviewers, author) {
  const candidates = reviewers.split(/\s+/).filter((r) => r && r.toLowerCase() !== author.toLowerCase());
  return candidates[Math.floor(Math.random() * candidates.length)];
}

async function requestReviewer(github, pull, reviewer) {
  const team = reviewer.split('/')[1];
  await github.rest.pulls.requestReviewers({
    ...pull,
    ...(team ? { team_reviewers: [team] } : { reviewers: [reviewer] }),
  });
}
