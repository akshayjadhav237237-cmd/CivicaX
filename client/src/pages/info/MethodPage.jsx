import { Link } from 'react-router-dom';
import { InfoLayout, OfficialNotice } from './InfoLayout';

const STEPS = [
  {
    h: '1. Collect the readings',
    p: 'Every ten minutes the server asks five public sources for the latest numbers: rainfall measured by satellite (NASA GPM IMERG), how wet the soil is (NASA SMAP), the rain forecast for the next hours (Open-Meteo), the shape of the ground (SRTM 30 m elevation) and where the streams run (OpenStreetMap). Each reading is marked as measured, modelled, a fallback value or missing.',
  },
  {
    h: '2. Work out how much rain runs off',
    p: 'Wet ground cannot soak up much more water. Using soil moisture and the last three days of rain, the engine picks how much of the next storm will run straight into the river (the SCS curve-number method, adjusted for the steep valley slopes).',
  },
  {
    h: '3. Turn run-off into river flow',
    p: 'The valley is split into five zones from Kedarnath (3,540 m) down to Sonprayag (1,810 m). For each zone the engine estimates how fast water from its catchment reaches the river and what the peak flow will be.',
  },
  {
    h: '4. Check whether the river can carry it',
    p: 'Each zone has a known river channel width, depth and slope. Manning’s equation gives the most water that channel can carry before it spills over its banks, and how high the water will stand for the expected flow. If the water rises above the ground level of a zone, the depth there is the flood depth on its streets.',
  },
  {
    h: '5. Follow the flood wave downstream',
    p: 'A surge at Kedarnath takes time to reach Gaurikund and Sonprayag. The engine routes the wave from zone to zone to estimate when it arrives at each one, which is how much time people there have to move.',
  },
  {
    h: '6. Give one score and a plain message',
    p: 'Each zone gets a score from 0 to 100: the higher of a rain-and-soil score and a river-loading score. At 40 a zone moves to Watch, at 60 to High, at 80 to Critical. A score of 80 means the river is expected to reach the top of its banks. Alerts are sent only when a level changes, so people are not woken up for nothing.',
  },
];

const LIMITS = [
  'It is a model, not a measurement. It has not yet been checked against official river gauge records, so treat the numbers as estimates.',
  'Satellite rainfall arrives a few hours late and sees rain over areas of about 10 km. A cloudburst over one slope can be missed or underestimated.',
  'It does not forecast glacial lake bursts, landslide dams or debris flows on their own. These caused much of the damage in 2013 and can strike with little warning.',
  'When a source is down, the engine uses a fallback and lowers its confidence. The app says so on screen (“Limited data”) instead of hiding it.',
  'The river channel sizes and zone heights come from public maps and surveys. Local changes after a flood or new construction are not in the model until they are updated.',
];

export function MethodPage() {
  return (
    <InfoLayout
      title="How the flood forecast works"
      docTitle="How the flood forecast works"
      description="How CivicaX turns satellite rainfall, soil moisture and river shape into a flood score for each zone of the Kedarnath–Mandakini valley, and what it cannot do."
    >
      <p className="lead">
        CivicaX estimates, for five stretches of the Mandakini between Kedarnath and Sonprayag, whether the river is likely to
        leave its banks in the next few hours, how deep the water could get and when it would arrive. Here is how, step by step,
        and where it can go wrong.
      </p>
      <OfficialNotice />
      {STEPS.map((s) => (
        <section key={s.h}>
          <h2>{s.h}</h2>
          <p>{s.p}</p>
        </section>
      ))}
      <h2>What it cannot do</h2>
      <ul>{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
      <h2>Try it yourself</h2>
      <p>
        The same engine runs in your browser on the <Link to="/#engine">home page</Link>: hold the button to add rain and watch
        each step change. The source code is public on{' '}
        <a href="https://github.com/akshayjadhav237237-cmd/CivicaX" target="_blank" rel="noreferrer">GitHub</a>, including the
        tests for every formula.
      </p>
    </InfoLayout>
  );
}

export default MethodPage;
