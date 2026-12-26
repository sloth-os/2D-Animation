# A camera that follows, and cuts

The camera looks at whoever does something, stays still while they stay, and goes along when they walk. Nobody has to say where it looks.

![The camera shows the whole place, finds Roise with the present, sees Roise off, and frames the two when the present is handed over](camera.webp)

In [this film](../films/cast/watch.ts) the script says who does what, and how near the camera should be. It never says where the camera is.

It can also cut from one view to the next, as an edited film does. In [this scene](../films/cast/talk.ts) the script says who says what, and the studio decides when to show whom.

![The place, Roise speaks, Sammy answers, Sammy takes the candy cane, both when Roise has it, and Roise again](camera-cuts.webp)

## Use it

In the editor, click **Camera** in the timeline, or press **C**. In the panel on the right, pick whom to **Follow**, and press **Far**, **Middle** or **Close**. Above that, choose whether it moves from one view to the next, or cuts. The camera of the whole scene is worked out at once. **Undo** takes it back.

For tools and scripts:

```json
{"tool": "follow_with_camera", "scene": 1, "close": "medium"}
{"tool": "follow_with_camera", "scene": 2, "close": "close", "who": ["Roise"], "from": 3, "until": 8}
{"tool": "follow_with_camera", "scene": 3, "close": "close", "cuts": true}
```

- `who` names figures. Without it, the camera follows whoever does something at the time.
- `close` is `wide`, `medium` or `close`.
- `cuts` lets it jump from view to view. It is good for talk.
- `from` and `until` limit it to a part of the scene. What the camera does before and after stays.
- `open_wide` begins with a view of the whole place. A whole scene begins that way unless you say no.

The answer lists where the camera stays, from when until when, and on whom.

## How it works

- **Who matters is read from the scene.** Whoever walks, speaks, takes something or gives it away does something. The object they reach for belongs in the picture too.
- **It stays, or it moves.** While the framing would hardly change, the camera does not move at all. Between two such places it makes one move of one to about two seconds, soft at both ends.
- **Nobody walks out of a move.** If a walking figure would leave the picture on the way, the camera stays a little farther off.
- **It never shows the edge.** Scenery that reaches from side to side goes on doing so, also in layers that lie farther back. A rim that a painted set has just outside the picture stays outside.
- **Heads stay on.** Whoever stands beside the one that matters is shown with the head where that is possible.
- **Somebody who never stops** is followed at an even pace, also there and back.
- **The result is ordinary camera keys.** They can be moved and changed by hand. Tilt and shake stay as they were.

### When it cuts

- **It opens with the place**, so that everybody knows where they are.
- **Whoever speaks is shown from near.** Lines count, and so does a figure without lines that is directed to talk. In a line of more than five and a half seconds it looks at the listener once.
- **When something is taken or handed over**, it shows the hands, the thing and whoever is part of it. After that comes the face of the one who has it now.
- **When somebody walks**, it shows the whole way at once.
- **A cut has to be worth it.** Two views that are nearly the same become one, because a small jump looks like a mistake. No view is shorter than 1.3 seconds.
- **Nobody is cut in two.** It tries some fifty places for the camera and takes one where the others are in the picture with their heads, or not at all. Where there is none, it shows both.
- **Words in the place stay whole.** While a title, a chart or code stands in the scenery, it shows all of it. Text that is fixed to the picture is not touched by the camera at all.
- **During a view** the camera creeps nearer by a few percent. A layer with motion blur is not smeared across a cut.

It takes less than a tenth of a second for a scene, runs on the device, and costs nothing.

## Where it falls short

- **It does not notice changes.** When somebody walks elsewhere later, press the button again. That replaces what was changed by hand in the same stretch.
- **It cuts by rules, and not by taste.** It does not hold a view for suspense or show a detail on purpose. Name a stretch and a figure for that, or move the keys.
- **Figures close together leave no single view.** Then both stay in the picture while they talk.
- **It follows figures only.** For a rolling ball or a car, set the camera by hand.
- **It does not know the story.** A silent look that matters is not followed unless you name the figure.
- **There is little room in a small place.** A picture that is as wide as the film leaves no room for a pan until the camera goes nearer.
- **Pictures get softer when it goes near.** At `close` a drawing is shown up to 2.4 times as large, and up to about 3 times when it cuts.
