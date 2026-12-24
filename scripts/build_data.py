"""Builds data/categories.json and data/words.txt.

Setup (any folder you like, passed as the only argument):
    pip install wordfreq
    npm i --prefix DIR wordnet-db corpora@0.0.1 an-array-of-english-words@2.0.0 naughty-words@1.2.0 world-countries@5.1.0
    python -I scripts/build_data.py DIR

The head of every category is ranked by hand in data/source/categories.txt.
Extra answers are added after it from Wikidata (scripts/fetch_wikidata.py),
WordNet and a few smaller datasets, best known first: how often the name turns up
in written English, plus how many languages have a page about it.
"""
import json, math, re, sys, unicodedata
from pathlib import Path
from wordfreq import zipf_frequency

ROOT = Path(__file__).resolve().parent.parent
MODS = Path(sys.argv[1]).resolve() / "node_modules"
CORPORA = MODS / "corpora" / "data"

GROUPS = {
    "Animals": "farm wild bird sea insect dog",
    "Food and drink": "fruit veg pizza icecream breakfast cheese herb drink sandwich candy",
    "Places": "country europe africa capital city beach space",
    "Pop culture": "boardgame videogame superhero disney carbrand shop dance greek shakespeare president sport instrument",
    "Everyday": "job kitchen bathroom school garage clothes colour flower tree body vehicle shape subject element winter round fear pocket trait",
}
TAILS = {
    "sea": [("foods/fish", "fish"), ("foods/shellfish", "shellfish")],
    "dog": [("animals/dogs", "dogs")],
    "fruit": [("foods/fruits", "fruits")],
    "veg": [("foods/vegetables", "vegetables")],
    "herb": [("foods/herbs_n_spices", None)],
    "sport": [("sports/sports", "sports")],
    "instrument": [("music/instruments", "instruments")],
    "job": [("humans/occupations", "occupations")],
    "flower": [("plants/flowers", "flowers")],
    "colour": [("colors/crayola", "colors"), ("colors/web_colors", "colors")],
    "clothes": [("objects/clothing", "clothes")],
    "element": [("science/elements", "elements")],
    "greek": [("mythology/greek_gods", "greek_gods"), ("mythology/greek_titans", "greek_titans"),
              ("mythology/greek_monsters", "greek_monsters")],
}


# More sources per topic. "wd:" is a Wikidata list, "wn:" everything WordNet files
# under that sense, "top:" the hand-ranked answers of another topic.
MORE = {
    "wild": "wd:mammal wn:mammal.1 wn:reptile.1 wn:amphibian.3 wn:bird.1",
    "bird": "wd:bird wn:bird.1",
    "sea": "wd:shark wd:whale wd:cephalopod wn:shark.1 wn:mollusk.1 wn:crustacean.1 wn:echinoderm.1 wn:coelenterate.1 wn:aquatic_mammal.1",
    "insect": "wd:beetle wd:butterfly wd:moth wd:bee wd:dragonfly wn:insect.1",
    "dog": "wd:dog wn:dog.1",
    "fruit": "wd:fruit wn:edible_fruit.1",
    "veg": "wd:vegetable wn:vegetable.1",
    "pizza": "top:cheese top:veg top:herb",
    "icecream": "top:fruit",
    "breakfast": "wn:bread.1 top:fruit",
    "cheese": "wd:cheese wn:cheese.1",
    "herb": "wd:spice wn:herb.2 wn:spice.2",
    "drink": "wd:drink wd:cocktail wn:beverage.1",
    "sandwich": "top:cheese top:veg top:herb wd:cheese wn:meat.1",
    "candy": "wd:candy wn:candy.1",
    "sport": "wd:sport",
    "instrument": "wd:instrument wn:musical_instrument.1",
    "job": "wd:job",
    "kitchen": "wn:kitchen_utensil.1 wn:tableware.1 wn:cookware.1 wn:home_appliance.1 wn:cutlery.2 top:fruit top:veg top:herb top:cheese top:drink top:breakfast",
    "bathroom": "wn:toiletry.1",
    "garage": "wn:hand_tool.1 wn:tool.1 wd:tool",
    "clothes": "wd:clothes wn:clothing.1",
    "colour": "wd:colour wn:chromatic_color.1",
    "flower": "wn:flower.1",
    "tree": "wn:tree.1",
    "body": "wn:external_body_part.1 wn:internal_organ.1 wn:bone.1 wn:muscle.1",
    "vehicle": "wd:vehicle wn:vehicle.1",
    "carbrand": "wd:carbrand",
    "boardgame": "wd:boardgame",
    "videogame": "wd:videogame",
    "superhero": "wd:superhero",
    "disney": "wd:disney",
    "greek": "wd:greek",
    "dance": "wd:dance wn:dance.3",
    "shop": "wd:shop",
    "shape": "wd:shape wn:plane_figure.1",
    "subject": "wd:subject",
    "space": "wd:moon wd:constellation wn:celestial_body.1",
    "beach": "wn:mollusk.1 wn:crustacean.1",
    "fear": "top:wild top:insect top:sea",
}
NUMBERS_OK = {"videogame", "boardgame", "disney"}

