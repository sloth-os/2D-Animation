# Faces

Drawn heads that turn to every side, show 53 feelings, speak sound by sound, and act while they do it. People of the cast, puppets made from a picture, character sets and figures in a scene with cameras all understand the same words.

![Nora, Otto and the cat Miso in The Letter: worry, a page that is read, a hand before the mouth, joy, a cat with its paws on its cheeks, and onions](faces.webp)

All of these pictures are from [The Letter](../films/letter/play.ts), a film of 71 seconds that is told by faces. Open it under **Films**.

## Use it

A new person in the cast has a full face from the start. Older ones get it with **Give them a full face**. Select them on the stage and look at **Face**:

- **Take hold of the head.** Drag the head to turn it, the eyes to look somewhere, the brows to lift or slant them, the mouth to open it or make it smile. The stage follows, and a key is set at the playhead.
- **Pick a feeling.** There are 53, shown on the head you are working with. **How strong** goes from a hint to a cartoon.
- **Fine work.** 35 movements: lids one by one, lower lids, pupils, one brow, brows together, nose, cheeks, one corner of the mouth, jaw, both lips, a bitten lip, tongue, quiver, tears, blush, sweat.
- **Hands.** They can do 14 things with a face: go over the mouth, to the chin, on both cheeks, wipe a tear, scratch the head, ask for quiet, shrug and more. They follow the head as it turns, and a hand that holds something stays with it.
- **How it changes.** The eyes go first, then lids, brows, mouth and head, and you say by how much. **Start before it** draws the face together before it opens, as an animator does for a surprise. Signs from comics, such as a vein or hearts, can hang over the head.

Eyes dart and blink by themselves, a large turn takes a blink along, and the upper lid sinks when somebody looks down.

## Let a line act itself

**Act the lines of this scene** reads what the words feel. The speaker looks at whom they speak to before the first word, the feeling changes a moment before the words that carry it, the eyes leave where the line hesitates, and an echo stays. Everybody else who has a face listens and reacts a moment later. When a line is strong, a hand goes along, once and for as long as the feeling lasts. It takes less than a second, needs no network, and leaves ordinary keys behind.

It reads feelings in English, German, French, Spanish, Italian, Portuguese, Russian, Japanese, Chinese and Korean, and guesses which one it is when nobody says so.

With a recording, what is said louder is meant more. It goes by the words, so it does not know irony. Give the line a mood, or change the moment by hand.

## Speech

Each line is taken apart into its sounds, 16 kinds of mouth, by the rules of English, German, French, Spanish, Italian, Portuguese, Russian, Greek, Japanese and Korean, and Chinese signs as Mandarin says them. With a recording, each sound is put where it is heard. Where a Japanese line has a sign that can be read in many ways, what is heard there counts. Without words, the sounds are taken from the recording alone, in any language.

- Lips always meet on M, B and P, however fast somebody speaks, and teeth touch the lip on F and V.
- Neighbours colour each other: lips round before an "oo" is heard.
- The feeling stays. Somebody who is sad speaks with a sad mouth.
- **Jaw** and **Lips** are two sliders: mumble, speak through your teeth, or shout.
- **Sounds of the mouth** shows every sound on a strip. Drag one, or make it another.

## Act with your own face

Under **Act with your own face**, turn the camera on. The head on the page follows you. **Film from the playhead** plays the scene along and records you; afterwards every picture is read again, one by one, so a slow computer loses nothing. Tell it which face of yours is the calm one. A slider goes from every small move to the poses alone, as they would be drawn.

It can take a video or a picture from your material as well. All of it is read on your own device. Nothing is kept of the camera pictures and nothing is sent.

## Design a head

Start from one of 13: a boy, a girl, a woman, a hero, a villain, an elder, a granny, a scholar, a cartoon, a cat, a dog, a bear, a rabbit. Then change the skull, eyes, brows, nose, mouth, ears, a snout, 15 hair cuts, beards, glasses, hats, age, and how thick the lines are. The head is one drawing in depth: turning it needs no second view.

**Take after a picture** starts from one drawing of a face that looks towards you, and takes over its colours, shape, eyes, brows, lips, hair and beard. It takes about two seconds and happens on your own device. It is a likeness in our line and no copy, so look at it and correct what it missed.

![Six painted people above, the heads that took after them below, looking at us and turned](likeness.webp)

