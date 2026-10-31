# Owl asset processing

The user supplied `public/assets/owl-sprites.png` (1536×1024 RGBA). It remains unchanged. The application now uses `public/assets/owl-sprites-smooth-2x.png` (3072×2048 RGBA). Empty gaps remain transparent; frame coordinates are normalized against the original 1536×1024 atlas. Label edges are clipped out of the visible mascot frames.

The artwork was first smoothed with the built-in imagegen tool, then actually enlarged 2× with the official [Real-ESRGAN NCNN Vulkan](https://github.com/xinntao/Real-ESRGAN-ncnn-vulkan) upscaler, using `realesr-animevideov3`. The portable utility was downloaded from the project's [v0.2.5.0 release](https://github.com/xinntao/Real-ESRGAN/releases/tag/v0.2.5.0). Tools and intermediate exports remain under ignored `work/upscaler/`; they are not deployed. An alternate upscaling of the untouched original also remains there for comparison.

The imagegen edit improved line quality but returned the original 1536×1024 dimensions. The dedicated upscaler supplies the final increased dimensions. The final asset is an AI-cleaned illustration derived from the source, not a pixel-identical enlargement.

## Frame strip

`components/owl.tsx` no longer crops the atlas directly (fixed 150×150 windows cut off the thought bubble, lightbulb and "?" props and caught the row labels). `scripts/build-owl-frames.py` cuts the used frames out of `owl-sprites-smooth-2x.png`, strips the faint upscaler alpha haze, and lays them into `public/assets/owl-frames.png`: 19 square 480px cells, feet-aligned, owl body at 42% width so props fit on the right. Re-run it (`python scripts/build-owl-frames.py`, needs Pillow) after changing the atlas; frame order is the `BOXES` list.

## Built-in imagegen prompt

Use case: precise-object-edit. Edit target: the attached existing owl mascot animation spritesheet. Primary request: upscale and clean this entire sprite atlas to 3072 x 2048, retaining the exact original 3:2 composition. Smooth the pixelated/jagged outlines into crisp, clean, softly shaded cartoon illustration suitable for displaying the owl at large classroom-screen sizes. Preserve the same cute brown owl identity, navy graduation cap and coat, round spectacles, red bow tie, tan belly, pointer, books and every existing expression/pose. CRITICAL INVARIANTS: Preserve EVERY sprite and label in its EXACT same proportional position, bounding box, size, spacing and row arrangement. Do not rearrange, add, delete, crop or merge frames. The original image is 1536x1024 and CSS sprite coordinates must continue to work after uniformly doubling both dimensions. Only increase resolution and clean pixelation, noisy outlines and stray colored specks. No character redesign. Fully transparent alpha background, not black or checkerboard; preserve transparent gaps and alpha edges around all sprites. Preserve label text and positions exactly. Output the entire complete sheet, not a single owl.

## Upscaling command

Run from the application directory, with the intermediate smoothed source and portable upscaler present:

```powershell
& '.\work\upscaler\tool\realesrgan-ncnn-vulkan.exe' -i 'work/upscaler/owl-smooth-base.png' -o 'public/assets/owl-sprites-smooth-2x.png' -n realesr-animevideov3 -s 2 -m 'work/upscaler/tool/models' -t 128
```

The final exported dimensions, RGBA mode, and transparent empty areas were inspected before switching the app to this asset. The upscaler runs only during asset preparation; the application does not require a GPU or upscaler installation.
