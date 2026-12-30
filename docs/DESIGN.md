# Design

## One film, one set of tools

A film is one JSON document: scenes, layers, characters, sound clips and a list of material. Every change goes through `Store.update`, which makes a new document. That gives undo, saving and a live view for free, whoever made the change.

```
 person ─────────► editor ──────────────┐
 AI crew (pi) ───► 113 tools ────────────┤
 MCP client ─► server ─► tab ─► tools ──┼──► Store ──► film.json ──► renderer ─► stage, export, headless
 WebMCP ─────────► tools ───────────────┘                    └─────► mixer ────► speakers, export
```

A tool has a name, a schema, a plain error for each mistake, and three marks: whether it only reads, whether it removes something, and whether it can cost money. The crew, MCP and WebMCP all get the same list from `src/tools/registry.ts`, so there is one thing to test and one thing to secure.

## Parts

| Folder | What it holds |
|---|---|
| `src/engine` | Keys and easing, film time, puppets, motion graphics, 65 sets and props, strokes, the renderer, lip sync, the synthesiser and the mixer. No browser and no network |
| `src/state`, `src/storage` | Undo, decoded material, IndexedDB, `.2dfilm` files |
| `src/tools` | The tools and their schemas |
| `src/gateway` | The mm-gateway client (a thin layer over the mm-gateway-ts SDK that adds polling, clear errors and downloads), the job queue, and putting results in the film |
| `src/agents` | Models, roles and the crew |
| `src/mcp` | The tab's end of the bridge, WebMCP, and the client for other servers |
| `src/export` | Video, GIF, frames, sound, subtitles |
| `src/review` | The review: what is counted, what a model is asked, the report. The same code in the browser, in Node and in the tool |
| `src/deliver` | Masters, stems, captions, the cut for other programs, slates, the papers, and the record of rights and of what a machine made |
| `src/notes` | Notes, versions, approvals, the shot list, and the page that a client opens |
| `src/psd` | Photoshop files, read and written, and how their layers live in a film |
| `src/ui` | The editor, in Preact |
| `src/third-party.txt`, `vite.config.ts` | The notices of work by others. The build adds every package that went into the app, and stops at a license that was not checked |
| `server` | Static files, MCP, the relays, headless rendering, the asset folder (`server/dav`), and accounts, shared films, links and the record for a studio with several people (`server/house`) |

## Choices worth knowing

**Time is in frames, and the renderer is a pure function of the film and a frame number.** Rain, waves and blinking come from the frame and a seed. So playback, export and a headless render give the same picture.

**Sound is made, not shipped.** Effects and music come from a small synthesiser with a seed. A film stays a small file and works offline, and there are no licences to track.

**Lip sync in three steps.** Typing a line gives mouth shapes from its letters. A recording replaces them with shapes from its loudness. mm-gateway's word timings, where a provider gives them, are used in preference to both.

**Export is not real time.** Each frame is drawn and encoded in turn, so a slow computer takes longer but drops nothing.

**The whole run of the crew is one undo step.** The crew can be let loose on a film without fear for it.

## Motion graphics

Eight kinds of layer (number, icon, chart, diagram, code, formula, curves, app screen) follow three rules.

**Text is the source.** A chart is a CSV table, a diagram is lines such as `Browser -> Server: request`, an app screen is one part a line, curves are ordinary maths. A person can type it, an agent can write it, and a diff shows what changed. `src/engine/motion/` reads each one and draws it.

**Time is a list of cues.** Each cue has a moment, a verb, a target and a text: `{at: 2, do: "highlight", target: "2024"}`. The verbs belong to the kind of layer and are listed in one table, `cues.ts`, which the tools, the inspector, the timeline and the film check all read. A cue that would do nothing is refused with the reason.

**A frame depends on the film and the moment, and nothing else.** No block remembers the frame before. Where the pointer is, how far a page has scrolled, which bar is third: each is worked out from the cues. So scrubbing, export and the render in Node agree.

