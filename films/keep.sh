#!/usr/bin/env bash
# Commits the generated material of $FILM: to this branch when the film keeps it there, else to material/$FILM.
set -euo pipefail
git config user.name "github-actions[bot]"; git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
if [ -z "$(git ls-files "films/$FILM/material")" ]; then
  export GIT_INDEX_FILE="$RUNNER_TEMP/material-index"; git add -f "films/$FILM/material"; tree="$(git write-tree)"
  old="$(git ls-remote origin "refs/heads/material/$FILM" | cut -f1)"
  new="$(git commit-tree "$tree" ${old:+-p "$old"} -m "Add generated material for $FILM")"
  git push -q origin "$new:refs/heads/material/$FILM"; exit 0
fi
git add "films/$FILM/material"; git diff --cached --quiet && exit 0
git commit -qm "Add generated material for $FILM [skip ci]"; git pull -q --rebase; git push -q
