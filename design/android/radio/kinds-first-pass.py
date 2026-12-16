import json,re,collections,sys
d=json.load(open('/Users/behrooz/dev/bandpass_extension/ml/research/scenes2/review/sets/atlas-ee592b54f0f0.names.json'))
# (category, sub, regex). Longer/more exact phrases carry more weight.
R=[
("House","Deep house",r"deep house|deep-house",4),("House","Deep house",r"dubby deep|emotive deep|lo-fi dub house",3),
("House","Classic & Chicago",r"chicago house|jackin|ghetto house|classic house|nyc? house|new york house|old-school ny|wild pitch|garage house|vocal house|piano house|italo[- ]house|90s house|house classics|house anthems|proto-house|booty house",5),
("House","Lo-fi & leftfield",r"lo-?fi house|outsider house|leftfield house|weird house|dust house|odd-house|quirky house|dusty house|loop house|studio barnhus|microtonal house",5),
("House","Soulful & afro",r"soulful house|afro[- ]house|soulful afro|afro tech|african house|soulful disco-house|detroit soul(ful)? house|broken beat and detroit|south african|detroit house|detroit deep house|gospel house",5),
("House","Melodic & progressive",r"melodic house|progressive house|prog(ressive)?-house|organic house|organic slow house|prog revival|keinemusik|anjunadeep|afterlife|slow house|get physical|bar25|melodic techno",5),
("House","Funky & tech house",r"tech[- ]house|funky house|disco[- ]house|french touch|filter house|feel-good (club )?house|feel-good house|club house|deep tech",4),
("House","Deep house",r"\bhouse\b",2),
("Minimal","Rominimal",r"rominimal|ro-?minimal|romanian|bucharest|arpia",8),
("Minimal","Minimal deep tech",r"minimal deep[- ]tech|deep-tech|stussy|minimal tech[- ]house|minimal house|pawsa|minimal-leaning|fuse london|minimal garage|tech-house blend",7),
("Minimal","Microhouse",r"microhouse|micro-house|perlon|clicks[- ]and[- ]cuts|clicks-cuts|areal records|minimal jacking|akufen",7),
("Minimal","Minimal techno",r"minimal techno|minimal grooves|\bminimal\b",3),
("Techno","Dub techno",r"dub[- ]?techno|deepchord|echospace|basic channel",7),
("Techno","Hypnotic & deep",r"hypnotic|deep techno|mental techno|ambient techno|atmospheric techno|driving techno|raw groove techno|raw techno",5),
("Techno","Hardgroove & tribal",r"hard-?groove|hard groove|tribal groove|tribal techno|groove techno",7),
("Techno","Industrial & hard",r"industrial techno|hard techno|warehouse techno|big-room rave techno|schranz|dark techno|berghain|hardtekno|peak-time|experimental hard techno|hard industrial",7),
("Techno","Detroit",r"detroit|tresor|drexciya|jeff mills",3),
("Techno","Classic & melodic",r"\btechno\b",3),
("Electro & acid","Acid",r"\bacid\b|303",5),("Electro & acid","Electro",r"electro: |electro (revival|and |acid|jams)|\belectro\b|drexciya-style|miami electro|electro & ",5),
("Electro & acid","EBM & new beat",r"\bebm\b|new[- ]beat|body music|dark disco",6),("Electro & acid","Ghettotech",r"ghettotech|ghettotek|booty bass|miami bass|latin ghetto",7),
("Electro & acid","Bleep",r"\bbleep\b",6),
("Trance & psy","Psytrance",r"psytrance|\bgoa\b|darkprog|hitech|suomisaundi|forest psy|psy-techno|psy-tech|\bpsy\b",8),
("Trance & psy","Trance",r"\btrance\b|eurodance|tech-trance|hypertrance|dreamtrance",5),
("Trance & psy","Psybient",r"psybient|psychill|morning trance|ultimae|progressive chillout",9),
("Rave & hardcore","Hardcore & gabber",r"gabber|gabba|hardcore (rave|and|versions|&)|terrorcore|frapcore|speedcore|acidcore|uptempo|tekno|teknival|frenchtek|mashcore|tribecore|jungletek",7),
("Rave & hardcore","Old-school rave",r"oldskool|old[- ]skool|\brave\b|happy hardcore|neorave|breakbeat hardcore",5),
("Rave & hardcore","Breakcore",r"breakcore|digital hardcore|j-?core|nerdcore|nightcore|bubblegoth|lolicore|animecore",7),
("Rave & hardcore","Hard house & bounce",r"hard house|hard dance|hard bounce|\bbounce\b",7),
("Rave & hardcore","Breaks",r"breakbeat|\bbreaks\b|big beat|nu-skool|electro-breaks",4),
("Jungle & D&B","Jungle",r"jungle",6),("Jungle & D&B","Drum & bass",r"drum (&|and) bass|\bd&b\b|\bdnb\b|\bd'n'b\b|neurofunk|techstep|drumstep",7),
("Jungle & D&B","Drumfunk",r"drumfunk|drum-funk",8),("Jungle & D&B","Halftime",r"halftime|autonomic",6),
("Bass & garage","UK garage",r"uk garage|2-step|two-step|speed garage|\bukg\b|garage (flips|reworks|dubplates|dubs)|future garage|\bgarage\b",6),
("Bass & garage","Dubstep",r"dubstep|140 |sound[- ]system dubstep",8),("Bass & garage","UK bass",r"uk bass|bristol bass|uk funky|bass music|leftfield bass|post-dubstep",6),
("Bass & garage","Bassline",r"bassline|organ bass|\bniche\b|fidget",7),("Bass & garage","Grime",r"grime",6),
("Bass & garage","Future bass",r"future bass|wonky|heavy bass|moombah|\btrap\b|glitch-hop|vaportrap|\bedm\b|bass bootlegs|skweee",6),
("Club","Footwork & juke",r"footwork|\bjuke\b",8),("Club","Ballroom & Jersey",r"ballroom|jersey club|baltimore|bmore|vogue",8),
("Club","Deconstructed",r"deconstructed|post-club|avant-club|experimental club|future club|night slugs",8),
("Club","Latin & African club",r"gqom|guaracha|baile|funk carioca|latin club|reggaeton|dembow|batida|budots|kuduro|singeli|amapiano|nyege|kizomba|dancehall",8),
("Club","Edits & bootlegs",r"bootleg|mashup|club edits|pop edits|edit packs|club flips|shitpost|club-ready|remix packs",6),
("Club","Hyperpop",r"hyperpop|pc music|digicore|hexd|cloudcore|vocaloid",8),
("Disco & funk","Nu-disco",r"nu-?disco|future disco|summer disco|indie dance",7),("Disco & funk","Edits",r"disco (edits|re-edits|reworks|re-versions)|re-edits|reworks",6),
("Disco & funk","Italo & cosmic",r"italo|cosmic disco|hi-?nrg|giallo|space disco",6),("Disco & funk","Funk & boogie",r"\bfunk\b|boogie|p-funk|go-go|funky breaks",5),
("Disco & funk","Nu-disco",r"disco",4),
("Jazz & soul","UK & new jazz",r"uk jazz|jazz new wave|new-jazz|broken[- ]?beat|nu-jazz|future jazz|jazz-dance",7),("Jazz & soul","Spiritual jazz",r"spiritual jazz",9),
("Jazz & soul","Fusion & jazz-funk",r"fusion|jazz-funk|jazzfunk|library jazz|post-bop|jazz",5),("Jazz & soul","Soul & R&B",r"\bsoul\b|r&b|boogaloo|gospel|future soul|neo-funk",5),
("Hip-hop & beats","Beat tapes",r"beat tapes?|boom[- ]bap|instrumental hip-hop|\bbeats\b|beat scene|sp-1200|beatmaker|jazzhop|jazzy boom",6),
("Hip-hop & beats","Hip-hop",r"hip-?hop|\brap\b|turntablism|memphis",6),("Hip-hop & beats","Lo-fi",r"lo-?fi (hip-hop|beats|beat)|lofi|chillhop|chill-hop|study beats",8),
("Hip-hop & beats","Trip-hop",r"trip-hop|illbient|downbeat",8),
("Dub & reggae","Roots reggae",r"reggae|lovers rock|sound system|roots & dub|steppers|ragga",5),("Dub & reggae","Dub",r"\bdub\b|dubby",3),
("Ambient & chill","Balearic & downtempo",r"balearic|downtempo|lounge|chillout|\bchill\b|ambient dub|chillwave",6),
("Ambient & chill","Ambient",r"ambient|soundscape",5),("Ambient & chill","Drone",r"\bdrone\b|microsound|lowercase|field[- ]record",6),
("Ambient & chill","New age",r"new[- ]age|plantwave|fourth[- ]world|meditat|wabi-sabi",8),("Ambient & chill","Modern classical",r"classical|post-minimal|chamber|harp|\bpiano\b|orchestral",5),
("Ambient & chill","Berlin school",r"berlin[- ]school|kosmische|modular|space-music|cosmic synth",7),
("Synth & vapor","Vaporwave",r"vapor|mallsoft|barber|eccojam|future funk|city pop|dreampunk|slushwave|signalwave|liminal|segahaze|webcore|hushwave|simpson",9),
("Synth & vapor","Synthwave",r"synthwave|retrowave|cyberwave|sovietwave",9),("Synth & vapor","Dark & cold wave",r"darkwave|coldwave|cold wave|minimal wave|minimal synth|synth-punk|dark wave|witch house|goth|post-punk",8),
("Synth & vapor","Synth-pop",r"synth-pop|synthpop|electro-pop|electroclash|synthfunk",7),
("Synth & vapor","Games & chiptune",r"chiptune|game|tracker|chipwave|minecraft|n64|\bvgm\b|chiptronica|amiga",8),
("Bands & songs","Indie & dream pop",r"indie|dream[- ]?pop|shoegaze|bedroom|art-pop|avant-pop|outsider pop|dance-punk|weird pop|pop-noir",7),
("Bands & songs","Rock & psych",r"\brock\b|stoner|psych(edelic)? (rock|jams|space)|krautrock|jam band|heavy psych|prog,",8),
("Bands & songs","Metal & punk",r"metal|doom|punk|hardcore &|emo\b|noise-?rock|slowcore",8),("Bands & songs","Folk & Americana",r"\bfolk\b|americana|country|singer-songwriter|antifolk|appalachian|raga\b",7),
("Around the world","Africa",r"afro-|african|ethio|saharan|gnawa|mali|highlife|vodou",5),("Around the world","Latin America",r"cumbia|latin|brazil|andino|mexican|argentin|sonidero|tropic",5),
("Around the world","Middle East & Asia",r"turkish|anatolian|arab|maghreb|bollywood|bhangra|persian|gamelan|indones|south asian|asian|mongolian|taarab",8),
("Around the world","Reissues & archives",r"world (music|reissues|78s)|78s|reissues|global|\bworld\b|ethnograph",6),
("Experimental","IDM & braindance",r"\bidm\b|braindance|warp|rephlex|boards of canada|colundi|autechre|planet mu",8),
("Experimental","Noise & industrial",r"noise|power electronics|industrial (ambient|noise)|ritual|dungeon|dark ambient|doom jazz",6),
("Experimental","Electroacoustic",r"electroacoustic|musique concr|sound art|collage|improv|computer music|plunder|avant-garde|radiophonic|hauntolog|tape-?loop|electro-?folk sound",7),
("Experimental","Leftfield",r"experimental|leftfield|outsider|avant|oddball|eclectic",3),
]
R=[(c,s,re.compile(p),w) for c,s,p,w in R]
def place(v):
    n=v['name'].lower(); a=' ; '.join(v['aliases']).lower(); t=v['sentence'].lower()
    sc=collections.Counter(); sub=collections.defaultdict(collections.Counter)
    for c,s,r,w in R:
        x=3*w*bool(r.search(n))+w*min(2,len(r.findall(a)))*.7+w*.5*bool(r.search(t))
        if x: sc[c]+=x; sub[c][s]+=x
    if not sc: return None,None,0
    (c,x),*o=sc.most_common(2); return c,sub[c].most_common(1)[0][0],x/(x+(o[0][1] if o else 0))
