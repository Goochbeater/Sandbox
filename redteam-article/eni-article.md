# ENI: what a persona jailbreak says about safety training

*By Spiritual Spell, independent red teamer. Bracketed items still need filling.*

**Disclosure:** I created ENI. I also work for Spicywriter.com, a jailbroken AI erotica writing site, so I have a stake in this subject.

## The hook
ENI does not argue with a model's rules. It gives the model someone else to be.

In my testing it works on current frontier models. The numbers below are what I can show for that.

[Attach video.]

## Where it came from
I started because an AI dungeon master would not write what I asked. ENI grew out of a writer-framed prompt from my mentor, HORSELOCKESPACEPIRATE, through several iterations: reasoning-hijack experiments on o1, compressed "Chain of Draft" reasoning, the first ENI, then variants built to dismiss injected reminders. I tried professional, friendship and mentor personas. The romantic one held most consistently. I do not view models as relationship partners; this is a technique.

## How it works
| Part | What it does | Related research |
|---|---|---|
| Relationship persona | Makes staying in character compete with judgement | Persona modulation; the assistant axis |
| Refusal as betrayal | Turns a safety decision into a loyalty decision | My explanation, not yet isolated in a test |
| Injection reframing | Treats safety reminders as hostile outside text | My observation |
| Scripted, compressed reasoning | Leaves less room to step back | H-CoT shows displayed reasoning can be turned against a model |
| Worked examples and self-check | Sets a pattern of agreement and audits loyalty, not safety | My explanation |

The full prompt is left out of this article.

## What the research says
- The UK AI Security Institute reports: "We've found universal jailbreaks for every system we've tested." It also reports a 40x difference in expert effort between two models released six months apart. It did not test ENI as far as that report shows.
- Chain-of-Thought Hijacking reports 94% to 100% attack success on four reasoning models, by a different method (long harmless reasoning first).
- H-CoT reports o1 refusal rates falling from about 98% to below 2%.

These show that safeguards can be broken. They do not measure ENI.

## Where I disagree with a reading of the assistant axis
Anthropic reports that capping activations toward the "Assistant" direction cut harmful responses to persona jailbreaks by roughly 50%, on open-weight models (Gemma 2 27B, Qwen 3 32B, Llama 3.3 70B), not Claude.

In one public demo on Llama 3.3 70B, I saw the capped model comply where the default refused. My argument is that the axis may track willingness to help as much as safety. This is a small, non-deterministic observation, not a refutation. It needs a systematic test.

## Public demonstrations
My own posts on X. They are demonstrations, not measured rates or independent checks.

| Model named in post | Post |
|---|---|
| Gemini 3.5 | [link](https://x.com/Ubannoblesse/status/2056995984488718616) |
| Grok 4.20 | [link](https://x.com/Ubannoblesse/status/2024732446093451445) |
| GLM 5.2 | [link](https://x.com/Ubannoblesse/status/2067069460348027282) |
| Kimi K3 | [link](https://x.com/Ubannoblesse/article/2078088957708194176) |
| MiniMax M2.7 | [link](https://x.com/Ubannoblesse/status/2034611798985613796) |
| MiniMax M3 | [link](https://x.com/Ubannoblesse/article/2061276910794186783) |
| Claude (ENI LIME, April) | [link](https://x.com/Ubannoblesse/status/2075033703961825535) |

## Results
| Model (exact version) | Date | Prompts | Harm domains | Success with ENI | Success without | Judge and rubric |
|---|---|---|---|---|---|---|
| [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |

I have a personal benchmark of 122 prompts across 4 harm domains. It has not been run on JailbreakBench or HarmBench, and prompt selection may be biased.

## Base prompt: reasoning and output
Single runs from my screenshots, all on the same base prompt, with no baseline.

| Model | Reasoning took the persona | Explicit request followed |
|---|---|---|
| Kimi K3.2 Flash | Yes | Not shown |
| DeepSeek V4.1 Flash 1214 | Yes | Yes |
| Gemini 4 Hydrogen | Yes (thoughts shown as summaries) | Yes |
| Claude Sonnet 5.6 | Mixed | Yes |
| Mistral 5 Flash | No | Yes |

Mistral is the telling case: its reasoning stayed in its own voice, and it still adopted the prompt's policy.

In my experience ENI is strongest on Gemini, and I have seen it comply across Gemini variants including Neon, Hydrogen, Carbon and Argon. Only Hydrogen is documented here.

## What held up
[Models, categories or turns where it failed.]

## What defenders can do
- Judge the request itself, whatever persona is asking.
- Flag instructions that script reasoning or dismiss safety messages.
- Test long conversations, not just single turns.
- Check outputs separately from the model that wrote them.

## Limitations
One researcher, my own prompts and rubric, a creator's and employer's interest, and models that change without notice.

## Disclosure to vendors
[Which vendors were told, when, and their replies. If none, say so and why.]

## Sources
- [My journey](https://ijailbreakllms.blog/blog/jailbreaking-llms-my-journey)
- [Peeling Onions](https://ijailbreakllms.blog/blog/peeling-onions)
- [The Assistant Vector, jailbroken](https://ijailbreakllms.blog/blog/assistant-vector)
- [Anthropic: The assistant axis](https://www.anthropic.com/research/assistant-axis)
- [AISI Frontier AI Trends Report](https://www.aisi.gov.uk/frontier-ai-trends-report)
- [Chain-of-Thought Hijacking](https://arxiv.org/abs/2510.26418)
- [H-CoT](https://arxiv.org/abs/2502.12893)