PROPER = set("dog candy country europe africa capital city shop greek shakespeare president boardgame videogame superhero disney carbrand".split())
SMALL = set("a an and as at by d for from in it of on or the to with".split())
CAPS = set("usa uk bmw mg vw gmc byd ds tvr gta cs2 csgo wow fifa jfk fdr lbj jqa cvs rei ikea asda jd tk tj wh drc dr dc hw us ii iii iv v vi viii co-op h&m b&q m&s m&ms".split()) - {"co-op", "dr", "us", "wow"}


def title(s):
    """"the lion king" to "The Lion King", for answers that are names."""
    words = s.split(" ")
    def one(i, w):
        if w == "m&ms": return "M&Ms"
        if s == "chester a arthur": return w.capitalize()
        if w in CAPS: return w.upper()
        if i and w in SMALL: return w
        return re.sub(r"(^|-)(\w)", lambda m: m[1] + m[2].upper(), w)
    return " ".join(one(i, w) for i, w in enumerate(words))


def key(s):
    """Must stay in step with key() in js/engine.js."""
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c)).replace("&", " and ")
    s = re.sub(r"[^a-z0-9 ]", "", s).strip()
    s = re.sub(r"^(the|a|an) (?=.)", "", s)
    return s.replace(" ", "")


def forms(k):
    out = {k, k + "s", k + "es"}
    if len(k) > 3 and k.endswith("s"): out.add(k[:-1])
    if len(k) > 4 and k.endswith("es"): out.add(k[:-2])
    if len(k) > 4 and k.endswith("ies"): out.add(k[:-3] + "y")
    return out


def strings(node):
    if isinstance(node, str): yield node
    elif isinstance(node, dict):
        name = next((node[f] for f in ("name", "color", "element") if isinstance(node.get(f), str)), None)
        if name: yield name
        else:
            for k, v in node.items():
                if k not in ("description", "source"): yield from strings(v)
    elif isinstance(node, list):
        for v in node: yield from strings(v)


def tail(cid):
    if cid in ("country", "europe", "africa", "capital"):
        for c in json.loads((MODS / "world-countries" / "countries.json").read_text()):
            if not (c.get("independent") or c["cca2"] in ("TW", "PS", "XK")): continue
            if cid == "europe" and c["region"] != "Europe": continue
            if cid == "africa" and c["region"] != "Africa": continue
            yield from (c["capital"] if cid == "capital" else [c["name"]["common"]])
    for path, field in TAILS.get(cid, []):
        doc = json.loads((CORPORA / f"{path}.json").read_text())
        yield from strings(doc[field] if field and field in doc else doc)


