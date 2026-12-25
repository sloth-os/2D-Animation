# From one key pose to the next

A drawn film is made of key poses and of the drawings between them. An image model sells both at the same price. In our Christmas film three of four bought sheets were drawings in between. The studio can make many of these itself: it bends one key pose into the next.

## In short

- Give a picture layer several drawings, in the editor under **Drawings** or with `set_poses`. **Bend into …**, or `bend_poses`, makes each grow out of the one before.
- It works on whole figures, busts, seated and touching figures, animals and things. No skeleton is needed.
- It costs nothing, works offline, and takes about two to six seconds for each change. After that the film plays at its usual speed.
- For each change it says whether it **bends cleanly**, whether you should **look at it halfway**, or whether it **jumps**.
- It cannot draw what neither drawing shows: a hand that comes out of a pocket, a figure that turns round, two figures that let go of each other.

## How it works

1. **A net** ([net.ts](../src/engine/between/net.ts)) of small squares lies over the first drawing, only where something is drawn.
2. **Matching** ([match.ts](../src/engine/between/match.ts)). Each knot looks for the place on the second drawing that looks like its own. Then every square is made stiff again, so that it may turn and shift but hardly stretch. This goes back and forth, first on a small copy of the picture with long ways, then finer. The same is done from the second drawing to the first.
3. **On the way** each piece turns as it goes, so a limb swings in an arc and does not shrink.
4. **One picture at a time.** First the old drawing is bent towards the new one, then the new one is shown, bent back, and straightens. They are never faded into each other, since that makes ghosts. They change places where they agree best, usually halfway. A drawing that gets pulled out of shape, such as a shirt with an arm lying on it, is left sooner.
5. **New drawing every 2 frames**, as in drawn films. The matching is kept in the film, about 8 KB for each change, so it looks the same on every device.

The idea of matching with a stiff net comes from [As-rigid-as-possible image registration for hand-drawn cartoon animations](https://dcgi.fel.cvut.cz/en/publications/2009/sykora-npar-lazysnap/) (Sýkora, Dingliana and Collins, 2009). The code is our own.

## Use it

In the editor: place a picture, go to a later moment, and pick the next drawing under **Drawings**. For a sheet with four poses press **It is a sheet of four poses**. If a hand or a foot jumps, press **Show where things go**: the next drawing shines through, and you drag from the hand to where it is there. On the timeline a bent drawing has a round mark.

With the tools:

```json
{"tool": "cut_sheet", "asset": "Boxes", "across": 2, "down": 2}
{"tool": "add_media", "scene": 1, "asset": "Boxes 1", "name": "The two"}
{"tool": "set_poses", "scene": 1, "layer": "The two", "poses": [{"at": 0, "asset": "Boxes 1"}, {"at": 1.9, "asset": "Boxes 2"}, {"at": 3.6, "asset": "Boxes 3"}]}
{"tool": "bend_poses", "scene": 1, "layer": "The two", "changes": [{"at": 1.9, "seconds": 0.7}, {"at": 3.6, "pins": [{"from": [322, 509], "to": [434, 568]}]}]}
```

**Ask an image model for key poses that bend well:** four on one sheet, the same size, place and view in each, with every hand and foot in sight in all of them. When a hand has to appear, ask for a pose in which it is just coming out.

## What it saves

We took all 135 changes from one key pose to the next in the Christmas film and bent each, with nothing shown by hand.

| | Changes | Share |
| --- | --- | --- |
| Bends cleanly, by measure | 31 | 23% |
| Said "look", and looked fine to us: a face or the hem of a coat changes at once, all else travels | 16 | 12% |
| Said "look", and a hand, an arm or a thing pops up | 20 | 15% |
| Jumps: a turned figure, a hug, a fall | 68 | 50% |

So 47 of 135, about a third, need no drawings in between. The film bought 129 sheets of those for about $6.69, of $8.92 for all its figures. A third of that is about **$2.30, or 26% of what the figures cost**.

This is counted on drawings that exist, judged by one pair of eyes. We did not make the film again. Two more things that we found:

- **One bought drawing halfway helps less than we had hoped.** Of 93 hard changes that have one, both halves came under the mark for "jumps" in 34. An image model's drawing in between often looks like one of its neighbours, and the jump only moves.
- **Sometimes bending is the better picture.** Where the bought drawings jump straight to the end pose, the bent ones lean, tilt and arrive.

The film of [three still drawings](../films/puppets/film.ts) shows it: two pandas with small boxes from the four poses of one sheet, and a walk of 8 seconds from four drawings.

## A new scene, written for it

[The Snowflake](../films/sneeze/film.ts) is ten seconds long. A flake lands on the nose of the small panda, who sneezes the hat over both eyes, and both laugh. We bought key poses only: eight, on two sheets of four. The model sheets and the painted porch are from the Christmas film.

| | Sheets | Cost |
| --- | --- | --- |
| Key poses, as they are in the film | 2 | $0.11 |
| The second sheet, drawn a first time | 1 | $0.06 |
| **Paid** | **3** | **$0.17** |
| Three drawings in between for each of the seven changes, as the Christmas film has them. Not bought | 6 | about $0.32 |

So the figures cost $0.17 instead of about $0.49, a third. All seven changes bend, five of them cleanly. The other two are the sneeze, which takes three frames, and the last laugh. Nothing was shown by hand.

**The words made the difference.** The first second sheet had the small panda on its knees in the sneeze and in the laugh. Its feet vanished, and two changes jumped. We asked again: *stays seated exactly as before, the soles of both feet towards us, both paws round the mug, only the head snaps forward*. Then none jumped. So say in every pose what stays where it is, and let one thing move.

A scene like this suits bending: two figures who stay in their place. Take the 26% above for a film with chases and hugs, and this for quiet scenes.

## What goes wrong

- **A new hand, arm or thing** is suddenly there. Ask for a drawing in which it is on its way, or let the change fall into a fast move of two or three frames.
- **An arm that swings far**, such as from hanging to straight up, is not found by itself. Show the hand. When the arm passes the face, the face is pulled along, and one more drawing is needed.
- **Faces change at once** where the drawings change. That is how drawn films do it, too. For a slow change of face use [a puppet](RIGGING.md).
- **Very different sizes or views** do not fit. Let the drawings just change.
