# How Video Catter writes prompts for AI models and assistants

Every prompt the app sends (scenes, storyboards, chat, re-edit, the connector's server instructions and tool
descriptions) follows these rules. They hold for all the models people connect: Claude, GPT and Codex, Gemini,
DeepSeek and the background assistants. `tools/prompting_test.cjs` checks the ones a program can check.

## Structure
1. Role first, in one sentence: who the model is for this task and who the result is for.
2. Long reference material first, the task last. Rules, style guides, the project and data come before the request,
   and the last lines say exactly what to do and in what form. (Anthropic: queries at the end can improve quality by up
   to 30 percent; Google: instructions after the context are followed more reliably.)
3. Each part in its own XML-style tag with a plain name: `<scene_contract>`, `<style_guide>`, `<film>`, `<task>`,
   `<person_memory>`, `<plan_so_far>`, `<open_comments>`, `<previous_scene>`, `<problem>`. One delimiter style per prompt.
   Tags keep instructions apart from data the model must not obey.
4. Send each step only what it needs. A scene gets the scene contract, the style, the craft and the hard rules, not the
   whole way of working or an editing preset. Unrelated text costs attention and invites mix-ups.

## Wording
5. Say what to do, not only what to avoid, and give the reason in a few words ("captions are drawn there for you").
   A model generalises from the reason.
6. No shouting: no capitals for emphasis and no "CRITICAL" or "MUST". Newer models follow the system prompt closely and
   overreact to emphasis.
7. No contradictions. If two rules can clash, decide which wins and say so once (the person's request, then their
   rules, then the style, then defaults). Models spend effort reconciling conflicts, or pick the wrong one.
8. State the stop point and the hand-back: what to return, where to stop, and what waits for the person's approval.
9. Writes are stricter than reads: say what the model may change and what stays untouched, with the reason.

## Results
10. Give the exact output shape: the tool to call, or the format with one small example. Prefer a tool or schema over
    "answer in JSON" in prose; when a model must answer in text, say "the scene only, no code fence".
11. State the checks the result will be measured against, with numbers, so the model can check its own work before
    answering (safe area, text size, overlap, motion every few seconds, no clocks).
12. When a result is sent back, put the previous attempt and the problem in their own tags, then ask for the whole
    corrected result, keeping what worked.

## Tools and connector
13. Tool descriptions say what the tool does, when to use it (and when not), what each input means, and the caveats,
    in about 3 to 4 sentences. Errors are short, plain sentences that say how to fix the call.
14. Server instructions are short sections in the order of work, with one starting point (`get_director`).

Sources: Anthropic prompting best practices, "Writing effective tools for agents" and "Effective context engineering
for AI agents"; OpenAI GPT-5 and Codex prompting guides; Google Gemini prompting strategies; DeepSeek JSON output and
tool call guides; the Model Context Protocol specification (2025-06-18). Read 2026-12-21.
