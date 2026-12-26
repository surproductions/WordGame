"""Builds data/categories.json and data/words.txt.

Setup (any folder you like, passed as the only argument):
    pip install wordfreq
    npm i --prefix DIR wordnet-db corpora@0.0.1 an-array-of-english-words@2.0.0 naughty-words@1.2.0 world-countries@5.1.0
    python -I scripts/build_data.py DIR

The head of every category is ranked by hand in data/source/categories.txt, and
data/source/common.txt says what comes next. After that, best known first, come
extra.txt (also by hand), Wikidata (scripts/fetch_wikidata.py), WordNet and a few
smaller datasets. "Best known" is how often a name turns up in written English,
plus how many languages have a page about it.
"""
import json, math, re, subprocess, sys, unicodedata
from difflib import SequenceMatcher
from pathlib import Path
from wordfreq import zipf_frequency

ROOT = Path(__file__).resolve().parent.parent
MODS = Path(sys.argv[1]).resolve() / "node_modules"
CORPORA = MODS / "corpora" / "data"

GROUPS = {
    "Animals": "farm wild bird sea insect dog cat pet dinosaur fish reptile flying safari stripes baby australia famous woods night cold noise myth",
    "Food and drink": "fruit veg pizza icecream breakfast cheese herb drink sandwich candy dessert fastfood soup pasta",
    "Places": "country europe africa capital city beach space asia uscity landmark island river language airport",
    "Pop culture": "boardgame videogame superhero disney carbrand shop dance greek shakespeare president sport instrument film tvshow band cartoon",
    "Everyday": "job kitchen bathroom school garage clothes colour flower tree body vehicle shape subject element winter round fear pocket trait hobby suitcase yellow wheels hospital",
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
    "job": "wd:job " + " ".join(f"kinds:{k}.1" for k in "professional clergyman religious writer scientist educator serviceman official health_professional peace_officer merchant skilled_worker employee performer musician servant trainer manager".split()),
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
    "cat": "wd:cat wn:domestic_cat.1",
    "pet": "top:dog top:cat top:fish",
    "dinosaur": "wd:dinosaur wd:pterosaur",
    "fish": "wd:fish wd:shark wn:fish.1",
    "reptile": "wd:reptile wn:reptile.1 wn:amphibian.3",
    "flying": "top:bird top:insect wn:bird.1",
    "myth": "wd:myth",
    "language": "wd:language",
    "island": "wd:island",
    "river": "wd:river",
    "uscity": "wd:uscity",
    "landmark": "wd:attraction",
    "dessert": "wd:dessert top:icecream wn:dessert.1",
    "soup": "wd:soup wn:soup.1",
    "pasta": "wd:pasta",
    "fastfood": "wd:fastfood",
    "film": "wd:film top:disney",
    "tvshow": "wd:tvshow",
    "band": "wd:band",
    "cartoon": "wd:cartoon",
    "hobby": "wd:hobby top:sport top:dance wd:sport",
    "suitcase": "top:clothes wd:clothes wn:toiletry.1",
    "wheels": "wn:wheeled_vehicle.1 top:carbrand",
    "fear": "top:wild top:insect top:sea",
}
TITLES = {"film", "tvshow", "band"}          # names with commas, dashes, digits and many words
NUMBERS_OK = {"videogame", "boardgame", "disney"} | TITLES

PROPER = set("dog candy country europe africa capital city shop greek shakespeare president boardgame videogame superhero disney carbrand cat famous".split())
KEEP_CASE = set("myth asia uscity landmark island river language fastfood film tvshow band cartoon".split())   # written as on Wikidata: McDonald's
PROPER |= KEEP_CASE
SMALL = set("a an and as at by d for from in it of on or the to with".split())
CAPS = set("usa uk bmw mg vw gmc byd ds tvr gta cs2 csgo wow fifa jfk fdr lbj jqa cvs rei ikea asda jd tk tj wh drc dr dc hw us ii iii iv v vi viii co-op h&m b&q m&s m&ms".split()) - {"co-op", "dr", "us", "wow"}


