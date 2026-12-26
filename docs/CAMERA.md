# A camera that follows

The camera looks at whoever does something, stays still while they stay, and goes along when they walk. Nobody has to say where it looks.

![The camera shows the whole place, finds Roise with the present, sees Roise off, and frames the two when the present is handed over](camera.webp)

In [this film](../films/cast/watch.ts) the script says who does what, and how near the camera should be. It never says where the camera is.

## Use it

In the editor, click **Camera** in the timeline, or press **C**. In the panel on the right, pick whom to **Follow**, and press **From afar**, **Whole figures** or **Close**. The camera of the whole scene is worked out at once. **Undo** takes it back.

For tools and scripts:

```json
{"tool": "follow_with_camera", "scene": 1, "close": "medium"}
{"tool": "follow_with_camera", "scene": 2, "close": "close", "who": ["Roise"], "from": 3, "until": 8}
```

- `who` names figures. Without it, the camera follows whoever does something at the time.
- `close` is `wide`, `medium` or `close`.
- `from` and `until` limit it to a part of the scene. What the camera does before and after stays.
- `open_wide` begins with a view of the whole place. A whole scene begins that way unless you say no.

The answer lists where the camera stays, from when until when, and on whom.

## How it works

- **Who matters is read from the scene.** Whoever walks, speaks, takes something or gives it away does something. The object they reach for belongs in the picture too.
- **It stays, or it moves.** While the framing would hardly change, the camera does not move at all. Between two such places it makes one move of one to about two seconds, soft at both ends.
- **Nobody walks out of a move.** If a walking figure would leave the picture on the way, the camera stays a little farther off.
- **It never shows the edge.** Scenery that reaches from side to side goes on doing so, also in layers that lie farther back.
- **Heads stay on.** Whoever stands beside the one that matters is shown with the head where that is possible.
- **Somebody who never stops** is followed at an even pace, also there and back.
- **The result is ordinary camera keys.** They can be moved and changed by hand. Tilt and shake stay as they were.

It takes less than a tenth of a second for a scene, runs on the device, and costs nothing.

## Where it falls short

- **It does not notice changes.** When somebody walks elsewhere later, press the button again. That replaces what was changed by hand in the same stretch.
- **It moves, and does not cut.** A cut from one view to another still takes two scenes.
- **It follows figures only.** For a rolling ball or a car, set the camera by hand.
- **It does not know the story.** A silent look that matters is not followed unless you name the figure.
- **There is little room in a small place.** A picture that is as wide as the film leaves no room for a pan until the camera goes nearer.
- **Pictures get softer when it goes near.** At `close` a drawing is shown up to 2.4 times as large.
