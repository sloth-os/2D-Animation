# One set of a character, for any number of scenes

One bent drawing plays a quiet scene, but it always shows the same side, the same face and the same hands. A character set takes away that limit: views from all sides, heads and hands are drawn once, and the studio puts them together anew at every moment.

![Sammy from one set, in three scenes](sets.webp)

![Sammy and Roise together, from their two sets](sets-both.webp)

## In short

- **Drawn once, for $0.41.** Sammy's set is six sheets that are in use and two that were drawn on the way: five views of the body, a seated one, 16 heads, 8 hands, 3 arms and 3 legs. The sheets in use cost $0.31. Roise's cost $0.47: seven sheets for $0.37, and two more tries at the back of the coat.
- **Then every scene is free.** [The test film](../films/cast/play.ts) has three scenes, 31 seconds, and bought no drawing. Bought pose by pose, as in our Christmas film, one part costs about $0.21, so a set has paid for itself after two of them.
- **The studio picks the pieces.** Say "turn away", "wave" or "laugh", and it takes the nearest view, mirrored where that is nearer, and the head and hand that go with the act.
- **Two sets play together.** In [the film with both](../films/cast/both.ts), Roise runs up to Sammy, they look at the tree and sit by the fire. It is 28 seconds long, and no drawing was bought for it.
- **It does not replace** a hug, a fall, a fight, a figure that holds on to another, or a close-up larger than the drawing.

## What works, and what does not

| Question | What we found |
| --- | --- |
| Do more angles help? | Yes, most of all. A bent drawing cannot show its back. Five views and their mirror pictures go all round |
| Can the studio make the angles in between? | No. Bending a front view into a side view tears it. A quick turn hides the jump, as it does in drawn films |
| Do loose parts help? | Yes. Heads change the face without a new body, and hands open, point and hold |
| Can arms be cut off a drawn body? | Poorly. What the arm covered is missing, and the edge tears in a wide gesture. **Ask for the body without arms and legs, and for the limbs by themselves** |
| Do vectors help? | Not with the cost: the drawing is bought either way. They stay sharp when enlarged |
| Do layers help? | Yes, for free: place, shade, figure and snow move by themselves |

## Make a set

Ask an image model for sheets, each on flat bright green or magenta, with the first sheet as reference for the others:

1. **The whole figure** from the front, arms a little away. It gives the skeleton and the sizes.
2. **The body without arms and legs**, with head: front, three-quarters, side, three-quarters from behind, back. Add poses that need their own body, such as sitting.
3. **Limbs**: an arm and a leg, hanging straight down, from the front, the side and behind.
4. **Heads**: a calm one first, then joyful, surprised, sad and so on. Three-quarters is used most, side and front next.
5. **Hands**: open, pointing, fist, relaxed, flat and so on, fingers up.

Then one call cuts them apart and fits them, in about 20 seconds and for nothing:

```json
{"tool": "make_set", "name": "Sammy",
 "views": [{"asset": "Views", "figure": 1, "seen": "front"}, {"asset": "Bodies", "figure": 2, "seen": "quarter", "without": "limbs"}, {"asset": "Bodies", "figure": 5, "seen": "back", "without": "limbs"}],
 "limbs": [{"asset": "Limbs", "limb": "arm", "seen": ["front", "side", "back"]}, {"asset": "Limbs", "limb": "leg", "first": 4, "seen": ["front", "side", "back"]}],
 "heads": [{"asset": "Heads", "seen": "quarter", "names": ["plain", "joyful", "surprised"]}],
 "hands": [{"asset": "Paws", "names": ["open", "point", "fist"]}]}
{"tool": "place_set", "scene": 1, "set": "Sammy", "facing": "half_left", "x": 960, "y": 1000, "height": 700}
{"tool": "direct_puppet", "scene": 1, "layer": "Sammy", "cues": [{"at": 0, "act": "walk", "move_to_x": 1200}, {"at": 4, "turn_to": "away"}, {"at": 5, "turn_to": "front", "act": "wave"}, {"at": 7, "head": "sad", "right_hand": "fist"}]}
```

Its answer says what to look at, such as an arm that could not be told apart from the body. Giving the joints puts that right.

In the editor, a finished set lies in the library under **Character sets**. Place it, and pick on the right which way it faces, its pose, head and hands, **from the playhead on**. Making a set is work for a tool or a script: [Sammy's and Roise's](../films/cast/sets.ts) are there to copy.

## What Roise's set taught

- **Three bodies on a sheet, not five.** Roise's are about 950 dots tall, twice as sharp as Sammy's.
- **Refer to the right sheet only.** Shown the whole figure, the model drew the whole figure again. Shown only the bodies without limbs, it kept to them.
- **From behind is the hardest view.** The first coat was too short, and the third try had sleeves. The second one is in use. It is drawn smaller, and the studio sizes it by the other bodies.
- **Give the joints for thick clothes.** A coat hides the shoulders, and the studio had looked for them on the face.
- **Hands have a `size`.** Roise's are set to 1.3, to suit the wide sleeves.

## How it works

Read [set.ts](../src/engine/rig/set.ts) for the playing and [setting.ts](../src/pose/setting.ts) for the making.

- **Sizes** come from the plain head: every sheet is scaled until its heads are as large as those of the first view, each side by itself. A sheet that shows only backs goes by the height of the other bodies.
- **One skeleton** is laid over all views, so an act moves each of them in the same way.
- **A head** hangs on the neck and a hand on the wrist. Each follows its bone, and the drawn one below it is rubbed out.
- **A turn** goes the shortest way through the views. The head may turn further than the body.
- **A head that is drawn with a face** keeps it: it only turns, nods and blinks. The plain head acts by itself and speaks.

## What it saves

We read the list of poses of the Christmas film again. It has 43 parts of four sheets each, 172 sheets, for $8.92.

| | Parts | Sheets | Cost |
| --- | --- | --- | --- |
| One bent drawing could play them | 7 | 28 | $1.45 |
| A set can play these too: at the window, two at the workbench, looking out, on the threshold, proud of the tree, the empty boxes, calling in the storm | 8 | 32 | $1.66 |
| The two sets instead, at what they cost | | 17 | $0.88 |
| **Saved** | **15** | **43** | **$2.23, or a quarter** |

This is a judgement from the list. We did not redo those parts. A second film with the same two pandas would save the whole $3.11, because the sets are there already.

## Where it falls short

- The walk is a small shuffle. A round figure hides most of its legs, and longer steps want their own drawings. Roise's long coat hides the legs almost whole, so a run shows in the arms and the bounce.
- From behind there is no other head, so it cannot look over its shoulder.
- Seen from the side the head is always calm, joyful, surprised or sad: only those four were drawn.
- Hands hold things now, and the figures bend down for them. See [hands that hold things](HOLDING.md).
- The figure is as sharp as its sheets. With five bodies on one sheet, each of Sammy's is only about 480 dots tall, so on a 1080p film it is a little soft when it fills the picture. Roise's are twice as sharp, but for the back. New bodies for Sammy would cost about $0.10.