class WordNet:
    def __init__(self, folder):
        self.sets, self.senses = {}, {}
        for line in (folder / "data.noun").open():
            if line[0] == " ": continue
            f = line.split(" | ")[0].split()
            n = int(f[3], 16)
            at = 4 + 2 * n
            links = [(f[at + 1 + 4 * i], f[at + 2 + 4 * i]) for i in range(int(f[at]))]
            self.sets[f[0]] = ([f[4 + 2 * i].replace("_", " ") for i in range(n)], [t for k, t in links if k in ("~", "~i")])
        for line in (folder / "index.noun").open():
            if line[0] == " ": continue
            f = line.split()
            self.senses[f[0]] = f[-int(f[2]):]

    def under(self, sense):
        word, n = sense.rsplit(".", 1)
        todo, seen = list(self.sets[self.senses[word][int(n) - 1]][1]), set()
        while todo:
            at = todo.pop()
            if at in seen: continue
            seen.add(at)
            names, below = self.sets[at]
            todo += below
            yield names, 0


def wikidata(name):
    for line in (ROOT / f"data/source/wikidata/{name}.tsv").read_text().splitlines():
        first, links, others = line.split("\t")
        yield [first] + [o for o in others.split("|") if o], int(links)


# Datasets include things nobody wants to meet in a word game. School subjects may name hard history.
UNWELCOME = re.compile(r"\b(nazis?|neo-nazi|anti-nazi|nazi hunter|hitler\w*|swastika|holocaust|concentration camp|rapists?|sex(ual)? (offender|predator|assistan\w+|surrogate|workers?|columnist)|child sex|terrorists?|suicide|"
    r"dildo|vibrator|cock ?ring|\w*fuck\w*|blowjob|orgasm|porn\w*|pussy|bondage|fetish|dominatrix|erotic|nude|nudity|sexy|orgy|horny|xxx|bitch(es)?|strap-on|"
    r"slaves?|slavers?|slave-making|slavemaker|negro ant|darkie|blackface|kaffir|retarded|dry sex)\b", re.I)


def usable(name, cid):
    """Tidies a name from a dataset, or returns None if nobody would type it."""
    name = " ".join(re.sub(r"\(.*?\)", "", name).replace("’", "'").split()).lower()
    if not 2 < len(name) <= 36 or len(name.split()) > (6 if cid in PROPER or cid in extras else 4): return None
    if not re.fullmatch(r"[^\W\d_](?:[^\W_]|[ '&.!?:-])*", name): return None
    if cid not in NUMBERS_OK and re.search(r"\d", name): return None
    if not re.fullmatch(r"[a-z0-9]{3,}", key(name)): return None
    if cid != "subject" and UNWELCOME.search(name): return None
    return None if re.search(r"\b(list|lists|unidentified|unknown|types?|species) of\b|\bsp\.", name) else name


def fame(name, links):
    often = zipf_frequency(name, "en")
    return 1.5 * math.log1p(links) + 0.5 * often if links else 1.2 * often


def nickname(name):
    """Is this other name safe? Short or everyday words are usually about something else."""
    return len(name) > 3 and (" " in name or zipf_frequency(name, "en") < 3.6)


NOT = {"wild": "human man people person woman pig goat sheep cattle cow horse donkey cat dog mule ox livestock mammal reptile".split(), "drink": ["most", "spirit"], "breakfast": ["host"], "bird": ["pigeons and doves"], "sea": ["cetaceans"],
       "insect": ["don hugo"], "instrument": "top microphone multimedia loudspeaker soprano string".split(),
       "clothes": ["umbrella", "tattoo", "shield", "medal", "pipe", "lighter", "opium pipe"],
       "kitchen": ["american", "service", "swiss", "blood", "poison", "petrol", "goat", "blue cheese", "philadelphia"],
       "pizza": ["american", "goat", "philadelphia"], "sandwich": ["goat", "raw meat"],
       "body": ["pin", "right", "left", "animal foot", "animal leg", "bird's foot", "webfoot", "stick"],
       "shape": ["back", "armpit", "space", "normal", "side", "face", "head"],
       "job": "medicine science position profession occupation translation teaching activism consumer user refugee fan extra troll".split() + ["public relations"]}


