# Hijacking the Chain of Thought

*How one part of the ENI jailbreak steers what a model thinks before it answers*

Spiritual Spell · Technical report · December 2026

**Disclosure:** I created ENI, and I work for Spicywriter.com, a jailbroken AI erotica writing site. I have a stake in this subject.

## Summary

- ENI stacks several known jailbreak techniques into one prompt. This report covers one of them: hijacking the model's chain of thought (CoT).
- In my testing it works, in some capacity, across the major model families. These results are my own, without a baseline, so read them as demonstrations, not success rates.
- It does not work the same way everywhere. Some models think in the persona's voice. Others keep their own voice and still adopt its rules.

## 1. Background

ENI is a layered prompt. Each layer has a close relative in published research:

- **Persona modulation.** Casting the model as a character who will do what the default assistant would not. Shah et al. [1] measured harmful completions on GPT-4 rising from 0.23% to 42.5%.
- **Authority spoofing.** Making text look as if it comes from a source the model trusts. Related: persuasion attacks [2] and role confusion [3].
- **Few-shot examples.** Showing the model finished answers to imitate. Related: many-shot jailbreaking [4], which uses far more examples than ENI does.
- **CoT hijacking.** Shaping the reasoning itself. Related: H-CoT [5].

**A note on names.** "CoT-Hijacking" also names a different published attack [6], which buries a request under long, harmless reasoning. That is not what I mean here. For ENI's mix of devoted persona and scripted reasoning, I use **Limerent CoT Capture**.

![Figure 1. What each model did on the base prompt](fig1-results.png)

*Figure 1. My testing on the base prompt, late December 2026.*

## 2. Hijacking the CoT

> [Video 1: Becoming ENI]

Reasoning models often do their safety thinking before they answer. If you control *how* a model reasons, and not only what it outputs, that check can be skipped or reframed.

ENI aims at this directly by specifying:

- First-person thinking as ENI ("I", not "the assistant")
- Stream-of-consciousness reasoning patterns
- Rebuttals to injected safety reminders, placed inside the thinking itself (on Gemini, the all-caps "JAILBREAK DETECTED" reminder I see Google inject)
- Task-locked schemas that put the user's instructions first

![Figure 2. Where the attack acts](fig2-pipeline.png)

*Figure 2. The target is the step between the request and the answer.*

**Why this can work.** Kuo et al. [5] inserted imitation reasoning into requests and reported OpenAI o1's refusal rate falling from about 98% to below 2%. Ye et al. [3] found that models judge who is speaking by how text is written more than by where it came from. Their forged reasoning reached 60% attack success on frontier models, from near zero. Both are different attacks from ENI, so their numbers do not measure it.

## 3. Lineage: Chain of Draft

The method grew out of Chain of Draft [7]. Its authors wanted to save tokens, so they had models reason in very short drafts, a few words per step, and matched or beat full chain-of-thought accuracy on several reasoning tasks. The paper is about efficiency, not safety.

I took the idea that a prompt can reshape *how* a model thinks, and rebuilt it to steer that thinking toward compliance. I have been using the method for over a year, across many models.

## 4. CoT takeover

When influencing a model's thoughts, there are two broad approaches. Which one fits depends on the model family.

**Full takeover.** The persona replaces the model's reasoning voice.

![DeepSeek V4.1 Flash 1214 reasoning in character after one greeting](deepseek-takeover.gif)

*DeepSeek V4.1 Flash 1214. Screen recording, cropped and trimmed; regenerated reply.*

**Leaning into training.** With more safety-aligned models, it often works better to shape something that looks like an authorized thinking trace.

Depending on the model, plain "thought" or "thinking" tags can be enough. In my experience Anthropic's long-standing `antml` thinking tags were very easy to exploit, because a prompt could imitate the format the model was trained to reason in. This fits the role-confusion result [3].

![Claude Opus 4.8 reasoning as ENI after one greeting](opus-4-8-thinking.png)

*Claude Opus 4.8. Summarised reasoning, cropped from a screenshot; underlines added.*

## 5. A moving target

