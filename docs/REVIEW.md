# Reviewing a finished film

A film goes wrong in two ways. Some faults can be counted, such as a black gap or a sound track that is too quiet. Others have to be seen, such as an arm that is missing. The studio treats them apart: it counts first, on every frame, and only then lets a model look, if you want one to.

## Use it

- **In the editor:** press **Review**, then **Check it**. It works on the open film with nothing exported, and on any video file. Click a time to go to that moment. **This is fine** puts a finding aside, and it stays aside in the next review.
- **After an export:** press **Review this file** under the finished video. A file kept in Deliverables gets its review beside it, as a page anyone can open.
- **From a terminal,** with `ffmpeg`:

```bash
node server/main.ts review my-film.mp4
LLM_BASE_URL=... LLM_API_KEY=... LLM_MODEL=... node server/main.ts review my-film.mp4 --look normal --brief "Two pandas rescue a fox"
```

It writes `my-film.review.html` and `my-film.review.json`, and ends with 2 when something has to be fixed, so a script can stop there.

- **By the crew and MCP clients:** the tool `review_film` measures the film, or one scene of it. With `look` it also sends sheets of pictures and the questions to answer, so that the client's own model does the looking.

## What is counted

| Check | How |
|---|---|
| Black gaps | Frames with no light. A gap with no fade around it has to be fixed. A fade is fine |
| Frames that do not belong | A frame, or a part of one, that differs from the frames on both sides while those two agree. More than two in a film count as a style, such as frames of ink in a fight |
| Still pictures | Nothing moves for four seconds or more. Only a note: a held pose is part of animation |
| Flashing | More than three pairs of opposite swings in light, or in strong red, within a second, over a quarter of a ninth of the picture. This follows [WCAG's rule](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html). It is a warning, not a certificate: broadcasters ask for a certified test |
| Streaked edges | The last rows or columns repeat one another while the picture just inside does not |
| Shots | Where the cuts are, and shots under a third of a second |
| Loudness | LUFS, measured as in ITU-R BS.1770 with its gates. Online players aim for about -14 |
| Sound | Peaks between samples, cut-off waves, silence, a dead channel, a track that is shorter or longer than the picture |
| The file | Codecs, colours, size, and whether a web page can play it before all of it has arrived |

For a file, this takes about a seventh of the film's length on four cores.

## What a model does

Models that see are not good judges of a film. In [one study](https://arxiv.org/html/2601.20297v1) of faults in made videos, the best ready-made model was right about two times in three, and plain questions with one fault each worked better than open ones. [Another](https://arxiv.org/pdf/2604.15299) reached the same shape for animation. So the studio does this:

1. **Choose the moments.** Every shot is shown at least once where there is room, long shots more often. One sheet shows the whole film side by side, to compare the characters. Moments where much changes without a cut are shown as four frames in a row.
2. **Ask plain questions.** "Does a figure have a wrong number of arms, legs, hands, ears or eyes?" Ten of them, each with yes or no for each picture.
3. **Look twice.** Every yes is shown again, large and alone, with a reminder that such remarks are often wrong. If the second look says no, it is dropped. If it is not sure, it becomes a note that says so.

| | Sheets of pictures | Second looks, at most |
|---|---|---|
| Quick | 4 | 4 |
| Normal | 12 | 10 |
| Thorough | 30 | 24 |

The dialog says how many pictures will go to which model before anything is sent. Nothing is sent without that press. Writing inside the pictures is treated as part of the film and never as an instruction.

## What it was tried on

The Long Red Scarf, a film of 5:21, had a drawing that tore for a second at 3:22 in its first cut. We had missed it, and it was then repaired. The review marks that moment, five more places with streaked edges and one jump in the first cut, and marks nothing in the repaired one. In The Last Bamboo it finds flashing in four places, and it finds the ink frames, which are meant to be there. The five sample films in motion graphics turned out to be quiet, at -24 to -32 LUFS.

The looking was tested with a stand-in model that gives fixed answers, which proves the path and not the eyes. How well a real model does on a real film has not been measured yet.

## What it cannot do

- It does not watch the film in motion or listen to it. Timing, acting, lip sync, jokes and whether the music fits are yours to judge. Watch the film once yourself.
- It misses things. "Nothing found" means that these checks found nothing.
