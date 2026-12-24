# The asset folder (WebDAV)

The studio's server keeps a folder that opens in Finder, Explorer, a phone or any program that speaks WebDAV. Draw in Photoshop or Krita, save, and the film shows the new version.

```
http://localhost:5178/dav/
├── Assets/         pictures, sounds and videos, shared by all your films
├── Deliverables/   finished videos, each with its review
└── Film/           only with --film: the material of that film
    ├── Pictures/
    ├── Sounds/
    └── Videos/
```

`Assets` and `Deliverables` are ordinary folders on the server's disk, under `2D Animation Studio` in your home folder. Set `STUDIO_FILES` to keep them elsewhere.

## Open it

| | |
|---|---|
| macOS | Finder, Command K, `http://localhost:5178/dav/`, as a guest |
| Windows | Explorer, This PC, Map network drive, `http://localhost:5178/dav/` |
| Linux | The file manager's "Connect to server", `dav://localhost:5178/dav/`, or `davfs2` |
| Terminal | `rclone`, `cadaver`, `curl -T hero.png http://localhost:5178/dav/Assets/` |

Windows refuses files over 50 MB from WebDAV and passwords without https unless its registry says otherwise. That is a setting of Windows.

## In the editor

Under **Material**, the asset folder shows below the film's own material. Click a file to put it in the scene. The film keeps its own copy, so it still opens without the server, and it remembers which file the copy came from. When that file changes, the panel offers **Update the film**: the new version goes wherever the old one shows, as one step that can be undone. **Copy this film's material there** does the opposite. After an export, **Keep in Deliverables** files the video.

## A film with no browser

With `node server/main.ts --film my.2dfilm`, the folder `Film` is that film's material. Saving over a file there swaps it in the film at once. Programs save in roundabout ways: they write a temporary file, move the old one away and move the new one in, or delete first. So a file that is deleted or moved while the film uses it is only hidden for a minute, and the next file of that name takes its place. If none comes, it is back.

## Who can open it

- With no password, the folder opens only when the server listens to this computer alone, which is how it starts.
- When the server listens to other computers (`HOST`), the folder stays shut until `STUDIO_DAV_PASSWORD` is set. In Docker that is always so. The name is `studio`, or `STUDIO_DAV_USER`.
- The password travels readably over plain http. Beyond your own network, put the server behind https.
- `STUDIO_DAV=read` lets others look and not change. `STUDIO_DAV=off` shuts it.
- Other websites cannot reach it through your browser. Links that lead out of the folder are not followed, and a page or drawing opened from it cannot run anything.
- Deleted files stay a month in a hidden folder, `.studio`, beside `Assets`. An upload that breaks off leaves the old file as it was.

## How it is built

The server speaks WebDAV ([RFC 4918](https://www.rfc-editor.org/rfc/rfc4918)) classes 1 and 2 in about 500 lines, with no new package: `server/dav`. Class 2 means locks, without which Finder opens a folder to read only. Locks and the notes that programs leave on files last until the server stops. The little files that Finder and Explorer drop everywhere are taken in and kept in memory, never on the disk or in a list. A request for a whole tree at once is refused, as the standard allows.

It passes every check of [litmus](https://github.com/notroj/litmus), the usual test suite for WebDAV servers: 104 of them in one version, 106 in another. `rclone`, `cadaver` and a disk mounted with `davfs2` work on it. Each push to GitHub runs litmus, `rclone` and the disk again (`scripts/dav-check.sh`). Finder and Explorer themselves have not been tried: what they need comes from [the notes of sabre/dav](https://sabre.io/dav/clients/finder/), whose authors have.

## Left out

- Using somebody else's WebDAV, such as Nextcloud, as the asset folder. Sync or mount it, and point `STUDIO_FILES` at it
- Several people with names and rights of their own
- Older versions of a file
