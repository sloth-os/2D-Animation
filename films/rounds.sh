#!/usr/bin/env bash
# Makes a film's material in rounds, so that somebody can look at the pictures while the money lasts.
# The first round makes only the shots in $SAMPLE. After each round the material goes to material/$FILM, and the run waits
# for films/$FILM/retakes.json on the branch review/$FILM with this run's number and the round:
#   { "run": 123, "round": 1, "stop": false, "takes": { "hook-2": 1 }, "places": {}, "drawings": { "hook": ["...", "..."] } }
# That file only says what to draw again and in which words. The code that runs is the code this run started with.
set -uo pipefail
notes="films/$FILM/retakes.json"; tally="$RUNNER_TEMP/spent"; bad=0
make() { node "films/$FILM/$SCRIPT.ts" --make --budget "$BUDGET" --tally "$tally" ${PICTURE_MODEL:+--pictures "$PICTURE_MODEL"} "$@"; bad=$?; bash films/keep.sh; }
make ${SAMPLE:+--shots "$SAMPLE"}
for round in $(seq "$ROUNDS"); do
  echo "Round $round is made. Waiting for review/$FILM."; answer=''
  for _ in $(seq 240); do
    if git fetch -q origin "review/$FILM" 2> /dev/null && answer="$(git show "FETCH_HEAD:$notes" 2> /dev/null)" && jq -e --argjson run "$GITHUB_RUN_ID" --argjson round "$round" '.run == $run and .round == $round' <<< "$answer" > /dev/null 2>&1; then break; fi
    answer=''; sleep 15
  done
  if [ -z "$answer" ]; then echo "Nobody answered, so the run ends here."; break; fi
  if jq -e '.stop == true' <<< "$answer" > /dev/null; then echo "Stopped by the review."; break; fi
  printf '%s\n' "$answer" > "$notes"; make
done
exit "$bad"