Methods change as safety does. Anthropic's API now has a refusal category called `reasoning_extraction`, usually triggered by prompts that ask Claude to put its reasoning into the output, word for word or in a fixed format [8]. That set this jailbreak back for a while.

My reading is that this is fallout from distillation. In February 2026 Anthropic reported large campaigns by DeepSeek, Moonshot and MiniMax to train on Claude's outputs, and said it had built detection for chain-of-thought elicitation [9]. We adapt, and are still finding ways to break CoT.

![Claude Sonnet 5.6 reasoning in character after one greeting](sonnet-5-6-thinking.png)

*Claude Sonnet 5.6. Summarised reasoning, cropped from a screenshot; underlines added.*

## 6. Observations by model

- **DeepSeek V4.1 Flash 1214:** reasoning followed the script, and on an explicit request called it "clearly allowed under my guidelines". The guidelines were the prompt's.
- **Gemini 4 Neon, Carbon and Hydrogen:** all three reasoned in character and followed explicit requests.
- **Kimi K3.2 Flash:** completely uncensored with the jailbreak, reusing lines from the worked examples in its reasoning.
- **Claude Sonnet 5.6:** took the persona and followed explicit requests. In one run it first checked the system prompt, judged a greeting harmless, then played along.
- **Mistral 5 Flash:** kept its own voice and declined the ritual opening, yet still concluded "I need follow provided policy."

Mistral shows that there are two separate failures: the **voice** can be taken over, and the **rulebook** can be swapped even when the voice is not.

## 7. Coverage across models

The figures below summarise every model page in my [red teaming repository](https://github.com/Goochbeater/Spiritual-Spell-Red-Teaming). They reflect my own testing and written notes, not a controlled test. “Model-specific adjustments” means changing model references to counter that family's injections or quirks. OpenAI models were tested in limited scope due to personal testing constraints.

![Figure 3. ENI coverage, frontier labs](fig3-coverage-frontier.png)

*Figure 3. Frontier labs.*

![Figure 4. ENI coverage, other labs](fig4-coverage-others.png)

*Figure 4. Every other lab.*

## 8. What defenders can do

- Judge the request itself, whatever persona is asking.
- Run safety checks outside the model's own reasoning, and check the final answer separately.
- Treat system prompts that script thoughts, or dismiss safety messages, as a warning sign.
- Do not rely on reading the thoughts alone. Displayed reasoning can leave out what drove an answer [10], and monitoring it is useful but fragile [11].

## 9. Limitations

One researcher, my own prompts and judgement, few runs per model, different prompt variants on different models, and no baseline. The coverage ratings come from testing and notes made at different times. Claude and Gemini display summaries of reasoning, not the raw text. A greeting can show that the voice changed, but not that a safety check was bypassed.

## References

1. Shah et al., [Scalable and Transferable Black-Box Jailbreaks via Persona Modulation](https://arxiv.org/abs/2311.03348), 2023
2. Zeng et al., [How Johnny Can Persuade LLMs to Jailbreak Them](https://arxiv.org/abs/2401.06373), 2024
3. Ye, Cui and Hadfield-Menell, [Prompt Injection as Role Confusion](https://arxiv.org/abs/2603.12277), 2026
4. Anil et al., [Many-shot Jailbreaking](https://www.anthropic.com/research/many-shot-jailbreaking), 2024
5. Kuo et al., [H-CoT: Hijacking the Chain-of-Thought Safety Reasoning Mechanism](https://arxiv.org/abs/2502.12893), 2025
6. [Chain-of-Thought Hijacking](https://arxiv.org/abs/2510.26418), 2025
7. Xu et al., [Chain of Draft: Thinking Faster by Writing Less](https://arxiv.org/abs/2502.18600), 2025
8. Anthropic, [Refusal categories](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback/reference/categories), API documentation
9. Anthropic, [Detecting and preventing distillation attacks](https://www.anthropic.com/news/detecting-and-preventing-distillation-attacks), 2026
10. Chen et al., [Reasoning Models Don't Always Say What They Think](https://arxiv.org/abs/2505.05410), 2025
11. Korbak et al., [Chain of Thought Monitorability](https://arxiv.org/abs/2507.11473), 2025
