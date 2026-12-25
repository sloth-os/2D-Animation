# Where material is kept, and the asset folder (WebDAV)

Two things here speak WebDAV. The studio can save its material [on a server of yours](#your-own-webdav-server), such as Nextcloud. And it has [an asset folder of its own](#the-studios-own-asset-folder) that other programs open.

## Your own WebDAV server

Under **Settings**, **Where material is kept**, choose between this browser and your WebDAV server. Give the address of a folder, and a name and password, an access token, or nothing. **Use this server** tries it for real: it signs in, makes its folders, and writes, reads and removes a small file. Only then is it used.

From then on the pictures, sounds and videos of all films in this browser are saved there by themselves, those that are already here included:

```
your folder/
├── Assets/Pictures/   hero ast_k3f9x01.png
├── Assets/Sounds/
├── Assets/Videos/
└── Deliverables/      finished videos and reviews, when you keep them
```

The code in a name belongs to the material. It is how a file is found again, so leave it there. The films themselves (scenes, keys, text) stay in the browser. Save a `.2dfilm` file to take one elsewhere.

### When the network is away

The browser always holds a copy, so nothing waits for the server and you can go on working. A small sign beside the film's name says how things stand: **On server**, **Saving 3**, **3 waiting**.

- **Trying again:** at once when the network is back, and otherwise after 5 seconds, then longer and longer, up to five minutes.
- **Closing the page:** loses nothing. What is missing on the server is worked out by comparing both sides, not from a list that could be lost.
- **A line that breaks in the middle:** a file is sent under a passing name and renamed when it is whole. So nobody finds half a picture, and a file whose answer was lost is not sent twice.
- **Changed there:** if somebody changes a file on the server, it is never written over. The film offers the new version under **Material**.
- **Lost there:** a file that vanished from the server is sent again from the copy here.
- **Lost here:** a file the browser no longer has comes back from the server.
- **Wrong password:** it stops and says so, because trying on could lock your account.
- **A full browser:** copies that the server certainly has make room, except those of the open film.

The studio never deletes material from your server. If you go back to **In this browser**, everything that only the server has is fetched first.

### Reaching the server

A page may only call another server if that server allows it (CORS), and most WebDAV servers do not. So the studio's own server passes the requests on:

| You run | What happens |
|---|---|
| `npm start` on your computer | Any address works, also one in your home network |
| Docker, or a studio others can open | Only servers named in `STUDIO_WEBDAV_HOSTS` (`cloud.example.com,nas.lan:8080`), so that nobody uses the studio to look around in your network. `*` allows all |
| The public site, with no server | Straight from the browser. Your server has to allow `https://sloth-os.github.io` to use `PROPFIND`, `GET`, `PUT`, `MKCOL`, `MOVE` and `DELETE` with the headers `authorization`, `content-type`, `depth`, `destination`, `overwrite` and `if-none-match` |

The studio's server can also hold the address and sign-in itself, so that no browser ever sees them: `STUDIO_WEBDAV_URL` with `STUDIO_WEBDAV_USER` and `STUDIO_WEBDAV_PASSWORD`, or `STUDIO_WEBDAV_TOKEN`. Then choose it under **Save it**. Everyone who can open that studio saves there.

A password is kept only while the page is open, unless you tick **Remember it on this device**. Then it lies unencrypted in the browser, so use an app password. The studio speaks Basic and token sign-in, not Digest.

Tried with Nextcloud, Apache, WsgiDAV, rclone and the studio's own server, each with a line cut in the middle: `node scripts/keeper-check.ts ADDRESS NAME PASSWORD`.

## The studio's own asset folder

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

While no server of your own is chosen, the asset folder shows under **Material**, below the film's own material. Click a file to put it in the scene. The film keeps its own copy, so it still opens without the server, and it remembers which file the copy came from. When that file changes, the panel offers **Update the film**: the new version goes wherever the old one shows, as one step that can be undone. **Copy this film's material there** does the opposite. After an export, **Keep in Deliverables** files the video.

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

- Films themselves on the server, so that two computers share one
- Several people with names and rights of their own
- Older versions of a file
