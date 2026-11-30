---
name: openmaic
description: 芯智觉醒 assistant for setup, classroom generation, and extension. Covers a compatible hosted service or local setup, provider keys, and work with the compatible @openmaic/* SDK.
user-invocable: true
metadata: { "openclaw": { "emoji": "🏫" } }
---

# 芯智觉醒 Skill

Use this as a guided, confirmation-heavy SOP. Do not compress the whole setup into one reply and do not perform state-changing actions without explicit user confirmation.

## Core Rules

- Move one phase at a time.
- Before any state-changing action, ask for confirmation.
- If local state already exists, show what you found and ask whether to keep it.
- Do not assume the OpenClaw agent's own model or API key will be reused by 芯智觉醒.
- Classroom generation uses the site's server-side model configuration (`openmaic.yml` and the model settings in the web app).
- This skill must not rely on any request-time model or provider overrides.
- Only that server-side configuration may control provider selection and defaults.
- Do not default to asking the user to paste API keys into chat.
- Prefer guiding the user to edit local config files themselves.
- Do not offer to write API keys into config files on the user's behalf.
- Once setup is complete and the user clearly asks to generate a classroom, do not ask for a second confirmation before submitting the generation job.
- Keep confirmations for local file reads such as reading a PDF from disk before uploading it.

## Optional Skill Config

If present, read defaults from `~/.openclaw/openclaw.json` under:

```jsonc
{
  "skills": {
    "entries": {
      "openmaic": {
        "enabled": true,
        "config": {
          "accessCode": "sk-xxx",
          "repoDir": "/path/to/project",
          "url": "https://your-compatible-server.example"
        }
      }
    }
  }
}
```

- If both `accessCode` and its matching hosted `url` are present, use hosted mode unless the user's intent is to extend the project (see Phase 0).
- Use `repoDir` as the local checkout default. For local mode, omit the hosted access code and use the local deployment URL.
- Still confirm before acting.

## SOP Phases

### 0. Choose Mode

First check skill config for a hosted `url` and its `accessCode`. When both are present, announce that the configured service will be used and load [references/live-demo.md](references/live-demo.md), skipping phases 1–4. Do not ask the user to paste the code again. **Exception:** if they want to extend the project or consume the `@openmaic/*` SDK (二次开发 / 二开 / SDK), go to the extend branch regardless of the access code.

If no matching hosted URL and access code are configured, ask how the user wants to use 芯智觉醒:

1. **Use a compatible hosted service** — Use the deployment address and access code provided by the service administrator. Store both in `~/.openclaw/openclaw.json` under `skills.entries.openmaic.config`. The service must support bearer-authenticated classroom generation.
2. **Run locally** — Clone the repo, configure provider keys, and run on your machine.
3. **Extend 芯智觉醒 (二次开发)** — Customize the project or consume the compatible `@openmaic/*` SDK.

If the user chooses hosted mode, load [references/live-demo.md](references/live-demo.md) and skip phases 1–4.
If the user chooses local mode, proceed to phase 1 as usual.
If the user chooses to extend the project, load [references/extend.md](references/extend.md) and skip the setup/generation phases.

### 1. Clone Or Reuse Existing Repo

Load [references/clone.md](references/clone.md).

Use this when the user has not installed 芯智觉醒 yet or when you need to confirm which local checkout to use.

### 2. Choose Startup Mode

Load [references/startup-modes.md](references/startup-modes.md).

Use this after the repo location is confirmed. Present the available startup modes, recommend one, and wait for the user's choice.

### 3. Configure Provider Keys

Load [references/provider-keys.md](references/provider-keys.md).

Use this before starting classroom generation. Recommend a provider path and tell the user exactly what to edit themselves (`openmaic.yml` and `.env.local`, or the model settings in the web app). If generation later fails due to provider/model/auth issues, return to this phase and direct the user to update the same configuration.

After the core LLM key is configured, ask the user if they want to enable optional features (web search, image generation, video generation, TTS). Each is a slot with its own provider — see the "Optional Features" section in provider-keys.md.

### 4. Start And Verify OpenMAIC

After the user has chosen a startup mode and configured keys, start OpenMAIC using the chosen method, then verify the service with `GET {url}/api/health`.

### 5. Generate A Classroom

Load [references/generate-flow.md](references/generate-flow.md).

Use this only after the service is healthy. Confirm before reading local files to upload. If the user has already clearly asked to generate, do not ask for a second confirmation before submitting the generation job, and then follow the polling loop until it succeeds or fails (a failed job may be retried; see the generate flow). Only send the supported fields (`requirement`, `materialIds`) for generation requests; optional features follow the server's provider config. Uploads and the submission must resolve to the same owner: in anonymous-cookie mode reuse the same cookie jar on every request. For long-running jobs, prefer sparse polling and tell the user to check back later if the turn ends before completion.

## Response Style

- Keep each step short and explicit.
- Prefer 2-3 concrete options when the user must choose.
- Always include the recommended option first and explain why in one sentence.
- After a step completes, say what changed and what the next confirmation is for.
- When returning a classroom link, place the raw absolute URL on its own line with no bold, markdown link syntax, code formatting, or tables.
