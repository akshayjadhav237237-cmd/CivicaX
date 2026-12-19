import { Link } from 'react-router-dom';
import { InfoLayout, OfficialNotice } from './InfoLayout';

const REPO = 'https://github.com/akshayjadhav237237-cmd/CivicaX';

export function AboutPage() {
  return (
    <InfoLayout
      title="About CivicaX"
      docTitle="About"
      description="CivicaX is an independent flood early-warning and civic help app for the Kedarnath–Mandakini valley in Uttarakhand. Who it is for, what is real and what is sample data."
    >
      <p className="lead">
        On 16 and 17 June 2013 the Mandakini rose faster than any warning could travel. Thousands of pilgrims and residents
        between Kedarnath and Sonprayag had minutes, or nothing. CivicaX is an attempt to give the next storm a head start: a
        street-by-street view of where the river is heading, and a way to ask for help when it gets there.
      </p>
      <OfficialNotice />

      <h2>Who it is for</h2>
      <ul>
        <li><strong>Residents and pilgrims</strong> see the flood risk for the stretch of valley they are in, the nearest open shelter and a route uphill, and can send an SOS with their location.</li>
        <li><strong>Rescue teams and volunteers</strong> see SOS calls by urgency, road closures and who is available to help.</li>
        <li><strong>District and department officials</strong> get a briefing, resource estimates, complaint queues and an audit log in one place.</li>
      </ul>
      <p>The same app also handles everyday civic problems, such as potholes, blocked drains and broken street lights, so people already know it before a flood.</p>

      <h2>What is live and what is sample data</h2>
      <ul>
        <li><strong>Live:</strong> rainfall, soil moisture and forecast data, the flood score for each zone, and everything people report in the app.</li>
        <li><strong>Sample:</strong> the two incidents on the situation-report page and the 2013 flood drill are training scenarios. They are labelled as such and are not real events.</li>
        <li><strong>Demo accounts</strong> on the sign-in page let anyone try each role. They are shared with everyone, so do not put real information in them.</li>
      </ul>

      <h2>Who makes it</h2>
      <p>
        CivicaX is an independent project, not a government service, and it is not affiliated with NDMA, USDMA, NDRF or SDRF. Their
        names appear because the app follows their formats and helpline numbers. The source code is public on{' '}
        <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>.
      </p>

      <h2>How the forecast works</h2>
      <p>
        In short: satellite rainfall and soil moisture tell us how much water will run off the slopes, and the shape of the river
        tells us whether it can carry that water. The full explanation, including what the model cannot do, is on{' '}
        <Link to="/how-it-works">How the forecast works</Link>.
      </p>

      <h2>Get in touch</h2>
      <p>
        Found something wrong, or want to use CivicaX in your district? Open an issue on{' '}
        <a href={`${REPO}/issues`} target="_blank" rel="noreferrer">GitHub</a>.
      </p>
    </InfoLayout>
  );
}

export default AboutPage;
