# Fetumoji — 3D Chibi Animoji Studio

A real-time interactive 3D Memoji/Animoji studio built with React, Three.js / React Three Fiber, Blender-sculpted ARKit morph targets, editorial PBR look-dev, and lazy-loaded MediaPipe webcam face tracking.

## Features
- **Custom Chibi-Memoji 3D Sculpt**: Draco-compressed glTF head with 33 ARKit & stylized morph targets (`eyeHappy ^ ^`, `eyeSleepy ︶ ︶`, synced upper & lower teeth/gums, glossy tongue, deep velvet dark mouth cavity), baked 3D BVH Ambient Occlusion, and custom `_LOOKDEV` subsurface scattering + anatomical roughness maps.
- **Editorial Materialism & Face Art**: Micro-normal skin texture with live `Grain` & `Size` controls driving synchronized micro-roughness & micro-specular sparkles, backlit pink-rose SSS, real-time basis-space conformal **Makeup** (`Editorial Wing`, `Soft Glam`, `Doll Blush`, `Glossy Goth`, `Cyber Chrome` + wet `Lip Gloss`) and **Face Tattoos** (`Star Freckles`, `Cyber Sigil`, `Cheek Hearts`, `Gothic Tears`, `Anime Bolt`, `Runic Lines`).
- **Uniquely Textured Couture Accessories**: Full-coverage chunky knit `Beanie`, stitched twill `Bucket Hat`, reference-inspired marbled mother-of-pearl `Editorial Discs`, `Royal Crown`, `Studio Cans`, `Tortoise Shades`, `Star Shades`, `Apple Round`, `Cyber Visor`, micro-perforated `Nose Band-Aid`, faceted `Face Gems`, and pendulum-physics `Gold Hoops` & `Crest Rings`.
- **Studio Lighting, Vibes & Export**: Background-reactive bounce lighting, 8 lighting rigs, 14 expressive spring-settled poses + optional 3D Anime FX, 1-click `Vibes` & `Surprise Me` randomizer, Live Webcam Tracking, 2× Transparent PNG & Die-Cut White-Outline Sticker export, and 360° 60fps WebM turntable recording.

## Development
```bash
npm install
npm run dev
```
