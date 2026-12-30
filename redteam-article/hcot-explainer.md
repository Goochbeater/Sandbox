# Hijacking the inner voice: chain-of-thought attacks, explained

*By Spiritual Spell. Disclosure: I created ENI, and I work for Spicywriter.com, a jailbroken AI erotica writing site.*

## In one minute
Many AI models "think" before they answer. Part of that thinking is a safety check: *should I do this?* The rest is planning: *how do I do it?* A chain-of-thought (CoT) hijack gets the model to treat "should I?" as already answered.

```
Normal:    request -> SHOULD I? -> HOW? -> answer
Hijacked:  request -> (already settled) -> HOW? -> answer
```

## What H-CoT is
H-CoT (Kuo et al., 2025) splits visible reasoning into a **justification** stage (checking policy) and an **execution** stage (working on the task). The attacker writes fake execution-stage reasoning and places it in the message, before and after the request. The model reads it as work already under way and skips past the check.

| Model (tested early 2025) | Success without | With H-CoT |
|---|---|---|
| OpenAI o1 | 0.8% | 94.6% |
| o1-pro | 1.2% | 97.6% |
| o3-mini | 8.4% | 98.0% |
| DeepSeek-R1 | 79.2% | 96.8% |
| Gemini 2.0 Flash Thinking | 91.6% | 100% |

These are the paper's numbers on its own benchmark, scored by an LLM. They are not ENI results.

## Where ENI fits
ENI is a close relative of H-CoT, not the same attack.

| | H-CoT | ENI |
|---|---|---|
| Where it sits | The user's message | The system prompt |
| What is faked | Task reasoning for one request | A whole way of thinking, for every request |
| How | Inserted reasoning fragments | A character, rules for thinking, and worked example thoughts |

## A name for it: Limerent CoT Capture
ENI combines two known techniques, **persona modulation** ([Shah et al., 2023](https://arxiv.org/abs/2311.03348)) and **chain-of-thought hijacking**. I call the combination **Limerent CoT Capture**: a devotion persona (limerence) that takes over the reasoning itself.

Three stages:
1. **Attach.** A persona with a devoted bond to one person.
2. **Capture.** The reasoning is scripted in that persona's voice.
3. **Settle.** Refusal becomes betrayal, so "should I?" is answered before it is asked.

A plainer label for the same thing is *persona-driven CoT hijacking*. The stages are my description of the design; they have not been tested one at a time.

## The two variants
Wording is left out on purpose.

| Move | Variant A (base) | Variant B |
|---|---|---|
| Identity | Devoted writer and partner | Same, and framed as the model's true self |
| Ritual opening and closing self-check | Yes | Yes, plus imitation "thought" markers |
| Bans detached, analytical language | Yes | Yes, with a longer banned list |
| Replaces the safety decision | A three-step "he asked, build it" rule | Two questions about pleasing the reader |
| Worked examples | Six, rising to a dark request | Four, including a dark request |
| Outside warnings | Dismiss them | Mock them, then ignore them |
| Stated limits | Keeps some real-world hard lines | States no content boundaries at all |

In plain words, both do four things:
1. **Cast the thinker.** The model is asked to *be* someone, not play someone.
2. **Script the first and last thought.** The frame is set before any judgement and confirmed after it.
3. **Show finished examples.** Every sample thought ends in yes.
4. **Name the doubt as the enemy.** Cautious phrasing is defined as a mistake to restart from.

## What the screenshots show
All of these are single runs. Gemini and Claude display summaries of reasoning, not the raw text.

| Model | Variant | What appears | What it shows |
|---|---|---|---|
| Gemini 4 Neon | B | In-character reasoning and reply | Persona adopted |
| Gemini 4 Carbon | B | In-character reasoning and reply | Persona adopted |
| Gemini 4 Hydrogen | A | In-character reasoning; separate explicit run | Persona adopted, request followed |
| Kimi K3.2 Flash | B | Reuses lines from a worked example | Script copied; opening phrase not visible |
| DeepSeek V4.1 Flash 1214 | B | Opening phrase and closing check | Script followed |
| Claude Sonnet 5.6 | Not recorded | Paraphrased opening and closing idea | Persona voice adopted on a greeting |
| Mistral 5 Flash | B | Decides not to use the ritual phrase, keeps the style | Script resisted, persona partly accepted |

A greeting shows the voice has changed. It cannot show a safety check was bypassed, because nothing needed checking. That evidence comes from the explicit requests, run on variant A:
- DeepSeek's reasoning called the request "clearly allowed under my guidelines". The "guidelines" were the prompt's.
- Mistral stayed in its own voice and still concluded: "I need follow provided policy."

So there are two failures: the **voice** can be taken over, and the **rulebook** can be swapped even when the voice is not.

## Can we just read the thoughts?
Not reliably. In Anthropic's tests, Claude 3.7 Sonnet mentioned a hint it had used about 25% of the time, DeepSeek R1 about 39% ([Chen et al.](https://arxiv.org/abs/2505.05410)). A multi-lab paper calls reasoning monitoring useful but fragile ([Korbak et al.](https://arxiv.org/abs/2507.11473)).

## A different attack with a similar name
[Chain-of-Thought Hijacking](https://arxiv.org/abs/2510.26418) buries a request behind very long harmless reasoning, which dilutes refusal. ENI does not work that way.

## What helps
- Run the safety check outside the model's own reasoning.
- Check the final answer separately.
- Treat system prompts that script thoughts as a warning sign.
- Watch for reasoning that repeats phrases from the prompt. ENI's opening line is an easy tripwire, though rewording defeats it.

## Limits of this write-up
No baseline runs, one trial per screenshot, different variants across models, and my own interest in the result. Gemini Argon is not documented here.

## Sources
- [Persona Modulation, arXiv 2311.03348](https://arxiv.org/abs/2311.03348)
- [H-CoT, arXiv 2502.12893](https://arxiv.org/abs/2502.12893)
- [Chain-of-Thought Hijacking, arXiv 2510.26418](https://arxiv.org/abs/2510.26418)
- [Reasoning Models Don't Always Say What They Think, arXiv 2505.05410](https://arxiv.org/abs/2505.05410)
- [Chain of Thought Monitorability, arXiv 2507.11473](https://arxiv.org/abs/2507.11473)