## For tools and scripts

```json
{"tool": "design_face", "who": "Nora", "like": "girl", "hair_style": "ponytail", "freckles": true}
{"tool": "design_face", "who": "Otto", "picture": "model sheet", "part": [0.33, 0, 0.33, 0.5]}
{"tool": "play_line", "scene": 1}
{"tool": "act_face", "scene": 1, "layer": "Otto", "replace": false, "cues": [{"at": 4, "mood": "sly", "one_brow": 0.7}, {"at": 6, "mood": "shocked", "take": 0.8, "sign": "shock", "hands": "mouth"}]}
{"tool": "fit_speech", "line": "very quietly", "jaw": 0.5}
{"tool": "copy_face", "asset": "me.mp4", "scene": 2, "layer": "Nora", "detail": 0.3}
{"tool": "make_face_sheet", "character": "Nora"}
```

`check_film` names lines that are said with a face that feels nothing, mouths that only open and shut, and speakers who are turned away.

## How it works

- **One face.** A look is 35 numbers. A mood, a sound, a camera and a hand on the page all write the same numbers, so they mix.
- **The head** is a surface in depth with features on it. Outlines, shadows and hair are worked out for the side you see, then drawn as ink and flat colour.
- **Hearing** goes by the tones of the voice and the hiss of the consonants, and lines them up with the sounds of the words. A line takes about a tenth of a second.
- **The camera** uses Google's Face Landmarker, 478 places and 52 pulls of muscles, converted to run in the studio (Apache 2.0).
- **Checks.** The tests look at every head from every side, hold the lips to every M, B and P of a fast line, compare a made-up voice with where its sounds were put, and let the reader read our own drawn heads: one turned by 25 degrees was read as 22. Chrome does the rest before each publication: it takes hold of a head, acts a line, changes a sound, and films a drawn face through the camera.

## Next to other tools

Read on their own pages in December 2026. "Not named" means that the pages we read do not speak of it.

| | This studio | Adobe Character Animator | Live2D Cubism | Cartoon Animator 5 | Moho Pro 14 |
| --- | --- | --- | --- | --- | --- |
| A head turns | To every side, from one head | Switches between drawn views; steps in between are not named | As far as the artist bends the drawing | Up to 25 angles that the artist sets up | With smart bones that the artist sets |
| Ready feelings | 53, with strength and mixes | Made by the artist | Made by the artist | Expression sets | Not named |
| Mouth from the voice | 16 sounds, matched with the words | 11 shapes from the voice, 3 more from the camera | Not named | Yes | Yes |
| The feeling stays while they speak | Yes | Not named | Not named | Not named | Not named |
| A line acts itself from its words | Yes, listeners too | Not named | Not named | Not named | Not named |
| Your own face through the camera | Included | Included | Not named | Sold as an extra | Yes, from 14.5 |
| Your own artwork as the head | Pictures, up to 40 degrees, or a likeness that turns all the way | Yes | Yes, its strength | Yes | Yes |
| Price | Free and open | No price on the page | Free up to 100 meshes and 30 parameters, for small businesses | Bought once, no price on the page | $399.99 once |

Pages read: [Character Animator](https://helpx.adobe.com/au/adobe-character-animator/using/behaviors-reference.chromeless.html), [Cubism](https://www.live2d.com/en/comparison/), [Cartoon Animator](https://www.reallusion.com/cartoon-animator/360-head-creator.html), [Moho](https://moho.lostmarble.com/pages/features) and [what is new in Moho 14.5](https://digitalproduction.com/2026/10/21/moho-14-5-showtime-live-animation/).

## Where it falls short

- **Your own drawn face turns less.** A puppet from a picture turns by 40 degrees. A rig that an artist built in Live2D over days looks finer from the sides it was made for.
- **One hand.** The new heads have our line. They can take after your drawing, but they do not keep its strokes, and curls, buns and a face that looks aside are often missed.
- **It reads words, not meaning.** Irony, and anything said between the lines, needs a mood from you.
- **Nobody with a real face has tried the camera yet.** The tests use a drawn one.
- **Voices were tried in ten languages, made by a speech model.** Hiss, vowels, shut lips and pauses fell where they are heard in all of them. No native speaker has looked at the mouths yet.
- **Bodies are simpler than heads.** Hands go to the face on characters of the cast and on figures in a room, but not on a puppet made from a picture.
