# House templates

Each file in `houses/` describes one house. `make.mjs` builds it with the app's own edits, checks
it, writes `<number>-<name>.house.json`, and draws it.

```
node templates/make.mjs 01                  # one house, pictures in templates/images
node templates/make.mjs                     # every house
node templates/make.mjs 01 --out none       # only build and check
node templates/make.mjs 01 --codex <folder> # also a picture beside the Codex house it answers
```

`kit.js` explains each method. A house only passes when every room can be reached, every floor is
held up, no door swings into anything, stairs have headroom and a landing, the file opens again, and
Walk gets in over the steps.
