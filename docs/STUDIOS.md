# What a leading video studio needs before it buys

Read on 28 and 29 December 2026: delivery rules of broadcasters and streamers, the tools studios plan and review with,
and what agencies and brands say holds them up. Then the studio was tested the way such a buyer would test it.

## What they ask for

| Who asks | What they want | Where it is written |
| --- | --- | --- |
| Broadcasters | ProRes 422 HQ or 4444 in a .mov, BT.709 marked in the file, 23.976 pictures a second, the program at 01:00:00:00, a slate, −24 LKFS ±2 with peaks under −2 dBTP | Nelvana/Corus, Paramount Kids and PBS delivery documents |
| Broadcasters | Sound in stems: dialogue, narration, music, effects, music and effects together, and each character alone | Paramount Kids, Nelvana/Corus |
| Broadcasters, streamers | A version without words, captions as SCC and timed text (IMSC 1.1), a cue sheet of the music, a report on flashing | PBS, Netflix, Paramount Kids |
| Editors | The cut in Premiere, Resolve, Avid or Nuke Studio, not one flat file | OpenTimelineIO, FCP XML, CMX 3600 |
| Clients and directors | Notes on a spot in a frame, versions side by side, an approval that is kept | Frame.io, Toon Boom Producer |
| Producers | Every shot with its state, who has it, and when it is due, out to a spreadsheet | Toon Boom Producer, ShotGrid, Kitsu |
| Brands | Their colours, letters and marks kept to by the tool itself, and every size and language of one film at once | XR study of late launches, Innervate/NewtonX 2026 |
| Lawyers | What was made with AI, with what, from what, who agreed, marked in the file for machines to read | Netflix guidance on generative AI, EU AI Act article 50 |
| IT | Who may see and change what, a record of who did it, films kept on the studio's own server | MPA and TPN content security practices |

## What the test found on 29 December 2026

| Asked for | Found |
| --- | --- |
| A master file | H.264, 8 bits, 4:2:0, no colour marks, one sound track, 24 but not 23.976. No ProRes, no see-through video |
| Loudness by destination | Always about −14 LUFS |
| Stems, cue sheet, textless | None |
| Captions | SRT only |
| Timecode, slate | None |
| Edit interchange | None |
| Client notes, versions, approval | None; the review was the machine's own |
| Shot list | None |
| Brand rules, sizes, languages | One theme for a film, by hand |
| AI record | Model, prompt and price of each picture kept in the film, but no report, no consent, no mark in the file |
| Accounts, record, films on the server | None; only material went to the server, films stayed in one browser |

## What stands in its place now

| Asked for | Built |
| --- | --- |
| A master file | ProRes 422 HQ and 4444 with a see-through ground, colours marked, a timecode track, 24-bit sound, 23.976 pictures for America and 25 for Europe, bars, slate and pop. Made in the browser and by the server |
| Loudness by destination | Measured and brought to what each of five destinations asks, with a limiter for true peaks |
| Stems, cue sheet, textless | Stems that add up to the mix, music and effects, one for every voice, a cue sheet, a copy without titles |
| Captions | SRT, WebVTT, IMSC 1.1, and SCC for line 21, with reading speed checked |
| Edit interchange | OpenTimelineIO, Final Cut XML for Premiere and Resolve, CMX 3600, with every shot and sound in a file of its own |
| Layers | Photoshop files in and out, brought up to date when the artist saves again; every layer as a see-through film for After Effects and Nuke |
| Client notes, versions, approval | Notes on a spot in a frame, review copies as one file or as a link, versions compared in words and pictures, an approval that knows when the film changed |
| Shot list | Numbers that stay, steps, people, days, what is late, and what changed after it was called done; out to a spreadsheet and back |
| Brand rules, sizes, languages | A brand's colours, letters, words and logo, checked and mended; upright, square and other shapes from the same film; lines and titles in other languages, with their voices |
| AI record | Every piece with its source, model, price, licence and consent; the client's rules kept before anything is made; a statement in every file (IPTC) and in the papers |
| Accounts, record, films on the server | Three roles, a second step, single sign-on, films held by one person at a time, links with an end and a passcode, a record that shows when it was touched |

## What is still missing

Nobody should be told that these are there.

- **A price and a contract.** The studio is open under the AGPL, and a [paid license](../COMMERCIAL.md) is offered to those who keep their changes to themselves. What it costs, and the agreement that both sides sign, are for the owner and a lawyer to settle.
- **Audits.** Large studios ask suppliers for a TPN assessment, and agencies for SOC 2. Both are done by assessors, on a company and not on a program. The accounts, the second step and the record answer some of their questions.
- **Signed content credentials (C2PA).** The statement on AI in the files is not signed. Signing needs a certificate that belongs to the studio.
- **Tried in other programs.** The files were read back by ffmpeg, the official OpenTimelineIO library and two Photoshop readers. Nobody has opened them in Premiere, Resolve, Avid, After Effects or Photoshop yet.
- **A certificate for flashing.** The studio measures flashes by the usual limits. British and Japanese broadcasters ask for a certificate from a Harding test.
- **Cinema and studio masters.** No DCP and no IMF package, no HDR, no 5.1 sound. Pictures are drawn with 8 bits a colour, also in a 10-bit ProRes.
- **Two people in one film at once.** One person holds a film, the others watch. Editing together, as in Figma, is not there.
- **A render farm.** One computer makes a delivery. A long film with every layer takes hours.
