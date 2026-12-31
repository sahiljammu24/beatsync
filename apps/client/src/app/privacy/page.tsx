import { LegalPage } from "@/components/LegalPage";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy policy | PlayTogether" };

// Keep this true: update it when the app stores, shares or shows something new
export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="December 31, 2026">
      <p>
        PlayTogether plays the same music on several devices at once. You can use it without an account. This page says
        what information it uses, why, and who can see it. We don’t sell your information or show ads.
      </p>

      <h2>If you sign in with Google</h2>
      <p>
        Signing in is optional. It lets you search YouTube by name, add your playlists and add suggested songs.
        PlayTogether uses YouTube API Services and asks for permission to view your YouTube account. It can’t change
        anything in it.
      </p>
      <ul>
        <li>
          <strong>What we read:</strong> your playlists’ names, covers and song counts, the songs in a playlist you
          choose to add, and YouTube’s search results and video details. We don’t read your email address, contacts or
          Google profile.
        </li>
        <li>
          <strong>How we use it:</strong> only to show you your playlists and to find and add songs you ask for. The
          list of your playlists goes straight from Google to your browser. Our server reads the songs of a playlist
          when you add it.
        </li>
        <li>
          <strong>Who sees it:</strong> songs you add appear in the queue for everyone in the room, even if they come
          from a private playlist. Your list of playlists is shown only to you.
        </li>
        <li>
          <strong>How long we keep it:</strong> Google gives your browser a temporary sign-in key that lasts about an
          hour. It is kept only in the open page and is gone when you refresh or close it. Your browser sends the key to
          our server with your searches, playlists and suggestions. The server uses it to ask YouTube and doesn’t save
          it. Search results and suggestions can be kept for up to 24 hours, without your name, to save repeat lookups.
          Added songs are kept with the room, as described below.
        </li>
        <li>
          <strong>How to stop it:</strong> sign out of Google in PlayTogether, which also takes back the permission, or
          remove PlayTogether in your <a href="https://myaccount.google.com/permissions">Google Account permissions</a>.
        </li>
      </ul>
      <p>
        PlayTogether’s use and transfer of information received from Google APIs follows the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. We don’t use this information for advertising or to train AI. The{" "}
        <a href="https://policies.google.com/privacy">Google Privacy Policy</a> covers what Google does with your
        information.
      </p>

      <h2>In a room</h2>
      <ul>
        <li>
          Everyone in the room can see your name, chat messages, song requests, reactions, likes and approximate
          location (city, region and country).
        </li>
        <li>
          Your location is estimated from your internet address. Your browser asks up to four services for it: GeoJS,
          ipapi.co, country.is and ipwho.is.
        </li>
        <li>
          Rooms that are playing can be listed on the home page, where anyone can join. That public list includes the
          room number, songs, and people’s names and approximate locations.
        </li>
        <li>
          Files you upload can be played by everyone in the room. Sound you share live is passed on and not saved.
        </li>
        <li>
          A room, with its chat and uploaded files, is normally deleted about a minute after the last person leaves.
          Backup copies of open rooms, used to recover after a restart, can last longer until newer ones replace them.
        </li>
        <li>
          Our server’s activity records can include names, messages, searches and song requests. We use them to find and
          fix problems. They never include your Google sign-in key.
        </li>
      </ul>

      <h2>On your device</h2>
      <p>
        Your browser saves your name, your saved queues, your color theme and a random ID that recognizes your device
        when you come back. Clear this site’s data in your browser to delete them.
      </p>

      <h2>Other services</h2>
      <p>
        These services receive what they need to do their part, which includes your internet address when your browser
        contacts them:
      </p>
      <ul>
        <li>YouTube plays videos in its own player and can use cookies.</li>
        <li>Deezer, LRCLIB and Audius receive song or artist names to find suggestions, lyrics and songs.</li>
        <li>Vercel and Render run the website and server. Vercel also counts page visits.</li>
        <li>A cloud storage service keeps uploaded files and room backups.</li>
      </ul>

      <h2>Questions or deletion requests</h2>
      <p>
        Write to the contact email shown when you select PlayTogether’s name in Google’s sign-in window. If this policy
        changes, the new version and its date will appear here.
      </p>
    </LegalPage>
  );
}
