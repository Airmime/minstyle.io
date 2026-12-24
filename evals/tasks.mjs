/* The tasks, and the two conditions they run in.

   A prompt describes a page the way a product owner would. It never names a
   class, an axis or a rule: anything leaked here would be handed to the
   `without` condition too, and hide the effect being measured. */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { init } from '../tools/init.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const BRIEFS = {
  'login-form':
    'A login page: email and password with labels, a "remember me" checkbox, a submit button, a "forgot password" link, and an error message saying the credentials are wrong.',
  'pricing-page':
    'A pricing page for a SaaS product with three plans (Free, Pro, Enterprise). Each shows its monthly price, a short list of features and a call to action. The Pro plan stands out as the recommended one.',
  dashboard:
    'An analytics dashboard: four key figures with their labels, a chart of monthly signups, the completion of a yearly goal, and a list of recent activity.',
  'settings-page':
    'An account settings page with navigation between Profile, Notifications and Billing. The Profile section edits a name, an email and a bio; the Notifications section turns three kinds of email on or off. Include save and cancel buttons, and a message confirming that changes were saved.',
  'article-list':
    'The index page of a blog: site navigation, then six articles, each with an image, a title, a date, an excerpt and topic labels, then a footer.',
  'orders-table':
    'An orders page: a table of eight orders with reference, customer, date, amount and a status that is visually distinct (paid, pending, refunded, failed), a delete action per row, and pagination below, on page 2 of 5.',
  faq:
    'A help page with the path back to the home page at the top, eight frequently asked questions that open and close, and a block inviting visitors to contact support.',
  'empty-state':
    'The projects page of an app when the user has no project yet: page heading, an explanation of what projects are for, a primary action to create one and a secondary action to import one.',
  'landing-hero':
    'The top of a landing page for a time-tracking app: site navigation, a large headline with a supporting sentence, two calls to action, a customer testimonial, and a preview of the app shown inside a browser window.',
  'app-shell':
    'The frame of a project-management app: a side navigation with a highlighted current entry, a top bar with a search field and the signed-in user with their menu of account actions, and a main area showing three project summaries with their progress.',
};

const prompt = (brief) => `Build this page with the minstyle.io CSS framework.

${brief}

Use realistic content. Style the page with what minstyle.io provides: no custom CSS, no JavaScript, no other library.
Answer with one complete HTML document and nothing else.`;

export const TASKS = Object.entries(BRIEFS).map(([id, brief]) => ({ id, prompt: prompt(brief) }));

/* What an agent has in context in a project that installed the package and
   ran `minstyle init`. Read from the real output of both, never copied here.
   CLAUDE.md only imports AGENTS.md and the Cursor rule repeats its body, so
   neither is added a second time. */
export function artifacts() {
  const project = mkdtempSync(join(tmpdir(), 'minstyle-evals-'));
  try {
    init(project);
    return [
      { path: 'AGENTS.md', text: readFileSync(join(project, 'AGENTS.md'), 'utf8') },
      { path: 'node_modules/minstyle.io/SKILL.md', text: readFileSync(join(ROOT, 'SKILL.md'), 'utf8') },
    ];
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}

/** condition → system prompt. `without` has none at all. */
export function conditions() {
  const files = artifacts().map(({ path, text }) => `<file path="${path}">\n${text.trim()}\n</file>`);
  return {
    without: undefined,
    with: `The project you are working in contains these files.\n\n${files.join('\n\n')}`,
  };
}
