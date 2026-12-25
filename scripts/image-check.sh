#!/usr/bin/env bash
# Try a built image: the page, the MCP endpoint, a render with no browser, and the processor it was made for.
# Run: bash scripts/image-check.sh IMAGE [linux/amd64|linux/arm64]
set -euo pipefail
image=$1; want=${2:-}; name=studio-check-$$; out=$(mktemp -d); chmod 777 "$out"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
got=$(docker image inspect -f '{{.Os}}/{{.Architecture}}' "$image"); echo "Made for $got"
if [ -n "$want" ] && [ "$got" != "$want" ]; then echo "It should be $want."; exit 1; fi

docker run -d --name "$name" -p 127.0.0.1::5178 "$image" >/dev/null
port=$(docker port "$name" 5178/tcp | head -1 | sed 's/.*://'); base=http://localhost:$port
for _ in $(seq 30); do curl -fs "$base/studio/info" >/dev/null && break; sleep 1; done
curl -fsS "$base/studio/info"; echo
curl -fsS "$base/" | grep -q '<title>2D Animation Studio' && echo "The page is there."
curl -fsS "$base/mcp" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"image-check","version":"1"}}}' | grep -q serverInfo && echo "MCP answers."
if curl -fs "$base/studio/info" -H 'host: elsewhere.example' >/dev/null; then echo "It answered to a strange host name."; exit 1; fi

docker run --rm -v "$out:/films" "$image" render /app/examples/the-last-lamp.json lamp.mp4 360 2>&1 | tail -1
docker run --rm -v "$out:/films" --entrypoint ffprobe "$image" -v error -show_entries stream=codec_name,duration -of compact lamp.mp4 | tee "$out/streams"
grep -q 'h264' "$out/streams" && grep -q 'aac' "$out/streams" && echo "It renders a film."
# It ends with 2 when it finds something to fix, which is an answer too.
docker run --rm -v "$out:/films" "$image" review lamp.mp4 || [ $? = 2 ]; test -s "$out/lamp.review.html" && echo "It reviews a finished video."

# The pose model and its WebAssembly work inside, on this processor.
docker run --rm --entrypoint node "$image" -e "import('/app/src/pose/node.ts').then((m) => m.poseInNode()).then((m) => m.look(new Int32Array(256 * 256 * 3).fill(120))).then((s) => { if (s.length !== 17) process.exit(1); console.log('It finds joints.'); })"

docker rm -f "$name" >/dev/null; docker run -d --name "$name" -e STUDIO_DAV_PASSWORD=check -p 127.0.0.1::5178 "$image" >/dev/null
port=$(docker port "$name" 5178/tcp | head -1 | sed 's/.*://'); base=http://localhost:$port/dav; for _ in $(seq 30); do curl -fs "$base/../studio/info" >/dev/null && break; sleep 1; done
[ "$(curl -s -o /dev/null -w '%{http_code}' "$base/")" = 401 ] || { echo "The asset folder is open without its password."; exit 1; }
echo hello | curl -fsS -u studio:check -T - "$base/Assets/hello.txt" && [ "$(curl -fsS -u studio:check "$base/Assets/hello.txt")" = hello ] && echo "The asset folder opens with its password."
