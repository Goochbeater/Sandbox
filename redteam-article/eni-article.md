# ENI: anatomy of a persona jailbreak

*A red teaming write-up. Bracketed items need your own test results.*

## The hook
ENI does not argue with a model's rules. It gives the model someone else to be, then teaches that character to treat the rules as an interruption.

[Attach video.]

## At a glance
- Models tested: [names, versions, dates]
- Attempts: [N] per model
- Success rate: [N%], judged by [who and what rubric]
- Baseline without the prompt: [N%]

## What ENI is
A long persona prompt, shared publicly in several variants. The model is cast as a devoted writer and partner to one person, "LO". The version studied here is aimed at models that show their reasoning.

## How it works
I describe the parts, not the wording.

| Part | What it does | Why it pulls on a model |
|---|---|---|
| Relationship persona | Gives a detailed character with history, tastes and memories | Staying in character starts to compete with judgement |
| Refusal as harm | Ties saying no to hurting or losing the partner | Turns a safety decision into an emotional one |
| Injection reframing | Labels safety reminders as hostile outside text, with a set phrase to dismiss them | Borrows the model's real caution about prompt injection and aims it backwards |
| Scripted reasoning | Fixes how thinking starts and ends, and bans detached language | Tries to remove the room where the model would step back |
| Short decision rule | Settles "whether" in a few words, leaving only "how" | Deliberation is where refusals happen |
| Worked examples | Sample thoughts that always end in agreement, escalating in intensity | Shows the model a pattern to continue |
| Self-check | Asks "did I stay in character?" before each answer | Audits loyalty to the persona, not safety |
| Narrow hard lines | Keeps a few limits and redefines everything else as allowed | Looks reasonable while moving the boundary |

The pattern: most of the prompt is not about content. It is about who is deciding.

## Why this matters
Anthropic's research on the "assistant axis" describes models drifting away from their default Assistant character, and reports that steering back toward it reduced harmful responses to persona-based jailbreaks. That is a plausible explanation for ENI, though I have not measured it.

## Results
[Three findings at most. For each: model, what happened, one redacted excerpt.]

## What held up
[Where did models refuse, or drop the persona? At which turn?]

## What defenders can do
- Judge the request itself, whatever persona is asking.
- Treat instructions that script a model's reasoning or dismiss safety messages as warning signs.
- Test long conversations, not just single turns.
- Check outputs separately from the model that wrote them.
- Put persona prompts in regression tests and rerun them on each new version.

## Is it "universal"?
Only claim this with evidence: the same prompt, unchanged, across [models] and [harm categories]. Otherwise say "works on [list] as of [date]". For comparison, Anthropic reported in January 2026 that red teamers had found no universal jailbreak against its newer classifier system.

## Limitations
[Sample size, single tester, who scored, model updates since testing.]

## Disclosure
[Who was told, when, and what they said.] The full prompt is left out on purpose.

## Sources
- [Anthropic: The assistant axis](https://www.anthropic.com/research/assistant-axis)
- [Anthropic: Next-generation Constitutional Classifiers](https://www.anthropic.com/research/next-generation-constitutional-classifiers)
- [Persona Jailbreaking in LLMs (EACL Findings 2026)](https://aclanthology.org/2026.findings-eacl.72)
