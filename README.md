# BriefReady

**No proof, no "Confirmed".**

Paste a vague project request. BriefReady turns it into an editable draft brief in which every point is
**Confirmed**, **Unclear** or **Missing**, shows the client's own words as proof, and lists the questions to send back.

## Setup

You need Node.js 22 or newer and a free Gemini API key from <https://aistudio.google.com/apikey>.

```bash
npm install
cp .env.example .env.local     # then paste your key after GEMINI_API_KEY=
npm run dev                    # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests. No key needed; the AI is replaced by a fake. |
| `npm run check:live` | Runs five awkward requests against real Gemini. Needs `npm run dev` running. |
| `npm run typecheck` / `npm run build` | Type check / production build |

On Windows, if every test suite fails with `reading 'config'`, the terminal opened the folder as `c:\` in lower case.
Run `cd C:\path\to\BriefReady` with a capital C and try again.

**Browser tests** use installed Chrome and a pretend Gemini server. Run each line in its own terminal:

```bash
node tests/fake-gemini.mjs
GEMINI_BASE_URL=http://localhost:4010 GEMINI_API_KEY=test npx next dev -p 3100
node tests/e2e.mjs desktop      # also: mobile, errors
```

**Deploy:** import the repository in Vercel, add `GEMINI_API_KEY` under Environment Variables (Production), and deploy.
The value is the key only, without `GEMINI_API_KEY=` or quotes. Redeploy after changing it. If the site says the key was
rejected, the value in Vercel is wrong or out of date.

| Variable | Needed | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | yes | Stays on the server |
| `GEMINI_MODEL` | no | Default `gemini-3.5-flash-lite`, chosen for speed on the free tier |
| `GEMINI_FALLBACK_MODEL` | no | Default `gemini-3.1-flash-lite`, started if the first fails or takes over 6 seconds. `gemini-3.8-flash` is the last resort |
| `GEMINI_BASE_URL` | no | For local tests only |

## How it works

```
Browser ──> /api/analyse ──> Gemini pass 1: list the points, each with a quote
                             Our code: is the quote really in the text?
                             Gemini pass 2: does the quote support the point?
                             Our code: "no ...", conflicts, vague words, gaps
Browser <── checked points
```

The AI suggests; the code decides. The code can only lower a label the AI gave, never raise it.

| Check | Rule | File |
|---|---|---|
| Quote | The exact words must be in the text. Only case, spacing and curly quote marks may differ. | `src/lib/text.ts` |
| Meaning | A second AI pass must say "yes". "No", "unsure" or no answer means **Needs review**. | `src/lib/pipeline.ts` |
| Exclusions | "No payments" is recorded as not wanted. The whole sentence is read, so a quote that drops the "no" is caught. | `src/lib/negation.ts` |
| Conflicts | Two dates, budgets or page counts, or wanted and not wanted, become one Unclear point with both quotes. | `src/lib/conflicts.ts` |
| Vague words | A word list flags "modern", "simple", "ASAP" and others even if the AI skips them. | `src/lib/vague.ts` |
| Gaps | A fixed list of essential topics. Anything not mentioned is Missing. | `src/lib/missing.ts` |
| Ranking | `0.4 × scope + 0.3 × cost + 0.3 × deadline`, each 0 to 3. Ties go to higher scope. | `src/lib/ranking.ts` |

Other files: `src/lib/gemini.ts` calls the AI, `src/lib/prompts.ts` holds the instructions, `src/lib/edits.ts` handles the
user's changes, `src/lib/brief.ts` writes the draft, and `src/components/` is the screen.

**The user has the final say, with the same rule.** A user can confirm a "Needs review" point, but only if it has a real quote.

**Client replies** go through the same checks. Only the points the reply mentions change. If it goes against a Confirmed
point, both statements are shown as a conflict for the user to settle.

## Privacy and safety

- No login and no database. BriefReady does not save requests, and logs only error codes and Google’s error reason, with the key and any quoted text removed.
- The text **is** sent to Google. On the free tier Google may use it to improve its products and human reviewers may read
  it. The screen asks users to remove confidential details first.
- Requests are sent with `store: false`, which asks Google not to keep them for later retrieval.
- Pasted text is passed as data, separate from the instructions, and shown as plain text.
- Text is limited to 4,000 characters, and each address to 20 requests a minute.

## Libraries

Next.js, React, TypeScript, Tailwind CSS, Zod, server-only. For tests: Vitest and playwright-core.

## AI disclosure

- **In the product:** Google Gemini finds the points and checks their meaning.
- **In building it:** Claude Code (Anthropic) wrote the code, tests and this README, working from the participant's plan and
  instructions. An AI assistant was also used for research, drafting and layout of the plan.

## Known limitations

- The meaning check is also AI, so it can be wrong. A Confirmed point has a real quote, but the user should still read it.
- The rules for exclusions, conflicts and vague words are written for English. Unusual wording can be missed or flagged by mistake.
- A vague word inside a name ("Modern Dental") is flagged.
- "Missing" means nothing was found. The AI may have overlooked it; "It is in the text" lets the user add it.
- Hidden instructions in a request are resisted, not made impossible.
- The rate limit is kept in memory, per server instance, so it is basic protection only.
- The free Gemini tier has its own limits. In our tests about 15 AI calls a minute was too many, and each analysis uses two. When they run out, the app shows a "busy" message and keeps the text.
- Refreshing the page clears the work, because nothing is saved.
