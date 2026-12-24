# Black Sheep

A word game about thinking what nobody else is thinking. You get a prompt, name one thing that fits, and a flock of 100 sheep shows how many people would have said the same.

## Modes

| Mode | Goal |
| --- | --- |
| Today's seven | Seven prompts, the same for everyone, new at midnight. The last 30 days stay playable |
| Rarest | The fewer people who would say it, the more it scores |
| Most common | Say what everybody else would say |
| Bullseye | Land on a target between common and rare |
| Top ten | Find the ten most popular answers in 75 seconds |
| Word chain | Start with the last letter; rare words buy time |
| Which is rarer? | Pick the rarer of two answers, three lives |
| Pass the phone | Two to six players on one device; matching answers score nothing |

## Run it

It's a static site with no build step, but it needs a web server because it fetches its data.

```
npm start      # http://localhost:8000
npm test
```

Any static host works, including GitHub Pages from the repository root.

## Where popularity comes from

The numbers are **estimates, not real player counts**. Common answers in `data/source/categories.txt` are ranked by hand. Obscure answers and all word prompts are ordered by how often they appear in written English. To use real counts, replace `rarity()` and `share()` on `Topic` in `js/engine.js`.

To add a prompt, add a line to `data/source/categories.txt` (most popular answer first), put its id in `GROUPS` in `scripts/build_data.py`, and run that script. Its header lists the setup.

## Code

- `js/engine.js`: matching, scoring, daily prompts. No DOM, covered by `tests/`
- `js/app.js`: screens and modes
- `js/meadow.js`, `js/sound.js`, `js/store.js`: the flock, sounds, saved progress (this browser only)

## Data credits

- [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer: word order in `data/words.txt` (data CC BY-SA 4.0)
- [an-array-of-english-words](https://www.npmjs.com/package/an-array-of-english-words): dictionary (MIT)
- [corpora](https://www.npmjs.com/package/corpora): extra category answers (CC0)
- [world-countries](https://www.npmjs.com/package/world-countries): countries and capitals (ODbL)
- [naughty-words](https://www.npmjs.com/package/naughty-words): used to filter the dictionary (CC BY 4.0)
