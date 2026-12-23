# Research

What was looked at before building, what it says, and what the studio takes from it. Read in December 2026.

## How agents make animation

**AnimAgents** ([paper](https://arxiv.org/html/2511.17906v1)) studies pre-production with animators. A core agent coordinates four specialists, each with its own board, and the person approves what moves on. In a study with 16 creators it did better than a single agent on coordination, consistency and satisfaction.
*Taken:* a director who alone talks to the person, specialists who report only to the director, and a pause between stages where the person can change things.

**AniMaker** ([paper](https://arxiv.org/html/2506.10540v2)) splits story film making into director, photography, reviewer and post-production agents. Its reviewer judges a clip in the context of the ones around it, and that improved its own measure of quality by 14.6%.
*Taken:* a reviewer that looks at the whole film, returns a list of faults with fixes, and sends only those scenes back.

Both generate pixels. This studio's agents mostly build an editable scene instead: puppets, sets, keys and sound cues. That costs no media generation, works offline, keeps a character the same in every shot, and leaves the person something to edit. Generated material goes into the same scenes where it helps.

## Agent frameworks

| | What it is | Why or why not |
|---|---|---|
| [pi](https://github.com/earendil-works/pi) (`pi-agent-core`, `pi-ai`) | A small agent loop and one API over many model providers, MIT | **Chosen.** Runs in the browser, streams events, has a hook before each tool call for approvals, and talks to any OpenAI-style local server, which is what makes offline agents possible |
| LangGraph.js | Graphs of steps with saved state | Strong for long server workflows. More machinery than a crew of seven in a page needs |
| OpenAI Agents SDK | Handoffs, guardrails, tracing | Good handoffs, but built around one provider first |
| Mastra | A full server framework for agents | A server framework, and large. This app has to work with no server |
| Vercel AI SDK | Streaming and tool calls for web apps | Close in spirit. pi's agent loop already covered it |

pi gives one agent. The layer above it (who may delegate to whom, the production line, the limits) is about 250 lines in `src/agents/team.ts`. A framework for that would have been larger than the thing itself.

Background reading: [a comparison of TypeScript agent frameworks](https://dev.to/joeseifi/typescript-agent-frameworks-in-2026-loop-runtime-sandbox-2flm), one developer's opinion.

## mm-gateway

From its source and README:

- One contract for images, video, music and speech: `POST` answers `202` with a task, and the client polls it. ETags and `Retry-After` keep polling cheap.
- An `Idempotency-Key` makes a retry safe after a lost reply. It also returns the same failed task again, so trying again on purpose needs a new key.
- `/estimate` prices a request without making anything.
- It sends no CORS headers. A web page on another address cannot call it, so the studio needs a relay on its own address.
- Results are data URIs or addresses on a provider's site, which often refuse a page too. The relay fetches those, but only ones the gateway itself reported.
- It starts with no provider. Then nothing can be generated, and the app has to say so.

## MCP

- The [2026-07-28 specification](https://modelcontextprotocol.io/specification/2026-07-28) has no sessions: each request stands alone. Many clients still use the 2025 versions. The official TypeScript SDK's second version serves both.
- A local server must check `Origin`, and listen on this computer only, or any website could drive it.
- A page cannot accept connections. So the companion server holds the MCP address and passes each call to the open tab.
- [WebMCP](https://developer.chrome.com/docs/ai/webmcp/updates) lets a page offer tools to the browser's own agent. It is in an origin trial in Chrome, so the studio uses it where it exists and depends on it nowhere.

## Video in the browser

- [MDN's codec guide](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection): H.264 with AAC in MP4 plays most widely. AAC cannot be encoded in Firefox, or in Chrome on desktop Linux.
- [WebCodecs support](https://caniuse.com/webcodecs) is about 92% of use. Safari has the sound half from version 26. Firefox on Android has none.
- So the studio asks the browser what it can encode, picks the most playable, says which codecs a file will have, and falls back to recording the film as it plays.

## Not chosen

- **A video diffusion pipeline inside the app.** It would need a strong graphics card, could not work offline on most computers, and mm-gateway already covers generated shots.
- **WebGL or WebGPU drawing.** Canvas 2D draws these scenes in time and draws the same in Node, which gives headless rendering and tests from one renderer.
- **Bones and meshes on imported art.** Useful, and large. Puppets that are drawn by code came first. See the design's list of what is left out.
