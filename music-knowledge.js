'use strict';
/* Eser ve sanatci bilgi tabani.
 * Baslikta gecen kelimeler tek basina yaniltici: "Gamzedeyim (Instrumental)"
 * klasik Bati muzigi sayiliyordu. Burada bilinen eser/sanatcilar dogrudan
 * tanimlanir. Satir: [kalip, tur, ruh hali, enerji 0-1, pozitiflik 0-1]
 * Once eserler, sonra sanatcilar denenir; ilk uyan kazanir.
 * Kaliplar sadelestirilmis metinde aranir (kucuk harf, Turkce karaktersiz). */
const sade = m => String(m || '').replace(/[İI]/g, 'i').toLowerCase()
  .replace(/[çğıöşüâîûəё]/g, c => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u', ə: 'e', ё: 'е' }[c]))
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}&.]+/gu, ' ').trim();

const ESERLER = [
  // Muzik olmayanlar: onerilere hic girmez
  [/hitabe|who does molc|uzi crashing out|\b\d+\.? bolum\b|\bfragman\b|\bpodcast\b/, 'konuşma', 'nötr', 0.3, 0.5],
  // Ayni eserin farkli yorumlari
  [/gamzedeyim.*(rock|psychedelic)/, 'rock', 'huzunlu', 0.5, 0.25],
  [/gamzedeyim/, 'sanat', 'huzunlu', 0.25, 0.15],
  [/(gas gabah|gas gaban|gas sabah|gas gabag).*(rock|psychedelic)/, 'rock', 'enerjik', 0.7, 0.5],
  [/gas gabah|gas gabag|gas gabar/, 'halk', 'huzunlu', 0.4, 0.35],
  [/yine gonlum hos degil.*(trap|remix)/, 'elektronik', 'karanlik', 0.6, 0.25],
  // Turk sanat muzigi
  [/nazende sevgilim|kucesine su serpmisem|reyhan\b/, 'sanat', 'romantik', 0.35, 0.55],
  [/bir ihtimal daha var|kimseye etmem|hatirla sevgili|gozleri aska gulen|tek basina|bir atese attin|unutulur mu/, 'sanat', 'huzunlu', 0.3, 0.25],
  [/bir teselli ver/, 'arabesk', 'huzunlu', 0.35, 0.15],
  [/fikrimin ince gulu|gul nihal|buti nev eda|butun kemani|nevbahar/, 'sanat', 'romantik', 0.35, 0.65],
  [/fikrimden geceler|kusub getdi|kusup getdi|intizar|sen gelmez oldun|ayriliq/, 'halk', 'huzunlu', 0.25, 0.15],
  [/vardar ovasi|manastirin ortasinda|bulbulum altin kafeste|cokertme|kizilciklar|ah bir atas ver/, 'halk', 'nostaljik', 0.5, 0.5],
  [/uskudara gider iken/, 'sanat', 'nostaljik', 0.45, 0.6],
  [/eklemedir koca konak|var git olum|korkarim allahtan|bir firtina tuttu bizi|zahit bizi|acem kizi/, 'halk', 'huzunlu', 0.35, 0.25],
  [/kara uzum salkimi|entarisi ala benziyor|bir dalda iki elma|doktor civanim/, 'halk', 'neseli', 0.65, 0.8],
  [/yollara dalarken kara gozlerin|sevda yelleri/, 'halk', 'huzunlu', 0.35, 0.25],
  [/ataturk gencleri|izmir marsi|onuncu yil|10\.? yil marsi|harbiye marsi|genclik marsi/, 'marş', 'epik', 0.85, 0.75],
  // Turk pop / rock
  [/keskin bicak|kacin kurasi|\bsorma\b.*sezen/, 'pop', 'huzunlu', 0.35, 0.25],
  [/sorma ne haldeyim|unutacagim gor/, 'pop', 'huzunlu', 0.4, 0.2],
  [/bana ellerini ver|ayrilik zor|aradigin aski/, 'pop', 'nostaljik', 0.35, 0.4],
  [/tanridan diledim/, 'rock', 'huzunlu', 0.45, 0.2],
  [/ceviz agaci/, 'rock', 'sakin', 0.4, 0.5], [/deniz ustu kopurur/, 'rock', 'enerjik', 0.65, 0.65],
  [/safaktakiler/, 'halk', 'epik', 0.6, 0.45],
  // Dunya
  [/in the air tonight|phil collins in the air/, 'rock', 'karanlik', 0.65, 0.3],
  [/paint it,? black/, 'rock', 'karanlik', 0.8, 0.25],
  [/jan ?e ?maryam|jane maryam/, 'halk', 'romantik', 0.3, 0.5],
  [/la maritza|la lecon particuliere/, 'pop', 'nostaljik', 0.35, 0.45],
  [/from russia with love/, 'soundtrack', 'nostaljik', 0.4, 0.5],
  [/bella ciao|warszawianka|polyushka|partizan|partisan/, 'marş', 'epik', 0.75, 0.6],
  [/katyusha|katyusa|sacred war|white army|volkhov|marschiert|marsch\b|haselnuss|wacht am rhein|alte kameraden|erika\b|panzerlied|lili marlen/, 'marş', 'epik', 0.75, 0.55],
  [/dark is the night/, 'marş', 'huzunlu', 0.3, 0.3], [/sakkijarven|bre petruko/, 'halk', 'neseli', 0.8, 0.85],
  // Bati klasik
  [/morning mood|clair de lune|canon in d/, 'klasik', 'sakin', 0.2, 0.7],
  [/ride of the valkyries|valkyrie/, 'klasik', 'epik', 0.95, 0.6],
  [/lacrimosa|requiem/, 'klasik', 'karanlik', 0.4, 0.1],
  [/gnossienne|gymnopedie/, 'klasik', 'huzunlu', 0.12, 0.2],
  [/schwanengesang|standchen|ave maria/, 'klasik', 'romantik', 0.2, 0.4],
  [/nocturne/, 'klasik', 'sakin', 0.15, 0.4], [/moonlight sonata/, 'klasik', 'huzunlu', 0.15, 0.15],
  [/carmen/, 'klasik', 'neseli', 0.75, 0.75], [/waltz no\.? 2|waltz 2/, 'klasik', 'nostaljik', 0.45, 0.45],
  [/four seasons|vivaldi/, 'klasik', 'enerjik', 0.7, 0.5],
  // Oyun / film muzigi
  [/sabaton/, 'rock', 'epik', 0.92, 0.55],
  [/hearts of iron ?(iv|ii|4|2)?|comintern theme|main theme allies|axis theme|overture menu|barbarossa/, 'soundtrack', 'epik', 0.8, 0.5],
  [/dark knight|why so serious/, 'soundtrack', 'karanlik', 0.75, 0.2],
  [/interstellar|time inception/, 'soundtrack', 'sakin', 0.35, 0.45]
];
const SANATCILAR = [
  [/sabaton/, 'rock', 'epik', 0.92, 0.55], [/metallica|megadeth|slayer|iron maiden|pantera/, 'rock', 'ofkeli', 0.95, 0.3],
  [/rammstein|slipknot|system of a down|linkin park/, 'rock', 'ofkeli', 0.92, 0.3],
  [/duman\b|mor ve otesi|\bmanga\b|pinhani|kargo\b|athena\b|gripin|yuksek sadakat|son feci bisiklet/, 'rock', 'enerjik', 0.7, 0.5],
  [/baris manco|cem karaca|mogollar|erkin koray|fikret kizilok|3 hurel|anatolian (fuzz|psych)|altin gun/, 'rock', 'nostaljik', 0.6, 0.55],
  [/haluk levent|sebnem ferah|teoman|ogun sanlisoy|kurban\b/, 'rock', 'huzunlu', 0.6, 0.35],
  [/adamlar\b|yuzyuzeyken|dolu kadehi|madrigal|no land|buyuk ev ablukada/, 'rock', 'sakin', 0.45, 0.45],
  [/molchat doma|joy division|the cure|depeche mode|she past away/, 'elektronik', 'karanlik', 0.55, 0.2],
  [/tame impala|pink floyd|radiohead/, 'rock', 'sakin', 0.5, 0.4], [/rolling stones|beatles|queen\b|ac dc|led zeppelin/, 'rock', 'enerjik', 0.75, 0.65],
  [/lil uzi|travis scott|drake\b|kendrick|eminem|21 savage|kanye/, 'rap', 'enerjik', 0.7, 0.45],
  [/\bmero\b|\buzi\b|motive\b|lvbel|ezhel|ben fero|khontkar|murda\b|heijan|summer cem|eno\b|poizi|blok3|cakal\b|semicenk/, 'rap', 'enerjik', 0.75, 0.55],
  [/sagopa|ceza\b|sehinsah|allame|no\.1\b|hidra|contra\b|joker\b|gazapizm|patron\b|sansar salvo/, 'rap', 'karanlik', 0.65, 0.3],
  [/eypio|ahiyan|enes batur/, 'rap', 'enerjik', 0.65, 0.5],
  [/tarkan|hadise|aleyna|edis\b|murat boz|demet akalin|serdar ortac|kenan dogulu|mustafa sandal|gulsen|simge\b|mabel/, 'pop', 'neseli', 0.75, 0.75],
  [/sezen aksu|sertab|levent yuksel|nilufer\b|candan ercetin|goksel\b|yildiz tilbe|funda arar|ayla dikmen/, 'pop', 'huzunlu', 0.4, 0.35],
  [/ajda|ayten alpman|ozdemir erdogan|tanju okan|erol evgin|fusun onal|nukhet duru/, 'pop', 'nostaljik', 0.45, 0.5],
  [/doja cat|dua lipa|ace of base|abba\b|bruno mars|lady gaga|katy perry/, 'pop', 'neseli', 0.78, 0.8],
  [/billie eilish|lana del rey|adele/, 'pop', 'huzunlu', 0.35, 0.25],
  [/muslum gurses|ferdi tayfur|orhan gencebay|bergen\b|ibrahim tatlises|hakki bulut|azer bulbul|cengiz kurtoglu|umit besen/, 'arabesk', 'huzunlu', 0.4, 0.15],
  [/muzeyyen senar|zeki muren|nesrin sipahi|kamuran akkor|emel sayin|bulent ersoy|safiye ayla|munir nurettin|muazzez ersoy|dede efendi|incesaz|turk sanat|selma hunel|figen genc|ozer ozel/, 'sanat', 'nostaljik', 0.35, 0.4],
  [/neset ertas|asik veysel|muhlis akarsu|musa eroglu|arif sag|erdal erzincan|ali ekber|mahzuni|selda bagcan|ruhi su|tolga candar|grup revan|kardaslar|orfeon oda/, 'halk', 'huzunlu', 0.4, 0.35],
  [/samedov|behbudov|bagirov|qadimova|rehimova/, 'halk', 'huzunlu', 0.3, 0.3],
  [/hasan mutlucan|mehter/, 'marş', 'epik', 0.85, 0.65],
  [/chopin|erik satie|debussy|schubert|liszt\b/, 'klasik', 'sakin', 0.2, 0.4],
  [/mozart|bach\b|haydn|handel/, 'klasik', 'sakin', 0.4, 0.6], [/beethoven|wagner|tchaikovsky|shostakovich|verdi/, 'klasik', 'epik', 0.65, 0.5],
  [/evgeny grinko|ludovico einaudi|yiruma|yann tiersen/, 'klasik', 'huzunlu', 0.25, 0.3],
  [/hans zimmer|john williams|ennio morricone|waldetoft/, 'soundtrack', 'epik', 0.7, 0.5],
  [/caz korosu/, 'jazz', 'neseli', 0.55, 0.7]
];

