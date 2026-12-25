# Vectors: what they do for cost, speed and quality

The studio can turn a picture made of pixels into shapes. This page says how, and what it does and does not buy, measured on drawings of [The Last Bamboo](../films/pandas/STORY.md).

## In short

- **Cost of image and video models: no change by itself.** They take pixels and give pixels, and are paid per picture or per second. A vector has to be turned back into pixels before it can be sent.
- **What vectors do:** a drawing stays crisp in close-ups and in 4K, loses its grain, and gets the flat look of a painted cel. Fine lines and soft paint suffer.
- **What makes a film faster:** asking for all shots at the same time.
- **What brings it nearer to a series like Naruto:** many more drawings. The Last Bamboo has about 0.8 a second. A television episode has about 5 to 8.
- **What makes that many affordable:** several small drawings in one paid picture. Not tried yet, because it costs money.

![One detail four ways](vectors.webp)

## How it works

[vectorize.ts](../src/engine/vectorize.ts) has no dependencies, works offline, and runs the same in a browser (beside the page, in a worker) and in Node.

1. The picture is doubled in size with soft steps, so an outline can run between two pixels. Grain is taken out and edges are left alone.
2. Neighbouring pixels of one colour form patches. Patches are joined two by two, always the pair whose joining costs least for the length of outline it saves. This is region merging for the Mumford-Shah model. A patch may hold an even run of colour, so a sky needs few shapes.
3. The soft pixels along an edge are given to the nearer side. Inked lines are darker than both sides, so they stay.
4. Each outline between two patches is placed where the colour is half one and half the other, then fitted with Bézier curves once, and both patches use it.
5. Shapes are stacked from large to small, with no holes, as [VTracer](https://github.com/visioncortex/vtracer) does. The result is plain SVG.

A picture is drawn again at the size it is shown, so the camera can go close. A model that is given one as a reference gets a PNG.

Why this way:

- [A review of vectorizing methods](https://arxiv.org/pdf/2306.06441) found the learned ones slow, from half a minute to two hours a picture, and none that makes an exact copy.
- [StarVector](https://arxiv.org/html/2312.11556v4) writes SVG with a language model. That suits icons: it has room for 8,000 to 16,000 tokens, and one of our drawings is 3 million characters.
- [Vectorizing cartoon animation](https://cg.cs.tsinghua.edu.cn/papers/TVCG_2009_cartoon.pdf) (2009) reached the same split as studios use: figures as shapes, painted backgrounds as pixels. Smoke, fire, grass and soft light do badly as shapes. We see the same.

## Measured

Every fourth picture, 60 in all, 1920×1080, on one core of a four-core server. Middle value, with the range that holds eight of ten.

| | As drawn, turned into vectors | Range |
| --- | --- | --- |
| Time | 7.9 s | 6.4 to 12.6 s |
| Shapes | 9,459 | 4,013 to 18,176 |
| Size, compressed | 976 kB (the WebP picture is 456 kB) | 567 to 1,401 kB |
| Likeness (SSIM, 1 is the same) | 0.85 | 0.79 to 0.89 |
| Likeness (PSNR) | 28.8 dB | 26.8 to 31.4 dB |
| Steepness of edges beside the original | 1.00 | 0.90 to 1.09 |

So a vector drawing is about twice as large as the picture, not smaller. Much of the lost likeness is grain, which is meant to go.

Then each drawing was shrunk to 1075×605, about a third of its pixels, and brought back to full HD in two ways:

| | Enlarged as pixels | Turned into vectors |
| --- | --- | --- |
| Steepness of edges | 0.51 | 0.73 |
| Likeness (SSIM) | 0.92 | 0.79 |

Vectors give back the crisp outline, and lose small things such as the lines of a mouth. They help large, plain figures, and do not replace a drawing with more pixels where a face fills the picture.

`node scripts/vector-study.ts FOLDER OUT.csv` measures any folder of pictures.

## Does it lower the cost of requests?

| Idea | Does it? | Why |
| --- | --- | --- |
| Send vectors to an image or video model instead of pictures | No | [Gemini](https://ai.google.dev/gemini-api/docs/image-understanding) lists PNG, JPEG, WebP, HEIC and HEIF. References are priced by the picture, output by the picture or the second. |
| Send SVG as text to a language model | It costs far more | One drawing is about 3 million characters. As a picture it is a few tiles of 258 tokens. |
| Buy a small picture and enlarge it as vectors for 4K | Yes, about half | Seedream 5.0 pro lists $0.045 up to 2.6 million pixels and $0.09 above. Plain enlarging saves the same and looks softer. |
| Move a drawing instead of buying the next one | A little | Of 127 pairs of neighbouring drawings in the film, 16 differ in less than a tenth of the picture. That is about 6% of the bill, and it does not need vectors. In quiet shots it is far more: see [the standoff](#a-quiet-shot-out-of-one-drawing). |
| Several small drawings in one paid picture | Yes, to about a quarter each | A sheet of 2×2 at 2150×1209 gives four of 1075×605 for one price. Vectors then help with crispness. Seedream keeps four poses consistent on one sheet: see [the trial](#one-blow-in-sixteen-drawings). |

## What makes a film faster

Times from the run that drew the panda film:

- One drawing took about 100 seconds, and six were asked for at a time: 205 drawings in 59 minutes.
- Only the drawings within one shot have to wait for each other, at most four in a row. If the provider allowed all 96 shots at once, the same work would take 6 to 7 minutes. Set `at_once` in the **Film material** workflow, or `AT_ONCE`. Providers limit requests a minute, so go up in steps. Nothing above 6 has been tried.
- Rendering five minutes in full HD took under 6 minutes on four cores, so it is not what holds a film up.

## What brings it nearer to Naruto

A [Chinese account of what episodes cost](https://bgm.tv/blog/364751) puts a 24-minute episode at about 320 shots, 1,500 to 2,500 key drawings and 7,000 to 9,000 drawings in between, and up to 12,000 for the best. That is about 5 to 8 a second, with more in fights. The famous [fight with Pain](https://www.slashfilm.com/948641/the-naruto-fight-that-changed-animation-history/) had six to seven weeks of storyboards and two and a half months of animation, by a handful of leading animators who bent and smeared the figures at speed.

So the gap is drawings and the choice of poses. It is not sharpness, and vectors do not close it.

**Can the drawings in between be had for nothing?** Not from ours. ffmpeg's motion interpolation between two poses of `hook` tore the small panda into streaks, because the poses are too far apart. A [test of tools made for this](https://yosefk.com/blog/the-state-of-ai-for-hand-drawn-animation-inbetweening.html) says the same: small moves work, large ones and turning heads break.

**What five minutes at six drawings a second would cost**, 1,800 drawings, list prices, two references each, no retakes:

| Way | Paid pictures | Cost |
| --- | --- | --- |
| One drawing a picture, Seedream 5.0 pro, as now | 1,800 | about $92 |
| Four on a sheet, Seedream 5.0 pro | 450 | about $23 |
| Four on a sheet, Seedream 5.5 | 450 | about $16 |
| A video model at $0.10 a second, for comparison | none | about $30 a take |

Retakes added about a seventh when each picture held one drawing. In the first trial below seven sheets were bought to keep four, and in the ten blows after it 46 to keep 38. At the second rate the $23 becomes about $31.

## One blow in sixteen drawings

![Sixteen drawings of one blow](blow.webp)

The hook and the palm of the panda film, six drawings there, were drawn again as sixteen, on four sheets of 2×2 from Seedream 5.0 pro. Each sheet was given the last drawings of the sheet before. `node films/pandas/poses.ts --render out.mp4` makes the comparison: the shot as it is in the film, the new one, and the new one at half speed with nothing over it.

| | In the film | Four on a sheet |
| --- | --- | --- |
| Drawings | 6 in 3.2 seconds | 16 in 3.6 seconds |
| Paid pictures | 6 | 7, of which 4 were kept |
| Cost at list prices | $0.324 | $0.396 |
| Size of a drawing | 1920×1080 | 1072×603, enlarged to full HD |

What held up:

- **The characters:** face, scarf, coat and armour stayed the same in all sixteen.
- **The place:** the drawings lay up to 24 full HD pixels apart. `films/cels.ts` lays them over each other and gives them all one background, so only the figures move.
- **The poses:** wind-up, swing, duck, turn, lunge, blow, flight, landing and crouch all came as asked.

What did not:

- **Direction:** the model lost track of which way a turning or flying figure faces. One turned to the front too soon, one had the two fighters change sides, and one flew with his head the wrong way round. Those were the three sheets bought again. Saying where the face, the chest and the belly point fixed it.
- **Even steps:** some neighbouring drawings are nearly the same, and others are half a turn apart, as the first two are. How long each one stays on screen hides part of that.
- **Fine detail:** at a quarter of the picture each, lines are softer than in the film. It shows in close-ups, not in a wide shot like this one.

## Ten more blows

![Twelve drawings of the violet fist](blows.webp)

Ten more blows of the film were drawn the same way, several at a time, and all eleven are now in it. `films/pandas/blows.ts` says what happens in each drawing, `timing.ts` how many film frames it stays up.

| | Before | Now |
| --- | --- | --- |
| Drawings in these 27 seconds | 36 | 168, of which 4 are left out |
| Drawings a second | about 1.3 | about 6 |
| Paid for the ten new blows | | $2.58: 46 sheets, of which 38 were kept |

What we learned on the way:

- **Say where everybody is and which way he faces, in every drawing.** With that, eight sheets in 46 had to be bought again, not three in seven.
- **Say how big he is.** Four of the eight had a figure that grew or shrank from one drawing to the next, or left the picture. "The same size as before" and "half as big as" helped.
- **One bad drawing does not cost a sheet.** With sixteen, one can be left out and its neighbour held longer.
- **Do not cover the best drawing.** Ink frames over a blow hid the drawing of its force, so that one is held until they are gone.

## A quiet shot out of one drawing

*The studio can now do this by itself for a whole figure: see [one drawing that moves](RIGGING.md).*

![The same two moments, vectors on the left and pixels on the right](standoff.webp)

In the eleven blows, 157 steps lead from one drawing to the next. The middle one changes 23% of the picture, and only 4 change less than a tenth. So a fight needs new drawings.

A quiet shot does not. The standoff before the fight is 4.8 seconds and had three drawings. [standoff.ts](../films/pandas/standoff.ts) makes 39 out of the first one, eight a second: both breathe, the scarf and the coat move in the wind, Bao blinks and sinks into his stance when a gust comes, the bamboo leans and the puddles waver. [layers.py](../films/pandas/layers.py) cuts the drawing into parts along its ink, from rough outlines set by hand, and [rig.ts](../films/rig.ts) bends them in two ways with the same moves.

| | Vectors | Pixels |
| --- | --- | --- |
| Bought pictures | none | none |
| Ready to move | 21 s | under 1 s |
| One drawing at 2400×1350 | 1.4 s | 1.4 s |
| Edges when enlarged | sharp | a little soft |
| Fine pencil lines, fur, paper grain | broken up or gone | kept |
| Fits the painted background | flatter than it | yes |

So the saving comes from moving a drawing. Vectors are not what makes it possible, and at full HD pixels look better here. Vectors are the choice for a flat cel look, or when the camera goes far in.

**What it could mean for five minutes at six drawings a second.** About 170 of the film's 300 seconds are quiet or talking, 27 are the redrawn blows, and 110 are other action. If every quiet shot can be made this way, only the 110 seconds are left to buy: about 165 sheets, or $11 with the redraws of last time, and not $31. One shot has been tried, not all of them.

The limits: each shot needs its outlines set and its moves written. Nothing can turn round, for there is no other side to show. What a part covered has to be made up, which shows as a smudge when a part moves further than about 10 pixels.

Other steps, in the order we would take them:

1. More drawings where a blow lands, and none more where a pose is held. Fights need them, talking does not.
2. Smears and bent poses asked for in words, one or two frames each, at the fastest moments.
3. Figures and backgrounds drawn apart, as studios do. A figure can then be a vector cel over a painted set, and the camera can move between them. Seedream 5.5 can [give back separate clear layers](https://blog.segmind.com/seedream-5-5-is-here-edit-in-rounds-transparent-pngs-and-layers/), each paid as a picture.
4. A model made for cartoon in-betweens, such as [ToonComposer](https://arxiv.org/html/2508.10881), on a rented graphics card. It turns one coloured drawing and a few sketches into a moving shot. Not tried.
