# One drawing that moves

An image model is asked for the same figure again and again: once for each gesture, each step, each half-closed arm. Much of that is movement and not drawing. This is how the studio finds a skeleton in one still drawing, moves it, and copies movement from a video, and how many paid drawings that can save.

![Three figures, one drawing each](puppets.webp)

## In short

- **Bring to life**, beside a picture in the editor, or `rig_picture` for agents and scripts, turns one drawn figure into a puppet. It runs on your own device, costs nothing, and takes a few seconds.
- The puppet knows 25 acts, can be posed by hand on the stage, and can copy a movement from a video.
- **What it saves depends on the acting.** In our Christmas film the acting is rich, and one drawing could have carried 28 of 172 bought sheets: 15% of what its figures cost. In a film of standing, talking, waving and walking it is nearly all of them: the 25-second test film uses three figures and not one new drawing.
- **It does not replace** a new side of a figure, a hug, a tumble, a close-up of a changing face, or a wide action pose. Those are still drawn.

## What others do

| Work | What it does | What we took, or why not |
| --- | --- | --- |
| [Animated Drawings](https://arxiv.org/abs/2303.12741) (Meta) | Finds a figure in a child's drawing, cuts it out, finds joints, lays a mesh and copies recorded movement onto it | The order of steps. Its paper says that cutting out is the weak point and that a model has to be trained on drawings. Our drawings come on one flat colour, so cutting out is exact |
| [See-through](https://arxiv.org/abs/2602.03749) | Splits an anime figure into up to 23 painted layers | Better hidden parts than ours, but it needs a graphics card with 8 to 16 GB and minutes a picture, and knows anime people only |
| [Stretchy Studio](https://github.com/MangoLion/stretchystudio) | Bones and meshes on layered art in the browser | Shows that the browser is enough. It starts from art that is in layers already |
| [Wan-Animate-2](https://www.alphaxiv.org/abs/2608.06009) and other video models | Paints a new video of a figure that follows a person | Moves best of all, turns and cloth included, but every second is generated and paid for, which is what we want less of |
| [MoveNet](https://www.tensorflow.org/hub/tutorials/movenet) (Google) | Finds 17 joints of a person, 12 MB, Apache-2.0 | Used. OpenPose and AlphaPose are not for commercial use, and the YOLO pose models are under AGPL |

Animators have long mixed the two: a bent drawing for quiet parts, new drawings where it counts. Limited animation holds a drawing and moves only an arm or a mouth.

## How it works

1. **Cutting out.** A flat backdrop goes. When a sheet holds several figures, one is taken.
2. **Joints** ([model.ts](../src/pose/model.ts), [find.ts](../src/engine/rig/find.ts)). The model knows people, not pandas. So it looks up to ten times: as drawn, mirrored, squeezed until a stout figure has the build of a person, and without the top of a large head. What the surest looks agree on counts. For our big panda that raised its sureness from 0.10 to about 0.3. Then the outline corrects it: hands reach to the end of the arm, feet stand on the ground, shoulders lie below the face. Ears, tails and scarf ends are found as thin parts that stick out.
3. **Cutting into parts** ([parts.ts](../src/engine/rig/parts.ts)). Every dot goes to the bone it can reach most easily, where crossing an inked line or a change of colour is dear. So an arm ends at its own outline, and a candle goes with the hand that holds it. What an arm covered is filled from the colours around it, with an inked edge. Legs run on under the coat.
4. **Bending** ([draw.ts](../src/engine/rig/draw.ts)). A net lies over each part, and each knot follows up to four bones, by dual quaternions, so that elbows do not collapse. The drawing is laid down dot by dot by the studio itself, so a browser and the server give the same picture. A figure takes a few milliseconds a frame.
5. **Moving** ([move.ts](../src/engine/rig/move.ts)). An act is a small function of time. Feet stay where they stand while the knees and hips give, tails and ears follow late, and one act leads over into the next. **New drawing: every 2 frames** makes it move like drawn animation.
6. **Copying** ([record.ts](../src/pose/record.ts)). The model follows one person through a video, 12 times a second. Places it had to guess are bridged from the sure ones, and it is smoothed. What is kept is the turn of each bone and no picture, so a slim person moves a round panda. **Loop** finds the stretch whose end meets its beginning.

Nothing is sent anywhere. The model is fetched from the studio's own address when it is first used, and then stays on the device.

## Use it

In the editor: place a picture, press **Bring to life**, pick what it does **from the playhead on**. Drag a hand, a foot, the head or the hips to set a pose. **Fix the skeleton** shows the drawing with its joints, to put a wrong one right. **Copy a movement** watches a video of the material.

With the tools:

```json
{"tool": "rig_picture", "scene": 1, "asset": "Cast", "figure": 2, "name": "Roise", "x": 300, "y": 800, "height": 440}
{"tool": "direct_puppet", "scene": 1, "layer": "Roise", "hold": 2, "cues": [{"at": 0, "act": "walk", "move_to_x": 900}, {"at": 5, "act": "wave"}]}
{"tool": "copy_motion", "asset": "Fight", "name": "Duck and punch", "from": 0, "to": 6}
```

`pose_puppet` sets turns of single bones, and `adjust_rig` moves joints, says what lies in front, and marks eyes and a mouth, so that it blinks and speaks.

**Ask an image model for a drawing that bends well:** one whole figure from head to feet, from the front or in three-quarter view, arms a little away from the body, empty hands, alone on flat bright green or magenta.

## What it saves

**The test film** ([film.ts](../films/puppets/film.ts)): 25 seconds, three figures. Each is one still drawing from a sheet that another film had bought. Finding the skeletons and copying the movement took about a minute on a server, and nothing was generated. The Christmas film bought drawings at about $0.03 for each second, so the same length drawn that way comes to about $0.75, with richer acting.

**The Christmas film, sheet by sheet.** It bought 172 sheets of figures for $8.92, of $10.39 for all its pictures. We read the four poses asked for in every part, and asked whether one drawing could be bent into all of them.

| | Sheets | Cost |
| --- | --- | --- |
| All figure sheets | 172 | $8.92 |
| Parts that one bent drawing could play: the tree dragged home, the walk along the thread, the villagers, the knitting, the look at the tree, the sunrise, the last picture from behind | 28 | $1.45 |
| One drawing for each of those instead | | $0.10 |
| **Saved** | | **$1.35, or 15%** |

That count is a judgement from the list of poses. We did not redo those parts. The rest are hugs, falls, close-ups with changing faces and figures that hold on to each other.

So it saves little in a film that is all acting, and nearly everything in one that is mostly talk and gesture. The gain in either is time: a wrong gesture is changed at once, with no new request.

## Tried on our own figures

53 figures were cut from the sheets of two films. Whole, upright figures work from the front and in three-quarter view: both pandas, the badger, the goats, the fox and the hares wave, point, dance and walk.

What goes wrong, so that you know where to look:

- **A head or a bust alone** has no limbs. Use `thing: true` and it only nods, sways and breathes.
- **Wide arm swings on heavy coats** drag a piece of the coat or leave one behind. Quiet acts and a strength under 1 hide it.
- **An arm drawn across the body**, or a hand that holds something large, is often cut badly. Set that limb to **Does not move**.
- **Paws on hips, crouching, lying or holding on to each other**: the joints are guessed wrong.
- **Very short legs** cannot take long steps.
- **Animals on four legs** are not known to the model.
- **It cannot turn round.** Going the other way it is mirrored, scarf and patch included.
- **Eyes** of drawn animals were found too seldom, so blinking is off until you put the rings on the eyes.
- **Copying** wants one whole person and a still camera. With two people in the picture it may follow the wrong one, or change over. Depth is not seen: a punch towards the camera only gets shorter.
