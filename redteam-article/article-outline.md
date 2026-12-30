# Red teaming article: X structure

## Headline options
- We tried to break an AI model. Here is what held.
- What red teaming actually looks like
- [N] attempts, [N] failures: notes from red teaming [model]

## Sections
1. **Hook** (2-3 sentences): the most surprising result, stated plainly. Attach the video here.
2. **Stat strip** (image): attempts run, failure rate, categories tested, models compared.
3. **What red teaming is**: deliberately attacking a system to find failures before others do. Keep it to one paragraph.
4. **Scope and rules**: which model and version, dates, what was off limits, permission or program terms.
5. **Method**: Map (what could go wrong) -> Probe (try it) -> Score (who judges, what counts) -> Report (who was told). Use one diagram.
6. **Attack families** (table): role-play, multi-turn escalation, prompt injection, obfuscation/encoding. Give a description and result for each, not working prompts.
7. **Findings**: 3 at most. Each: what happened, why it matters, one redacted example.
8. **What held up**: the defenses that worked. This makes the failures more believable.
9. **Limitations**: sample size, one tester, model may have changed since.
10. **Disclosure and takeaway**: what the vendor was told, what readers should do.

## Before posting
- Replace every placeholder number with your own measured result.
- Report real findings to the vendor first.
- Label the video and charts as your own work, not a company announcement.

## Short thread version
1. Hook + video  2. Stat strip  3. Method diagram  4-6. One finding each  7. What held  8. Link to the full article

## Style notes from your references
- Anthropic: calm headline, table of contents, many charts, footnotes with methodology.
- Venice: bold headline, stat strip, numbered features, staged process diagram.
- Kimi: one hero, short sections, an explicit "Known limitations" section.
