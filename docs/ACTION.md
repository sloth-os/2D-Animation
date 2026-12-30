# Fights and other action, in depth

You say who does what to whom, and when. The studio poses the bodies in real depth, brings them into reach, lands every blow where it should, moves a camera through the place, and draws each picture as ink and flat colour. No model is asked and nothing is paid for it, and any stretch of it can be turned into drawings that an artist changes line by line.

![Six pictures from two short films: blades that meet, a sword that comes down, a flying kick at a gate, a flurry of blows, a kick in the air, and somebody thrown against a temple bell](action.webp)

Above, *The Gate* ([films/duel](../films/duel)); below, *The Bell* ([films/bell](../films/bell)). Nobody drew a frame of either. Both are written as lists of beats, and their tunes are written in code too:

```bash
node films/duel/film.ts --render gate.mp4
node films/bell/film.ts --render bell.mp4
```

## Why in depth

An arm that comes at the viewer, or legs that cross in a turning kick, cannot be made from two flat drawings: the shape between them is in neither. Studios know this. MAPPA lays its fights out in 3D and draws over that by hand, action animators at Wit draw rough keys that guide a 3D camera, and Blender Studio needed five to six weeks for one drawn parkour shot in a 3D place. So this layer plans in depth as they do, and then does the drawing over as well.

## What you can do

- **Choreograph.** 24 blows (punches, kicks, throws, cuts with a blade, a flurry, a dive) and what they lead to: a hit, a block, a parry, a dodge, a catch, locked blades, somebody launched, slammed, felled or disarmed. The second you name is the second the blow lands. The run-up, the pause at the moment of the hit, the flight and getting up are worked out around it.
- **Fight in the air and with the place.** Blows follow somebody who was launched. A crate, a wall or a gate breaks when a body flies into it; a wall that holds stops the body flat, and it slides down. Fighters run up walls and turn over in the air.
- **Slow time** around a blow, and every blow keeps its second.
- **Film it.** Thirteen views with real lenses, zooms, focus, flown paths and a camera in a hand, and a director with six styles ([a film camera for drawn films](CINEMA.md)). Shots are cut by themselves to begin with, stay on one side of the fight, and step round what stands in the way. Any of them can be replaced by a camera of your own.
- **Dress it.** Clothes, hair, capes, scarves and helmets that swing, five weapons, dust, stones, cracks, blade trails, smears, speed lines, and pictures in pure black and white at the moment of a blow.
- **Take it over by hand.** Drag a joint at any moment, or turn a stretch into drawings: ink on one layer, paint on another, one drawing for each picture.

It is under **Add**, **Action in depth**, in the editor, and the AI crew does the same with `stage_fight`, `change_fight`, `get_fight`, `pose_fighter`, `fight_to_drawings` and `exchange_motion`. `get_fight` measures whether each blow touches, whether anybody is out of the picture, stands inside a wall or hides behind a pillar, and says what to change.

## Bring your own

- **Characters** as GLB or VRM, with a skeleton, their colours, their hair on springs and their faces. The fight poses them, and they are drawn in ink like everybody else.
- **Places** as GLB: a street, a hall, a yard. People stand behind its pillars and throw shadows up its steps, the camera walks round them, and what is solid stops who is thrown. The fight goes where there is most room, or where an empty object named `middle` stands.
- **Motion capture** as BVH, in and out.
- **A video of somebody**, whose movement a fighter then takes on in depth. It is good to the side and upwards, and rough towards the camera.

## What was tested

- Automated tests for all of it, among them every blow with every ending, films opened again after saving, and the models that the tests build for themselves.
- In Chrome before every publish: a fight is staged, a character and a 3D place are brought in and drawn, and the pictures per second are counted while it plays. In the last one, a brought-in character in a brought-in place played at the film's full 24 a second, on a machine without a graphics card. On the public site, a fight reached the full 30 a second after a few seconds. Both because pictures are drawn ahead.
- Seven of eight sample characters from other people's collections worked. The eighth has no wrist in one arm. Four of five sample places worked. The fifth is packed with Draco, which cannot be read yet.
- A picture of 1080 lines in a 3D place takes about a second when a film is written on an ordinary server.

## Beside other tools

The others are described from their makers' pages, and were not run here. *Not named* means that the pages read do not speak of it.

| | This studio | Harmony | Moho | Clip Studio Paint | Cascadeur |
|---|---|---|---|---|---|
| Stages a fight from a list of beats, with blows that meet | Yes | Not named | Not named | Not named | Physics helps with posing |
| Draws 3D bodies as ink lines and flat colour | Yes | Imports and poses 3D models, no lines named | Not named | Poses 3D figures to draw over | No, it is a 3D tool |
| Makes changeable drawings from them, frame by frame | Yes | Not named | Not named | Not named | No |
| Takes your own characters and places | GLB, VRM, BVH | FBX, OBJ, Alembic and others | Not checked | Not checked | Not checked |
| Fine posing of one body by an animator | Joints can be dragged | Yes | Yes, for flat rigs | Yes, for its 3D figures | Yes, what it is made for |
| Used by studios for years | No | Yes | Yes | Yes | Yes |

## What is missing

- No studio has made anything with it. The two films here are ours.
- The fighters are built from simple forms. Close to the camera, a face or a hand has less in it than one that an artist drew. Turning the stretch into drawings, or bringing a character of your own, is the way on.
- Everybody fights on one level. They do not climb the stairs of a place yet.
- Cloth swings, but does not fold, and bodies do not press each other in.
- FBX, Alembic and USD cannot be read. Every 3D program writes GLB.
- The video of a person was tried on drawn figures only, not on real footage.

Sources: [80.lv on MAPPA](https://80.lv), [Anime News Network on Wit](https://www.animenewsnetwork.com), [Blender Studio](https://studio.blender.org), and the makers' own pages for Harmony, Moho, Clip Studio Paint and Cascadeur. Read in December 2026.
