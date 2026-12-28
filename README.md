# Fetumoji — 3D Chibi Animoji Studio

A real-time interactive 3D Memoji/Animoji studio built with React, Three.js / React Three Fiber, Blender-sculpted ARKit morph targets, editorial PBR look-dev, and lazy-loaded MediaPipe webcam face tracking.

## Features
- **Custom Chibi-Memoji 3D Sculpt**: Draco-compressed glTF head with ARKit and stylized morph targets (`eyeHappy ^ ^`, `eyeSleepy ︶ ︶`, synced upper & lower teeth/gums, glossy tongue, deep velvet dark mouth cavity), baked 3D BVH Ambient Occlusion, and custom `_LOOKDEV` subsurface scattering + anatomical roughness maps.
- **Porcelain skin and face art**. The cheek color blends between Doll Blush and Watercolor Flush with the expression. Tattoos follow the surface as the face moves.
- **Wardrobe**: Try on and layer pieces beside a live avatar. Gear cards use lightweight portraits rendered from the 3D assets. Only equipped pieces download and enter the scene. Save and reopen named outfits within the wardrobe.
- **Backgrounds, expressions and export**: Choose a background above Saved looks. Tap the face to shuffle the look and drag to rotate. Expressions include 3D effects. Export opens the 1080×1080 profile preview. Other formats include transparent PNG, a trimmed die-cut PNG with a white outline, and 360° video.

## Recording a performance

1. Dress the character and choose a background. Open **Live Camera** on localhost or HTTPS and allow camera access.
2. Look straight ahead with relaxed eyes and lips for half a second, then press **Recenter**. The sliders icon adjusts expression strength. **Self view** shows a mirrored camera monitor outside the recording.
3. Press the red circle to record. With **Voice on**, the microphone is requested only when you start recording. Switch it off for a silent clip. Press the square to stop, or let the 60-second take finish.
4. Play the result or scrub the filmstrip. **Save video** downloads a 1080×1080 MP4 or WebM, depending on browser support. **Use pose** brings the expression and outfit back to the wardrobe, where you can export a sticker or save a look. You can also use a pose directly from the live mirror.

**Last take** reopens the most recent clip during this session. Save before recording a replacement or closing the page. Camera frames, voice and clip data stay on the device. The capture contains the rendered avatar, studio background and optional microphone track. The raw camera is never added to the recorder. Returning a pose to the wardrobe stores its weights with the current look in local browser storage.

### How the face is driven

Camera initialization and tracker startup run together after you press **Live Camera**. The local MediaPipe worker processes one new camera frame at a time. The tracker uses the installed Tasks Vision WebAssembly runtime and the model in `public/tracking`. Where workers are unavailable a same-origin detector runs on the main thread. Asset provenance and license are beside the model.

`src/performance/face.ts` maps those readings onto the existing sculpt. It uses both eyes for gaze, compares eyelid and inner lip gaps against a calibrated resting face, and filters quick movements separately from slower changes. The recording stores a timeline of solved poses alongside the video in memory. Selecting a moment holds the pose while you edit the outfit. Choosing another expression restores the usual animations.

The renderer targets up to 30 recorded frames per second. Actual cadence depends on the device. Large turns and occlusion can hide features from a single RGB camera. If the face leaves view the rig eases back to rest and recording continues. Stop or reenter the frame. Playback releases the camera and microphone. Switching away from the tab ends a recording.

## Fitted accessories

The knit beanie has sculpted stitches, bound crest cutouts, and an independently colorable hem. Its fit follows the original sculpt. The wardrobe includes an open-crown court visor, a lined flight hood, a scalloped bonnet, and a floating halo. Cloth pieces use a continuous shell with a rolled hem and an integrated brim where the pattern calls for one. Nose pads and ear hooks stay seated as the front of the frames makes room for another accessory. Blender checks head clearance and layered fit in eight poses.

The paper ferry, sardine tin, slide viewer, and mismatched charms are available through the regular wardrobe tabs. Each dangling earring has its own fitted pivot. The model checks its swing against the head and headwear before export. The Face tab is available in the development server for inspecting poses.

## Speech rig

The speech rig and offline fixtures are available in the source for future voice integration. The generator accepts `--library` and `--data` paths for the installed eSpeak NG library and its data directory.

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

Vite splits the accessory GLB into individually versioned files at startup and during production builds. Restart the dev server after a Blender export. Run `node scripts/render-wardrobe.mjs` after changing gear or material finishes to refresh the checked-in WebP thumbnails. The thumbnail renderer uses the full Chromium build from `npx playwright install chromium`.

The build verifies the exported expression and accessory bindings. Add `-- --renders <directory>` to render the smile, laugh, Cheeky, neutral front, and rear beanie views. Verify existing assets with `python3 scripts/verify_fetumoji_models.py`.

## Browser checks

```bash
npx playwright install --only-shell chromium
npm run test:studio
```

The suite covers in-place try-on and saved looks, layered accessories, expression-driven blush, face taps, camera status, still and turntable exports, and phone-size gestures. Performance tests cover asymmetric motion, lip contact, a lost face, permission errors, a synthetic video feed, a generated audio tone, playback, scrubbing, pose recovery and silent retakes. Run `npm run test:studio -- tests/performance.spec.ts` for the recording suite. Camera tests use synthetic inputs and do not request your physical devices.

Run `node scripts/render-expressions.mjs http://127.0.0.1:5174` with the development server running at that address to regenerate the expression portraits after a sculpt or preset change.

The visual baselines cover Neutral, Laugh, Cheeky, the rear beanie, cap seams, and the Instagram preview and 1080px export. After reviewing intentional visual changes, update them with `npm run test:studio -- --update-snapshots`.
