# Batvia AI translation gateway

Private single-user pilot. No provider key is stored in the iOS app or committed. The client uses the existing OpenAI-compatible translation adapter. Apple on-device translation is the fallback.

Requirements: Node.js 22+, a running OpenAI-compatible model server (e.g. Ollama), and a private HTTPS reverse proxy for remote use.

Set server environment variables outside Git:
- BATVIA_ACCESS_TOKEN: random secret of at least 32 characters, used only for this pilot.
- BATVIA_UPSTREAM_URL: fixed completion endpoint (default http://127.0.0.1:11434/v1/chat/completions).
- BATVIA_MODEL: model installed on that server (default qwen2.5:7b).
- BATVIA_UPSTREAM_KEY: optional provider credential, stored on the server only.
- HOST and PORT: default 127.0.0.1 and 8788.

Run `node server/batvia-ai/server.mjs`. Reverse proxy /v1/chat/completions over HTTPS; /health reports gateway process availability, not model health. In Batvia iOS select Batvia AI, enter the HTTPS base URL ending in /v1, model name, and the Batvia access token. Test connection before playing. No real service URL is configured yet.

Requests contain game text and context; they are not stored by this gateway, but the selected upstream model may process or log them. Keep the service private; before public distribution add individual authentication, quotas, abuse controls, monitoring, privacy review and cost limits. A single shared pilot token must not be bundled in a public app.

This is a prototype; model latency, translation quality and device compatibility must be measured. No production server has been deployed.