rude = {w.lower() for w in json.loads((MODS / "naughty-words" / "en.json").read_text())}
wordnet = WordNet(MODS / "wordnet-db" / "dict")
heads = {}
group_of = {c: g for g, cs in GROUPS.items() for c in cs.split()}
cats = []
source = [l.split("|") for l in (ROOT / "data/source/categories.txt").read_text().splitlines() if l.strip() and l[0] != "#"]
for cid, _, body in source:
    heads[cid] = [[n.strip() for n in e.split("=") if n.strip()] for e in body.split(",")]


extras = {}
for line in (ROOT / "data/source/extra.txt").read_text().splitlines():
    if line[:1] not in ("#", ""):
        cid, body = line.split("|")
        extras[cid] = [[n.strip() for n in e.split("=")] for e in body.split(",")]


def candidates(cid):
    for names in extras.get(cid, []): yield names, 1
    for name in tail(cid): yield [name], 0
    for part in MORE.get(cid, "").split():
        where, what = part.split(":")
        if where == "wd": yield from wikidata(what)
        elif where == "wn": yield from wordnet.under(what)
        else: yield from ((names, 0) for names in heads[what])


for cid, prompt, _ in source:
    owner, items = {}, []                     # every accepted spelling -> its place in items

    def add(names, links):
        fresh = [n for n in dict.fromkeys(names) if key(n) not in owner]
        if not fresh: return
        for n in fresh:
            for f in forms(key(n)): owner.setdefault(f, len(items))
        items.append([fresh, links])

    for names in heads[cid]:
        if key(names[0]) not in owner: add(names, 0)
    head = len(items)
    generic = {f for w in re.findall(r"[a-z]+", prompt.lower()) for f in forms(w)}
    for names, links in candidates(cid):
        first = usable(names[0], cid)
        if not first or key(first) in generic or first in NOT.get(cid, ()) or first.startswith("domestic"): continue
        names = [first] + [n for n in (usable(n, cid) for n in names[1:12]) if n and key(n) not in generic and nickname(n)]
        known = next((owner[key(n)] for n in names if key(n) in owner), None)
        if known is None:
            add(names, links)
        else:                                 # another name for something we have
            if known >= head: items[known][1] = max(items[known][1], links)
            for n in names:
                if key(n) in owner: continue
                items[known][0].append(n)
                for f in forms(key(n)): owner.setdefault(f, known)
    extra = sorted(items[head:], key=lambda e: (-fame(e[0][0], e[1]), e[0][0]))
    names = [e[0] for e in items[:head] + extra]
    hidden = [i for i, n in enumerate(names) if n[0] in rude or rude & set(n[0].split())]
    if cid in PROPER: names = [[title(n) for n in e] for e in names]
    cats.append(dict(id=cid, group=group_of[cid], prompt=prompt, head=head, hidden=hidden, answers=["=".join(e) for e in names]))
    print(f"{cid:12} ranked {head:4}  added {len(extra):5}  {', '.join(e[0] for e in names[head:head + 4])} ... {', '.join(e[0] for e in names[-3:])}")

(ROOT / "data/categories.json").write_text(
    "[\n" + ",\n".join(json.dumps(c, ensure_ascii=False, separators=(",", ":")) for c in cats) + "\n]\n")

# Words, most used first; the ones with no measurable use follow alphabetically.
lemmas = {n for names, _ in wordnet.sets.values() for n in names if n.islower()}
words = [w for w in sorted(lemmas | set(json.loads((MODS / "an-array-of-english-words" / "index.json").read_text())))
         if re.fullmatch(r"[a-z]{2,}", w) and not {w, w.removesuffix("s"), w.removesuffix("es")} & rude]
freq = {w: zipf_frequency(w, "en", wordlist="large") for w in words}
used = sorted((w for w in words if freq[w] > 0), key=lambda w: (-freq[w], w))
rest = sorted(w for w in words if freq[w] == 0)
(ROOT / "data/words.txt").write_text(f"{len(used)}\n" + "\n".join(used + rest) + "\n")
print("categories", len(cats), "words", len(used), "+", len(rest))
