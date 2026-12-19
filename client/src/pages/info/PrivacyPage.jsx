import { InfoLayout } from './InfoLayout';

const ISSUES = 'https://github.com/akshayjadhav237237-cmd/CivicaX/issues';

export function PrivacyPage() {
  return (
    <InfoLayout
      title="Privacy"
      updated="19 December 2026"
      description="What CivicaX collects, why, who can see it, and how to delete your account."
    >
      <p className="lead">
        CivicaX exists to get flood warnings and help to people in the Mandakini valley. We collect only what that needs. We do
        not sell data, show ads or use tracking or analytics tools.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Your account:</strong> name, email, a password (stored only as a one-way hash) and, if you add it, a phone number and town.</li>
        <li><strong>Your location, only when you use it:</strong> when you send an SOS, report something on the map, or ask for the nearest shelter or a safe route. We do not track your location in the background.</li>
        <li><strong>What you report:</strong> civic issues, safety reports, missing-person reports, road closures and any photos you attach.</li>
        <li><strong>Volunteer details,</strong> if you sign up: your skills, whether you have a vehicle and when you are free.</li>
      </ul>

      <h2>Who can see it</h2>
      <ul>
        <li>An SOS, with your location and phone number, goes to rescue teams and the district control room, so they can reach you.</li>
        <li>Civic and safety reports are shown on the public map without your name. Officials handling them can see who filed them.</li>
        <li>On the missing-persons list, your phone number is shown to responders only; everyone else sees its last four digits.</li>
        <li>Administrators can see account details to manage roles and stop misuse.</li>
      </ul>

      <h2>Where it is stored</h2>
      <p>
        Accounts and reports are kept in a PostgreSQL database run by Supabase, photos in Supabase Storage, and the app server runs
        on Render. Pages are served by GitHub Pages. The app stores your sign-in and the last data you looked at in your browser so
        it keeps working without a signal; signing out clears it.
      </p>

      <h2>Other services your device talks to</h2>
      <p>
        Maps and satellite pictures are loaded from OpenStreetMap, Esri and NASA, so those services see your IP address. Safe routes are worked out by the public OSRM service, which receives the start and end point of the route, and address search uses OpenStreetMap’s Nominatim. Weather and
        satellite data (Open-Meteo, NASA) are fetched by our server, not by your device, and contain nothing about you. If an AI
        service is switched on for written briefings, it receives only the flood figures for a zone, never names, phone numbers or
        locations of people.
      </p>

      <h2>Deleting your account</h2>
      <p>
        Open Profile &amp; settings and choose Delete account. Your name, email, phone number, town, notifications and volunteer
        entry are removed straight away. Reports you already filed stay on the public record, with no name attached, because
        others may be relying on them.
      </p>

      <h2>Questions</h2>
      <p>
        Open an issue on <a href={ISSUES} target="_blank" rel="noreferrer">GitHub</a>. Please do not post personal details there.
      </p>
    </InfoLayout>
  );
}

export default PrivacyPage;
