# Demo script (one continuous shot)

> **Record a backup take on the morning of 20 Dec, before any final changes.** Keep it ready in case of Wi-Fi or venue trouble.

Setup: shared screen on a laptop/projector, three phones, the CloudWatch dashboard and the architecture diagram open in other tabs. Rehearse so the shot never cuts.

The full demo below requires live Transcribe and a host frontend that forwards the private room credential when joining. Use the [consent script](CONSENT.md) before testing.

1. **Host creates the room** — create a room on the host page, show its QR code, and open the shared-screen link.
2. **Three guests scan the QR** — each guest enters a name, accepts transcription consent, and starts their microphone.
3. **Named captions** — guests speak in turn; partial captions appear and firm into finals on the shared screen, labelled with each speaker's name and colour.
4. **A guest types a reply** — choose **Speak & send** to play the reply aloud on their phone and show it on the shared screen under their name.
5. **Host switches to push-to-talk** — a guest holds **Hold to speak** and watches their captions appear.
6. **Host closes the room** — host closes the room; screen shows the room closed message and text is cleared.
7. **Finish** — switch to the architecture diagram, then the CloudWatch dashboard showing the measured caption delay.

Say aloud: audio is never stored; text is deleted when the room closes.
