#!/bin/zsh
# A commit shipped to main with its version given at the push, not at the edit: sessions working side by side never
# take the same number. The changes staged (git add) are committed, put on origin/main, VERSION in src/main.js set to
# main's + 1, the subject ended with it, then pushed, tagged v<version> (its tag pushed too); a push refused because
# another session went first starts again from main, any other refusal stops. Never edit VERSION yourself.
# tools/ship.sh "subject without its version" ["body: the Co-Authored-By line…"]
# STEP=1 tools/ship.sh …: a step the user names (0.1 → 0.2): the middle number up, the last one back at 0
repo="${0:A:h:h}"; cd "$repo" || exit 1
subject=$1; body=$2
[[ -n $subject ]] || { echo 'tools/ship.sh "subject" ["body"]'; exit 1; }
git diff --cached --quiet && { echo "nothing staged: git add first"; exit 1; }
git diff --cached src/main.js | grep -q "^[-+]const VERSION" && { echo "VERSION changed by hand: leave it to tools/ship.sh"; exit 1; }
version() { grep -o "VERSION = '[^']*'" src/main.js | cut -d"'" -f2; }
stamp() { sed -i '' "s/VERSION = '$1'/VERSION = '$2'/" src/main.js; }
message() { print -r -- "$subject (v$1)${body:+

$body}"; }
# (the rooms' server, when it or the rules it runs changed in this commit: deployed once pushed)
deploy() {
  git diff --quiet HEAD~1 HEAD -- server src/game.js src/hexsphere.js && return
  (cd server && ./node_modules/.bin/wrangler deploy 2>&1 | grep -q "Uploaded") && echo "rooms' server deployed" || echo "rooms' server NOT deployed: cd server && npx wrangler deploy"
}
git commit -q -m "$(message pending)" || exit 1
for try in 1 2 3 4 5; do
  git fetch -q origin main || exit 1
  # (a real conflict, two sessions on the same lines: stopped, the commit kept, for a person to look at)
  git rebase -q --autostash origin/main || { git rebase --abort; echo "conflict with origin/main: the commit is kept, rebase by hand"; exit 1; }
  base=$(git rev-parse origin/main) old=$(version); new="${old%.*}.$(( ${old##*.} + 1 ))"
  if [[ -n $STEP ]]; then parts=(${(s:.:)old}); new="${parts[1]}.$(( parts[2] + 1 )).0"; fi
  stamp "$old" "$new"
  git add src/main.js && git commit -q --amend -m "$(message $new)" || exit 1
  # (its tag v0.1.N on it, pushed with it: a version found by its name, git diff v0.1.30 v0.1.34)
  out=$(git push -q origin HEAD:main 2>&1) && { git tag -f "v$new" HEAD >/dev/null && git push -q origin "v$new" 2>/dev/null; echo "shipped v$new: $(git log --format='%h %s' -1 | cut -c1-90)"; deploy; exit 0; }
  # (refused: the number given back, so the next rebase meets no change on its line)
  stamp "$new" "$old"
  git add src/main.js && git commit -q --amend -m "$(message pending)" || exit 1
  git fetch -q origin main || exit 1
  [[ $(git rev-parse origin/main) != $base ]] || { echo "push refused, main unmoved: the commit is kept\n$out"; exit 1; }
  echo "main moved, try $(( try + 1 ))"
done
echo "not shipped after 5 tries: the commit is kept"; exit 1
