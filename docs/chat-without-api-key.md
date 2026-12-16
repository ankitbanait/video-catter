# Chat with AI without an API key

Status on 13 Dec 2026, from the public pages listed at the end.

| Way | Who can use it | Allowed? |
| --- | --- | --- |
| Open in Claude, Codex or Antigravity (hand-off) | Everyone | Yes. The person chats in their own app; Video Catter is an MCP server it calls. |
| Claude Code on this Mac (local engine) | Dev build only | Fine for the owner's own use. Not cleared for an app given to others (see below). |
| Sign in with ChatGPT plan usage | After OpenAI approves | OpenAI's official route for apps. Paid apps must apply first. |
| Claude plan inside the app | After Anthropic agrees in writing | Not allowed by default. |

## Request to OpenAI (Sign in with ChatGPT)

Form: https://openai.com/form/sign-in-with-chatgpt-interest/

Answers to paste (edit as needed):

- **App:** Video Catter, a desktop video editor for macOS (and later Windows) that runs on the person's own computer. Nothing is hosted.
- **What we want:** let people use their own ChatGPT plan for the "Chat with AI" planner (idea, script, storyboard) and for editing their project, through the documented Codex app-server flow with our own registered client.
- **Users:** solo creators making short videos. Each person signs in with their own ChatGPT account; we never resell, pool or pay for usage.
- **Data:** chats and plans stay on the person's computer. Tokens are kept in the system keychain and are never sent to our servers (we have none).
- **Distribution:** free or paid download from our site; tell us which plan types are supported.

## Request to Anthropic (Claude plan in a desktop app)

Contact: https://www.anthropic.com/contact-sales

> Hello. We make Video Catter, a local desktop video editor. Our users already connect Claude Desktop and Claude Code to it as an MCP server, and that works within your terms.
>
> We would also like our in-app "Chat with AI" planner to be answered by the user's own, unmodified Claude Code, signed in by the user with their own Claude plan through your own sign-in flow. The app would start `claude -p` on the user's computer with no tools, read its answer, and never see, store or forward the user's credentials. We do not resell or pay for usage on anyone's behalf.
>
> Your legal and compliance page says third-party apps may not route requests through Free, Pro, Max or Ultra credentials, and that running Claude Code inside a product needs the Commercial Terms. Is the setup above permitted, and if so under which terms? If not, is there an approved way for a desktop app to let people use their Claude plan?

## What the app does today

- **Hand-off:** on Chat with AI, "Open in Claude / Antigravity / Codex" copies a starter message (the last message and the plan) and opens that app. The app must have Video Catter connected under Settings > Assistant apps (MCP).
- **Local engine (Dev build only):** src/ai/local-claude.cjs starts the user's Claude Code with `-p`, no tools, no MCP servers, no saved session, and a JSON schema for the answer. It removes ANTHROPIC_API_KEY from the environment so the plan, not a key, is used. Claude Code must be signed in once with `claude auth login`.

- **Re-edit (0.21):** the Review window sends comments without pasting in three ways: an assistant that is waiting in its chat (`wait_for_feedback`, every build), the person's own AI key (every build), or their own Claude Code (Dev build only, same rule as the local engine). Claude Code then gets no tools of its own, only the connector tools the comments need; rendering, importing and deleting projects are refused.

## Sources

- https://code.claude.com/docs/en/legal-and-compliance
- https://code.claude.com/docs/en/authentication
- https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan
- https://developers.openai.com/siwc/token-sharing-open-source
- https://github.com/openai/codex/discussions/8338
