const T = (n, title, duration, price) => ({ id: n * 1000 + duration, n: n, title: title, duration: duration, price: price });
window.BPWISH = {
  currency: 'USD',
  items: [
    { id: 1, title: 'Chestnut People Volume 2', artist: 'Chestnut People', artistUrl: '#', art: '#4a2050', supporters: 55, price: 7, trackCount: 8, cartState: 'idle',
      tracks: [T(1,'Marrow Hill',252,1),T(2,'Sweetwater',303,1),T(3,'Low Orchard',228,1),T(4,'Kiln',380,1),T(5,'Husk Parade',295,1),T(6,'Bell Field',331,1),T(7,'Nettle',202,1),T(8,'Chestnut Coda',428,1)] },
    { id: 2, title: 'Broken English Dubs', artist: 'Losoul', artistUrl: '#', art: '#2a1f3d', supporters: 7, price: 9, trackCount: 4, cartState: 'preorder', preorder: true,
      tracks: [T(1,'Open Door',461,1.5),T(2,'Brother Sound',372,1.5),T(3,'Late Reply',483,1.5),T(4,'Dub Corner',344,1.5)] },
    { id: 3, title: 'Skimask Funk 8: Chrome Whipp II', artist: 'Skimask', artistUrl: '#', art: '#151515', supporters: 32, price: 9, trackCount: 12, cartState: 'idle',
      tracks: [T(1,'Chrome Intro',64,1),T(2,'Whipp It Twice',218,1),T(3,'Alloy',251,1),T(4,'Funk 8',236,1),T(5,'Rimshine',167,1),T(6,'Static Ride',269,1),T(7,'Buffed',195,1),T(8,'Chrome Outro',112,1),T(9,'Whipp Reprise',243,1),T(10,'Grille',224,1),T(11,'Polish',310,1),T(12,'Trim',178,1)] },
    { id: 4, title: 'Smallville LP 19 - Billus - Tumbling Cycles', artist: 'Billus', label: 'smallville records', artistUrl: '#', art: '#0d0d0d', supporters: 32, price: 12, trackCount: 6, cartState: 'idle',
      tracks: [T(1,'Tumbling',404,1.5),T(2,'Cycles',432,1.5),T(3,'Nightwalk',338,1.5),T(4,'Softpedal',361,1.5),T(5,'Beach Road',500,1.5),T(6,'Last Cycle',355,1.5)] },
    { id: 5, title: 'LV13 | Heads Off EP', artist: 'DANCE PROTOCOL', artistUrl: '#', art: '#2b2b2b', supporters: 47, price: 2, trackCount: 3, cartState: 'incart',
      tracks: [T(1,'Heads Off',413,1),T(2,'Heads Off (Dub)',372,1),T(3,'Long Vehicle',450,1)] },
    { id: 6, title: 'Sands of Talamanca', artist: 'Convertible', artistUrl: '#', art: '#1d3b2a', supporters: 118, price: 8, trackCount: 4, cartState: 'idle',
      tracks: [T(1,'Talamanca',312,1),T(2,'Dune Line',288,1),T(3,'Saltglass',362,1),T(4,'Undertow',337,1)] },
    { id: 7, title: 'Lantern Weather', artist: 'Marconi Union', artistUrl: '#', art: '#3a2418', supporters: 2130, price: 7, trackCount: 7, cartState: 'idle',
      tracks: [T(1,'Lantern',424,1),T(2,'Weatherglass',391,1),T(3,'Low Pressure',495,1),T(4,'Clearing',352,1),T(5,'Nightfall',404,1),T(6,'Beacon',439,1),T(7,'Ashfield',303,1)] },
    { id: 8, title: 'Mirror Field', artist: 'Kaito', artistUrl: '#', art: '#20242e', supporters: 611, price: 9, trackCount: 5, cartState: 'owned',
      tracks: [T(1,'Mirror',390,1),T(2,'Field Recording',312,1),T(3,'Silver Hour',468,1),T(4,'Glassine',363,1),T(5,'Reflection',500,1)] },
    { id: 9, title: 'Slow Cartography', artist: 'Bruno Bavota', artistUrl: '#', art: '#4a3320', supporters: 1902, price: 6, trackCount: 4, cartState: 'idle',
      tracks: [T(1,'First Map',224,1),T(2,'Contour',252,1),T(3,'Isobar',330,1),T(4,'Meridian',295,1)] },
    { id: 10, title: 'Low Beam', artist: 'Hollow Tide', artistUrl: '#', art: '#2e2020', supporters: 327, price: 0, trackCount: 3, loading: true,
      tracks: [T(1,'Nightshift Cassette',286,0)] }
  ]
};
