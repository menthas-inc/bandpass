// The offscreen document: connects to the worker and hands the audio element over.
import { browser } from "wxt/browser";
import { PORT_OFFSCREEN } from "@/src/messages";
import { startAudio, type AudioLike, type PortLike } from "@/src/offscreen/audio";

const audio = document.getElementById("bandpass-audio") as HTMLAudioElement;
let stop: (() => void) | null = null;
function connect() {
  const port = browser.runtime.connect({ name: PORT_OFFSCREEN });
  stop?.();
  stop = startAudio(audio as unknown as AudioLike, port as unknown as PortLike);
  port.onDisconnect.addListener(() => { setTimeout(connect, 500); });
}
connect();