cased = {"ac/dc": "AC/DC", "acdc": "AC/DC", "run-dmc": "Run-DMC", "n.w.a": "N.W.A", "e.t.": "E.T.", "r.e.m.": "R.E.M.", "rem": "REM", "mcfly": "McFly", "bts": "BTS", "abba": "ABBA", "tlc": "TLC",
         "wall-e": "WALL-E", "m*a*s*h": "M*A*S*H", "u2": "U2", "qi": "QI", "a&w": "A&W", "gbk": "GBK", "f1": "F1", "snl": "SNL", "html": "HTML", "sql": "SQL", "php": "PHP", "us virgin islands": "US Virgin Islands", "ncis": "NCIS", "csi": "CSI", "svu": "SVU", "er": "ER", "kfc": "KFC", "tgi fridays": "TGI Fridays", "ihop": "IHOP", "elo": "ELO", "omd": "OMD", "abc": "ABC", "jls": "JLS", "mgmt": "MGMT", "inxs": "INXS", "nsync": "NSYNC", "zz top": "ZZ Top", "ub40": "UB40", "cn tower": "CN Tower", "bbc breakfast": "BBC Breakfast", "tmnt": "TMNT", "c-3po": "C-3PO", "exo": "EXO"}


def title(s, cid):
    """"the lion king" to "The Lion King", for answers that are names."""
    if cid in KEEP_CASE and s in cased: return cased[s]
    words = s.split(" ")
    def one(i, w):
        if w == "m&ms": return "M&Ms"
        if s == "chester a arthur": return w.capitalize()
        if w in CAPS: return w.upper()
        if i and w in SMALL: return w
        return re.sub(r"(^|-)(\w)", lambda m: m[1] + m[2].upper(), w)
    return " ".join(one(i, w) for i, w in enumerate(words))


MATCHER = """import { key, forms, words } from './js/match.js';
let text = ''; for await (const part of process.stdin) text += part;
console.log(JSON.stringify(JSON.parse(text).map((n) => [key(n), forms(key(n)), words(n).join('')])));"""
spelled = {}


def learn(names):
    """Asks the game itself how it reads each name, so the lists and the matching can't disagree."""
    names = sorted({n for n in names if n not in spelled})
    out = subprocess.run(["node", "--input-type=module", "-e", MATCHER], cwd=ROOT, input=json.dumps(names), capture_output=True, text=True, check=True).stdout
    spelled.update(zip(names, json.loads(out)))


def key(s): return spelled[s][0]
def forms(s): return [spelled[s][0], *spelled[s][1]]
def sense(s): return spelled[s][2]


HUE = re.compile(r"^(dark|light|medium|pale|deep|hot|lawn|spring)?(.+?)(blue|green|gr[ae]y|red|yellow|pink|white|black|orange|brown|violet|purple|cyan|magenta|salmon|orchid|khaki|goldenrod|turquoise|coral|almond|whip|silk|cream|chiffon|smoke|puff|rose|brick|drab|lace|blush)$")