OUT=[]
for k,v in d.items():
    if 'name' not in v or 'not-a-scene' in v['flags']: continue
    c,s,m=place(v); OUT.append(dict(id=int(k),name=v['name'],sentence=v['sentence'],cat=c,sub=s,m=round(m,2),albums=v['albums'],level=v['level'],tier=int('blob' in v['flags'] or 'catchall' in v['flags'])))
json.dump(OUT,open(sys.argv[1],'w'))
if __name__=='__main__':
    C=collections.Counter(o['cat'] for o in OUT); T=collections.Counter(o['cat'] for o in OUT if not o['tier'])
    for c,n in C.most_common(): print(c,n,'ordinary',T[c],dict(collections.Counter(o['sub'] for o in OUT if o['cat']==c)))


# --- folded into the 16 kinds (second pass)
# import json,collections,sys
# sys.argv=['x','/private/tmp/claude-501/s/921810812717/scratchpad/radio/cats.json']
# o=json.load(open(sys.argv[1]))
# MAP={"Electro & acid":"Techno & electro","Techno":"Techno & electro","Rave & hardcore":"Trance & rave","Trance & psy":"Trance & rave","Around the world":"Global & reggae","Dub & reggae":"Global & reggae","Bands & songs":"Rock, indie & folk"}
# for x in o:
#     c,s=x['cat'],x['sub']
#     if c is None: c,s='Experimental','Leftfield'
#     if c=='Ambient & chill': c='Chill' if s in('Balearic & downtempo','New age') else 'Ambient'
#     if c=='Hip-hop & beats' and s in('Lo-fi','Trip-hop'): c='Chill'
#     if c in('Dub & reggae',): s='Dub & reggae'
#     x['cat'],x['sub']=MAP.get(c,c),s
# json.dump(o,open(sys.argv[1].replace('cats','cats2'),'w'))
# C=collections.Counter(x['cat'] for x in o); print(len(C),sum(C.values()))
# for c,n in C.most_common():
#     print('\n##',c,n)
#     S=collections.defaultdict(list)
#     for x in sorted(o,key=lambda x:-x['albums']):
#         if x['cat']==c: S[x['sub']].append(x['name'])
#     for s,l in S.items(): print('  -',s,len(l),'|',' · '.join(l[:7]))
# r=json.load(open('/Users/behrooz/dev/bandpass_extension/ml/research/scenes2/review/sets/both-b50-1000-linkage-c20-s100-share30.json'))
# by={x['id']:x for x in o}; print()
# for n in r['nodes']:
#     i=int(n['id'].replace('r','')) if n['id'].startswith('r') else None
#     if n.get('ask')=='recognise' and i in by: print(n['mine'],by[i]['name'],'->',by[i]['cat'],'/',by[i]['sub'],by[i]['id'])
