const LABELS = ['review:skip', 'review:must'];
const LIMIT_MARKER = '<!-- ore-review-bot:limit -->';

export default async ({ github, context, core }) => {
  const { APP_SLUG, LIMIT_RESETS_AT, REVIEWERS } = process.env;
  const { number: pull_number, head: { sha }, base: { ref } } = context.payload.pull_request;
  const pull = { ...context.repo, pull_number };
  const issue = { ...context.repo, issue_number: pull_number };

  const { data: pr } = await github.rest.pulls.get(pull);
  if (pr.head.sha !== sha || pr.base.ref !== ref) {
    core.notice('The PR changed after the review. Skipping posting.');
    return;
  }

  await deleteLimitComments(github, issue, APP_SLUG);
  if (LIMIT_RESETS_AT) {
    await createLimitComment(github, issue, LIMIT_RESETS_AT);
    return;
  }

  const { verdict, body, comments, threads, dismissMessage } = JSON.parse(process.env.RESULT);
  if (!LABELS.includes(verdict)) throw new Error(`Unknown verdict: ${verdict}`);

  const reviews = await github.paginate(github.rest.pulls.listReviews, pull);
  const botReviews = reviews.filter((r) => r.user?.login === `${APP_SLUG}[bot]`);
  await deletePendingReview(github, pull, botReviews);

  const ownThreads = (await listOwnThreads(github, pull, APP_SLUG)).map(({ id, isResolved }) => {
    const reported = threads.filter((t) => t.id === id);
    if (reported.length !== 1) throw new Error('Claude did not report every thread of this bot on this PR exactly once.');
    return { ...reported[0], isResolved };
  });

  const review = await createPendingReview(github, pull, sha, comments.filter((c) => c.line !== null));
  for (const comment of comments.filter((c) => c.line === null)) {
    await commentOnFile(github, review.node_id, comment);
  }
  for (const { id, isResolved, settled, reply } of ownThreads) {
    if (reply) await replyToThread(github, review.node_id, id, reply);
    if (settled !== isResolved) await setThreadResolved(github, id, settled);
  }
  if (verdict === 'review:must') {
    await dismissPreviousVerdict(github, pull, botReviews, dismissMessage);
  }
  await submitReview(github, pull, review.id, body, reviewEvent(verdict, comments, ownThreads));

  await setVerdictLabel(github, issue, verdict);

  if (verdict === 'review:must' && !othersEngaged(pr, reviews)) {
    const reviewer = pickReviewer(REVIEWERS, pr.user.login);
    if (reviewer) {
      await requestReviewer(github, pull, reviewer);
    }
  }
};

async function deleteLimitComments(github, issue, appSlug) {
  const comments = await github.paginate(github.rest.issues.listComments, { ...issue, per_page: 100 });
  for (const comment of comments) {
    if (comment.user?.login === `${appSlug}[bot]` && comment.body.startsWith(LIMIT_MARKER)) {
      await github.rest.issues.deleteComment({ owner: issue.owner, repo: issue.repo, comment_id: comment.id });
    }
  }
}

async function createLimitComment(github, issue, resetsAt) {
  const body = `${LIMIT_MARKER}
Claude hit its usage limit, so this PR was not reviewed. The limit resets at ${resetsAt}.`;
  await github.rest.issues.createComment({ ...issue, body });
}

async function listOwnThreads(github, pull, appSlug) {
  const threads = [];
  let page;
  do {
    const { repository } = await github.graphql(
      `query($owner: String!, $repo: String!, $pull_number: Int!, $after: String) {
        repository(owner: $owner, name: $repo) {
          pullRequest(number: $pull_number) {
            reviewThreads(first: 100, after: $after) {
              nodes { id isResolved comments(first: 1) { nodes { author { login } } } }
              pageInfo { hasNextPage endCursor }
            }
          }
        }
      }`,
      { ...pull, after: page?.pageInfo.endCursor },
    );
    page = repository.pullRequest.reviewThreads;
    threads.push(...page.nodes);
  } while (page.pageInfo.hasNextPage);
  return threads.filter((t) => t.comments.nodes[0]?.author?.login === appSlug);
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

async function commentOnFile(github, reviewId, { path, body }) {
  const { addPullRequestReviewThread } = await github.graphql(
    `mutation($reviewId: ID!, $path: String!, $body: String!) {
      addPullRequestReviewThread(input: {pullRequestReviewId: $reviewId, path: $path, body: $body, subjectType: FILE}) { thread { id } }
    }`,
    { reviewId, path, body },
  );
  if (!addPullRequestReviewThread.thread) throw new Error(`GitHub did not accept a comment on ${path}.`);
}

async function replyToThread(github, reviewId, threadId, body) {
  await github.graphql(
    `mutation($reviewId: ID!, $threadId: ID!, $body: String!) {
      addPullRequestReviewThreadReply(input: {pullRequestReviewId: $reviewId, pullRequestReviewThreadId: $threadId, body: $body}) { comment { id } }
    }`,
    { reviewId, threadId, body },
  );
}

async function setThreadResolved(github, threadId, resolved) {
  const mutation = resolved ? 'resolveReviewThread' : 'unresolveReviewThread';
  await github.graphql(
    `mutation($threadId: ID!) { ${mutation}(input: {threadId: $threadId}) { thread { id } } }`,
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

function reviewEvent(verdict, comments, ownThreads) {
  if (verdict === 'review:must') return 'COMMENT';
  return comments.length === 0 && ownThreads.every((t) => t.settled) ? 'APPROVE' : 'REQUEST_CHANGES';
}

async function submitReview(github, pull, reviewId, body, event) {
  await github.rest.pulls.submitReview({ ...pull, review_id: reviewId, body, event });
}

async function setVerdictLabel(github, issue, verdict) {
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