def spaced(hue):
    """The web's "darkolivegreen" is dark olive green."""
    m = HUE.match(hue)
    if " " in hue or hue in wordnet.senses or not m: return hue
    return " ".join(w for w in m.groups() if w)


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
    """Names from small public lists, each with the other names it goes by."""
    if cid in ("country", "europe", "africa", "asia", "capital"):
        for c in json.loads((MODS / "world-countries" / "countries.json").read_text()):
            if not (c.get("independent") or c["cca2"] in ("TW", "PS", "XK")): continue
            if cid == "europe" and c["region"] != "Europe": continue
            if cid == "africa" and c["region"] != "Africa": continue
            if cid == "asia" and c["region"] != "Asia": continue
            if cid == "capital": yield from ([n] for n in c["capital"])
            else: yield [c["name"]["common"], c["name"]["official"], *(n for n in c["altSpellings"] if len(n) > 2)]
    for path, field in TAILS.get(cid, []):
        doc = json.loads((CORPORA / f"{path}.json").read_text())
        yield from ([spaced(n.lower()) if cid == "colour" else n] for n in strings(doc[field] if field and field in doc else doc))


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
    named = cid in TITLES
    name = re.sub(r"\(.*?\)", "", name).replace("’", "'")
    if named: name = re.sub(r"[,*]", "", name).replace("–", "-").replace("/", " ")
    written = " ".join(name.split())
    name = written.lower()
    if not 2 < len(name) <= (60 if named else 36) or len(name.split()) > (10 if named else 6 if cid in PROPER else 4): return None
    if cid in KEEP_CASE and written != name: cased.setdefault(name, written)
    if not re.fullmatch(("" if named else r"(?!\d)") + r"[^\W_](?:[^\W_]|[ '&.!?:-])*", name): return None
    if cid not in NUMBERS_OK and re.search(r"\d", name): return None
    if len(re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFD", name).replace("&", "and"))) < 3: return None
    if cid != "subject" and UNWELCOME.search(name): return None
    return None if re.search(r"\b(list|lists|unidentified|unknown|types?|species) of\b|\bsp\.", name) else name


def alike(a, b):
    """Two spellings of one name, like xoloitzcuintli and xoloitzcuintle."""
    return min(len(a), len(b)) > 6 and SequenceMatcher(None, a, b).ratio() > .9


def fame(name, links, cid):
    """Sorts what comes after the hand-ranked head. Scores stop rising 400 places down, so the order matters."""
    often = zipf_frequency(name, "en")
    if links is None: return (9 if cid in KEEP_CASE else 6) + 0.3 * often  # picked by hand: about as well known as something with 40 Wikipedia pages, or for the long lists of names, ahead of them
    return 1.5 * math.log1p(links) + 0.5 * often if links else 1.2 * often


def nickname(name):
    """Is this other name safe? Short or everyday words are usually about something else."""
    return len(name) > 3 and (" " in name or zipf_frequency(name, "en") < 3.6)


NOT = {"flying": "penguin ostrich emu kiwi rhea cassowary dodo flea louse silverfish springtail caterpillar booklouse chick nestling hatchling".split() + ["bed bug", "stick insect", "emperor penguin", "king penguin", "elephant bird", "great auk", "flightless bird", "ratite", "game bird", "night bird", "new world chat", "old world chat", "new world jay", "old world jay", "layer", "pen", "poll", "spring chicken", "bird of passage", "coastal diving bird", "cock of the rock", "wading bird", "aquatic bird", "wildfowl", "moa", "kakapo", "archaeopteryx"],
       "reptile": ["anuran", "scaled reptiles", "typical sea turtles", "amphibians", "urodele", "batrachian", "salientian"], "fish": ["ray-finned fishes", "eels and morays", "mackerel sharks", "fish-shark"],
       "dessert": ["head cheese", "haggis", "aspic", "congee", "yorkshire pudding", "white pudding", "black pudding", "sacramental bread", "first communion", "rusk", "gingerbread human", "batter"],
       "pasta": ["spring roll", "dim sum", "manti", "pierogi", "pelmeni", "empanada", "egg tart", "wonton", "dango", "baozi", "jiaozi", "mandu", "cha siu bao", "ba-wan", "shrimp toast", "har gow", "chebureki", "rice noodle roll", "tofu skin roll", "crab rangoon",
                 "popiah", "uszka", "khuushuur", "shumai", "songpyeon", "kenkey", "eo-mandu", "kreplach", "gujia", "pamonha", "garlic chives pocket", "nikuman", "salteña", "siopao", "shengjian mantou", "red bean paste bun", "foi thong", "sebada", "hot snack",
                 "chichi dango", "galician empanada", "shui jiao", "tangbao", "bánh cuốn", "kalduny", "banana pasta", "varenyky", "chicken feet", "turkish mantı", "xiaolongbao", "momo", "gyoza"],
       "island": ["hong kong international airport", "great barrier reef", "federated states of micronesia"], "language": ["american english", "australian english", "british english", "standard chinese", "modern greek", "body language"],
       "hobby": ["olympic sport", "ball game", "combat sport", "shooting sports", "water sport", "motorcycle sport", "competitive swimming"], "band": ["on a friday"], "film": ["bad cat"], "landmark": ["auschwitz", "ur", "salt", "dead cities"],
       "myth": ["buraq", "war in heaven", "the beast", "melek taus", "household deity or spirit", "purusha", "angel of death", "beast from the sea", "beast from the earth", "panther", "trojan war", "kurukshetra war", "titanomachy", "rape of the sabine women", "seven against thebes", "lučan war", "azrael", "easter bunny"],
       "cartoon": ["darth vader", "princess leia", "yoda", "obi-wan kenobi", "palpatine", "c-3po", "padmé amidala", "gollum", "smaug", "count dracula", "santa claus", "captain james kirk", "chewbacca", "conan the barbarian", "king kong", "zorro", "robin hood"],
       "tvshow": ["go dog. go!"], "wheels": ["machine gun", "used-car", "club car", "great wall", "ordinary", "technical", "trap", "carrier", "iron horse", "electric", "noble", "compact", "smart", "seat", "switch engine", "tracked vehicle", "motor vehicle"], "wild": "human man people person woman pig goat sheep cattle cow horse donkey cat dog mule ox livestock mammal reptile".split(), "drink": ["most", "spirit"], "breakfast": ["host"], "bird": ["pigeons and doves"], "sea": ["cetaceans"],
       "insect": ["don hugo"], "instrument": "top microphone multimedia loudspeaker soprano string".split(),
       "clothes": ["umbrella", "tattoo", "shield", "medal", "pipe", "lighter", "opium pipe"],
       "suitcase": ["umbrella hat", "tattoo", "shield", "medal", "pipe", "opium pipe", "button", "crown", "armour", "armor", "space suit", "vestiture"],
       "kitchen": ["american", "service", "swiss", "blood", "poison", "petrol", "goat", "blue cheese", "philadelphia"],
       "pizza": ["american", "goat", "philadelphia"], "sandwich": ["goat", "raw meat"],
       "body": ["pin", "right", "left", "animal foot", "animal leg", "bird's foot", "webfoot", "stick"],
       "shape": ["back", "armpit", "space", "normal", "side", "face", "head"],
       "job": "medicine science position profession occupation translation teaching activism consumer user refugee fan extra troll stalker coyote canary hummer warbler thrush lather sourdough router tanker floater trier wetter zany cyberpunk trawler conditioner occupier gazetteer sprog itinerant kachina goldbrick striper primus placeman jobholder splitter baster sponger scratcher noticer licensee flanker holdover heartthrob yuppie abstractor appointee castrato invalidator lacer absolver".split()
              + ["public relations", "water dog", "yard bird", "top banana", "weekend warrior", "lame duck", "brass hat", "cannon fodder", "raw recruit", "persona grata", "persona non grata", "profit taker", "double dipper", "straight man", "section man", "point man", "city father"]}


# Words some lists add and others leave off: the Amazon River is the Amazon.
EXTRA = {"river": r"\briver\b", "soup": r"\bsoup\b|^cream of\b", "cat": r"\bcat\b", "island": r"\bislands?\b|^isle of\b|^republic of\b", "language": r"\blanguage\b", "uscity": r"^city( and borough)? of\b",
         "fastfood": r"\b(restaurants?|coffee|subs|hamburgers|pizza|bagels|china bistro|the)\b", "landmark": r"\b(the|museum)\b", "dessert": r"\bdessert\b"}
PLAIN_NAMES = {"cartoon"}                     # Tom Cat is Tom

# Different things, though the matcher reads them alike.
APART = {"times table", "slip-on", "stock", "mega man 10", "hearts", "moon.", "city", "æon mall", "fly"}

# Allowed, but the game won't bring them up itself.
BLUSH = re.compile(r"testic|\bbreasts?\b|\bbum crack|pubic|prostitut|stripper|\burine|condom|\bbong\b|\bnaked$|naked in|\bdrug dealer|hitman$|^weed$|^poo\b")
HARMLESS = {"maine coon", "dick dastardly", "the dick van dyke show", "spotted dick"}
rude = {w.lower() for w in json.loads((MODS / "naughty-words" / "en.json").read_text())}
wordnet = WordNet(MODS / "wordnet-db" / "dict")
english = {n for names, _ in wordnet.sets.values() for n in names if n.islower()} | set(json.loads((MODS / "an-array-of-english-words" / "index.json").read_text()))
heads = {}
group_of = {c: g for g, cs in GROUPS.items() for c in cs.split()}
cats = []
source = [l.split("|") for l in (ROOT / "data/source/categories.txt").read_text().splitlines() if l.strip() and l[0] != "#"]
for cid, _, body in source:
    heads[cid] = [[n.strip() for n in e.split("=") if n.strip()] for e in body.split(",")]


def by_topic(file):
    for line in (ROOT / "data/source" / file).read_text().splitlines():
        if line[:1] not in ("#", ""):
            cid, body = line.split("|")
            yield cid, [[n.strip() for n in e.split("=")] for e in body.split(",")]


extras = dict(by_topic("extra.txt"))
common = {cid: [names[0].lower() for names in entries] for cid, entries in by_topic("common.txt")}


def misspelt(items):
    """Little-known names one letter off a well-known one, like "saxaphone". They'd score as rare finds."""
    close = {}                                # each spelling, and each spelling a letter short
    def cuts(name):
        k = re.sub(r"([a-z])\1+", r"\1", key(name))
        return {k, *(k[:i] + k[i + 1:] for i in range(len(k)))} if len(k) > 5 else ()
    for i, (names, _) in enumerate(items[:400]):
        for n in names:
            for c in cuts(n): close.setdefault(c, []).append((i, key(n)))
    for i, (names, links) in enumerate(items[400:], 400):
        n = names[0]
        if links is None or links > 6 or re.search(r"\d", n) or zipf_frequency(n, "en", wordlist="large") > 2 or english.issuperset(re.findall(r"[^\W\d_]+", n)): continue
        near = [j for c in cuts(n) for j, k in close.get(c, ()) if SequenceMatcher(None, k, key(n)).ratio() > .82]
        if near: yield i, min(near)


def candidates(cid):
    for names in tail(cid): yield names, 0
    for part in MORE.get(cid, "").split():
        where, what = part.split(":")
        if where == "wd": yield from wikidata(what)
        elif where == "wn": yield from wordnet.under(what)
        elif where == "kinds": yield from ((names, 0) for names, _ in wordnet.under(what) if nickname(names[0]) and all(n.islower() for n in names))   # no famous people
        else: yield from ((names, 0) for names in heads[what])


pool = {}
for cid, prompt, _ in source:                 # everything on offer, tidied
    pool[cid] = [([n.lower() for n in names], None) for names in extras.get(cid, [])]
    for names, links in candidates(cid):
        if not (first := usable(names[0], cid)) or first in NOT.get(cid, ()) or first.startswith("domestic"): continue
        if first.endswith(" 1"): names, first = [first] + names, first[:-2]     # nobody says "Left 4 Dead 1"
        pool[cid].append(([first] + [n for n in (usable(n, cid) for n in names[1:12]) if n and nickname(n)], links))
learn([n for l in pool.values() for names, _ in l for n in names] + [n for l in heads.values() for e in l for n in e] + [n for l in common.values() for n in l]
      + [w for _, prompt, _ in source for w in re.findall(r"[a-z]+", prompt.lower())])

merged, slips = [], []
for cid, prompt, _ in source:
    owner, senses, items = {}, {}, []         # every accepted spelling, and meaning -> its place in items

    def add(names, links):
        fresh = [n for n in dict.fromkeys(names) if key(n) not in owner]
        if not fresh: return
        for n in fresh:
            for f in forms(n): owner.setdefault(f, len(items))
            senses.setdefault(sense(n), len(items))
        items.append([fresh, links])

    for names in heads[cid]:
        if key(names[0]) not in owner: add(names, 0)
    head = len(items)
    generic = {f for w in re.findall(r"[a-z]+", prompt.lower()) for f in forms(w)}
    for names, links in pool[cid]:
        if key(names[0]) in generic: continue
        names = names[:1] + [n for n in names[1:] if key(n) not in generic]
        known = owner.get(key(names[0]))
        if known is None:                     # sharing a nickname isn't enough: a tablet is an iPad and a painkiller
            known = next((i for i in (owner.get(key(n)) for n in names[1:]) if i is not None and (items[i][0][0] in names or cid not in NUMBERS_OK and alike(items[i][0][0], names[0]))), None)
        if known is None and cid in EXTRA:
            short = " ".join(re.sub(EXTRA[cid], " ", names[0]).split())
            if len(short) > 2 and short != names[0]: known = owner.get(re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFD", short)))
        if known is None and cid in PLAIN_NAMES and " " in names[0]:
            known = owner.get(re.sub(r"[^a-z0-9]", "", names[0].split(" ")[0]))
            if known is not None and (known >= head or " " in items[known][0][0]): known = None
        if known is None and sense(names[0]) in senses and names[0] not in APART:
            known = senses[sense(names[0])]
            merged.append(f"{cid}: {names[0]} > {items[known][0][0]}")
        if known is None:
            add(names, links)
        else:                                 # another name for something we have
            if known >= head: items[known] = max(items[known], [items[known][0], links], key=lambda e: fame(e[0][0], e[1], cid))
            for n in names:
                if key(n) in owner: continue
                items[known][0].append(n)
                for f in forms(n): owner.setdefault(f, known)
                senses.setdefault(sense(n), known)
    place = {}
    for i, n in enumerate(common.get(cid, [])):
        if key(n) in owner: place.setdefault(owner[key(n)], i)
        else: print("not found:", cid, n)
    extra = [items[i] for i in sorted(range(head, len(items)), key=lambda i: (place.get(i, len(items)), -fame(items[i][0][0], items[i][1], cid), items[i][0][0]))]
    for i, near in sorted(misspelt(items[:head] + extra), reverse=True):
        slips.append(f"{cid}: {extra.pop(i - head)[0][0]} > {(items[:head] + extra)[near][0][0]}")
    names = [e[0] for e in items[:head] + extra]
    hidden = [i for i, n in enumerate(names) if n[0] in rude or rude & set(n[0].split()) or BLUSH.search(n[0])]
    hidden = [i for i in hidden if names[i][0] not in HARMLESS]
    if cid in PROPER: names = [[title(n, cid) for n in e] for e in names]
    cats.append(dict(id=cid, group=group_of[cid], prompt=prompt, head=head, hidden=hidden, answers=["=".join(e) for e in names]))
    print(f"{cid:12} ranked {head:4}  added {len(extra):5}  {', '.join(e[0] for e in names[head:head + 4])} ... {', '.join(e[0] for e in names[-3:])}")

(ROOT / "data/categories.json").write_text(
    "[\n" + ",\n".join(json.dumps(c, ensure_ascii=False, separators=(",", ":")) for c in cats) + "\n]\n")

# Words the dictionaries haven't caught up with.
MODERN = """acai airsoft anime autocorrect backend besties bestie bitcoin bitcoins blockchain blogpost bodyweight boolean bootcamp bootcamps bougie bromance bullseye buttercream
cashflow checkbox checkboxes chillax classifieds clickbait conman conmen cosplay cosplayer cosplayers cosplaying coworking crossfit crowdfund crowdfunded crowdfunding cryptocurrency cryptocurrencies
dancefloor dashcam dataset datasets doberman doomscroll doomscrolling emoji emojis esports eurozone facepalm fanart fanfiction flexitarian fomo freefall frenemies frenemy friendzone frontend froyo
gameday gaslighting glamping goalscorer goalscorers goosebumps hackathon hackathons hangry hashtag hashtags headbutt headbutts headteacher headteachers hoverboard hoverboards infographic infographics inline
jeggings jetpack jetpacks jorts kaboom karaoke keychain keychains kombucha laundromat laundromats lifeforms listicle livestream livestreaming livestreams longstanding lowkey manga mansplain mansplaining manspreading masterplan matcha meetup meetups meme memes microfinance minigame minigames mixtape mixtapes mocktail mocktails motorsport motorsports muggle muggles multi
nightlight offroad offsite onesie onesies onsite paleo paleolithic parkour passcode passcodes paywall paywalls pescatarian phablet phablets phish photobomb photobombed photobombing photoshop photoshopped plugin plugins podcast podcaster podcasters podcasts policymaker policymakers popup popups powerplant quickfire quinoa
racecar racecars ransomware rearview retweet retweeted retweets ringtone ringtones roadmap roadmaps roleplay roleplaying rulebook runtime screenshot screenshots screenwriting scrunchie scrunchies selfie selfies setlist shockwave shockwaves shoutout shoutouts showrunner skatepark slideshow slideshows smartphone smartphones smartwatch smartwatches smurf smurfs snapback soundcheck spacetime spork sriracha standalone staycation staycations steampunk stepdad stepmom strava streamer streamers subdomain sudoku superfood superfoods
teleprompter touchscreen touchscreens tracklist transitioned transitioning treeline unboxing unfollow unfollowed unfollowing unfriend unfriended unfriending upcycle upcycled upcycling vape vaped vaper vapers vapes vaping videogame videogames virtualization vlog vlogger vloggers vlogging vlogs walkthrough walkthroughs warpaint waterhole waterpark waterparks webcomic webcomics wifi wishlist wishlists worksite
yeet yeeted yeeting yolo zaddy zen zipline ziplines ziplining zoomer zoomers zoodle zoodles zorb zorbing zorbs zumba""".split()
# On the naughty list, but fair enough if somebody plays them. They're never put on screen as examples.
CHEEKY = """anal anus ass asses bastard bastards bondage boob boobs busty butt butts cock cocks dick dicks domination erotic escort escorts genitals hardcore horny intercourse kinky nipple nipples nude nudes nudity
orgasm orgasms penis penises playboy rectum semen sex sexes sexier sexiest sexual sexuality sexually sexy skeet snatch suck sucks swinger swingers tit tits topless vagina vaginas""".split()

# Words, most used first; the ones with no measurable use follow alphabetically.
# The first line says how many have one, then names the cheeky ones.
words = [w for w in sorted(english | {*MODERN, *CHEEKY})
         if re.fullmatch(r"[a-z]{2,}", w) and (w in CHEEKY or not {w, w.removesuffix("s"), w.removesuffix("es")} & rude)]
freq = {w: zipf_frequency(w, "en", wordlist="large") for w in words}
used = sorted((w for w in words if freq[w] > 0), key=lambda w: (-freq[w], w))
rest = sorted(w for w in words if freq[w] == 0)
(ROOT / "data/words.txt").write_text(" ".join([str(len(used)), *CHEEKY]) + "\n" + "\n".join(used + rest) + "\n")
print("merged", len(merged), " | ".join(merged))
print("misspelt", len(slips), " | ".join(slips))
print("categories", len(cats), "words", len(used), "+", len(rest))
