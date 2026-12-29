# Two ways to use the studio

Copyright © 2026 sloth-os. It is offered in two ways. Choose the one that fits.

## 1. Open: free, when you share your changes

The studio is free under the [GNU Affero General Public License, version 3 only](LICENSE) (AGPL-3.0-only). In short, and the license itself is what counts:

- Use it for anything, paid client work too, with as many people as you like. No fee, no account.
- Read it, change it, and pass it on.
- If you pass on a version that you changed, or let other people use it over a network, give those people its source under the same license. Set `STUDIO_SOURCE` to the address where it lies, and the studio shows it.
- Using it unchanged asks nothing of you but to leave the notices where they are.

## 2. Paid: when you want to keep your changes to yourself

A studio that builds its own version, or puts the studio inside a product of its own, and does not want to show the source, buys a license. See [the paid license](COMMERCIAL.md).

## What you make is yours

This is an additional permission under section 7 of the AGPL, version 3. It holds for everybody, with or without a paid license.

> A film, picture, sound, project file, review page, delivery or other work that you make with the studio is not covered by the studio's license, even where the studio puts parts of itself into it, such as its sets, objects, characters, templates, example scenes, sounds, or the program of a review page. You may use, sell and license these works as you wish, and a review page needs no notice and no offer of source. This permission does not extend to taking those parts out to make another animation program.

What a model made for you comes with the terms of whoever runs that model.

## What is not covered

- **The films.** The stories, characters, pictures, voices and music in `films/`, and the pictures from them in `docs/`, are shown as examples. They are not licensed for other use. The programs in `films/` are part of the studio.
- **Work by others.** It keeps its own license. The app lists it in `third-party.txt`, and every package in `node_modules` holds its own. In the Docker image, ffmpeg and the system around it come from Alpine Linux under their own licenses, some of them the GPL. A paid license does not change any of these.
- **The name.** Neither license lets you present a changed version as the original.
