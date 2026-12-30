import { afterEach, describe, expect, it } from "bun:test";
import { getInviteUrl, getShareTargets, toReachableUrl } from "../urls";

const setUrl = (url: string) =>
  (window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL(url);

describe("urls", () => {
  const original = window.location.href;
  afterEach(() => setUrl(original));

  it("points a phone at the computer instead of at itself", () => {
    setUrl("http://192.168.1.5:3001/room/123456");
    expect(toReachableUrl("http://127.0.0.1:9000/room-123456/a%26b.mp3")).toBe(
      "http://192.168.1.5:9000/room-123456/a%26b.mp3"
    );
    expect(toReachableUrl("ws://localhost:8080/ws")).toBe("ws://192.168.1.5:8080/ws");
    expect(toReachableUrl("https://cdn.example.com/a.mp3")).toBe("https://cdn.example.com/a.mp3");
  });

  it("never puts secrets in an invite", () => {
    setUrl("https://beatsync.gg/room/123456?admin=a&creator=b");
    expect(getInviteUrl()).toBe("https://beatsync.gg/room/123456");
  });

  it("keeps the whole link when it goes through another app", () => {
    const url = "https://beatsync.gg/room/123456?a=1&b=2";
    const [whatsApp, telegram, email] = getShareTargets("123456", url).map(({ href }) => new URL(href).searchParams);
    expect(whatsApp.get("text")).toBe(`Listen with me on PlayTogether, room 123456\n${url}`);
    expect(telegram.get("url")).toBe(url);
    expect(email.get("body")).toBe(url);
  });
});
