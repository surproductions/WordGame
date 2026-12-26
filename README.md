# Black Sheep

A word game about thinking what nobody else is thinking. You get a prompt, name one thing that fits, and see what percentage of people would have said the same. Every answer falls into one of twelve rarity levels.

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

## iOS app

`ios/` wraps the same files in a small native app (iOS 17.5+). The **iOS app** workflow builds `BlackSheep-unsigned.ipa` on GitHub, plays the app in a simulator (`ios/UITests`), and if that passes attaches the IPA and screenshots to the `ios-latest` release. It runs when `ios/` changes, or by hand from the Actions tab.

The IPA is unsigned, so an iPhone won't install it as is. Sideload it with a tool that signs it with your Apple ID, or add an Apple Developer account for TestFlight and the App Store.

## Where popularity comes from

Each prompt starts with an **estimate**, which counts as 200 imaginary players, so real answers take over as they arrive. Each result says how many real answers it's based on.

For the estimate, common answers in `data/source/categories.txt` are ranked by hand, and `data/source/common.txt` lists what people say next. Everything after them comes from Wikidata, WordNet and a few smaller datasets, ordered by how often each name appears in written English and how many languages have a page about it. Word prompts use word frequency alone.

Real answers live in Supabase (`supabase/migrations`, client in `js/live.js`):

- The tables are private. The public key in `js/live.js` can only call `record_answer`, `answer_counts` and `record_reject`.
- Each player's first answer per prompt counts, once for Rarest and the daily, and once for Most common. Bullseye, Pass the phone and the other modes read counts but don't add to them.
- Stored per answer: a random player ID, the prompt, the answer and the time. For rate limiting (400 answers an hour), a salted hash of the IP address is kept for a couple of hours after the next play.
- Nothing is recorded from localhost. If the database is unreachable, the game uses its estimates.
- Player IDs are made in the browser, so a determined cheat can still skew counts within the rate limit.

The 90 topics hold about 158,000 answers between them, and word prompts accept about 278,000 words. To refresh the Wikidata lists, run `scripts/fetch_wikidata.py`.

### Rejected answers

Answers the game turns down are logged with the prompt and a random player ID, and deleted after 180 days. To see what players want most, run this in the Supabase SQL editor:

```sql
select * from private.wanted limit 100;
```

Add the good ones to `data/source/extra.txt` (or `categories.txt` for common ones) and rebuild.

To add a prompt, add a line to `data/source/categories.txt` (most popular answer first), put its id in `GROUPS` in `scripts/build_data.py`, and run that script. Its header lists the setup. Add new prompts at the end of the file, list their ids in a new migration, and set a new start date next to `MORE_FROM` in `js/engine.js`, so that dailies people have already played keep their prompts.

## Code

- `js/engine.js`: scoring, prompts and the daily. `js/match.js`: working out which answer somebody means. No DOM in either, covered by `tests/`
- `js/app.js`: screens and modes
- `js/live.js`: real answer counts
- `js/meadow.js`, `js/sound.js`, `js/store.js`: the flock, sounds, saved progress (this browser only)

## Data credits

- [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer: word order in `data/words.txt` (data CC BY-SA 4.0)
- [an-array-of-english-words](https://www.npmjs.com/package/an-array-of-english-words): dictionary (MIT)
- [Wikidata](https://www.wikidata.org): most topic answers (CC0)
- [Figtree](https://github.com/erikdkennedy/figtree) by Erik Kennedy: the typeface (OFL, see `fonts/LICENSE.txt`)
- [WordNet](https://wordnet.princeton.edu) by Princeton University: more answers and words (WordNet licence)
- [corpora](https://www.npmjs.com/package/corpora): extra category answers (CC0)
- [world-countries](https://www.npmjs.com/package/world-countries): countries and capitals (ODbL)
- [naughty-words](https://www.npmjs.com/package/naughty-words): used to filter the dictionary (CC BY 4.0)
