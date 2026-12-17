/** Zone polygons and the Kedarnath–Guptkashi elevation transect used by the seed. */
const ZONE_POLYGONS = {
  kedarnath: {
    type: 'Polygon',
    coordinates: [[
      [79.0550, 30.7250],
      [79.0800, 30.7250],
      [79.0800, 30.7450],
      [79.0550, 30.7450],
      [79.0550, 30.7250]
    ]],
  },
  rambara: {
    type: 'Polygon',
    coordinates: [[
      [79.0380, 30.6850],
      [79.0620, 30.6850],
      [79.0620, 30.7100],
      [79.0380, 30.7100],
      [79.0380, 30.6850]
    ]],
  },
  gaurikund: {
    type: 'Polygon',
    coordinates: [[
      [79.0150, 30.6400],
      [79.0400, 30.6400],
      [79.0400, 30.6650],
      [79.0150, 30.6650],
      [79.0150, 30.6400]
    ]],
  },
  guptkashi: {
    type: 'Polygon',
    coordinates: [[
      [79.0600, 30.5080],
      [79.0950, 30.5080],
      [79.0950, 30.5400],
      [79.0600, 30.5400],
      [79.0600, 30.5080]
    ]],
  },
};

const ELEVATION_DATA = [
  { latitude: 30.7346, longitude: 79.0669, elevationM: 3583, sequence: 1 },
  { latitude: 30.7200, longitude: 79.0600, elevationM: 3350, sequence: 2 },
  { latitude: 30.7050, longitude: 79.0550, elevationM: 3100, sequence: 3 },
  { latitude: 30.6975, longitude: 79.0494, elevationM: 2750, sequence: 4 },
  { latitude: 30.6800, longitude: 79.0400, elevationM: 2400, sequence: 5 },
  { latitude: 30.6650, longitude: 79.0320, elevationM: 2150, sequence: 6 },
  { latitude: 30.6508, longitude: 79.0272, elevationM: 1980, sequence: 7 },
  { latitude: 30.6315, longitude: 79.0325, elevationM: 1820, sequence: 8 },
  { latitude: 30.5750, longitude: 79.0410, elevationM: 1500, sequence: 9 },
  { latitude: 30.5235, longitude: 79.0792, elevationM: 1319, sequence: 10 },
];

module.exports = { ZONE_POLYGONS, ELEVATION_DATA };
