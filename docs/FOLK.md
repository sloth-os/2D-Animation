# People drawn for film

![Eight ready people, standing, in action and close up](folk.webp)

People in an action layer can be drawn the way a hand drawn feature film draws them: a few thin, even lines, one flat colour for each thing with one darker shade of it (see [Shade and a bright edge](STAGE.md#shade-and-a-bright-edge)), big clean shapes, and clothes and hair that hang, swing and fly. It is drawn again for every picture from a body that stands in depth, so the same person can be seen from every side, by any camera, without a single picture from a model.

## How to use it

- **By hand**: **Add**, **Action in depth**, then **Fighters**. Pick one of eight people to start from. Drag the picture to turn them round, and change face, hair, clothes and colours.
- **By the crew or a script**: give a fighter of `stage_fight` or `change_fight` a `drawn` look, such as `{ "like": "courier", "hair": "#334466", "cape": "#b8413f" }`. Whatever you leave out stays as it is.

Everything that people in an action layer can do goes with it: blows, running, motion capture, faces with all their moods, speech and hands, cameras and light.

## How it is drawn

1. The studio works out the skeleton of this moment, as for every figure in depth.
2. Each limb becomes a row of round discs in the picture. The outline is the skin round them, so it is one smooth line from every side. Where a limb grows out of the body, the line stops.
3. Clothes are drawn over that: robes, coats and capes are cloth that hangs from the body and lags behind it, sleeves have an inside, and folds show only where cloth is pressed, as somebody with a pen would draw them.
4. A head is three eggs with a face laid over them. Hair is a cap with tufts, long hair hangs in strands that swing. The face uses the same 35 movements as every other face here.
5. Lines are even, and as thick as the picture needs: thinner far away, and never thinner than a dot or two.

The light of the place can be laid over a person with `light_colour`, so that they sit in a night or a sunset without any shading on them.

## What was tested

Eight people, from eight sides, in four poses: no broken point and nothing outside the picture. Nine heads of hair with five kinds of ears. All tops, sleeves and trousers with cape, sash, scarf, gloves and tail. All moods. A fight, changed afterwards and opened again. One person takes about 10 thousandths of a second to draw.

## What is missing

- Hands hold and grip what a fighter holds, but fingers do not play an instrument.
- Cloth does not touch other people or furniture.
- Patterns on cloth and shadows with a hard edge are not drawn yet.
