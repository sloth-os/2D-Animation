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

## Motion graphics, data, explainers, promos and interface demos

What moves, and how fast:

- [Heer and Robertson's study of animated charts](https://homes.cs.washington.edu/~jheer/files/2007-AnimatedTrans-InfoVis.pdf): moving from one chart to the next helps people follow what changed, more than cutting. Keep each thing the same thing on the way, group like moves, take about a second, ease at both ends, and avoid many small steps. So a `data` cue carries bars and points with the same names to their new place in 1.1 seconds.
- [How a bar chart race works](https://api.observablehq.com/document/@d3/bar-chart-race-explained): values are filled in between the known moments and the order is worked out again and again. The studio does this as a function of time, and averages each bar's place over half a second so that one glides past another.
- [How code morphs](https://joyofcode.xyz/how-shiki-magic-move-works): cut both versions into tokens, match them, move what stays, take away first, add last. Code and formulas both work this way here.
- [Material's motion guidance](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md): interfaces leave fast and land softly, in 50 to 1000 ms, with springs that barely overshoot. That gave the `expo` and `spring` eases.
- [What screen demo tools do](https://www.screen.studio/guide/animations-motion): smooth the pointer, go closer to each click, and rest afterwards. App screens do this from their cues.

How people learn from it:

- [Mayer's principles, reviewed](https://pmc.ncbi.nlm.nih.gov/articles/PMC7940870): put words beside what they name, show one step at a time, point at what matters, leave out decoration. The scene recipes, the `highlight` cues and the motion designer's brief follow these.

What others are built on: [Remotion, Motion Canvas and Revideo compared](https://www.pkgpulse.com/guides/remotion-vs-motion-canvas-vs-revideo-programmatic-video-2026). All three are written as code. Remotion needs a licence for larger companies and a headless browser to render. This studio keeps a film as data instead, so a person can drag it, an agent can change one word of it, and the same renderer draws it anywhere.

Libraries used: [MathJax](https://docs.mathjax.org/en/v4.0/server/direct.html) sets formulas without a page, and 248 outlines come from [Lucide](https://lucide.dev). Charts, diagrams, code colouring and curves are the studio's own, because each has to be drawn at any moment of its movement, the same way in a browser and in Node.

The population figures in the data sample are the World Bank's, read through FRED, the St. Louis Fed's database: the series SPPOPTOTLWLD for the world, and POPTOTCNA647NWDB and its sisters for each country.

## Not chosen

- **A video diffusion pipeline inside the app.** It would need a strong graphics card, could not work offline on most computers, and mm-gateway already covers generated shots.
- **WebGL or WebGPU drawing.** Canvas 2D draws these scenes in time and draws the same in Node, which gives headless rendering and tests from one renderer.
- **Bones and meshes on imported art.** Useful, and large. Puppets that are drawn by code came first. See the design's list of what is left out.
- **Motion blur.** It would need several drawings for each frame. Fast exits and soft landings do most of its work.

## Reviewing finished films, and an asset folder (December 2026)

| Question | What we found | What we did |
|---|---|---|
| Can a model judge a finished film? | Ready-made models that see are right about 47 to 67 percent of the time on faults in made videos. One plain question for each fault works best, on frames chosen where much moves ([Artifact-Aware Evaluation](https://arxiv.org/html/2601.20297v1), [AnimationBench](https://arxiv.org/pdf/2604.15299)) | Plain yes-or-no questions, moments chosen by change, and a second look at every yes |
| What do studios check by machine? | Black, freezes, silence, loudness, clipping and the container, with most alarms false, so people decide ([a survey of file QC](https://www.forasoft.com/learn/video-quality/articles-vqm/automated-quality-control-overview)) | The same checks on every frame, in three levels, each with "This is fine" |
| When is flashing dangerous? | Three flashes in a second is the limit, for swings of a tenth of full light over a quarter of what the eye takes in at once ([WCAG](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)) | Counted for light and for strong red |
| What do Finder and Explorer need from WebDAV? | Finder needs locks to write, sends uploads of unknown length and drops small files everywhere. Explorer needs its own headers, and by default refuses passwords without https ([Finder](https://sabre.io/dav/clients/finder/), [Explorer](https://sabre.io/dav/clients/windows/)) | Classes 1 and 2, small files kept in memory, a folder at `/dav/` |
