// The red umbrella. A film of three shots as a program. First five sentences, then the scene:
// 1. The rain is over, she still walks under her umbrella. A gust wants it.   2. She almost has it back. In the end an old man catches it and gives it back to her. Both laugh.
// 3. The umbrella is seen first: red is the only strong colour.       4. In every second something is on the move: awnings, leaves, umbrella, woman, people dodging.
// 5. The camera stands where the umbrella wants to go: it comes towards us. The end shows it as it was at the start, upright in her hand, only she is not alone any more.
export default ({ zufall }) => {
  const SCHIRM = 'bright red open umbrella, wet fabric, one bent rib', LOS = 2.5, FANG = 7.95, GIB = 9.5, NOCHMAL = 9.95
  // Everything has a cause: the gust travels through the lane from back to front at 7 m/s, each thing answers when it gets there
  const boe = z => Math.round((1.1 + (z + 12) / 7) * 100) / 100
  const objekte = {}, stoffe = [['#2f5d7c', 'blue'], ['#3f6b3a', 'green'], ['#8d8578', 'grey'], ['#b98a2e', 'ochre']]
  for (let i = 0; i < 9; i++) {
    const links = i % 2 === 1, z = -10.4 + Math.floor(i / 2) * 4.3 + (links ? 0.5 : 0), [streifen, wort] = stoffe[(i * 3 + (i > 3 ? 1 : 0)) % 4]
    objekte['stand' + (i + 1)] = {
      form: 'code.marktstand', ort: [(links ? -1 : 1) * zufall(2.9, 3.2), 0, z], blick: links ? -90 : 90, werte: { streifen, wind: zufall(0.9, 1.3), boe: boe(z) },
      text: `wooden market stall with crates of fruit, ${wort} and cream striped canvas awning`, tags: [{ text: 'the awning snaps and billows in the gust', art: 'handlung', von: boe(z), bis: boe(z) + 3 }]
    }
  }
  // The wind drives a few leaves through the lane all the time, the gust whirls up more of them
  const laub = (farbe, z, schwarm) => ({ form: 'ding.blatt_' + farbe, ort: [0, 0.03, z], groesse: 1.6, schwarm, text: 'dry autumn leaves blown along by the wind' })
  objekte.laub0 = laub('braun', 1, { anzahl: 70, art: 'treiben', tempo: 2.2, richtung: [0, -0.03, 1], raum: [4.4, 0.5, 26] })
  for (const [i, z] of [-9, -4.5, 0.5].entries()) objekte['laub' + (i + 1)] = laub(['gelb', 'braun', 'gelb'][i], z, { anzahl: 40, art: 'bersten', start: boe(z), tempo: 2.4, richtung: [0, 0.25, 1], raum: [4, 0.1, 3] })
  // Four small groups instead of the filling's passers-by: in a big one somebody is always running, here only one person is to chase the umbrella: her
  for (const [i, x] of [-4.6, 4.6, -4.6, 4.6].entries()) objekte['leute' + (i + 1)] = { form: 'person.' + ['woman', 'man', 'man', 'woman'][i], ort: [x, 0, -2], schwarm: { art: 'passanten', anzahl: 4, raum: [2.4, 0, 24] }, text: 'market visitors in autumn coats' }
  return {
    name: 'schirm', rhythmus: 'erzaehlend',
    welt: {
      wind: { staerke: 1.4, richtung: 180, boeen: 0.6 }, licht: 'bedeckt', stil: '35mm film footage, soft overcast morning light, muted colours, one strong red',
      fuellung: { text: 'old town square on market morning, wet cobblestones after rain, people shopping', ort: 'platz', dichte: 0.5, ohne: ['verkehr', 'querverkehr_a', 'querverkehr_b', 'leute_l', 'leute_r'] }
    },
    szenen: { markt: {
      sekunden: 10.5, momente: { los: LOS, gefangen: FANG, zurueck: GIB },
      objekte: {
        ...objekte,
        frau: { form: 'person.woman', text: 'the woman!', besetzung: 'woman, 31, dark brown bob, charcoal wool jacket, black jeans, brown ankle boots',
          weg: '0 -0.5 -8.2 walk durch | 1.9 -0.4 -5.6 durch | los -0.3 -4.3 durch | 3 -0.4 -3.6 durch | 3.5 -0.5 -2.6 jog durch | 5 -0.1 1.4 durch | 6.2 -0.6 4 durch | 7.2 -0.45 6.3 durch | 8.8 0.1 9.42', schaut: '1.9 schirm | los ausreisser | 8.3 alter | 9.1 gefunden | 9.75 alter | 10.05 wieder | 10.45 alter' },
        // the same umbrella four times: in her hand, on its own, caught, back in her hand. The two frames of overlap at `los` keep her hand on the handle instead of reaching for the second one
        schirm: { form: 'code.regenschirm', text: SCHIRM, an: 'frau.handR', bis: 'los', werte: { boe: 1.95 } },
        ausreisser: { form: 'code.regenschirm', text: SCHIRM, von: 'los-0.07', bis: 'gefangen', erlaubt_kontakt: ['frau', 'schirm'], werte: { boe: 1.95, los: LOS - 0.07, hoehe: 0.87 },
          weg: '0 -0.5 -4 | los-0.07 -0.5 -4 durch | 2.72 -0.47 -3.45 durch | 3.2 0.3 -2.5 durch | 4.2 0.85 0.3 durch | 5 0.45 2.3 durch | 5.3 0.35 2.7 durch | 5.9 -0.45 4.4 durch | 6.5 0.5 6.2 durch | 7.2 0.65 8.3 durch | gefangen 0.45 10.1' },
        gefunden: { form: 'code.regenschirm', text: SCHIRM, an: 'alter.handR', von: 'gefangen', bis: 'zurueck', werte: { los: LOS - 0.07, hoehe: 0.87, fang: FANG } },
        wieder: { form: 'code.regenschirm', text: SCHIRM, an: 'frau.handR', von: 'zurueck', kippen: -8, werte: { boe: NOCHMAL, zug: 0.5 } },
        mann: { form: 'person.man', text: 'a man with a shopping basket', besetzung: 'man, 45, short grey hair, brown corduroy jacket, blue jeans, black shoes', weg: '0 1.7 3.2 walk durch | 3.3 1.5 0 durch | 3.7 1.7 -0.4 durch | 4.1 1.8 -0.5 | 7 1.8 -0.5 stand', schaut: '3.4 ausreisser | 5.2 frau' },
        tasche: { form: 'ding.korb', an: 'mann.handL', text: 'wicker shopping basket' },
        kind: { form: 'person.child', text: 'the boy', besetzung: 'boy, 8, blond hair, grey raincoat, dark blue trousers, black rubber boots', weg: '0 -1.35 4.3 stand blick 0 | 5.5 -1.35 4.3 blick 0 | 5.95 -1.9 4.1', schaut: '3 ausreisser' },
        kundin: { form: 'person.woman', text: 'a customer at the stall', besetzung: 'woman, 58, grey bun, dark blue coat, grey trousers, black shoes', ort: [1.75, 0, -6.4], blick: -100, schaut: '2.8 ausreisser | 4 frau' },
        kunde: { form: 'person.man', text: 'a customer at the stall', besetzung: 'man, 38, black hair, olive jacket, dark brown trousers, brown shoes', ort: [-1.8, 0, -1.9], blick: 95, schaut: '3 ausreisser | 4.6 frau' },
        brunnen: { form: 'prop.fountain', ort: [4, 0, 10.7], text: 'old round stone fountain, wet rim' },
        alter: { form: 'person.elderly', text: 'the old man', besetzung: 'man, 74, white hair, dark green jacket, grey trousers, black shoes', von: 7.2, gelenke: { shoulderRX: 44, elbowR: -80 }, schaut: '7.2 ausreisser | 8.4 frau | 10.1 wieder | 10.5 frau',
          weg: [{ t: 0, ort: [0.5, 0, 10.9], gang: 'stand', blick: 5 }, { t: 8.7, ort: [0.5, 0, 10.9], blick: 5 }, { t: 9.25, ort: [0.35, 0, 10.56], gang: 'walk' }, { t: 9.8, gelenke: { shoulderRX: 44, elbowR: -80 } }, { t: 10.35, gelenke: { shoulderRX: 6, elbowR: -18, torsoX: 7 } }] }
      },
      handlung: {
        frau: '..1.9 she walks through the market under her umbrella | 1.9..los the gust drags her forward by the umbrella, she clings to the handle | los..3.4 the umbrella is torn away, she reaches after it | 3.4..5.3 she runs after the umbrella, one arm stretched out, and almost has it | 5.3..8.8 she runs on, jacket and hair flying | 8.8..zurueck she stops in front of the old man, out of breath, and reaches for the umbrella | zurueck..10 she has her umbrella back | 10.. the wind tugs at it once more, this time she holds on with a laugh',
        schirm: '1.9..los the gust yanks at the umbrella', wieder: '10.. the wind tugs at the umbrella once more', ausreisser: 'los.. the umbrella tumbles away over the wet cobbles, rolling on its rim and hopping',
        mann: '3.6..4.3 he jumps aside | 4.3.. he turns his head after the umbrella', kind: '5.5..6 he jumps back from the umbrella | 6.. he laughs and looks after it',
        alter: '7.2..gefangen he bends down and catches the rolling umbrella by its handle | gefangen..8.7 he straightens up with the umbrella and grins at her | 8.7..zurueck he steps up to her and hands her the umbrella | zurueck..9.9 he lets go of it | 9.9.. he leans back from the tugging umbrella, lowers his arm and laughs'
      },
      effekte: { gischt: { art: 'huelle', form: 'strahl', ort: [0, 0.25, -8], richtung: [0, 0, 1], laenge: 14, radius: [0.4, 0.7], start: 2, anstieg: 0.6, halten: 3, abklingen: 1.5, text: 'fine spray skimming low over the wet cobblestones' } }
    } },
    einstellungen: [
      '3.5 heran frau total>halbtotal 35mm vorn hand 0.2 | An ordinary morning. The wind runs forward through the lane and takes her umbrella.',
      { bis: 7.2, absicht: 'She almost has it. The umbrella has a mind of its own.', kamera: { halterung: 'handheld', staerke: 0.3, schluessel: [
        { t: 3.5, ort: [-0.1, 1.2, 4.2], ziel: [0.1, 0.8, -2], mm: 30 }, { t: 5, ort: [-0.1, 1.2, 6.6], ziel: [0.1, 0.8, 1.8], mm: 30 }, { t: 6.3, ort: [-0.1, 1.2, 9.4], ziel: [-0.1, 0.8, 5], mm: 30 }, { t: 7.3, ort: [-0.1, 1.2, 12], ziel: [0.1, 0.8, 7.4], mm: 30 }] } },
      { bis: 10.5, absicht: 'A stranger catches it and gives it back. Both laugh.', kamera: { halterung: 'dolly', schluessel: [{ t: 7.1, ort: [-4.3, 1.5, 12.8], ziel: [0, 1.15, 10], mm: 29 }, { t: 10.5, ort: [-3.7, 1.4, 12.3], ziel: [0.2, 1.15, 10], mm: 30 }] } }
    ]
  }
}
