# Hosted Service Mode

Use this when the user has a compatible hosted deployment and a bearer access code for that deployment.

## Access Code Setup

1. Read `url` and `accessCode` from `~/.openclaw/openclaw.json` → `skills.entries.openmaic.config`.
2. If both are set for the same deployment, use the configured URL as `BASE_URL`. Do not ask the user to paste the code into chat.
3. If not found, tell the user how to get an access code and where to put it:
   - Obtain the hosted URL and its access code from the service administrator.
   - Add it to the config file: edit `~/.openclaw/openclaw.json` and set `skills.entries.openmaic.config.accessCode` to your access code.
   Wait for the user to confirm before continuing. Do not ask them to paste the code in chat.
4. Verify connectivity: `GET <BASE_URL>/api/health` with `Authorization: Bearer <access-code>`
   - On success: confirm connection and proceed to generation.
   - On failure (401): check that the code belongs to that deployment and ask the user to update the local config file.
   - On failure (network): suggest checking network or trying local mode.

## Generating a Classroom

Follow the same generation flow as [generate-flow.md](generate-flow.md) with these differences:

- **Base URL**: the configured hosted `url`
- **Authorization**: Include header `Authorization: Bearer <access-code>` on all API requests
- **Classroom URL**: `<BASE_URL>/classroom/{id}`

### Hosted Service Capabilities

Optional features (web search, image and video generation, TTS) follow the hosted server's configuration. Query `GET /api/generate-classroom/capabilities` on the configured deployment (with the auth header). Upload local files with `POST /api/materials` and pass the returned IDs as `materialIds`, then delete them after the job finishes, as in [generate-flow.md](generate-flow.md). Send the same `Authorization` header on every request of the flow. If the capabilities endpoint answers `404`, confirm that the deployment supports this contract.

## Quota

- The hosted deployment determines quota. If it returns `Daily quota exhausted`, report that response and refer to the deployment's quota settings.

## Error Handling

| HTTP Status | Meaning | Action |
|-------------|---------|--------|
| 401 | Invalid access code | Check the configured deployment and access code |
| 403 | Quota exhausted | Report the deployment's quota response |
| 500 | Server error | Suggest retrying later or switching to local mode |