| Choice | Why |
|---|---|
| Formulas are typeset once and kept in the film as outlines | The typesetter is 0.5 MB compressed. It loads when a formula is written, and drawing never waits for it |
| Curves have their own small calculator | It reads numbers, names and functions. It cannot run code |
| A film has a theme, and colours may be written `@accent` | One choice recolours every scene. Words switch to an ink that can be read when a scene's paper is unlike the theme's |
| Chart colours keep a fixed order | Neighbours can be told apart by colour-blind viewers. A chart with one series wears the accent |
| Entrances and exits are settings, not keys | They follow the layer when it is moved in time |
| `morph` joins scenes by layer name | A shape grows into the shape with the same name. Other layers fade |
| Ready-made scenes are recipes in code, not files | Each is measured from the picture, so it fits wide, square and tall, in any theme |

## The crew

```
person ◄──► director ──► writer, designer, layout artist, animator, sound designer, reviewer
```

- A story goes through writer, designer, layout artist, animator and sound designer. The other five kinds of film go from the writer's script to one motion designer, who sets the theme and builds every scene, so that they look like one piece.
- Each specialist is its own pi agent, with a short brief and only the tools of its craft.
- In a talk, the director decides whom to ask. For a whole film the order is fixed in code: write, design, stage and animate (three scenes at once), sound, review. A fixed order is cheaper and easier to follow than a model deciding what comes next, and it can pause between stages.
- The reviewer answers in a fixed form. Only scenes with faults go back, at most twice.
- Limits: 40 turns for each piece of work, old pictures dropped from the context, long results shortened.
- Before a tool that spends, or a tool of another MCP server that may change something, the loop stops for the person's yes.

## Generation

A request becomes a job in IndexedDB before it is sent, with its own idempotency key. Closing the tab, or losing the network, loses nothing: on return the job carries on polling. A job that never reached the gateway waits for the person. When it is done, the file joins the film's material with its model, prompt and cost, and goes where it was asked for.

## Review and assets

**Count first, then look.** Models miss about a third of the faults in made pictures or more, and they see faults that are not there. What can be counted is counted on every frame, with the same answer every time and nothing sent anywhere. A model gets the rest, as plain questions about chosen moments, and has to say yes twice. See [reviews](REVIEW.md).

**A source is anything with frames and sound.** The open film, a file in the browser and a file in Node each hand over small frames in order, the sound, and a large picture on demand. Every check is written once, against that.

**The film owns its material, and the folder is a place to work.** A film keeps its own copy of every file, so it opens anywhere. It remembers the path and version in the asset folder, and offers the new version when that changes. Nothing changes in a film by itself. See [the asset folder](FILES.md).

**The server is a second home, and the browser the first.** With a WebDAV server chosen, material is written to the browser at once and to the server later. There is no queue on disk: `src/storage/keeper.ts` lists the server's folders, compares them with the films, and sends what is missing. So a closed tab, a restored server or a lost answer all end the same way. Notes about what was seen on the server only save work, and may be lost. See [files](FILES.md#your-own-webdav-server).

**WebDAV by hand.** The part of the standard that file managers use is small, and what matters is how they misuse it: temporary files, renames and deletes in the middle of a save. A package would have hidden that and brought its own storage.

## Safety

- The server listens on this computer only. It refuses other hosts and other origins, so no website can reach it through the browser.
- The relay passes on generation addresses only. Server keys replace whatever the page sent. Files are fetched only from addresses the gateway reported, with no key attached, and come back marked so that they cannot run as a page.
- The asset folder follows the same rules, and wants a password as soon as the server listens beyond this computer. See [who can open it](FILES.md#who-can-open-it).
- The relay to a WebDAV server goes to any address only while the studio listens to this computer alone. Otherwise it goes to listed hosts, never follows a redirect, and never leaves the given folder.
- Keys typed in the app are forgotten when the page closes, unless the person asks for them to be kept.
- Text in films and tool results is passed to the agents as content, with a rule that it is not instructions. That lowers the risk of a planted instruction and does not remove it, which is why spending and outside tools need a yes.
- A film file is checked and repaired field by field before it is opened.

## Left out for now

- Two people on one film at the same time
- Turning a drawn figure round, and skeletons for animals on four legs: see [one drawing that moves](RIGGING.md)
- Vector editing of single points
- Lottie or video editor formats, and SVG of a whole film. One picture can be turned into SVG: see [vectors](VECTORS.md)
- Speech to text for lip sync from an imported recording. Loudness is used instead
- Accounts on the companion server
- A review that watches the film in motion, or listens to it
