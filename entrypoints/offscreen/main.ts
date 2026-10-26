// The offscreen document: connects to the worker and hands the audio element over.
import { browser } from "wxt/browser";
import { PORT_OFFSCREEN } from "@/src/messages";
import { startAudio, type AudioLike, type PortLike } from "@/src/offscreen/audio";
import { startModelRelay } from "@/src/offscreen/model";
import { WorkerToOffscreen } from "@/src/messages";
import { startRemoteLog } from "@/src/dev/remoteLog";

if (import.meta.env.DEV) startRemoteLog("offscreen", window);

const audio = document.getElementById("bandpass-audio") as HTMLAudioElement;
let stop: (() => void) | null = null;
function connect() {
  const port = browser.runtime.connect({ name: PORT_OFFSCREEN });
  stop?.();
  const audioStop = startAudio(audio as unknown as AudioLike, port as unknown as PortLike);
  // 009: the model worker's relay listens beside the audio; the audio ignores the model messages.
  const relay = startModelRelay(port);
  port.onMessage.addListener((raw) => { const p = WorkerToOffscreen.safeParse(raw); if (p.success) relay.handle(p.data); });
  stop = () => { audioStop(); relay.stop(); };
  port.onDisconnect.addListener(() => { setTimeout(connect, 500); });
}
connect();
