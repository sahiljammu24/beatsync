import { pickMicrophone } from "@/lib/voiceCall";
import { expect, it } from "bun:test";

it("avoids a Bluetooth headset's microphone when there is another one", () => {
  const input = (label: string) => ({ kind: "audioinput" as const, label, deviceId: label });
  const headset = input("Default - Headset (WH-1000XM4) (Bluetooth)");
  const speaker = { ...input("Speakers"), kind: "audiooutput" as const };
  const builtIn = input("Microphone Array");
  expect(pickMicrophone(headset.label, [headset, speaker, builtIn])).toBe(builtIn.deviceId);
  expect(pickMicrophone(headset.label, [headset, speaker])).toBeNull();
  expect(pickMicrophone(builtIn.label, [headset, builtIn, input("Webcam")])).toBeNull();
});
