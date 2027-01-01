# 2D Animation Studio

Make 2D films in a web browser: animated stories, motion graphics, data stories, science and tech explainers, product promos and app demos. Draw, stage puppets, build charts and diagrams, add voices and music, and export an MP4. It works offline. AI agents can work on the film with you, from inside the app or over MCP, and [mm-gateway](https://github.com/sloth-os/mm-gateway) can make pictures, video, music and voices for it.

**Try it:** <https://sloth-os.github.io/2D-Animation/>. Open one of the samples, press **Film** to watch it, then take it apart.

## Run it

You need Node 22.19 or newer.

```bash
npm install
npm run build
npm start
```

Then open <http://localhost:5178>. This starts the companion server, which adds MCP and the link to mm-gateway. The public site above is the same app without that server.

Or run it in Docker, with mm-gateway beside it. The images are for Intel and AMD processors (amd64) and ARM ones (arm64):

```bash
docker compose up
```

The studio alone, and a film rendered to video with nothing installed:

```bash
docker run --rm -p 127.0.0.1:5178:5178 ghcr.io/sloth-os/2d-animation
docker run --rm -v "$PWD:/films" ghcr.io/sloth-os/2d-animation render my.2dfilm my.mp4 1080
```

`render` draws a longer film with up to four at a time, as many as your computer has room for.

The studio answers only when it is opened as `localhost`. For another name, set `STUDIO_ALLOWED_HOSTS`.

For development, `npm run dev` serves the app and the server together with live reload, and `npm run check` runs the type check, the tests and the build.

## What works where

| | Offline | Needs |
|---|---|---|
| Drawing, characters, sets, weather, text, camera | Yes | |
| Frame by frame drawing: lines that can be changed, brushes, a paint bucket, palettes, in-between drawings, a timing sheet, scans turned into lines | Yes | |
| Keyframes, curves, groups, masks, effects, bones, lip sync | Yes | |
| Motion graphics: charts, diagrams, code, formulas, curves, app screens, themes, 17 ready-made scenes | Yes | |
| Physics: solid things, water, sand, jelly, smoke, breaking, chosen endings | Yes | |
| Sound effects, music and microphone recording | Yes | |
| Saving, film files, MP4, WebM, GIF, PNG frames, WAV, SRT | Yes | A browser with WebCodecs for fast video export |
| AI crew | With a model on your own computer | Ollama, LM Studio or similar, or a hosted model with your key |
| Review of a finished film: every measured check | Yes | A model that sees pictures, for the part that looks |
| Asset folder for other programs (WebDAV) | Yes | The companion server |
| Material saved on your own WebDAV server | Waits, and catches up | A WebDAV folder, and mostly the companion server |
| MCP clients | Yes, on your own computer | The companion server |
| Generated pictures, video, music and voices | No | A running mm-gateway with a provider set up in it |

The app keeps itself on the device after the first visit. Films are kept in the browser's own storage, so save a `.2dfilm` file of anything you care about.

Nothing pretends to be generated. When mm-gateway is out of reach, the app says so, keeps the request, and starts it only when you press Start. Generated material carries a badge and remembers its model and prompt.

## Make a film by hand

1. Pick a set and objects in the **Library**, and drag them on the stage.
2. Make a character and click it to put it in the scene. Move along the timeline and choose what it does and feels from there on.
3. Turn on **Auto key**, go to a later frame and move something. It travels there. Or pick a pen and draw, go on a few frames, press N and draw again.
4. Under **Sound**, type a line. The mouth follows the words. Then record it with the microphone.
5. Add scenes, choose how each one comes in, and press **Film**.
6. Press **Export**, or **Production** when it goes to a client.

## Draw frame by frame

1. Pick a pen and draw. **Steady** takes the shake out, and a brush leaves its grain. With **Change lines** (L) you pull a line, thicken it, draw over a part of it or cut off what sticks out.
2. Start a **palette** and pour paint with the **bucket** (G). It closes gaps up to the size you choose, and the paint follows when a line changes. Change a pot, and every drawing changes; give a scene its own light, and only that scene does.
3. Go on a few frames, press **N** and draw the next pose. **Make between** draws what lies between the two as lines you can change. **Paint like this one** colours them all.
4. Open the **Sheet** to time drawings: on ones or twos, held, repeated, there and back. Type a drawing's number to show it again. Sheets go out and come back as XDTS, and print on paper.
5. Drew on paper? **Bring in scans** turns the pages into lines, without the paper.
6. **Goes with** hangs a hand on an arm, **Is cut by** shows a layer only inside another, and effects add glow, shadow sides, lit edges, outlines and more. **Bend** gives a drawing a spine. **Keep this pose** remembers how a figure stands, for every figure built alike, and **Keep for other films** puts it in your Library.

How it works, how it compares with the leading tools, and what it cannot do yet: [docs/CORE.md](docs/CORE.md).

## Make motion graphics, data stories, explainers, promos and demos

Under **Films**, open a sample of the kind you want, or choose **Motion graphics** to start from a ready-made scene. Each fits a wide, square or tall picture. Then:

1. Pick a **theme** in the scene's panel. Everything follows its colours, and you can put in your own.
2. Click a chart, diagram, code window, formula, curve or app screen and change its text. A chart is a table you can paste from a spreadsheet. A diagram is one line for each arrow.
3. Under **What happens**, add what changes over time, at the playhead. A chart moves to a new table, a formula turns into the next one, code changes while the lines that stay glide along, and a pointer taps and types in an app screen.
4. Choose how each layer **arrives and leaves**.

| Kind of video | What it is built from |
|---|---|
| Motion graphics | Moving words, shapes that grow into each other, icons drawn by a pen, ten moving backgrounds, entrances, exits and eight ways between scenes |
| Data visualization | Columns, bars, stacked, lines, area, scatter, pie, donut and a race over time, with highlights, notes and sources |
| Science and tech explainers | Diagrams with pulses along the arrows, code that changes, handwritten formulas, curves with points and tangents, terminals |
| Product promos | Features beside a device, cards, big numbers, logo and end card, wide or tall |
| App demos | Pages written as text or your own screenshots, in a browser, laptop, tablet or phone, used by a pointer |

What the blocks look like as text:

```text
Browser (globe) -> Server (server): request
Server --> Cache (zap) | 1 ms
```

```text
brand: Acme
title: Good morning, Ada
stats: Revenue = $48,200 (+12%) | Orders = 1,204
toggle: Email alerts = off
button: Save | Cancel
```

## Direct a film with a script

[The Town Musicians of Bremen](films/bremen/film.ts) is a whole tale of almost six minutes, made with the studio's tools: 19 scenes, eight speaking parts, 12 painted sets and two tunes. Open it under **Films** and take it apart, or build it yourself:

```bash
node films/bremen/film.ts --render bremen.mp4
```

The script writes each scene in story order. Lines follow one another, and what the characters do hangs on the lines, so the film keeps its timing whatever voice speaks. The generated voices, pictures and music are in [films/bremen/material](films/bremen/material) with their models, prompts and prices, so building the film again costs nothing. After a change to a line or a set, `--make` makes only what changed, through the mm-gateway in `MM_GATEWAY_URL` and `MM_GATEWAY_KEY`. The **Film material** workflow does the same on GitHub with the `ci` environment. It costs money, so it only runs when somebody starts it.

[A second cut](films/bremen/cut.ts) of the same film has a camera that cuts to whoever speaks, and to whom the storyteller names. Open **The Town Musicians of Bremen, new cut** to compare, or run `node films/bremen/cut.ts --render cut.mp4`.

### Animate with drawings

[The Last Bamboo](films/pandas/STORY.md) is a five-minute fight of two pandas in the way of drawn action films. No video model takes part. An image model draws the key poses, each one from the pose before, so the place and the fighters stay the same. All movement comes from the studio:

- **Poses:** `set_poses` says which drawing is up when, on twos or threes, held or in a cycle.
- **Camera:** pushes, whips, zooms and shaking, with blur in the direction of the move.
- **Blows:** speed lines, sparks, shock rings, debris, two frames of ink and one negative frame, under **Action and impact** in the editor.
- **Time:** freezes and slow motion with `time_video` for clips, or a longer pose for drawings.
- **Vectors:** `vectorize`, or **Turn into vectors** beside a picture in the editor, redraws a picture as shapes. It stays crisp in close-ups and 4K, and can be saved as SVG. It works offline and costs nothing. [What it does for cost, speed and quality](docs/VECTORS.md).
- **More drawings for the money:** four poses on one paid picture, cut apart and laid over each other. [Eleven blows of the film](docs/VECTORS.md#ten-more-blows) are drawn this way, with about six drawings a second.
- **One drawing that moves:** see below.
- **Score:** [score.ts](films/pandas/score.ts) plays drums, strings, a flute, a choir and a piano by arithmetic, laid out on the cuts.

```bash
git fetch origin material/pandas && git restore --source FETCH_HEAD -- films/pandas/material
node films/pandas/film.ts --render bamboo.mp4
```

The drawings are too many for the main branch, so they live on `material/pandas`. The **Film material** workflow can make them in rounds: it draws a few shots, waits until somebody has looked and said what to draw again ([rounds.sh](films/rounds.sh)), and goes on.

### Bring one drawing to life

![Three figures, one drawing each](docs/puppets.webp)

Place a drawing of a whole figure and press **Bring to life**. The studio finds its joints, cuts it along its lines, and lets it wave, talk, walk, dance or do any of 25 acts. Drag a hand to pose it, or copy a movement from a video. When both eyes show, its head turns, it looks about and its face acts: drag its nose, or pick a mood. A weight brush corrects what bends badly. When the acting needs more than one drawing, give the picture several key poses under **Drawings**: each is [bent into the next](docs/BETWEEN.md), so no drawings in between are needed. [The Snowflake](films/sneeze/film.ts), a sample in the studio, is ten seconds from eight drawings. It all runs on your device and costs nothing, so an image model is asked once for a figure, not once for each gesture. Open **Three still drawings** under **Films** to take one apart. Agents have `rig_picture`, `direct_puppet`, `pose_puppet`, `act_face`, `adjust_rig`, `paint_weights` and `copy_motion`.

```bash
node films/puppets/film.ts puppets.mp4
```

[How it works, what it saves and where it fails](docs/RIGGING.md).

### One set of a character

![Sammy and Roise together, from their two sets](docs/sets-both.webp)

For a character that comes back in many scenes, have the views, heads and hands drawn once. `make_set` fits them together, and `place_set` puts the character on any stage, where it turns all round, changes its face and hands, walks, waves and sits. Sammy's set cost $0.41 and Roise's $0.47. The 31 seconds of [Sammy's film](films/cast/play.ts) and the 28 seconds of [the film with both](films/cast/both.ts) cost nothing more. Open **One set of Sammy** or **Two sets, one evening** under **Films** to take them apart.

```bash
node films/cast/play.ts --render sammy.mp4
node films/cast/both.ts --render both.mp4
```

[How to make a set, what it saves and where it falls short](docs/SETS.md).

**Characters of the cast can be drawn too**, for two pictures each: eight heads with different faces, and a body with an arm and a leg. The studio cuts them apart and lays them on the bones of the built-in puppet, so they walk, sit, hold things and speak in every scene like any other character, and nothing has to be drawn again. An agent does it with `draw_character`, or with `dress_character` from sheets that you have. When the crew makes a film, tick **Have the characters and things drawn too**. It works for people, robots and animals that go upright.

**Things can be drawn too**: chairs, tables, beds, presents, lamps, lanterns, campfires, rocks, trees, houses and more, up to eight in one picture. The studio cuts them apart and fits each into the place of the built-in one, in every scene. So people still hold them and sit on them, a lamp still goes out and on, since it is drawn both ways, and a drawn flame still burns on its wood. An agent does it with `draw_things`, or with `dress_things` from a sheet that you have. The crew does it by itself once the scenes are staged.

### Hands that hold things

![A lantern, a mug and a present, in the hands of Sammy and Roise](docs/holding.webp)

Any object can go into the hand of a ready-made character, or of a figure with a skeleton. `hold_object`, or **In a hand** in the editor, says who has it and from when. The arm reaches for it, carries it, brings it to the mouth, passes it on and puts it down, without a new drawing. A figure that stands too far away walks up to it by itself, or brings it to somebody. Figures bend down for what lies on the ground, and dogs, donkeys and roosters take it in the mouth. Open **Pass it on**, **Hold this**, **Down in the snow** or **Go and get it** under **Films** to take it apart.

```bash
node films/cast/hands.ts --render hands.mp4
```

[How to use it, how it works and where it falls short](docs/HOLDING.md).

### A camera that follows, and cuts

![The camera shows the whole place, finds Roise with the present, sees Roise off, and frames the two when the present is handed over](docs/camera.webp)

`follow_with_camera`, or **Follow** in the camera's panel, works out the camera of a scene. It frames whoever walks, speaks, or takes something, stays still while they stay, and moves once when they go on. It can also cut, as an edited film does: near for whoever speaks or is named by the storyteller, both when something changes hands, the whole way when somebody walks, and the cake when somebody speaks of the cake. `name_details` names what is painted into a picture, so that it finds the window too. It never shows the edge of the scenery. Open **Follow that present** or **The last candy cane** under **Films** to take it apart.

[How to use it, how it works and where it falls short](docs/CAMERA.md).

### Light on flat drawings: The Long Red Scarf

![Pictures from the film](docs/christmas.webp)

[The Long Red Scarf](films/christmas/STORY.md) is a Christmas film of a little over five minutes in 44 parts, made without a video model. Places are painted without anybody in them, actors are drawn in flat colours on a magenta wall, and [light.ts](films/light.ts) paints the light on them, frame by frame: air, lamp, bounce, rim, dents and brush. A lantern that moves lights both faces as it goes. [cels.ts](films/christmas/cels.ts) cuts the drawings out, lays each one over its neighbours and keeps their colours the same. [reel.ts](films/christmas/reel.ts) is the cut list: place, act, beats, light and camera for each part. Snow, mist, glow and wool come from [stage.ts](films/stage.ts), and [players.ts](films/players.ts) plays seven old carols for [sound.ts](films/christmas/sound.ts).

```sh
git fetch origin material/christmas && git restore --source FETCH_HEAD -- films/christmas/material
node films/christmas/cels.ts --out /tmp/xcels
node films/christmas/scenes.ts --list
node films/christmas/scenes.ts --shot gift --out gift.mp4
node films/christmas/scenes.ts --sound film.wav
```

There are 172 main poses and three drawings on the way from each to the next, all made by an image model as sheets of four: about four new drawings a second while somebody moves. The camera, the light and the air move in all 24 frames. All pictures and voices together cost $12.05 at list price, trial and redraws included.

## Stage a fight, in depth

![Six pictures from two short fights](docs/action.webp)

Say who does what to whom, and when. The studio poses the bodies in real depth, lands each blow on its second, films it with a camera that moves through the place, and draws every picture as ink and flat colour, without a model and for nothing. Bring your own 3D characters, a 3D place or motion capture, slow time around a blow, and turn any stretch into drawings that you change line by line. It is under **Add**, **Action in depth**. [How it works, what was tested and what is missing](docs/ACTION.md).

### People drawn for film

![Eight ready people, standing, in action and close up](docs/folk.webp)

Dress anybody in an action layer as a person from a hand drawn film: a few thin lines, flat colours with one darker shade away from the light, and clothes and hair that hang, swing and fly. Start from one of eight people, turn them round, and change face, hair and clothes. They are drawn from every side for every picture, and need no model. [How they are drawn, what was tested and what is missing](docs/FOLK.md).

### Painted places, powers and things in hands

![Twelve pictures from Special Delivery](docs/stage.webp)

Build a place out of a few paintings, as on a stage of many layers: one strip of houses is a whole town, two leaning strips of tiles are a roof, one bamboo stem is a forest. Cameras race through it, people run over roofs of different height, jump the gaps and turn over in the air. Somebody commands fire, water, wind, light or a swarm of paper birds, and a parcel is snatched, thrown and caught. Sixteen everyday gestures carry the quiet scenes, from a bow to legs that hang from a roof. *Special Delivery*, the film that tests it, is in **Films**. [How it works, what was tested and what is missing](docs/STAGE.md).

## Let physics move it

![Nine pictures from One Push](docs/physics.webp)

Things fall, roll, swing, float, break and burn by themselves, drawn in ink and flat colour, with a sound for every hit. There is water, honey, sand, snow, jelly, smoke and fire, and 16 ready scenes. Say how it ends: this marble wins, the die shows six, every bounce falls on its note. Titles fall by the true outline of each letter, a fighter kicks through a wall, and whoever is hit goes limp. Turn the movement into keys, or take it to After Effects. It is under **Add**, **Physics**. [How it works, next to other tools, and where it falls short](docs/PHYSICS.md).

## Act with faces

Heads that turn to every side from one design, with 53 feelings, 35 movements and a mouth for every sound of ten languages. Drag the head, its eyes, brows or mouth.
Lines act themselves in ten languages: the studio reads what the words feel, a hand goes to the mouth or the heart, and whoever listens reacts. Or turn your camera on and play it yourself. See [Faces](docs/FACES.md).

## Film it with a real camera

![Six pictures from Five Lessons](docs/cinema.webp)

The camera zooms, focuses, flies, rides on a fist, shakes in a hand and whips from shot to shot, and every picture is still a drawing. Turn one painted background into a place and fly through it. Let a director shoot the scene in one of six styles, or hold the camera yourself and record it. *Five Lessons*, a film of 78 seconds in five painted places, cost $0.23 for its paintings and nothing else. [What the camera can do, how it compares and what is missing](docs/CINEMA.md).

## Deliver to a broadcaster, a streaming service or an editing room

**Production**, then **Delivery**, makes everything one kind of buyer asks for and measures it against what they ask.

| Who gets it | Picture | Sound | Beside it |
| --- | --- | --- | --- |
| Television, America | ProRes 422 HQ, 23.976, BT.709, bars and slate, film at 01:00:00:00 | −24 LKFS, stems | Textless copy, SCC and SRT captions, cue sheet |
| Television, Europe | ProRes 422 HQ at 25 (a film of 24 runs 4 per cent faster, as is usual there), slate | −23 LUFS, stems | Textless copy, IMSC 1.1 and SRT, cue sheet |
| Streaming service | ProRes 422 HQ, 23.976 | Voices at −27 LUFS, stems | Textless copy, IMSC 1.1 and SRT, cue sheet |
| Editing room | ProRes 4444 with see-through paper, and every shot by itself | Stems, and every sound by itself | The cut as OpenTimelineIO, FCP 7 XML and CMX 3600 |
| Social and web | H.264 MP4 with captions in the picture | −14 LUFS | SRT and WebVTT |

Stems are dialogue, narration, music, effects, music and effects, and each character alone. They add up to the mix. All of it is made on your own device, the ProRes too, or without a browser:

```bash
node server/main.ts deliver my.2dfilm out/ --to tv-america
```

It ends with 2 when something does not measure as it is asked for. The rules come from public delivery documents; a buyer's own sheet always wins. [What studios ask for, and what was built](docs/STUDIOS.md).

## Photoshop files, with their layers

Drop a `.psd` or `.psb` on the studio (8 or 16 bits, RGB, grey or CMYK) and every layer, or every group as one piece, becomes a layer of the film, in its place, with its masks, its opacity and what is clipped to it.

- When the artist saves the file again, bring it in once more: only what changed is taken over. Movement, order and names in the film stay, and a piece that was moved in the file moves in the film.
- **Export**, then **Photoshop file**, gives a moment of a scene out with every layer by itself.
- A delivery can hold a layered file of every shot, and every layer of every shot as a see-through ProRes 4444 film for After Effects or Nuke: tick them, or `node server/main.ts deliver FILE DIR --to editing --with psd,layers`.
- The studio says what it cannot show: effects such as shadows, adjustment layers, and shapes that were never turned into pixels.

## Send it to a client, and get an answer

**Production**, then **Notes**, sends out a review copy: one file that opens in any browser, with no account and no network. A client pauses, clicks a spot or draws on the picture, writes, and approves the version or asks for changes. They send back a small notes file. Notes from Frame.io and other tools come in as a CSV table.

- A note stays with its scene when the film is cut anew, and shows on the picture and on the timeline.
- The copy can carry the client's name across the picture, and the scene, timecode and version in its corners.
- An approval holds for exactly one film. When anything changes afterwards, the studio says so.
- **Let the crew see to them** hands the open notes to the AI crew, which answers each one.

**Versions** keeps the film under a name, shows two versions side by side, says in words what changed, and goes back to an older one. Versions travel inside the `.2dfilm` file.

## One film in every size, language and brand

**Production** holds three more tabs, and a delivery can make any mix of them at once.

- **Sizes:** upright 9:16, square, 4:5 and 21:9. They are windows on the same film, not copies, so a change shows in all of them. The picture follows whoever speaks and cuts where the camera cuts. Titles are broken anew, cards are stacked, and charts and diagrams are drawn taller. Any scene can be told otherwise.
- **Languages:** everything spoken and written goes to a translator as a table and comes back, or the crew translates it. The first voices can stay under new captions, or each language gets voices of its own with the mouths moving to them. The studio says which recording is too long for its place.
- **Brand:** the client's colours, letters (TTF, OTF or WOFF), words that must or must not appear, and how the logo is shown. The film is held against them while you work and in every delivery. A brand file opens in any film.

## A studio with several people

Give the server a folder with `STUDIO_HOUSE`, and people have accounts, films lie on the server, and the server keeps a record of who did what.

```bash
STUDIO_HOUSE=/srv/studio STUDIO_URL=https://studio.example STUDIO_PROXY=yes HOST=0.0.0.0 npm start
```

It prints an address once. Whoever opens it makes the first administrator, who invites the others. Put a proxy with TLS in front, such as Caddy or nginx.

- **Three roles.** Administrators see to people and the record, makers make films, viewers watch, write notes and approve. A film is for everybody or only for the people it names.
- **One film, one pair of hands.** Whoever opens a film holds it; the others see it change and can write notes, or take it over. Nobody's work is written over: a save that comes too late becomes a film of its own.
- **Links for clients.** A review copy can go out as a link, with an end and a passcode. What the client writes arrives in the film by itself, and the link shows them nothing else.
- **Signing in.** With a password of 12 characters or more and a code from an authenticator app (`STUDIO_SECOND_STEP=everybody` asks everybody for it), or with the studio's own service by OpenID Connect, such as Okta, Entra or Google Workspace. Use the address of your own tenant, never one that is common to all.
- **The record.** Every sign-in, film, note, approval, link and delivery, with the time and the address it came from. Each line holds the mark of the one before, so a line that is changed or taken out shows. Administrators save it as a table.
- **Programs.** Everybody can make keys for their own agents and scripts. A key reaches only the film that its person has open.

Everything lies in that folder as plain files: back it up as you back up any other. Passwords, keys, sessions and links are kept only as hashes. Films that are put away can be brought back; nothing is deleted.

## Plan the shots

**Production**, then **Shots**, lists every scene with a number that stays when the film is cut anew (010, 020, and 015 for one put in between).

- Every shot goes through the steps you name, such as Layout, Animation, Picture, Sound. Each has a state, somebody who does it, a day and the days of work.
- The list says what is late, who has how much before them, and which shots changed after they were called done.
- Save it as a table for a spreadsheet and bring it back, or make a page with a picture of every shot to print or send.

## Rights, and what a machine made

**Production**, then **Rights**, lists every piece of material that is seen or heard: where it came from, which model made it from which words and at what price, whose it is, until when, and whose face or voice it is with where they agreed. What is still open stands in front.

- The client's rules, such as no machine voices, or only these models, are kept to before anything is made, for people and agents alike.
- Every delivery holds the record as a page and as a table, and a sentence for the end credits.
- Every MP4 and MOV carries the same statement for programs to read (IPTC Digital Source Type). It is not a signed content credential: that needs a certificate of the studio that delivers.

## Review a film before you send it

Press **Review**, then **Check it**. The studio goes through every frame and the whole sound on your own device, and finds black gaps, frames that do not belong, flashing that may set off seizures, streaked edges, sound that is too quiet or crackles, and files that will not play everywhere. Then, if you like, a model that sees pictures looks at moments from the whole film and answers plain questions, such as whether an arm is missing. Every doubt gets a second look. It works on the open film and on any video file, and from a terminal:

```bash
node server/main.ts review my-film.mp4
```

It does not watch the film in motion, so watch it once yourself. [What it checks, and how well](docs/REVIEW.md).

## Keep assets in a folder that every program can open

The studio's server keeps an asset folder and opens it over WebDAV, at `http://localhost:5178/dav/`, in Finder, Explorer and other programs. Save a new version of a picture there and the film takes it wherever it shows. Finished videos and their reviews go in the same place, under `Deliverables`. It opens on this computer only, unless you set a password. [How to open it, and who can](docs/FILES.md).

## Save material on your own server

Material is kept in the browser unless you give the studio a WebDAV folder, such as one on Nextcloud, under **Settings**, **Where material is kept**. Then everything is saved there by itself. When the network is away you work on, and what is missing there goes later, also after you closed the page. [How it works, and what your server needs](docs/FILES.md#your-own-webdav-server).

## Connect mm-gateway

The studio talks to mm-gateway through its own TypeScript SDK, [mm-gateway-ts](https://github.com/sloth-os/mm-gateway-ts), fixed to one version in `package.json`.

Start mm-gateway (its README shows how) and add a provider in its console. Then start the studio:

```bash
MM_GATEWAY_URL=http://localhost:8000 MM_GATEWAY_KEY=your-generation-key npm start
```

mm-gateway does not send the headers that let a web page on another address call it. So the companion server passes requests on. It adds the key itself, relays only the generation addresses, and never the management ones.

To try the whole path with no provider account, there is a stand-in that answers with a test card and a hum, both marked as such:

```bash
node scripts/standin-provider.ts 8999
MM_GATEWAY_KEY=your-generation-key node scripts/gateway-check.ts --yes
```

Point an `openai` backend in mm-gateway at `http://127.0.0.1:8999/v1` first.

## Use it from an MCP client

With the server running, point a client at `http://localhost:5178/mcp`. It works on the film that is open in your browser, and you see each change as it happens. A tool that can cost money waits for your yes in the app.

For a client that starts its own servers, on a film file and with no browser:

```json
{
  "mcpServers": {
    "2d-animation": {
      "command": "node",
      "args": ["/path/to/2D-Animation/server/main.ts", "--stdio", "--film", "/path/to/my.2dfilm"]
    }
  }
}
```

Leave out `--film` and the file, and the client works on the film in the browser instead. With `--film` there is no window to ask in, so your client's own approval is the only one before generation.

There are 132 tools: read the film, cast and direct characters, add sets, draw, animate, build charts, diagrams, code, formulas, curves and app screens, add ready-made scenes, set the theme, add lines and sound, look at the picture, check for mistakes, review the finished film, and generate. `list_motion` tells a client how the motion graphics are written. In a browser that has WebMCP, the page offers the same tools with no server.

Render a film file to video without a browser (needs `ffmpeg`):

```bash
node server/main.ts render my.2dfilm my.mp4 1080
```

## The AI crew

Open **AI crew** and talk to the director, or press **Make a film**, choose the kind of film and give an idea. A writer, designer, layout artist, animator, motion designer, sound designer and reviewer work through it with the same tools you have. Undo takes back a whole run. They ask before anything that costs money, unless you turn that off in Settings.

Choose the model in **Settings**. A model on your own computer works offline. It has to be good at calling tools. For Ollama, let the page call it by setting `OLLAMA_ORIGINS` to the studio's address. To keep a key out of the browser, give it to the server:

```bash
LLM_BASE_URL=http://localhost:11434/v1 LLM_MODEL=your-model npm start
```

**Tried with a real model:** from three sentences, Qwen3.8 Max made a whole scene of 16 seconds: a girl on a dark quay, and an old fisherman who picks up her lantern, lights it and hands it over. It wrote, cast, staged, acted and laid the sound. Then its reviewer found two faults, a hand beside the handle and a sound that was too loud. The crew mended both, and the second review passed. That took 46 questions, under four minutes and about $0.40, counted at $2 and $6 for a million tokens in and out. A film of one minute with five scenes, a storyteller and two speaking parts took it four tries, at $1.30 to $1.80 and ten minutes each. The first ones had a light that shone when it should have been out, a man beside his boat and a woman walking in upside down. The studio now measures such things and hands them back to the crew before the review. The fourth film works from start to finish with nothing mended by hand, but small faults were left: a cat that floats above the quay, feet cut off by the edge. So look at every scene yourself. With painted places, Seedream 5.0 pro draws one picture for each place, at five cents each, and the crew plays in front of it: a film of one minute came to about $1.35, and to $2.50 with a first try that broke off. The workflow “AI crew” and [films/crew.ts](films/crew.ts) repeat this, and stop before a budget. With the characters drawn too, the same film reached a stop at $2.15 after its voices and its acting, so the sounds were laid by hand: give such a film $3. A film of three minutes, fourteen scenes, five drawn characters and eight drawn things took the crew 18 minutes and $5.40, with voices, sounds and review. The inputs `paint` and `draw` ask for paintings and drawn characters.

You can also give the crew tools from other MCP servers, in Settings or with `STUDIO_MCP_SERVERS`.

## Settings of the server

| Variable | Meaning |
|---|---|
| `HOST`, `PORT` | Where it listens. `127.0.0.1` and `5178` unless you say otherwise |
| `STUDIO_ALLOWED_HOSTS` | Other host names browsers may use to reach it, with commas |
| `MM_GATEWAY_URL`, `MM_GATEWAY_KEY` | mm-gateway's address and generation key |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | A chat model for the crew, held by the server |
| `STUDIO_MCP_SERVERS` | `{"name": {"url": "...", "headers": {}}}` |
| `STUDIO_FILES` | Where the asset folder is. `2D Animation Studio` in your home folder unless you say otherwise |
| `STUDIO_DAV_PASSWORD`, `STUDIO_DAV_USER` | The password and name for the asset folder. Needed when other computers can reach the server. The name is `studio` unless you say otherwise |
| `STUDIO_WEBDAV_HOSTS` | WebDAV servers the editor may reach through this one, with commas, when others can open the studio. On your own computer, with no `STUDIO_HOUSE`, every server is allowed |
| `STUDIO_WEBDAV_URL`, `STUDIO_WEBDAV_USER`, `STUDIO_WEBDAV_PASSWORD`, `STUDIO_WEBDAV_TOKEN` | A WebDAV folder for material whose sign-in only the server knows |
| `STUDIO_DAV` | `read` to let other programs only read the asset folder, `off` to close it |

For several people:

| Variable | Meaning |
|---|---|
| `STUDIO_HOUSE` | The folder for people, films, links and the record. Without it the server has no accounts |
| `STUDIO_URL` | The address people use, such as `https://studio.example` |
| `STUDIO_PROXY` | `yes` when a proxy in front says where requests come from. Only then is it believed |
| `STUDIO_SECOND_STEP` | `everybody` to ask everybody for a code from an app |
| `STUDIO_IDLE_HOURS` | After how many hours without use a session ends. 12 unless you say otherwise, and a week at most |
| `STUDIO_OIDC_ISSUER`, `STUDIO_OIDC_CLIENT`, `STUDIO_OIDC_SECRET`, `STUDIO_OIDC_NAME` | The studio's own sign-in service. Give it `STUDIO_URL` + `/house/service/back` as the address to come back to |
| `STUDIO_OIDC_TRUST` | `yes` believes an e-mail address that the service does not call confirmed, as Microsoft's often does not. Only for a service in which nobody can choose their own address |
| `STUDIO_OIDC_DOMAINS`, `STUDIO_OIDC_JOIN` | People with these e-mail endings get an account by themselves, as `viewer` or `maker` |
| `STUDIO_PASSWORDS` | `off` to let people in only through that service |

And for a studio that you changed:

| Variable | Meaning |
|---|---|
| `STUDIO_SOURCE` | Where the source of your version lies. The open license asks you to show it to everybody who uses it over a network. `off` hides the link, for those with a paid license |

Without `STUDIO_HOUSE` the server has no accounts, apart from the asset folder's password. If you set `HOST` to listen beyond this computer, use `STUDIO_HOUSE`, or put it behind something that signs people in.

## License

The studio is open: free for anything, paid client work too, under the [GNU AGPL, version 3](LICENSE). Who changes it and lets others use it shares those changes. Who would rather keep them [buys a license](COMMERCIAL.md). What you make with it is yours either way. [More about both](LICENSING.md), and [how to help](CONTRIBUTING.md).

## What has been tested

- 601 automated tests: the engine, the tools, every kind of block and cue, the ready-made scenes in three picture shapes, the samples, film files, the mm-gateway client on its SDK, the relay's limits, MCP from a client through the server to an open film (with current and 2025 clients), WebMCP, video shots in a render without a browser, the crew with a scripted model and over a streamed OpenAI-style chat API, every check of the review on pictures and sounds with a known fault, and the asset folder with its locks, its limits and the ways programs save, and saving on a WebDAV server through outages, broken lines, lost answers and wrong passwords.
- The public site in Chromium: six of the samples (the story, the one with things in hands, the data story, the explainer, the promo and the Bremen film), changing a formula in one, adding a ready-made scene, drawing, acting, lip sync, playback, every kind of export, storage across visits and the offline worker.
- The built studio and then the public site in Chrome, on each push: it opens, cuts a picture out, turns it into vectors, saves the SVG, reviews the film, and opens a film kept by an older version. With the server it also takes a new version from the asset folder, exports a video, keeps it in Deliverables and reviews it, and saves material on a WebDAV server that goes away and comes back.
- A shared studio in Chrome, on each push: an administrator sets it up and invites somebody, a film goes from hand to hand, a client opens a link with a passcode, writes and approves, and the record knows all of it.
- The asset folder with programs other people wrote, on each push: litmus (every check), rclone, and a mounted disk.
- Saving material on a real Nextcloud, on each push, with a line cut in the middle. Apache, WsgiDAV and rclone were tried by hand.
- Each Docker image, on a real amd64 or arm64 machine before it is published: the page, MCP, and a film rendered to MP4 and reviewed, and the asset folder with its password.
- The published image with a real mm-gateway and real providers, on each push to `main`: an MCP client has a picture, a voice line, music and a video shot made for a film open in Chrome, and the film is exported to MP4. The film is kept with the run, as `end-to-end-film`.
- A whole film with real providers: The Town Musicians of Bremen. MiniMax spoke its 56 lines, Gemini painted its 12 sets and Lyria made its two tunes, for $0.85. A script directed it through the studio's tools, not a language model.
- A second film with a real image model: The Last Bamboo, five minutes, 105 shots. Seedream 5.0 pro drew 234 pictures for about $14 at list price, MiniMax spoke ten lines, and no video model was used.

The end-to-end test spends a little money each time. It takes the keys and models from the `ci` environment on GitHub, under the same names as mm-gateway's own test. Put `[skip e2e]` in a commit message to leave it out.

Not tested, for want of accounts or devices: a hosted or local language model writing a whole film, looking at one in a review or finding what is painted in a picture, Finder and Explorer on the asset folder, Safari, Firefox, a phone, a pen and a microphone.

More: [research](docs/RESEARCH.md), [design](docs/DESIGN.md), [vectors](docs/VECTORS.md), [faces](docs/FACES.md), [moving one drawing](docs/RIGGING.md), [character sets](docs/SETS.md), [hands that hold things](docs/HOLDING.md), [a camera that follows](docs/CAMERA.md), [physics](docs/PHYSICS.md), [from pose to pose](docs/BETWEEN.md), [reviews](docs/REVIEW.md) and [the asset folder](docs/FILES.md). Icons and the formula typesetter are other people's work: see [the notices](public/third-party.txt).
