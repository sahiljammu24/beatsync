import { LegalPage } from "@/components/LegalPage";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Terms of service | PlayTogether" };

export default function Terms() {
  return (
    <LegalPage title="Terms of service" updated="December 31, 2026">
      <p>By using PlayTogether, you agree to these terms. If you don’t agree, please don’t use it.</p>

      <h2>YouTube</h2>
      <p>
        PlayTogether uses YouTube API Services. By using its YouTube features, you also agree to the{" "}
        <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>.
      </p>

      <h2>What you share</h2>
      <ul>
        <li>Only upload or share music and sound that you have the right to share.</li>
        <li>You are responsible for your name, messages and files. Don’t post anything illegal or abusive.</li>
        <li>Don’t try to break, overload or get around the limits of PlayTogether.</li>
      </ul>

      <h2>The service</h2>
      <p>
        PlayTogether is free and provided as it is. It can stop, change or lose a room at any time, so keep your own
        copy of anything you upload. As far as the law allows, we aren’t responsible for losses from using it. We can
        remove content or block access when these terms are broken.
      </p>

      <h2>Privacy and changes</h2>
      <p>
        The <Link href="/privacy">privacy policy</Link> explains how your information is used. If these terms change,
        the new version and its date will appear here.
      </p>
    </LegalPage>
  );
}
