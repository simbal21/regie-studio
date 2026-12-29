// Small stories: groups of things that together tell who lives here and what just happened. Data only; kulisse.js places them, fuellung.js picks them.
// One entry: [places, themes, text]. Text: things separated by ";", back wall at z = 0, x across, meters.
//   name x z      stands on the floor            auf name x z   stands on the last floor thing, x and z from its centre
//   in name *5    lies scattered in the last one  wand name x y  hangs at height y;   fach a b c   fills all shelves of the last thing from this list
// Extras: d30 rotation, n3 stack up to 3, *4 count, m0.8 size, l12 leans on the wall, ?0.5 only sometimes.
// Names: a model from vorrat/dinge, its "art" (then a random one of them) or a part from kulisse.js.
export const GESCHICHTEN = {
  luecke: ['', '', ''], // keeps 1.2 m free, for example in room corners
  // ---------- outside against the wall ----------
  werkbank: ['gasse hof markt', 'handwerker', 'esstisch 0 0.62; auf schraubstock -0.95 0.25; auf hobel 0.1 0.1 d35; auf saege 0.62 -0.1 d10; auf dose -0.4 -0.3; hocker 0.4 1.42 d40; leiter -1.8 0.4 d8; kanister 1.5 0.3 d20; besen 1.85 0.14 l6'],
  schreinerei: ['gasse hof', 'handwerker', 'werkzeugtruhe 0 0.35; auf bohrer -0.12 0 d30; leiter_lang 0.95 0.3 l12; kiste -0.9 0.4 n2 d6; karton -0.92 0.95 d25; wand wandlampe 0.1 2.1; fass 1.75 0.5'],
  lieferung: ['gasse hof markt strasse', 'lieferung baecker laden obst', 'sackkarre 0 0.55 d12; karton 0.75 0.4 n3; karton 1.25 0.42 n2 d14; kasten_plastik -0.75 0.35 n4; kiste -1.5 0.42 d6'],
  obst: ['markt gasse platz strasse', 'obst laden markt', 'obstkiste -0.75 0.45 d3; in apfel *22; kunststoffkiste 0.2 0.45; in zitrone *14; kunststoffkiste 0.8 0.45 d4; in zwiebel *14; obstkiste 1.5 0.42; in bananen *4; korb 2 0.42; aufsteller 2.3 0.8 d-18; hocker -1.75 0.5; kasten_plastik -2.25 0.4 n3'],
  baecker: ['gasse markt platz strasse', 'baecker cafe', 'holztisch 0 0.5; auf korb_flach -0.32 0.05; in gebaeck *9; auf korb_flach 0.22 0 d8; in broetchen *9; aufsteller 1.15 0.75 d-15; kasten_plastik -0.95 0.35 n4; wand wandleuchte 0 2.15'],
  cafe: ['gasse platz strasse hof', 'cafe reich reise', 'cafetisch 0 0.85; auf tasse -0.18 0.1; auf vase 0.05 -0.12 m0.6; cafestuhl -0.78 0.85 d95; cafestuhl 0.78 0.9 d-80; blumentrog -1.75 0.32; in blume *6; aufsteller 1.8 0.95 d-20; topfpflanze 2.45 0.4'],
  blumen: ['gasse hof garten platz', 'blumen alt frau garten', 'blumentrog -0.75 0.3; in blume *7; kuebel 0.45 0.38; in blume *6; tontopf 1.15 0.25; in blume *2 m0.8; tontopf 1.45 0.4 m0.8; giesskanne 1.1 0.75 d50; topfpflanze -1.75 0.4; topfpflanze 2 0.42 m0.8'],
  ruhebank: ['gasse park platz hof garten', 'alt ruhe dorf', 'bank_stadt 0 0.5; topfpflanze 1.45 0.38; topfpflanze -1.4 0.4 m0.75; holzeimer -1.75 0.7; fussball 1.2 0.95 ?0.4'],
  efeu: ['gasse hof garten platz strasse', 'garten alt blumen dorf', 'efeu 0 0; tontopf 1.35 0.3; in blume *2 m0.8; tontopf -1.3 0.35 m0.8'],
  efeurohr: ['gasse hof garten platz strasse', 'garten alt', 'efeu_schmal 0 0; kuebel 0.95 0.4; in oleander 0 0 m0.8'],
  oleander: ['gasse hof platz markt', 'reich blumen cafe sommer', 'tontopf -0.55 0.4 m1.2; in oleander 0 0 m0.8; tontopf 0.6 0.42 m1.2; in oleander 0 0 m0.75; bank_stadt 2 0.5 ?0.4'],
  spieltisch: ['gasse hof platz', 'alt bar dorf sommer', 'holztisch 0 0.75; auf flaschen -0.3 0.1; auf tasse 0.1 0.15; auf tasse 0.3 -0.12; auf notizblock 0 -0.05 d25 m0.6; plastikstuhl -0.95 0.75 d80; plastikstuhl 0.95 0.85 d-100; hocker 0.15 1.35 d10; kasten_plastik 1.7 0.35 n2'],
  muell: ['gasse hof strasse', 'arm stadt verlassen', 'tonne 0 0.36; tonne 0.68 0.4 d70; saecke -0.55 0.4; saecke -1 0.55 d120 m0.85; karton 1.3 0.35 d28; papier 0.3 0.95; auf saecke 0 0 m0.7 ?0.5'],
  hintereingang: ['gasse hof', 'baecker bar kueche stadt', 'gasflasche 0 0.3; kasten_plastik 0.6 0.35 n5; kasten_plastik 1.15 0.4 n3 d8; muellsack -0.6 0.4; holzeimer -1.05 0.35; besen -1.4 0.14 l6; wand ventilator_wand 0.3 2.2; wand gitterlampe -0.9 2.3'],
  raeder: ['gasse strasse platz bahnhof', 'stadt jugend kind schule', 'fahrrad -0.6 0.45 d4; fahrrad 0.35 0.62 d-5; fahrrad 1.3 0.45 d6; unkraut 1.9 0.15 *2'],
  rollerwerkstatt: ['gasse hof', 'handwerker jugend stadt', 'roller 0 0.75 d8; werkzeugkasten 0.85 0.95 d-30; reifen_stapel -1.15 0.4; kanister 1.4 0.3; hocker 0.6 1.45; werkzeugtruhe 2 0.42; auf radio 0 0'],
  fischer: ['hafen gasse markt', 'fischer meer', 'kasten_plastik -0.5 0.4 n4; kasten_plastik 0.05 0.42 n2 d10; holzfass 0.85 0.5; auf laterne_hand 0 0; gummistiefel 1.45 0.35 d15; holzeimer -1.2 0.45; korb_flach -1.55 0.75; wand rettungsring 0 1.6; kiste 2.1 0.42 n2'],
  weinkeller: ['gasse hof keller', 'winzer alt bar', 'fass 0 0.5; auf flasche_burgunder -0.1 0.05; auf flasche_alsace 0.12 -0.05; fass 0.88 0.5 d50; fass -0.88 0.52 d100; obstkiste 1.95 0.45 d6; in flaschen *3; hocker 0.4 1.3; wand wandleuchte 0 2.1'],
  baustelle: ['strasse gasse hof', 'baustelle handwerker', 'zementsack -0.55 0.45 n4 d90; zementsack 0.3 0.45 n2 d95; leiter_lang 1.1 0.32 l12; betonsperre 0.1 1.3 ?0.6; bauscheinwerfer -1.7 0.65 d25; spaten 1.55 0.12 l8; holzeimer 1.9 0.4; generator 2.6 0.5 d-10'],
  verlassen: ['gasse hof strasse fabrik', 'verlassen arm', 'feuertonne 0 0.5; reifen_stapel 0.9 0.45; reifen_stapel -0.95 0.55 m0.9; fass_metall 1.75 0.45; unkraut -0.4 0.12 *5; brennnessel 1.4 0.15 *5; brennnessel -1.6 0.2 *6; papier 0.4 1; karton -1.7 0.6 d35'],
  strassenkasten: ['strasse gasse platz', 'stadt', 'verteiler_gross 0 0.28; unkraut -0.6 0.12 *3; unkraut 0.6 0.1 *2; papier 0.9 0.5; verteiler 1 0.28 ?0.5'],
  umzug: ['gasse strasse hof', 'umzug jung', 'sofa 0 0.55 d6; auf kissen 0.3 0.05 m0.7; karton 1.35 0.42 n3; karton 1.85 0.45 n2 d12; koffer -1.3 0.35 d14; topfpflanze -1.9 0.45; stuhl -2.4 0.5 d150; auf buecher 0 0 ?0.5'],
  troedel: ['gasse markt platz', 'alt laden troedler', 'sideboard 0 0.4; auf vase -0.42 0; auf kaminuhr 0.05 0; auf laterne_hand 0.45 0.05; stuhl_holz 1.15 0.5 d-20; truhe -1.3 0.4 d6; auf buecher 0 0; wand spiegel 1.1 1.35; wand gemaelde -0.1 1.45; wand gemaelde_gold -1.3 1.25; hocker 1.75 0.7; auf radio 0 0 m0.6'],
  musiker: ['gasse platz bahnhof strasse', 'musiker jugend fest', 'hocker 0 0.8 d20; ukulele 0.45 0.55 l10; koffer -0.65 1.05 d12; radio_boden 0.95 0.45 d-12; flaschen 0.3 1.05; papier 0.9 1'],
  kinder: ['gasse hof park garten', 'kind familie', 'fussball 0.5 1; plastikstuhl -0.45 0.5 d25 m0.75; holzeimer 0.15 0.65 m0.7; hocker 1.2 0.42; auf tontopf 0 0 m0.7; fahrrad -1.6 0.5 d8 m0.75'],
  garten: ['garten hof park', 'garten alt land', 'spaten 0 0.12 l8; besen 0.35 0.12 l6; giesskanne 0.8 0.5 d30; erdsack -0.7 0.35; gummistiefel -1.2 0.35 d-15; tontopf 1.2 0.3; tontopf 1.45 0.45 m0.8; kuebel 2.2 0.4; in blume *5; wand schlauch -0.35 1.3'],
  hofecke: ['hof gasse', 'land alt dorf', 'holzfass 0 0.5; holzeimer 0.6 0.45; spaten 0.95 0.12 l8; korb 1.25 0.5; kiste -0.85 0.42 n3; axt -1.55 0.2 l12; farn 1.7 0.35; unkraut -1.8 0.15 *3'],
  automat: ['strasse gasse bahnhof', 'stadt', 'verteiler 0 0.28; tonne 0.7 0.4; schild 1.35 0.35; papier 0.4 0.8'],
  // ---------- inside against the wall ----------
  kochzeile: ['kueche', '', 'zeile -1.22 0.33; auf wasserkocher -0.3 -0.05; auf tasse 0.05 0.1; auf tasse 0.18 0 d70; auf dose 0.4 -0.12; auf dose_b 0.3 -0.14; herd -0.36 0.33; auf topf_email -0.1 0.08; auf topf 0.1 -0.13 m0.8; zeile 0.5 0.33; auf schneidebrett -0.2 0.08 d8; auf zwiebel -0.22 0.08 *2; auf flaschen 0.35 -0.12 *2; auf krug 0.1 -0.14; zeile 1.71 0.33; auf korb_flach -0.2 0; in apfel *5; auf mikrowelle 0.28 -0.04; wand haken -0.36 1.4; wand regalbrett 0.6 1.6; wand regalbrett -1.2 1.6; wand wanduhr 1.7 1.8'],
  kuechenschrank: ['kueche wohnen', 'alt land', 'schrank_holz 0 0.33; auf krug -0.35 0; auf schale 0.02 0.05; in zitrone *4; auf kanne 0.38 -0.03; wand bild -0.1 1.55; besen 0.85 0.1 l5; korb 1.15 0.35; hocker -0.95 0.5'],
  geschirr: ['kueche wohnen', 'alt reich', 'vitrine 0 0.36; stuhl 1.45 0.45 d-25; zimmerbaum -1.5 0.45'],
  vorratsregal: ['kueche laden keller lager', 'laden land', 'regal_holz 0 0.32; fach dose dose_b milch flaschen topf krug korb schale dose dose_b; kasten_plastik 1.05 0.4 n3; erdsack -1.1 0.35'],
  sofaecke: ['wohnen', '', 'sofa_art 0 0.55; auf_sitz kissen 0.35 0; teppich 0 1.5; couchtisch 0 1.6; auf buecher -0.35 0 d80; auf vase 0.1 0.05 m0.7; auf tasse 0.42 0.2; beistelltisch 1.65 0.45; auf teekanne 0 0; zimmerbaum -1.75 0.45; wand gemaelde -0.4 1.5; wand bild 0.45 1.55; wand bild 1.25 1.6'],
  leseecke: ['wohnen buero', 'alt reich', 'sessel 0.2 0.7 d-14; stehlampe 1 0.45; regal_holz -1.15 0.32; fach buecher buecher buecher vase fotorahmen kaminuhr buecher; beistelltisch 0.95 1.05; auf ordner 0 0; auf tasse 0.12 0.12; teppich 0.2 1.3; wand gemaelde_gold 0.2 1.5'],
  buecherwand: ['wohnen buero laden schule', 'alt', 'regal_leiter -1.05 0.16; fach buecher buecher buecher fotorahmen vase buecher; regal_leiter 0 0.16; fach buecher buecher buecher buecher bueste; regal_leiter 1.05 0.16; fach buecher buecher vase_antik buecher; leiter 1.9 0.6 d20 ?0.6; karton -1.9 0.4 n2; auf buecher 0 0'],
  schlafen: ['schlaf hotel', '', 'bett_alt 0 1.05; beistelltisch 1.15 0.35; auf wecker 0 0.05; auf tischlampe -0.1 -0.08 m0.6; beistelltisch -1.15 0.35; auf buecher 0 0; wand gemaelde 0 1.85; koffer 2 0.4 d-20; stuhl -2 0.5 d25; teppich 0 2.3'],
  arbeitsplatz: ['buero labor werkstatt schule', '', 'buerotisch 0 0.52; auf laptop -0.1 0.05; auf tischlampe -0.75 -0.2; auf stiftebecher 0.35 -0.2; auf notizblock 0.45 0.12 d12; auf ordner 0.75 0 d-8; auf tasse -0.5 0.2; stuhl_schule 0.1 1.35 d8; wand pinnwand 0.1 1.35; wand wanduhr 1.1 1.95; karton 1.35 0.4 n2'],
  aktenregal: ['buero lager schule labor', '', 'regal_metall 0 0.35; fach ordner karton ordner karton klemmbrett erstehilfe; regal_metall 1 0.35; fach karton ordner ordner karton; feuerloescher 1.75 0.3; topfpflanze_gross -0.95 0.45'],
  werkbank_innen: ['werkstatt fabrik', 'handwerker', 'esstisch 0 0.6; auf schraubstock -0.95 0.25; auf bohrer -0.35 0.1 d40; auf hammer 0.1 0.15 d70; auf saege 0.5 -0.1; auf tischlampe 0.95 -0.25; auf dose 0.75 0.15; hocker 0.2 1.45; werkzeugtruhe 1.75 0.4; auf radio 0 0 m0.6; wand haken -0.3 1.35; besen -1.45 0.1 l5; kanister -1.7 0.35'],
  werkstattregal: ['werkstatt lager fabrik keller', '', 'regal_schwer 0 0.42; fach werkzeugkasten kanister dose karton sprueh dose_b suchscheinwerfer karton; leiter 1.7 0.55 d14; reifen_stapel -1.65 0.45; schweissgeraet 2.5 0.5 d-15 ?0.6'],
  werkzeugwagen: ['werkstatt fabrik labor', 'technik handwerker', 'werkzeugwagen 0 0.6 d5; auf bohrer -0.3 0; auf erstehilfe 0.3 0 d10; fass_metall 1.15 0.45; fass_metall 1.75 0.5; feuerloescher -1 0.3'],
  lagerstapel: ['lager keller laden fabrik', '', 'karton -0.6 0.45 n5; karton -0.12 0.48 n4 d5; karton 0.4 0.44 n5; kasten_plastik 1 0.4 n6; kasten_plastik 1.55 0.42 n4; rollwagen 2.9 0.75 d4; auf karton -0.3 0; auf karton 0.3 0 d9'],
  backofen: ['backstube', 'baecker', 'backofen 0 0.62; backofen 2.02 0.62; besen 3.25 0.12 l6; mehlsack -1.35 0.42 n4 d88; mehlsack -1.9 0.45 n2 d94; wand wanduhr 1 2.35'],
  brotregal: ['backstube laden', 'baecker', 'regal_metall 0 0.36; fach gebaeck gebaeck korb_flach gebaeck broetchen; regal_metall 0.98 0.36; fach gebaeck korb_flach gebaeck; kasten_plastik 1.85 0.4 n6; kasten_plastik 2.4 0.42 n4 d5'],
  theke: ['bar cafe laden', '', 'zeile -0.62 0.35; auf kasse 0.2 0; auf dose -0.3 0; zeile 0.62 0.35; auf flaschen -0.3 -0.1 *4; auf krug 0.3 0.05; auf tasse 0.1 0.12 *3; wand regalbrett -0.6 1.5; wand regalbrett 0.6 1.5; wand spiegel 0 1.9; hocker_metall -0.6 1.1; hocker_metall 0.15 1.1 d30; hocker_metall 0.9 1.15'],
  bordnische: ['raumstation', 'technik', 'wand gitterlampe -0.9 2.15; wand schaltkasten -0.5 1.35; wand ventilator_wand 0.1 1.75; wand bordinstrument 0.55 1.4; wand rohr_lang 1.05 0.35; kasten_plastik -0.75 0.42 n2; kasten_plastik 0.15 0.42 n1; auf platine 0 0 d12; feuerloescher 0.95 0.35'],
  kellerecke: ['keller werkstatt fabrik hafen', 'technik', 'wand ventil_rohr -0.6 0.9; wand rohr_lang -0.6 1.3; wand rohr_lang 0.1 0.3; wand schaltkasten 0.8 1.2; wand gitterlampe 0.2 2.3; fass_metall 1.3 0.45 n1; kanister 1.85 0.4; holzeimer -1.3 0.4'],
  konsolen: ['raumstation labor', 'technik', 'konsole -0.75 0.45; konsole 0.75 0.45; wand bordinstrument -0.75 1.55; wand bordinstrument -0.2 1.55; wand bordinstrument 0.75 1.6; wand schaltkasten 1.45 1.2; hocker_metall 0 1.3; auf erstehilfe 0 0 ?0.4'],
  geraeteschrank: ['raumstation labor fabrik', 'technik', 'schrank 0 0.35; schrank 0.95 0.35; regal_metall -1.05 0.35; fach platine thermos erstehilfe funkgeraet suchscheinwerfer platine karton; rollwagen 2.3 0.75; auf funkgeraet -0.3 0; auf platine 0.25 0.1'],
  // ---------- free-standing ----------
  strassenbaum: ['strasse platz markt hof park', '', 'baum 0 0; unkraut 0.5 0.3 *3'],
  baumbank: ['platz park hof', 'ruhe', 'baum 0 0; bank_stadt 0 0.9; unkraut -0.6 0.2 *3'],
  esstisch: ['kueche wohnen', '', 'esstisch 0 0; auf schale 0.1 0.05; in frucht_rund *6; auf teekanne -0.35 -0.1; auf tasse -0.65 0.25; auf tasse 0.6 -0.3 d60; auf schneidebrett 0.7 0.2 d-15; auf croissant 0.66 0.2 d20; auf broetchen 0.78 0.16; stuhl -0.6 0.85; stuhl 0.65 0.95 d14; stuhl 0.1 -0.9 d180; stuhl -1.55 0.1 d-85'],
  marktstand: ['markt platz', 'markt obst', 'marktstand 0 0; obstkiste -0.7 1; in apfel *22; kunststoffkiste 0.1 1.02 d5; in zitrone *14; kunststoffkiste 0.75 1; in zwiebel *14; kasten_plastik 1.5 0.2 n4; erdsack -1.4 0.5'],
  sitzgruppe: ['cafe platz bar park', 'cafe', 'cafetisch 0 0; auf tasse 0.1 0.1; auf flaschen -0.15 0; cafestuhl -0.75 0 d90; cafestuhl 0.7 0.3 d-60'],
  werktisch: ['werkstatt fabrik labor', '', 'esstisch 0 0; auf werkzeugkasten -0.7 0; auf bohrer 0 0.15 d50; auf kanister 0.7 -0.15; auf hobel 0.4 0.2 d20; hocker 0.2 1; hocker -0.9 -0.95'],
  backtisch: ['backstube', 'baecker', 'esstisch 0 0; auf korb_flach -0.85 0.1; in gebaeck *9; auf korb_flach -0.4 -0.15 d8; in broetchen *9; auf schneidebrett 0.1 0.15 d10; auf broetchen 0.05 0.15 *3; auf schale 0.6 -0.15; auf krug 0.85 0.2; hocker 0.4 1.1; kasten_plastik 1.7 0.3 n3'],
  palette: ['lager hafen fabrik', '', 'kiste -0.45 -0.25 n3; kiste 0.45 -0.22 n2; kiste -0.42 0.25 n2; karton 0.4 0.3 n3; fass_metall 1.4 0; fass_metall 1.5 0.65'],
  containerinsel: ['raumstation lager', 'technik', 'rollwagen 0 0 d8; auf funkgeraet -0.2 0; auf erstehilfe 0.35 0; kasten_plastik 1.3 0.2 n3; werkzeugkasten -1.1 0.4 d20']
}
/** Compound names that only stories know. */
export const KURZ = { kiste: 'obstkiste', sofa_art: 'sofa', reifen_stapel: 'reifen', holzfass: 'fass', radio_boden: 'radio', auf_sitz: 'auf' }

/** "auf tasse 0.1 0.2 d30 *2" → {wie, name, x, z, dreh, stapel, anzahl, mass, lehnt, oft, liste} */
export function lies(text) {
  return text.split(';').filter((s) => s.trim()).map((s) => {
    const w = s.trim().split(/\s+/), wie = ['auf', 'auf_sitz', 'in', 'wand', 'fach'].includes(w[0]) ? w.shift() : 'boden'
    if (wie === 'fach') return { wie, liste: w }
    const e = { wie, name: w.shift(), x: 0, z: 0, dreh: 0, stapel: 1, anzahl: 1, mass: 1, lehnt: 0, oft: 1 }, ort = []
    for (const x of w) { const m = /^([dn*ml?])?(-?[\d.]+)$/.exec(x); if (!m) throw new Error('Geschichte: ' + s); if (m[1]) e[{ d: 'dreh', n: 'stapel', '*': 'anzahl', m: 'mass', l: 'lehnt', '?': 'oft' }[m[1]]] = +m[2]; else ort.push(+m[2]) }
    if (ort.length) [e.x, e.z = 0] = ort
    return e
  })
}