function bilgiBul(baslik, sanatci) {
  const b = sade(baslik), hepsi = `${b} ${sade(sanatci)}`;
  // Sanatci adi, sanatci alaninda ya da "Sanatci - Sarki" bicimindeki ilk
  // parcada aranir. Yoksa "Dancing Queen" Queen grubunun sarkisi sanilirdi.
  const parca = String(baslik || '').split(/\s[-–|]\s|\s*[:/]\s/);
  const kim = `${parca.length > 1 ? sade(parca[0]) : ''} ${sade(sanatci)}`;
  for (const [k, tur, mood, enerji, valans] of ESERLER) {
    const e = hepsi.match(k); if (!e) continue;
    // Ayni eserin farkli yazimlari ("Gas Gabah", "Gas Gabagin") tek anahtar alir.
    const eser = ['soundtrack', 'klasik', 'konuşma'].includes(tur) ? '' : 'e:' + e[0].slice(0, 8).trim();
    return { tur, mood, enerji, valans, guven: 0.95, kaynak: 'eser', eser };
  }
  // Yavaslatilmis surumler ayni sarkinin daha durgun hali.
  for (const [k, tur, mood, enerji, valans] of SANATCILAR) {
    if (k.test(kim)) return { tur, mood, enerji: /slowed|reverb|yavas/.test(b) ? enerji * 0.6 : enerji, valans, guven: 0.85, kaynak: 'sanatci' };
  }
  return null;
}
module.exports = { bilgiBul, sade };
