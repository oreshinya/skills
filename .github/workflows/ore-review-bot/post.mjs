const SKIP = 'review:skip';
const MUST = 'review:must';
const LIMIT_MARKER = '<!-- ore-review-bot:limit -->';

export default async ({ github, context, core }) => {
  const { APP_SLUG, LIMIT_RESETS_AT, RESULT, REVIEWERS } = process.env;
  const reviewed = context.payload.pull_request;
  const api = pullRequestApi(github, context, APP_SLUG);

  const pr = await api.getPullRequest();
  if (!isSameRevision(pr, reviewed)) {
    core.notice('The PR changed after the review. Skipping posting.');
    return;
  }

  await clearLimitNotice(api);
  if (LIMIT_RESETS_AT) {
    await postLimitNotice(api, LIMIT_RESETS_AT);
    return;
  }

  const result = parseResult(RESULT);
  const reviews = await api.listReviews();
  await postReview(api, result, reviews.filter(api.isMine));
  await setVerdictLabel(api, result.verdict);
  if (result.verdict === MUST && !othersEngaged(pr, reviews)) {
    await requestRandomReviewer(api, REVIEWERS, pr.user.login);
  }
};

function isSameRevision(a, b) {
  return a.head.sha === b.head.sha && a.base.ref === b.base.ref;
}

function parseResult(json) {
  const result = JSON.parse(json);
  if (![SKIP, MUST].includes(result.verdict)) throw new Error(`Unknown verdict: ${result.verdict}`);
  return result;
}

async function clearLimitNotice(api) {
  const isLimitNotice = (c) => api.isMine(c) && c.body.startsWith(LIMIT_MARKER);
  for (const comment of (await api.listComments()).filter(isLimitNotice)) {
    await api.deleteComment(comment);
  }
}

async function postLimitNotice(api, resetsAt) {
  await api.createComment(`${LIMIT_MARKER}
Claude hit its usage limit, so this PR was not reviewed. The limit resets at ${resetsAt}.`);
}

async function postReview(api, { verdict, body, comments, threads: reports, dismissMessage }, myReviews) {
  // Before listing threads, which would include the pending review's own.
  await discardPendingReview(api, myReviews);
  const threads = matchReports(await api.listMyThreads(), reports);

  const review = await api.createPendingReview(comments.filter((c) => c.line !== null));
  for (const comment of comments.filter((c) => c.line === null)) {
    await api.commentOnFile(review, comment);
  }
  for (const { id, isResolved, settled, reply } of threads) {
    if (reply) await api.replyToThread(review, id, reply);
    if (settled !== isResolved) await api.setThreadResolved(id, settled);
  }
  if (verdict === MUST) await dismissStandingReview(api, myReviews, dismissMessage);
  await api.submitReview(review, body, reviewEvent(verdict, comments, threads));
}

async function discardPendingReview(api, myReviews) {
  const pending = myReviews.find((r) => r.state === 'PENDING');
  if (pending) await api.deletePendingReview(pending);
}

function matchReports(threads, reports) {
  return threads.map((thread) => {
    const matches = reports.filter((r) => r.id === thread.id);
    if (matches.length !== 1) throw new Error('Claude did not report every thread of this bot on this PR exactly once.');
    return { ...matches[0], isResolved: thread.isResolved };
  });
}

async function dismissStandingReview(api, myReviews, message) {
  const latest = myReviews.filter((r) => ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state)).at(-1);
  if (latest && latest.state !== 'DISMISSED') {
    await api.dismissReview(latest, message || `The verdict is now \`${MUST}\`.`);
  }
}

function reviewEvent(verdict, comments, threads) {
  if (verdict === MUST) return 'COMMENT';
  return comments.length === 0 && threads.every((t) => t.settled) ? 'APPROVE' : 'REQUEST_CHANGES';
}

async function setVerdictLabel(api, verdict) {
  await api.removeLabel(verdict === MUST ? SKIP : MUST);
  await api.addLabel(verdict);
}

