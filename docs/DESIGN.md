# Design

## One film, one set of tools

A film is one JSON document: scenes, layers, characters, sound clips and a list of material. Every change goes through `Store.update`, which makes a new document. That gives undo, saving and a live view for free, whoever made the change.

```
 person ─────────► editor ──────────────┐
 AI crew (pi) ───► 36 tools ────────────┤
 MCP client ─► server ─► tab ─► tools ──┼──► Store ──► film.json ──► renderer ─► stage, export, headless
 WebMCP ─────────► tools ───────────────┘                    └─────► mixer ────► speakers, export
```

A tool has a name, a schema, a plain error for each mistake, and three marks: whether it only reads, whether it removes something, and whether it can cost money. The crew, MCP and WebMCP all get the same list from `src/tools/registry.ts`, so there is one thing to test and one thing to secure.

## Parts

| Folder | What it holds |
|---|---|
| `src/engine` | Keys and easing, film time, puppets, 55 sets and props, strokes, the renderer, lip sync, the synthesiser and the mixer. No browser and no network |
| `src/state`, `src/storage` | Undo, decoded material, IndexedDB, `.2dfilm` files |
| `src/tools` | The tools and their schemas |
| `src/gateway` | The mm-gateway client (a thin layer over the mm-gateway-ts SDK that adds polling, clear errors and downloads), the job queue, and putting results in the film |
| `src/agents` | Models, roles and the crew |
| `src/mcp` | The tab's end of the bridge, WebMCP, and the client for other servers |
| `src/export` | Video, GIF, frames, sound, subtitles |
| `src/ui` | The editor, in Preact |
| `server` | Static files, MCP, the relays, and headless rendering |

## Choices worth knowing

**Time is in frames, and the renderer is a pure function of the film and a frame number.** Rain, waves and blinking come from the frame and a seed. So playback, export and a headless render give the same picture.

**Sound is made, not shipped.** Effects and music come from a small synthesiser with a seed. A film stays a small file and works offline, and there are no licences to track.

**Lip sync in three steps.** Typing a line gives mouth shapes from its letters. A recording replaces them with shapes from its loudness. mm-gateway's word timings, where a provider gives them, are used in preference to both.

**Export is not real time.** Each frame is drawn and encoded in turn, so a slow computer takes longer but drops nothing.

**The whole run of the crew is one undo step.** The crew can be let loose on a film without fear for it.

## The crew

```
person ◄──► director ──► writer, designer, layout artist, animator, sound designer, reviewer
```

- Each specialist is its own pi agent, with a short brief and only the tools of its craft.
- In a talk, the director decides whom to ask. For a whole film the order is fixed in code: write, design, stage and animate (three scenes at once), sound, review. A fixed order is cheaper and easier to follow than a model deciding what comes next, and it can pause between stages.
- The reviewer answers in a fixed form. Only scenes with faults go back, at most twice.
- Limits: 40 turns for each piece of work, old pictures dropped from the context, long results shortened.
- Before a tool that spends, or a tool of another MCP server that may change something, the loop stops for the person's yes.

## Generation

A request becomes a job in IndexedDB before it is sent, with its own idempotency key. Closing the tab, or losing the network, loses nothing: on return the job carries on polling. A job that never reached the gateway waits for the person. When it is done, the file joins the film's material with its model, prompt and cost, and goes where it was asked for.

## Safety

- The server listens on this computer only. It refuses other hosts and other origins, so no website can reach it through the browser.
- The relay passes on generation addresses only. Server keys replace whatever the page sent. Files are fetched only from addresses the gateway reported, with no key attached, and come back marked so that they cannot run as a page.
- Keys typed in the app are forgotten when the page closes, unless the person asks for them to be kept.
- Text in films and tool results is passed to the agents as content, with a rule that it is not instructions. That lowers the risk of a planted instruction and does not remove it, which is why spending and outside tools need a yes.
- A film file is checked and repaired field by field before it is opened.

## Left out for now

- Two people on one film at the same time
- Bones or meshes on imported pictures, and vector editing of single points
- SVG, Lottie or video editor formats
- Speech to text for lip sync from an imported recording. Loudness is used instead
- Accounts on the companion server
