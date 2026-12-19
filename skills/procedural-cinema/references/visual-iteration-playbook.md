# Visual Iteration Playbook & Flaw Prevention

What separates photorealistic code-generated cinema from amateur CG is **not** writing 5,000 lines
in one shot—it is running short, targeted render-inspect-fix cycles where the model actually looks at
rendered pixels and fixes what breaks the illusion.

## The Resolution / Sample Iteration Ladder

Never skip steps on this ladder:

1. **Sky Check (5–15s):**
   `./out/skygen 2048 2 data/sky.raw ...` -> `skyview.py` -> inspect PNG.
   *Check:* horizon gradient, sun position relative to main hero subject, cloud drama, zero banding.
2. **Layout & Silhouette Check (5–20s):**
   `./out/render --frames 0 --w 640 --h 360 --spp 6 --slices 1` (or `--pano 95`) -> `camera.py` -> inspect PNG.
   *Check:* scale readability, foreground/midground/background depth layering, horizon clutter vs emptiness, camera height.
3. **Hero Close-Up Crops (15–45s):**
   Render key hero frames (or `--view az,el` aimed directly at hero assets) at `960x540`–`1280x720`, `24–32 spp`, assemble with `gen/crops.py`, and inspect at 1:1.
   *Check:* bevels, surface micro-roughness, contact shadows, cloth folds, hand/appendage silhouettes, floating parts.
4. **Motion Contact Sheet (1–3 min):**
   Render 12–24 evenly spaced frames across the full timeline at `640x360`, `8 spp`, `1 slice`, run `gen/post.py` + `gen/sheet.py`, and inspect `out/contact_sheet.png`.
   *Check:* pacing, camera rhythm, motion continuity, exposure transitions, disappearing/popping objects, water wake alignment.
5. **Motion-Blur & Denoise Spot Check (30–90s):**
   Render 2–3 peak-action frames at final resolution, `slices=5`, target final `spp`.
   *Check:* smooth motion blur without ghosting/stepping, OIDN preserving crisp fine detail (foliage, stone chips, thin ropes) without waxy smearing.

---

## Visual Critique Checklist (Ask Yourself Every Time You View a Render)

When inspecting a rendered PNG, explicitly test these 8 failure modes:

1. **Too clean / CG-plastic:** Are edges razor-sharp 90° boxes? Add bevels, slight hand-cut skew, vertex-color wear masks, multi-scale roughness variation, and subtle grime/moss on upward-facing surfaces.
2. **Scale ambiguity:** Does a 50 m cliff look like a 2 m boulder? Add human-scale anchors (steps, bollards, ripples, grass tufts, birds, fine foliage clusters, aerial haze).
3. **Unintended repetition:** Do instanced blocks, trees, or waves show visible grid patterns? Randomize 90°/180° flips, non-uniform scale jitter (`0.85–1.15`), distinct per-instance `seed`, and 4–9 prototype variants per family.
4. **Flat or dead silhouettes:** Do distant hills or structures look blobby? Use ridged noise + droplet erosion (`terrain_lib.erode`), stepped strata/ledges, and backlighting/rim light against the sun.
5. **Contact / grounding errors:** Do objects float slightly above terrain or sink awkwardly? Sample exact terrain height via `RegularGridInterpolator` or sink bases cleanly (`-0.2 m` to `-0.5 m`) with surrounding pebbles/soil/wet-shoreline darkening.
6. **Temporal discontinuities:** Check adjacent tiles on `contact_sheet.png` for jumping exposure, popping mist puffs, teleporting particles, or abrupt glare shifts.
7. **Over-saturated or clipped highlights:** Keep natural albedos desaturated (`0.04–0.70` linear reflectance); let `camera.py`'s AgX curve handle roll-off instead of boosting material RGB above `0.85`.
8. **Empty foreground or dead sky:** Frame foreground elements (pier edges, grass, close flybys, atmospheric motes) near the camera to establish parallax depth.

---

## Battle-Tested Flaws from `murmuration-of-stone` (And How This Skill Fixes Them)

| Known Flaw in Original Build | Root Cause | Built-In Fix in This Engine / Workflow |
| :--- | :--- | :--- |
| **Flickering mist / spray** | Capping active puffs with `i[::st]` reshuffled which puffs survived whenever one expired, and 30 Hz puff data stepped harshly in 60 fps output. | Use `fx_lib.PuffPool` (persistent fixed slot `0..255` with smooth cubic fade-in/out) + `main.mm`'s automatic temporal puff interpolation (or `--puff60`). |
| **Sudden glare jumps** | `sunvis()` dropped instantly when a bird crossed the sun or jumped to a constant when the sun crossed the 8 px frame edge. | `camera.py` uses a smooth border falloff AND `smooth_sunvis()` zero-phase temporal filtering in `post.py` and `finish.py`. |
| **Spiky / inverted rough stones** | Repeated plane cuts + large faceted noise displacement pushed opposite sides through each other. | `lib.block()` clamps per-cut depth (`<= 0.28 * md`) and clamps net surface displacement (`[-0.22 * md, +0.22 * md]`). Always inspect rough variants with `crops.py`. |
| **Tangled / exploding cloth** | High wind force without self-collision or velocity clamping crumpled light cloth into knots. | `cloth_lib.simulate()` adds smooth pre-roll wind ramping and a `vmax` velocity clamp. Keep `wind <= 6 m/s` for heavy cloaks (`mass ~ 0.30 kg/m²`, `bend >= 2e-4`) and verify cloth frames in `crops.py`. |
| **Close-up geometry tells** (paw-like hand, detached bars) | Complex foreground props built quickly without inspecting a dedicated close-up crop. | Mandatory Phase 4 hero close-up inspection via `--view` + `crops.py` before locking geometry. |
