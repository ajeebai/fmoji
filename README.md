# Fetumoji — 3D Chibi Animoji Studio

A real-time interactive 3D Memoji/Animoji studio built with React, Three.js / React Three Fiber, Blender-sculpted ARKit morph targets, editorial PBR look-dev, and lazy-loaded MediaPipe webcam face tracking.

## Features
- **Custom Chibi-Memoji 3D Sculpt**: Draco-compressed glTF head with ARKit and stylized morph targets (`eyeHappy ^ ^`, `eyeSleepy ︶ ︶`, synced upper & lower teeth/gums, glossy tongue, deep velvet dark mouth cavity), baked 3D BVH Ambient Occlusion, and custom `_LOOKDEV` subsurface scattering + anatomical roughness maps.
- **Porcelain skin and face art**. The cheek color blends between Doll Blush and Watercolor Flush with the expression. Tattoos follow the surface as the face moves.
- **Wardrobe**: Try on and layer pieces beside a live avatar. Gear cards render directly from the 3D assets. Save and reopen named outfits within the wardrobe.
- **Backgrounds, expressions and export**: Choose a background above Saved looks. Tap the face to shuffle the look and drag to rotate. Expressions include 3D effects. Export opens the 1080×1080 profile preview. Other formats include transparent PNG, die-cut sticker, and 360° video.

## Fitted accessories

The knit beanie has sculpted stitches, bound crest cutouts, and an independently colorable hem. Its fit follows the original sculpt. The wardrobe includes an open-crown court visor, a lined flight hood, a scalloped bonnet, and a floating halo. Cloth pieces use a continuous shell with a rolled hem and an integrated brim where the pattern calls for one. Nose pads and ear hooks stay seated as the front of the frames makes room for another accessory. Blender checks head clearance and layered fit in seven poses.

The paper ferry, sardine tin, slide viewer, and mismatched charms are available through the regular wardrobe tabs. Each dangling earring has its own fitted pivot. The model checks its swing against the head and headwear before export. The Face tab is available in the development server for inspecting poses.

## Speech preview

Open **Speech** to audition twelve timed lines and inspect individual mouth shapes. The eyes follow the playback clock for brief glances, blinks, and returns to eye contact. The selected expression resumes after the audition. The preview can pause or scrub to a lip closure, teeth-on-lip contact, or a vowel. Sample WAV files and phoneme timestamps come from the same offline eSpeak NG run. The generator accepts `--library` and `--data` paths for the installed eSpeak NG library and its data directory.

A future voice service can use the same `SpeechTrack` format in `src/speech/visemes.ts`. Supply the duration in seconds and ordered cues with a time and a viseme. Playback samples the cues against the audio element's current time.

## Development
```bash
npm install
npm run dev
```

To rebuild the models, put the original FBX in `source/OriginalT-pose.fbx` or pass its location with `--source`.

```bash
blender -b --python-exit-code 1 --python scripts/build_fetumoji_head.py
```

The build verifies the exported expression and accessory bindings. Add `-- --renders <directory>` to render the smile, laugh, Cheeky, neutral front, and rear beanie views. Verify existing assets with `python3 scripts/verify_fetumoji_models.py`.

## Browser checks

```bash
npx playwright install --only-shell chromium
npm run test:studio
```

The suite covers in-place try-on and saved looks, layered accessories, expression-driven blush, speech playback and seeking, face taps, camera status, still and turntable exports, and phone-size gestures. The camera state test supplies a test video stream and detector responses. The visual baselines cover Neutral, Laugh, Cheeky, the rear beanie, cap seams, and the Instagram preview and 1080px export. After reviewing intentional visual changes, update them with `npm run test:studio -- --update-snapshots`.
