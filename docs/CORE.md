# Drawing, painting, timing and rigging

What studios pay the leading 2D tools for is not one feature. It is that a drawing can be made, corrected, painted, timed and moved without starting over. This page says what the studio does there, how it works, how it was tested, and what the others still do better.

![A pencil drawing of a fox, the lines taken from it, the painted drawing, three drawings between made by the studio, and the last drawing with the paint that followed](pencil-to-film.webp)

*A test page made to look like pencil on uneven paper, then what the studio's own functions made of it: its lines, the paint poured by a click in each area, three drawings between, and the second key drawing with its colours carried over. No picture model was used. The arm and the tail cross here, and between them the lines tangle a little on the way: such places still want an artist's eye.*

## What the market asks

Toon Boom Harmony is the tool most large 2D studios work in. Its Premium edition is listed at $143 a month or $1,161 a year for each seat, Advanced at $79 or $606, Essentials at $31 or $259 (Toon Boom's shop, December 2026). TVPaint is the paperless standard for hand-drawn films. Moho is known for bone rigs. In reviews, people praise Harmony's depth and name its price first among the complaints. The hours go into three steps that nobody sees on screen: cleaning up lines, drawing in-betweens, and painting.

Before this work the studio could draw frame by frame, but a drawn line could not be changed, there was no paint bucket, no palette, no timing sheet, no groups, masks or effects, and movement had seven fixed curves.

## What it does now

| Step | In the studio |
|---|---|
| Rough and clean lines | Pens with a steadier, thin ends, five brushes that leave their grain, straight lines with Shift. Every line stays a line: pull it, thicken it in one place, draw over a part of it, cut it at a crossing, join, smooth, recolour |
| Drawings on paper | Scans and photos become lines. Uneven light, yellowed paper and dust go away, small eyes and noses stay, coloured pencil keeps its colour, and lines that cross stay whole |
| Paint | A bucket that closes gaps up to a size you choose and tells areas apart where a gap is narrow. Paint runs under the line and follows it when the line changes. *All that is bare* fills every closed area at once |
| Palettes | Pots for the whole film. A changed pot changes every drawing, and each scene may have a light of its own, such as night |
| In-betweens | The studio finds out which line became which, also when they were drawn in another order or in other pieces, and draws what lies between as real lines, with their paint. Limbs swing instead of shrinking. You can say which line is which |
| Paint for all | Every area of the other drawings gets the colour that the same area has on the one you painted |
| Timing | A sheet with a column for every layer and the words beside the frames. On ones, twos, threes; hold, insert, take out, repeat, there and back, turn round. Type a number to show a drawing again. XDTS out and in, a table, and a page to print |
| Guides | A mirror line down the middle, or a point that every line runs to |
| Seeing through | As many drawings before and after as you like, and a light table for any others |
| The board | Zoom, turn and mirror the paper, with keys, a wheel or two fingers |
| Rigs | Layers hang on each other around a point you set, and a hand pulls its arm along. Groups move, fade and take effects as one. A layer can be cut by another. A drawing bends along a spine |
| Poses | Keep how a rig stands and take it on later: whole, in part, past it, or mirrored, on every figure whose layers have the same names |
| Pieces | A figure with all its parts, a drawing or a whole scene is kept in the Library for every film, with its material, cast and colours. Scenes of another film file come in the same way |
| Movement | Curves with handles, a curve editor, and paths that are bent on the picture itself |
| Effects | Blur, glow, shadow side, lit edge, outline, tint, colours and ripple, each with keys, and lines that live |
| Playing | Finished pictures are kept, so a heavy scene plays at its speed after the first round |

Every one of these can be used by an AI agent too, with the same functions behind it: `get_drawing`, `change_lines`, `paint_drawing`, `make_inbetweens`, `time_drawings`, `trace_drawings`, `exchange_sheet`, `set_palette`, `link_layers`, `rig_poses`, `use_piece`, `set_effects` and `bend_drawing`. No model is asked and nothing is paid for any of it.

## Beside the leading tools

*Yes* means the tool does it, *part* that it does some of it. The others are described from their own pages and manuals, and were not run here. *Not listed* means that the pages read do not name it.

| | This studio | Harmony Premium | TVPaint Pro | Moho Pro |
|---|---|---|---|---|
| Price | Free and open, paid licence for closed use | $1,161 a year | By country, on request for studios | $399.99 once |
| Runs in a browser, on any system, offline | Yes | No | No | No |
| Lines that can be changed after drawing | Yes | Yes | No, it paints pixels | Yes |
| In-betweens of redrawn drawings, as lines | Yes | Not listed; a breakdown assistant for cut-outs, and drawings morphed by hand-set hints | Between puppet poses, in pixels | Between poses of the same shape |
| Painting other drawings like one | Yes | Ember Colouring, an add-on for studios | Yes, smart colour layers | Not listed |
| Scans turned into lines | Yes, as lines with a middle and a width | Yes, as shapes | Cleans them, keeps pixels | Not listed |
| Timing sheet | Yes, with XDTS, a table and paper | Yes, printed too; its manual names no XDTS | Yes, with XDTS and PDF | Not listed |
| Natural brushes | Five grains | Hundreds, also from Photoshop | The best of all | Yes |
| Bone rigs and warps | Bones with weights, spines, chains | Yes, deeper, with a node view and master controllers | Puppet and warp | The deepest |
| 3D space, particles, node compositing | Fights and places in real depth, drawn as ink ([how](ACTION.md)), with [a film camera](CINEMA.md) and paintings to fly into, dust and stones, weather, effects in a list; no node view | Yes | Part | Part |
| AI | A crew that works in the film with the same tools, on a model of your choice | Ember add-on: colouring, masks, larger pictures | Not listed | Not listed |
| Charts, app demos, captions, delivery checks, shot list in one place | Yes | Not listed; a separate product for producers | Not listed | Not listed |
| Several people in one film at once | No, one at a time with the others looking on | With Harmony Server | Not listed | Not listed |

## How it works

- **Lines** (`src/engine/strokes.ts`, `lines.ts`). A line is a spline through its points with a width at each. Bending one adds points only where it is pulled.
- **The bucket** (`pour.ts`). Lines are drawn on a grid and each empty dot learns how far the nearest line is. Water rises from the widest places, and two pools stay apart where the opening between them is narrower than the gap you allow. The paint keeps the place it was poured at, so it can be poured again whenever a line changes.
- **In-betweens** (`between/lines.ts`). Lines are paired by place, size, bend and neighbours, all at once and not one by one. Pieces that belong to one line are put together first. Each line then turns along a spiral from its old place to its new one, and ends that touched go on touching. The idea of guiding from strokes comes from *BetweenIT* (Whited and others, 2010).
- **Scans** (`trace.ts`). The brightest dots of every part of the page are its paper. What is darker is ink; faint ink counts where it hangs on darker ink. The ink is thinned to its middle and followed, and at a crossing each line goes on in its own direction.
- **Sheets** (`src/export/times.ts`). XDTS is a first line and then JSON.

## What was tested

- 36 automated tests for this core alone, among all the others. One of them makes thousands of random edits on the timing sheet and checks after each that no drawing was lost, changed or put in a wrong place.
- `scripts/drawing-check.ts` draws a scene in Chrome before every publish: a ring with a gap, a pot, the bucket, a second ring, the drawings between, paint for all, a pot that changes, a drawing shown again, an XDTS file, a pulled line, a turned board, a group and an effect. The picture itself says whether each worked.
- The same script plays a scene with 360 long lines a frame, redrawn on twos, and counts the pictures: 24 a second, from the first round on, in Chrome on GitHub's machine without a graphics card.

## What is still missing

- The studio is new. No production has gone through it, and studios trust a tool for its years as much as for its features.
- The files of Harmony, TVPaint and Moho cannot be opened. Layered Photoshop files, OpenTimelineIO and XDTS are the bridges. The XDTS files follow the published structure but were not opened in the other programs.
- In-betweens are for drawings that show the same thing. A head that turns far, or a hand that opens, still needs an artist's breakdown between the keys.
- 3D characters, places and cameras live in the [action layer](ACTION.md) alone, and not in every scene. No node view, no particles that you can design yourself, no Photoshop brushes, no sliders that drive a whole rig.
- Pens were tested with a mouse and in code, not with a tablet on a desk.
- One person changes a film at a time.

Sources: [Toon Boom's shop](https://shop.toonboom.com), the edition table and release notes in Toon Boom's help centre, TVPaint's and Moho's own pages, G2's reviews of Harmony, and the README and format notes of [SehataKuro/xdts](https://github.com/SehataKuro/xdts) for XDTS. Read in December 2026.
