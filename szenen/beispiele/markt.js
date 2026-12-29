// A scene as a program: what repeats or follows from measures is computed by code. Out come the same data as in a .json.
export default ({ mass, zufall }) => {
  const [breite] = mass('code.marktstand'), objekte = {}
  // two rows of stalls, counter towards the lane, each with its own fabric and its own wind
  const stoffe = [['#a8322a', 'red'], ['#2f5d7c', 'blue'], ['#3f6b3a', 'green'], ['#b98a2e', 'ochre'], ['#6a3d63', 'plum'], ['#a8542a', 'orange']]
  stoffe.forEach(([streifen, wort], i) => {
    const links = i % 2 === 1
    objekte['stand' + (i + 1)] = {
      form: 'code.marktstand', text: 'wooden fruit stall, ' + wort + ' and cream striped awning', werte: { streifen, wind: zufall(0.5, 1.3) },
      ort: [links ? -2.9 : 2.9, 0, 5 - Math.floor(i / 2) * (breite + 0.7) + zufall(-0.15, 0.15)], blick: links ? -90 : 90
    }
  })
  return {
    name: 'markt', sekunden: 4, fuellung: { text: 'small market square, early morning, light wind', dichte: 0.4 },
    objekte: {
      ...objekte,
      rad: { form: 'code.lastenrad', text: 'dark green cargo bike with a wooden box', werte: { farbe: '#1f5a4a' }, weg: '0 0.4 8 durch | 4 -0.3 -3 durch' },
      fahrerin: { form: 'person.woman', an: 'rad.sattel', pose: 'sit', text: 'the rider', besetzung: 'slim woman, 30, dark hair in a bun, mustard yellow jacket, blue jeans, white sneakers' },
      kiste: { form: 'ding.obstkiste', an: 'rad.ladung', text: 'crate of oranges' }
    },
    kamera: 'vorweg rad total>halbtotal 28mm tief hand 0.2'
  }
}