function othersEngaged({ user: author, requested_teams, requested_reviewers }, reviews) {
  const isOther = (user) => user.type !== 'Bot' && !isSameLogin(user.login, author.login);
  return requested_teams.length > 0 ||
    requested_reviewers.some(isOther) ||
    reviews.some((r) => r.user && isOther(r.user));
}

async function requestRandomReviewer(api, reviewers, author) {
  const candidates = reviewers.split(/\s+/).filter((r) => r && !isSameLogin(r, author));
  if (candidates.length === 0) return;
  const reviewer = candidates[Math.floor(Math.random() * candidates.length)];
  const team = reviewer.split('/')[1];
  await api.requestReviewers(team ? { team_reviewers: [team] } : { reviewers: [reviewer] });
}

function isSameLogin(a, b) {
  return a.toLowerCase() === b.toLowerCase();
}

function pullRequestApi(github, { repo, payload }, appSlug) {
  const { number, head: { sha } } = payload.pull_request;
  const restLogin = `${appSlug}[bot]`;
  const graphqlLogin = appSlug;
  const { issues, pulls } = github.rest;
  const issue = { ...repo, issue_number: number };
  const pull = { ...repo, pull_number: number };

  return {
    getPullRequest: async () => (await pulls.get(pull)).data,

    isMine: ({ user }) => user?.login === restLogin,

    listComments: () => github.paginate(issues.listComments, { ...issue, per_page: 100 }),
    createComment: (body) => issues.createComment({ ...issue, body }),
    deleteComment: ({ id }) => issues.deleteComment({ ...repo, comment_id: id }),

    addLabel: (name) => issues.addLabels({ ...issue, labels: [name] }),
    removeLabel: async (name) => {
      try {
        await issues.removeLabel({ ...issue, name });
      } catch (e) {
        if (e.status !== 404) throw e;
      }
    },

    requestReviewers: (reviewers) => pulls.requestReviewers({ ...pull, ...reviewers }),

    listReviews: () => github.paginate(pulls.listReviews, { ...pull, per_page: 100 }),
    createPendingReview: async (comments) => {
      const { data } = await pulls.createReview({
        ...pull,
        commit_id: sha,
        comments: comments.map(({ path, line, body }) => ({ path, line, side: 'RIGHT', body })),
      });
      return data;
    },
    submitReview: ({ id }, body, event) => pulls.submitReview({ ...pull, review_id: id, body, event }),
    dismissReview: ({ id }, message) => pulls.dismissReview({ ...pull, review_id: id, message }),
    deletePendingReview: ({ id }) => pulls.deletePendingReview({ ...pull, review_id: id }),

    commentOnFile: async ({ node_id: reviewId }, { path, body }) => {
      const { addPullRequestReviewThread } = await github.graphql(
        `mutation($reviewId: ID!, $path: String!, $body: String!) {
          addPullRequestReviewThread(input: {pullRequestReviewId: $reviewId, path: $path, body: $body, subjectType: FILE}) { thread { id } }
        }`,
        { reviewId, path, body },
      );
      if (!addPullRequestReviewThread.thread) throw new Error(`GitHub did not accept a comment on ${path}.`);
    },

    listMyThreads: async () => {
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
      return threads.filter((t) => t.comments.nodes[0]?.author?.login === graphqlLogin);
    },
    replyToThread: ({ node_id: reviewId }, threadId, body) => github.graphql(
      `mutation($reviewId: ID!, $threadId: ID!, $body: String!) {
        addPullRequestReviewThreadReply(input: {pullRequestReviewId: $reviewId, pullRequestReviewThreadId: $threadId, body: $body}) { comment { id } }
      }`,
      { reviewId, threadId, body },
    ),
    setThreadResolved: (threadId, resolved) => {
      const mutation = resolved ? 'resolveReviewThread' : 'unresolveReviewThread';
      return github.graphql(
        `mutation($threadId: ID!) { ${mutation}(input: {threadId: $threadId}) { thread { id } } }`,
        { threadId },
      );
    },
  };
}
