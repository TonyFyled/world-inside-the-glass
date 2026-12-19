/**
 * ShaderLibrary — Custom GLSL vertex & fragment shaders for:
 *  - Physically inspired optical glass sphere (screen-space transmission refraction,
 *    chromatic aberration, Fresnel reflections, surface micro-imperfections, GGX sun/lamp glints)
 *  - World-space 3D procedural medieval mountain terrain (FBM strata, ridged crags,
 *    clamped 4-tap analytical micro-bump, elevation/slope biome blending, GGX + warm bounce)
 *  - Geological cutaway bowl underside shader
 *  - Animated central lake water (dual-octave scrolling ripples, depth absorption, foam, Fresnel)
 *  - Animated waterfall & stream shaders (vertical scrolling flow, turbulence, aerated crests)
 *  - Procedural walnut/oak wood patch via MeshStandardMaterial.onBeforeCompile
 *  - Inner atmospheric scattering halo, waterfall mist sprites, and drifting study dust
 *  - Dynamic golden-hour study window sky dome
 *  - Linear HDR cinematic finish pass (subtle warm grade, vignette, fine film grain)
 */

import * as THREE from 'three';

const GLSL_NOISE = /* glsl */ `
  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float vnoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float vnoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  float fbm2(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 3; i++) {
      s += a * vnoise2(p);
      p = rot * p * 2.07 + 13.7;
      a *= 0.5;
    }
    return s * 1.142857;
  }

  float fbm3_2(vec3 p) {
    float s = 0.5 * vnoise3(p);
    p = p * 2.09 + vec3(17.1, 31.7, 11.3);
    s += 0.25 * vnoise3(p);
    return s * 1.333333;
  }

  float fbm3(vec3 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      s += a * vnoise3(p);
      p = p * 2.09 + vec3(17.1, 31.7, 11.3);
      a *= 0.5;
    }
    return s * 1.142857;
  }

  float distributionGGX(float NdotH, float rough) {
    float a = max(rough * rough, 0.002);
    float a2 = a * a;
    float d = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
    return a2 / max(3.14159265 * d * d, 0.0001);
  }
`;

export const ShaderLibrary = {
  /**
   * Custom Glass Sphere optical shader using a real back-buffer scene texture
   * (captured right before the sphere renders) for genuine refraction, subtle
   * chromatic aberration, Fresnel env reflection, imperfections, and highlights.
   */
  createGlassMaterial(envMap) {
    return new THREE.ShaderMaterial({
      uniforms: {
        tTransmission: { value: null },
        tEnv: { value: envMap || null },
        uHasEnv: { value: envMap ? 1.0 : 0.0 },
        uResolution: { value: new THREE.Vector2(1280, 720) },
        uSunDir: { value: new THREE.Vector3(0.55, 0.58, 0.60).normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.86, 0.66) },
        uSunIntensity: { value: 2.5 },
        uLampPos: { value: new THREE.Vector3(-3.3, 4.1, 0.1) },
        uLampColor: { value: new THREE.Color(1.0, 0.72, 0.36) },
        uLampEnabled: { value: 1.0 },
        uAmbientColor: { value: new THREE.Color(0.55, 0.50, 0.44) },
        uIOR: { value: 1.48 },
        uSphereCenter: { value: new THREE.Vector3(0.0, 3.33, 0.0) },
        uSphereRadius: { value: 3.0 },
        uOpacity: { value: 1.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        varying vec2 vUv;

        void main() {
          vUv = uv;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tTransmission;
        uniform samplerCube tEnv;
        uniform float uHasEnv;
        uniform vec2 uResolution;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunIntensity;
        uniform vec3 uLampPos;
        uniform vec3 uLampColor;
        uniform float uLampEnabled;
        uniform vec3 uAmbientColor;
        uniform float uIOR;
        uniform vec3 uSphereCenter;
        uniform float uSphereRadius;
        uniform float uOpacity;
        uniform float uTime;

        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        varying vec2 vUv;

        ${GLSL_NOISE}

        // Convert world reflection direction into a rich fallback procedural study reflection
        vec3 proceduralStudyEnv(vec3 dir) {
          vec3 d = normalize(dir);
          // Warm dark walnut study ambient base
          vec3 base = mix(vec3(0.035, 0.022, 0.014), vec3(0.085, 0.070, 0.055), smoothstep(-0.3, 0.8, d.y));
          // Twin tall arched sunlit study windows in -Z direction
          float winX1 = smoothstep(0.28, 0.16, abs(d.x + 0.34));
          float winX2 = smoothstep(0.28, 0.16, abs(d.x - 0.34));
          float winZ = smoothstep(-0.18, -0.52, d.z);
          float winY = smoothstep(-0.08, 0.12, d.y) * smoothstep(0.76, 0.56, d.y);
          float mullions = (1.0 - smoothstep(0.015, 0.03, abs(fract(d.x * 6.5) - 0.5))) * 0.55;
          float winMask = max(winX1, winX2) * winZ * winY * (1.0 - mullions);
          vec3 winGlow = mix(vec3(0.95, 0.72, 0.42), vec3(1.15, 1.05, 0.90), smoothstep(0.0, 0.55, d.y));
          base += winGlow * winMask * 1.45;
          // Subtle warm side skylight reflection matching sun dir
          float sunHalo = pow(max(dot(d, uSunDir), 0.0), 10.0);
          base += uSunColor * sunHalo * 0.55 * (uSunIntensity * 0.4);
          // Warm antique desk lamp glow on left side
          vec3 lampDir = normalize(vec3(-0.78, 0.18, 0.12));
          float lampGlow = pow(max(dot(d, lampDir), 0.0), 14.0);
          base += vec3(1.4, 0.78, 0.32) * lampGlow * 0.95 * uLampEnabled;
          // Soft ceiling bounce strip
          float ceilBand = smoothstep(0.45, 0.92, d.y) * 0.12;
          base += vec3(0.45, 0.40, 0.34) * ceilBand;
          // Cool lower desk rim tint
          float deskRefl = smoothstep(-0.08, -0.55, d.y);
          base = mix(base, vec3(0.05, 0.03, 0.018), deskRefl * 0.65);
          return base;
        }

        void main() {
          vec3 N0 = normalize(vWorldNormal);
          vec3 V = normalize(vViewDir);
          float rawNdotV = max(dot(N0, V), 0.0);

          // Ultra-subtle hand-blown glass waviness & fine surface micro-imperfections (fast 2-oct noise)
          vec3 pObj = (vWorldPos - uSphereCenter) / uSphereRadius;
          float ripple = fbm3_2(pObj * 4.5 + vec3(0.0, 0.15, 0.0)) - 0.5;
          float micro = vnoise3(pObj * 26.0) - 0.5;

          vec3 tangent = normalize(cross(vec3(0.0, 1.0, 0.001), N0));
          vec3 bitangent = normalize(cross(N0, tangent));
          vec3 N = normalize(N0 + tangent * (ripple * 0.012 + micro * 0.004) + bitangent * (ripple * 0.008));

          float NdotV = max(dot(N, V), 0.0);

          // Schlick Fresnel using glass IOR ~1.48 (clamped strictly to prevent NaN in pow!)
          float f0 = pow((uIOR - 1.0) / (uIOR + 1.0), 2.0);
          float fresnel = f0 + (1.0 - f0) * pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0);
          float edgeFresnel = pow(clamp(1.0 - rawNdotV, 0.0, 1.0), 5.0);

          // Screen-space UV and subtle lens refraction offset
          vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
          // Project world normal onto screen tangent axes for optical distortion
          vec3 rightRaw = cross(V, vec3(0.0, 1.0, 0.0001));
          vec3 rightAxis = length(rightRaw) > 0.0001 ? normalize(rightRaw) : vec3(1.0, 0.0, 0.0);
          vec3 upAxis = normalize(cross(rightAxis, V));
          vec2 refractDir = vec2(dot(N, rightAxis), dot(N, upAxis));

          // Keep center razor-clear so miniature civilization stays crisp; curve stronger near rim
          float edgeFactor = smoothstep(0.36, 0.99, 1.0 - rawNdotV);
          float distortMag = (0.003 + edgeFactor * 0.020 + ripple * 0.0018) * ((uIOR - 1.0) / 0.48);
          vec2 offset = refractDir * distortMag;

          // Extremely subtle chromatic aberration (strongest only near glass rim!)
          float ca = (0.0004 + edgeFactor * 0.0038);
          vec2 uvR = clamp(screenUv + offset * (1.0 - ca * 14.0), 0.002, 0.998);
          vec2 uvG = clamp(screenUv + offset, 0.002, 0.998);
          vec2 uvB = clamp(screenUv + offset * (1.0 + ca * 14.0), 0.002, 0.998);

          vec3 transmitted;
          transmitted.r = texture2D(tTransmission, uvR).r;
          transmitted.g = texture2D(tTransmission, uvG).g;
          transmitted.b = texture2D(tTransmission, uvB).b;
          // Sanitize against any upstream HDR NaN/Inf spikes
          transmitted = clamp(transmitted, vec3(0.0), vec3(12.0));
          if (!(transmitted.r >= 0.0)) transmitted.r = 0.0;
          if (!(transmitted.g >= 0.0)) transmitted.g = 0.0;
          if (!(transmitted.b >= 0.0)) transmitted.b = 0.0;

          // Optical path depth tint (very delicate crystal-cool aquamarine/ivory rim glass thickness)
          float shellThickness = mix(0.012, 0.22, pow(clamp(1.0 - rawNdotV, 0.0, 1.0), 2.2));
          vec3 absorbTint = mix(vec3(1.0), vec3(0.93, 0.97, 0.965), shellThickness * 0.85);
          // Slight warm caustics/scattering near the very bottom where it rests in the pedestal
          float bottomGlow = smoothstep(-0.62, -0.96, pObj.y) * smoothstep(0.0, 0.55, 1.0 - rawNdotV);
          transmitted *= absorbTint;
          transmitted += vec3(0.18, 0.14, 0.09) * bottomGlow * 0.10;

          // Environment reflections (kept restrained in center so miniature never washes out)
          vec3 R = reflect(-V, N);
          vec3 envColor = proceduralStudyEnv(R);
          if (uHasEnv > 0.5) {
            vec3 mappedEnv = clamp(textureCube(tEnv, vec3(-R.x, R.y, R.z)).rgb, vec3(0.0), vec3(8.0));
            envColor = mix(envColor, mappedEnv * 0.85 + envColor * 0.35, 0.38);
          }

          // Primary directional sunlight specular highlight (tight, razor-crisp curved glint — never hazy blob!)
          vec3 Lsun = normalize(uSunDir);
          vec3 Hsun = normalize(Lsun + V);
          float specSharp = distributionGGX(max(dot(N, Hsun), 0.0), 0.026) * 0.014;
          vec3 sunSpec = uSunColor * min(specSharp, 2.0) * max(uSunIntensity * 0.38, 0.0);

          // Delicate upper-left curved arched reflection strip tracing sphere curvature
          float rimLine = smoothstep(0.79, 0.94, 1.0 - rawNdotV) * (1.0 - smoothstep(0.96, 1.0, 1.0 - rawNdotV));
          float topLeftArc = smoothstep(0.10, 0.78, dot(N0, normalize(vec3(-0.56, 0.70, 0.28))));
          float topRightArc = smoothstep(0.18, 0.82, dot(N0, normalize(vec3(0.62, 0.58, 0.22))));
          vec3 rimHighlight = vec3(0.90, 0.94, 0.99) * rimLine * (0.22 + 0.38 * topLeftArc)
                            + uSunColor * rimLine * topRightArc * 0.32 * clamp(uSunIntensity * 0.35, 0.0, 1.2);

          // Tight glossy glint from desk lamp on left edge of sphere
          vec3 toLamp = uLampPos - vWorldPos;
          float lampDist = length(toLamp);
          vec3 Llamp = toLamp / max(lampDist, 0.001);
          vec3 Hlamp = normalize(Llamp + V);
          float lampSpec = distributionGGX(max(dot(N, Hlamp), 0.0), 0.055) * 0.022;
          float lampAtten = 1.0 / (1.0 + 0.08 * lampDist * lampDist);
          vec3 lampHighlight = uLampColor * min(lampSpec, 1.6) * lampAtten * 5.8 * uLampEnabled;

          // Subtle micro dust specs catching sunlight on outer glass surface (skip noise if dark)
          float dustLit = (max(dot(N0, Lsun), 0.0) * 0.35 + edgeFresnel * 0.85) * uSunIntensity * 0.12;
          vec3 surfaceDust = vec3(0.0);
          if (dustLit > 0.01) {
            float dustMask = smoothstep(0.90, 0.985, vnoise3(pObj * 50.0 + vec3(3.1, 1.4, 5.7)));
            surfaceDust = mix(uSunColor, vec3(1.0, 0.95, 0.88), 0.4) * dustMask * dustLit * 0.22;
          }

          // Composite transmission + controlled Fresnel reflection (crystal clear across center!)
          float reflWeight = clamp(fresnel * 0.62 + edgeFresnel * 0.24, 0.012, 0.62);
          vec3 color = mix(transmitted, envColor + transmitted * 0.26, reflWeight);
          color += sunSpec + lampHighlight + rimHighlight + surfaceDust;

          // Faint luminous silver-aqua glass bevel right at silhouette edge
          float outerLip = smoothstep(0.89, 0.995, 1.0 - rawNdotV);
          color += mix(vec3(0.32, 0.38, 0.44), uSunColor * 0.5, 0.35) * outerLip * 0.22;

          gl_FragColor = vec4(clamp(color, vec3(0.0), vec3(12.0)), clamp(uOpacity, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
  },

  /**
   * World-space 3D procedural medieval mountain terrain shader.
   * Uses physical linear HDR albedos so custom ShaderMaterial matches
   * MeshStandardMaterial architecture without chalky washout.
   */
  createTerrainMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.55, 0.58, 0.60).normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.86, 0.66) },
        uSunIntensity: { value: 2.5 },
        uAmbientSky: { value: new THREE.Color(0.52, 0.48, 0.42) },
        uAmbientGround: { value: new THREE.Color(0.14, 0.16, 0.20) },
        uAmbientIntensity: { value: 0.95 },
        uLampPos: { value: new THREE.Vector3(-3.3, 4.1, 0.1) },
        uLampColor: { value: new THREE.Color(1.0, 0.72, 0.36) },
        uLampEnabled: { value: 1.0 },
        uLakeY: { value: -1.16 },
        uHazeColor: { value: new THREE.Color(0.52, 0.46, 0.38) },
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aSlope;
        attribute float aMoisture;
        attribute float aAO;
        attribute float aRoad;

        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        varying vec3 vNormalW;
        varying vec3 vColor;
        varying float vSlope;
        varying float vMoisture;
        varying float vAO;
        varying float vRoad;

        void main() {
          vLocalPos = position;
          vColor = color;
          vSlope = aSlope;
          vMoisture = aMoisture;
          vAO = aAO;
          vRoad = aRoad;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunIntensity;
        uniform vec3 uAmbientSky;
        uniform vec3 uAmbientGround;
        uniform float uAmbientIntensity;
        uniform vec3 uLampPos;
        uniform vec3 uLampColor;
        uniform float uLampEnabled;
        uniform float uLakeY;
        uniform vec3 uHazeColor;

        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        varying vec3 vNormalW;
        varying vec3 vColor;
        varying float vSlope;
        varying float vMoisture;
        varying float vAO;
        varying float vRoad;

        ${GLSL_NOISE}

        // Fast rocky strata field (~3x fewer 3D hash lookups per terrain pixel!)
        float rockField(vec3 p) {
          float crag = fbm3_2(p * 4.8);
          float strata = sin(p.y * 12.5 + crag * 4.2) * 0.5 + 0.5;
          float grit = vnoise3(p * 14.0);
          return crag * 0.58 + strata * 0.28 + grit * 0.14;
        }

        void main() {
          vec3 Ng = normalize(vNormalW);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float dist = length(cameraPosition - vWorldPos);
          vec3 P = vLocalPos;

          // Distance-clamped 4-tap analytical micro-bump in local 3D world space
          float eps = clamp(0.012 + dist * 0.002, 0.012, 0.055);
          float h0 = rockField(P);
          float hx = rockField(P + vec3(eps, 0.0, 0.0));
          float hy = rockField(P + vec3(0.0, eps, 0.0));
          float hz = rockField(P + vec3(0.0, 0.0, eps));
          vec3 grad = vec3(hx - h0, hy - h0, hz - h0) / eps;
          // Clamp gradient so steep faces never invert normals
          float gLen = length(grad);
          if (gLen > 1.8) grad *= 1.8 / gLen;

          float fineNoise = fbm3_2(P * 12.0);
          float mossNoise = fbm3_2(P * 4.8 + vec3(7.3, 2.1, 4.8));
          float flatMask = smoothstep(0.46, 0.80, Ng.y + (mossNoise - 0.5) * 0.24);
          float highRock = smoothstep(0.55, 1.38, P.y + (fineNoise - 0.5) * 0.35);

          // Bump strength higher on rock cliffs, softer on grassy lawns
          float rockWeight = clamp(max(1.0 - flatMask, highRock * 0.85), 0.0, 1.0);
          float bumpScale = mix(0.11, 0.34, rockWeight);
          vec3 N = normalize(Ng - (grad - Ng * dot(grad, Ng)) * bumpScale);

          // Physical linear HDR biome albedos (avoid chalky washout!)
          float strataBand = sin(P.y * 10.5 + fineNoise * 2.8) * 0.5 + 0.5;
          vec3 darkGranite = vec3(0.048, 0.049, 0.052);
          vec3 warmSandstone = vec3(0.118, 0.082, 0.054);
          vec3 lichenGrey = vec3(0.095, 0.092, 0.080);
          vec3 rockCol = mix(darkGranite, warmSandstone, smoothstep(0.32, 0.78, strataBand + mossNoise * 0.2));
          rockCol = mix(rockCol, lichenGrey, smoothstep(0.52, 0.88, fineNoise) * 0.55);

          // High peaks slightly crisper cool-grey sunlit limestone
          vec3 peakStone = vec3(0.155, 0.140, 0.122);
          rockCol = mix(rockCol, peakStone, smoothstep(1.05, 1.85, P.y) * smoothstep(0.48, 0.85, fineNoise) * 0.65);

          // Rich alpine grass & damp moss (slightly brighter lushness to sparkle inside glass)
          vec3 lushGrass = vec3(0.052, 0.105, 0.032);
          vec3 dryMeadow = vec3(0.108, 0.125, 0.042);
          vec3 deepMoss = vec3(0.034, 0.078, 0.030);
          vec3 grassCol = mix(lushGrass, dryMeadow, smoothstep(0.32, 0.72, mossNoise));
          grassCol = mix(grassCol, deepMoss, clamp(vMoisture * 0.8 + smoothstep(0.0, 0.5, 0.55 - Ng.y), 0.0, 0.65));

          // Cobble / dirt medieval village paths
          vec3 pathCol = vec3(0.115, 0.088, 0.062) * (0.85 + 0.3 * fineNoise);

          vec3 albedo = mix(grassCol, rockCol, rockWeight);
          albedo = mix(albedo, pathCol, clamp(vRoad * 0.88, 0.0, 0.92));
          // Blend subtly with vertex tint for deliberate valley/cliff artistry
          albedo *= mix(vec3(0.88), vColor * 1.25, 0.28);

          // Wet dark stone rim around lake shoreline & waterfall chutes
          float wetBand = (1.0 - smoothstep(uLakeY - 0.02, uLakeY + 0.19, P.y)) + vMoisture * 0.55;
          wetBand = clamp(wetBand, 0.0, 1.0);
          albedo *= mix(1.0, 0.44, wetBand * (1.0 - smoothstep(0.25, 0.6, vRoad)));
          float rough = mix(mix(0.90, 0.78, rockWeight), 0.22, wetBand * 0.85);

          // Crevice ambient occlusion approximation
          float microAO = clamp(0.68 + 0.55 * h0, 0.52, 1.08);
          float ao = clamp(vAO * microAO, 0.28, 1.0);

          // Direct sun illumination + GGX micro-specular
          vec3 L = normalize(uSunDir);
          float NdotL = max(dot(N, L), 0.0);
          float wrapDiff = max((dot(N, L) + 0.12) / 1.12, 0.0);
          // Fake soft self-shadow darkening for lower valleys away from sun
          float valleySelfShadow = smoothstep(-1.35, 0.45, P.y + dot(P.xz, L.xz) * 0.42);
          float sunVis = mix(0.45, 1.0, valleySelfShadow);

          vec3 H = normalize(L + V);
          float NdotH = max(dot(N, H), 0.0);
          float specF = mix(0.03, 0.09, wetBand);
          float spec = distributionGGX(NdotH, rough) * specF * NdotL;
          vec3 directSun = (albedo * wrapDiff + vec3(spec)) * uSunColor * (uSunIntensity * 0.62) * sunVis;

          // Hemisphere ambient + subtle warm valley bounce light
          float hemiT = Ng.y * 0.5 + 0.5;
          vec3 hemiCol = mix(uAmbientGround, uAmbientSky, hemiT);
          vec3 ambient = albedo * hemiCol * (uAmbientIntensity * 0.68) * ao;
          // Warm bounce coming off sunlit villages onto lower cliff undersides
          float bounce = smoothstep(0.15, -0.5, Ng.y) * smoothstep(-1.1, 0.6, P.y);
          ambient += albedo * vec3(0.28, 0.18, 0.10) * bounce * 0.28 * clamp(uSunIntensity * 0.4, 0.2, 1.2);

          // Antique desk lamp warm grazing pool
          vec3 toLamp = uLampPos - vWorldPos;
          float lDist = length(toLamp);
          vec3 Ll = toLamp / max(lDist, 0.001);
          float lAtt = 1.0 / (1.0 + 0.055 * lDist * lDist);
          float lDiff = max(dot(N, Ll), 0.0);
          vec3 lampLight = albedo * uLampColor * lDiff * lAtt * 3.8 * uLampEnabled;

          // Delicate warm village glow bounce on nearby lower ledges
          float villageDist = length(P.xz - vec2(0.0, 0.2));
          float villageGlow = exp(-villageDist * 0.85) * smoothstep(0.9, -0.9, P.y) * 0.035;
          vec3 bounceGlow = albedo * vec3(1.0, 0.62, 0.26) * villageGlow;

          vec3 color = directSun + ambient + lampLight + bounceGlow;

          // Subtle internal distance haze to separate mountain ridges from foreground
          float innerDepth = smoothstep(-0.3, -2.2, P.z);
          color = mix(color, uHazeColor * (0.28 + 0.35 * clamp(uSunIntensity * 0.3, 0.0, 1.0)), innerDepth * 0.18);

          gl_FragColor = vec4(color, 1.0);
        }
      `,
      vertexColors: true,
    });
  },

  /**
   * Geological cutaway bowl shell encapsulating the underside of the miniature world.
   */
  createGeoShellMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.55, 0.58, 0.60).normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.86, 0.66) },
        uSunIntensity: { value: 2.5 },
        uAmbientIntensity: { value: 0.95 },
        uLampPos: { value: new THREE.Vector3(-3.3, 4.1, 0.1) },
        uLampColor: { value: new THREE.Color(1.0, 0.72, 0.36) },
        uLampEnabled: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        varying vec3 vNormalW;
        void main() {
          vLocalPos = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunIntensity;
        uniform float uAmbientIntensity;
        uniform vec3 uLampPos;
        uniform vec3 uLampColor;
        uniform float uLampEnabled;
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        varying vec3 vNormalW;

        ${GLSL_NOISE}

        void main() {
          vec3 N = normalize(vNormalW);
          vec3 P = vLocalPos;
          float n = fbm3(P * 4.2);
          float detail = fbm3(P * 11.5 + vec3(2.1, 0.4, 5.3));
          float bands = sin(P.y * 17.0 + n * 4.8) * 0.5 + 0.5;
          float strata2 = sin(P.y * 38.0 + detail * 2.8) * 0.5 + 0.5;
          float cracks = smoothstep(0.62, 0.92, abs(detail * 2.0 - 1.0));
          // Deep slate, warm fractured granite & subtle root-darkened mossy edge
          vec3 slate = vec3(0.024, 0.023, 0.026);
          vec3 granite = vec3(0.078, 0.068, 0.058);
          vec3 umber = vec3(0.066, 0.044, 0.028);
          vec3 mossRim = vec3(0.032, 0.064, 0.024);
          vec3 albedo = mix(slate, umber, smoothstep(0.22, 0.78, bands));
          albedo = mix(albedo, granite, strata2 * smoothstep(-1.95, -1.05, P.y) * 0.65);
          albedo = mix(albedo, mossRim, smoothstep(-1.26, -1.02, P.y) * smoothstep(0.35, 0.8, n) * 0.75);
          albedo *= mix(1.0, 0.48, cracks * 0.68);
          // Rich dark mineral rim near deepest bottom inside pedestal
          albedo *= mix(0.60, 1.08, smoothstep(-2.8, -1.2, P.y));

          float diff = max(dot(N, normalize(uSunDir)), 0.0);
          vec3 lampVec = uLampPos - vWorldPos;
          float ld = length(lampVec);
          float lDiff = max(dot(N, lampVec / max(ld, 0.001)), 0.0) / (1.0 + 0.07 * ld * ld);

          vec3 col = albedo * (
            uSunColor * diff * uSunIntensity * 0.44 +
            vec3(0.32, 0.28, 0.24) * uAmbientIntensity * 0.52 +
            uLampColor * lDiff * 2.4 * uLampEnabled
          );
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), 1.0);
        }
      `,
      side: THREE.DoubleSide,
    });
  },

  /**
   * Animated central lake / alpine harbor water shader.
   */
  createLakeWaterMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0.0 },
        uSunDir: { value: new THREE.Vector3(0.55, 0.58, 0.60).normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.86, 0.66) },
        uSunIntensity: { value: 2.5 },
        uLampPos: { value: new THREE.Vector3(-3.3, 4.1, 0.1) },
        uLampColor: { value: new THREE.Color(1.0, 0.72, 0.36) },
        uLampEnabled: { value: 1.0 },
        uShallowColor: { value: new THREE.Color(0.06, 0.19, 0.17) },
        uDeepColor: { value: new THREE.Color(0.015, 0.055, 0.085) },
      },
      vertexShader: /* glsl */ `
        attribute float aDepth;
        uniform float uTime;
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        varying float vDepth;
        varying vec2 vUv;

        void main() {
          vUv = uv;
          vDepth = aDepth;
          vec3 p = position;
          // Gentle multi-directional wave displacement
          float w1 = sin(p.x * 7.5 + uTime * 1.4) * cos(p.z * 6.2 - uTime * 1.1);
          float w2 = sin((p.x + p.z) * 11.0 - uTime * 2.0);
          p.y += (w1 * 0.008 + w2 * 0.004) * smoothstep(0.02, 0.18, aDepth);
          vLocalPos = p;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunIntensity;
        uniform vec3 uLampPos;
        uniform vec3 uLampColor;
        uniform float uLampEnabled;
        uniform vec3 uShallowColor;
        uniform vec3 uDeepColor;

        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        varying float vDepth;
        varying vec2 vUv;

        ${GLSL_NOISE}

        float waveHeight(vec2 p, float t) {
          float h = 0.0;
          h += fbm2(p * 4.5 + vec2(t * 0.22, t * 0.14)) * 0.55;
          h += fbm2(p * 9.8 + vec2(-t * 0.30, t * 0.24)) * 0.30;
          // Concentric ripples radiating from waterfall plunge spots
          float d1 = length(p - vec2(0.84, 0.68));
          float d2 = length(p - vec2(0.06, 0.72));
          h += sin(d1 * 38.0 - t * 6.5) * exp(-d1 * 3.4) * 0.22;
          h += sin(d2 * 34.0 - t * 6.0) * exp(-d2 * 3.6) * 0.18;
          return h;
        }

        void main() {
          vec2 p = vLocalPos.xz;
          float eps = 0.025;
          float h0 = waveHeight(p, uTime);
          float hx = waveHeight(p + vec2(eps, 0.0), uTime);
          float hz = waveHeight(p + vec2(0.0, eps), uTime);
          vec3 N = normalize(vec3(-(hx - h0) * 1.45, 1.0, -(hz - h0) * 1.45));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float NdotV = max(dot(N, V), 0.0);

          // Depth-based water absorption + subtle caustic floor shimmer
          float depthT = smoothstep(0.015, 0.36, vDepth);
          float caust = pow(max(vnoise2(p * 15.0 + vec2(uTime * 0.35, -uTime * 0.28)), 0.0), 3.0);
          vec3 bodyCol = mix(uShallowColor, uDeepColor, depthT);
          bodyCol += vec3(0.11, 0.20, 0.16) * caust * (1.0 - depthT) * 0.95;

          // Sky/mountain reflection proxy with subtle warm harbor glow
          vec3 R = reflect(-V, N);
          vec3 reflCol = mix(vec3(0.04, 0.065, 0.08), vec3(0.46, 0.39, 0.30), smoothstep(-0.1, 0.6, R.y));
          // Simulated golden town reflections twinkling near back/side harbor banks
          float bankGlow = smoothstep(0.15, 0.95, -p.y + 0.72) * (0.5 + 0.5 * sin(p.x * 16.0 + h0 * 8.0));
          reflCol += vec3(0.95, 0.55, 0.20) * bankGlow * 0.26;

          float fresnel = 0.02 + 0.98 * pow(clamp(1.0 - NdotV, 0.0, 1.0), 4.0);
          vec3 col = mix(bodyCol, reflCol, clamp(fresnel * 0.85, 0.08, 0.80));

          // Direct sun specular glints
          vec3 L = normalize(uSunDir);
          vec3 H = normalize(L + V);
          float sunSpec = distributionGGX(max(dot(N, H), 0.0), 0.075) * 0.08;
          col += uSunColor * min(sunSpec, 2.5) * max(uSunIntensity * 0.72, 0.0);

          // Desk lamp warm glint across water
          vec3 toLamp = uLampPos - vWorldPos;
          float ld = length(toLamp);
          vec3 Hl = normalize(toLamp / max(ld, 0.001) + V);
          float lSpec = distributionGGX(max(dot(N, Hl), 0.0), 0.13) * 0.035;
          col += uLampColor * min(lSpec, 1.5) * (1.0 / (1.0 + 0.08 * ld * ld)) * 6.5 * uLampEnabled;

          // Shoreline & waterfall plunge-pool aerated white foam
          float shoreFoam = (1.0 - smoothstep(0.0, 0.08, vDepth)) * (0.55 + 0.45 * fbm2(p * 18.0 + uTime * 0.4));
          float d1 = length(p - vec2(0.84, 0.68));
          float d2 = length(p - vec2(0.06, 0.72));
          float plungeFoam = (exp(-d1 * 7.2) + exp(-d2 * 7.8)) * (0.65 + 0.35 * fbm2(p * 22.0 - uTime * 1.6));
          float foam = clamp(shoreFoam * 0.48 + plungeFoam * 0.86, 0.0, 0.90);
          vec3 foamCol = mix(vec3(0.45, 0.54, 0.56), uSunColor * 0.92, 0.45) * (0.45 + 0.25 * uSunIntensity * 0.4);
          col = mix(col, foamCol, foam);

          // Smooth feathering right at shoreline eliminates jagged polygonal water edges!
          float edgeFeather = smoothstep(0.0, 0.042, vDepth);
          float alpha = edgeFeather * clamp(mix(0.68, 0.95, depthT) + foam * 0.20, 0.0, 0.96);
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
  },

  /**
   * Curved animated waterfall shader (multiple scrolling FBM sheets,
   * UV turbulence, aerated white crests, Fresnel glow, dynamic sun spec).
   */
  createWaterfallMaterial(opacity = 0.88, speed = 1.0) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0.0 },
        uSpeed: { value: speed },
        uOpacity: { value: opacity },
        uSunDir: { value: new THREE.Vector3(0.55, 0.58, 0.60).normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.86, 0.66) },
        uSunIntensity: { value: 2.5 },
        uAmbientIntensity: { value: 0.95 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uSpeed;
        uniform float uOpacity;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunIntensity;
        uniform float uAmbientIntensity;

        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vWorldPos;

        ${GLSL_NOISE}

        void main() {
          vec2 uv = vUv;
          float t = uTime * uSpeed;

          // Turbulent UV distortion along falling water column
          float distort = fbm2(vec2(uv.x * 7.0, uv.y * 4.5 + t * 1.15)) - 0.5;
          vec2 fuv1 = vec2(uv.x * 9.0 + distort * 0.45, uv.y * 3.8 + t * 1.95);
          vec2 fuv2 = vec2(uv.x * 16.0 - distort * 0.30, uv.y * 6.5 + t * 2.85);
          float streak1 = fbm2(fuv1);
          float streak2 = fbm2(fuv2);
          float streaks = clamp(streak1 * 0.62 + streak2 * 0.52, 0.0, 1.0);

          // Foam thicker at crest (top) and plunge (bottom)
          float topLip = smoothstep(0.84, 1.0, uv.y);
          float bottomSpray = smoothstep(0.28, 0.0, uv.y);
          float edgeSoft = smoothstep(0.0, 0.14, uv.x) * smoothstep(1.0, 0.86, uv.x);
          float foamMask = smoothstep(0.40, 0.78, streaks + topLip * 0.36 + bottomSpray * 0.42);

          vec3 aquaDeep = vec3(0.11, 0.25, 0.29);
          vec3 aquaBright = vec3(0.32, 0.50, 0.52);
          vec3 foamCol = vec3(0.88, 0.91, 0.92);
          vec3 baseCol = mix(aquaDeep, aquaBright, streaks);
          baseCol = mix(baseCol, foamCol, foamMask);

          vec3 N = normalize(vNormalW);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);
          float diff = max(dot(N, L), 0.0) * 0.55 + 0.45;
          float fresnel = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 3.0);
          float spec = pow(max(dot(normalize(L + V), N), 0.0), 42.0) * 0.7;

          vec3 light = uSunColor * (0.28 + 0.32 * uSunIntensity * 0.42) * diff + vec3(0.34, 0.38, 0.42) * uAmbientIntensity * 0.42;
          vec3 col = baseCol * light + uSunColor * spec * uSunIntensity * 0.35 + vec3(0.65, 0.76, 0.80) * fresnel * 0.25;

          float alpha = uOpacity * edgeSoft * mix(0.62, 0.96, foamMask * 0.65 + streaks * 0.35);
          // Slightly feather very bottom into plunge mist
          alpha *= smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.94, uv.y);
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), clamp(alpha, 0.0, 0.96));
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  },

  /**
   * Patches a MeshStandardMaterial with world-space layered walnut/oak wood grain,
   * knots, micro-scratches, color variation, and polished roughness modulation
   * while retaining full Three.js shadow reception and PBR environment reflections.
   */
  applyProceduralWood(material, opts = {}) {
    const colorDark = new THREE.Color(opts.darkColor ?? 0x261409);
    const colorLight = new THREE.Color(opts.lightColor ?? 0x5c341a);
    const ringScale = opts.ringScale ?? 14.0;
    const radial = opts.radial ? 1.0 : 0.0;
    const wear = opts.wear ?? 0.22;

    material.onBeforeCompile = (shader) => {
      shader.uniforms.uWoodDark = { value: colorDark };
      shader.uniforms.uWoodLight = { value: colorLight };
      shader.uniforms.uRingScale = { value: ringScale };
      shader.uniforms.uWoodRadial = { value: radial };
      shader.uniforms.uWoodWear = { value: wear };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vWoodLocalPos;
          `
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          vWoodLocalPos = position;
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vWoodLocalPos;
          uniform vec3 uWoodDark;
          uniform vec3 uWoodLight;
          uniform float uRingScale;
          uniform float uWoodRadial;
          uniform float uWoodWear;

          float wHash(vec3 p) {
            p = fract(p * 0.1031);
            p += dot(p, p.zyx + 31.32);
            return fract((p.x + p.y) * p.z);
          }
          float wNoise(vec3 p) {
            vec3 i = floor(p);
            vec3 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float n000 = wHash(i);
            float n100 = wHash(i + vec3(1.0, 0.0, 0.0));
            float n010 = wHash(i + vec3(0.0, 1.0, 0.0));
            float n110 = wHash(i + vec3(1.0, 1.0, 0.0));
            float n001 = wHash(i + vec3(0.0, 0.0, 1.0));
            float n101 = wHash(i + vec3(1.0, 0.0, 1.0));
            float n011 = wHash(i + vec3(0.0, 1.0, 1.0));
            float n111 = wHash(i + vec3(1.0, 1.0, 1.0));
            return mix(
              mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
              mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
              f.z
            );
          }
          float wFbm(vec3 p) {
            float s = 0.0, a = 0.5;
            for (int i = 0; i < 3; i++) {
              s += a * wNoise(p);
              p = p * 2.08 + vec3(9.3, 4.1, 7.7);
              a *= 0.5;
            }
            return s * 1.142857;
          }
          `
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          vec3 wp = vWoodLocalPos;
          float n1 = wFbm(wp * 1.45);
          float n2 = wFbm(vec3(wp.x * 0.45, wp.y * 5.2, wp.z * 0.45) + 4.2);
          float grainCoord;
          if (uWoodRadial > 0.5) {
            // Turned wooden pedestal rings flowing cleanly around lathe profile
            grainCoord = length(vec2(wp.x * 0.92, wp.z * 1.08)) * uRingScale * 0.45 + wp.y * uRingScale * 1.15 + n1 * 5.2;
          } else {
            // Long desk planks running along X with natural plank seams
            float plankId = floor(wp.z * 1.1);
            float seam = smoothstep(0.015, 0.04, abs(fract(wp.z * 1.1) - 0.5) < 0.0 ? 0.0 : min(fract(wp.z * 1.1), 1.0 - fract(wp.z * 1.1)));
            float shift = wHash(vec3(plankId, 1.0, 2.0)) * 7.0;
            grainCoord = (wp.z + shift) * uRingScale * 0.65 + n1 * 3.8 + n2 * 1.5;
            diffuseColor.rgb *= mix(0.62, 1.0, seam);
          }
          float ring = max(sin(grainCoord) * 0.5 + 0.5, 0.0001);
          ring = pow(ring, 0.72);
          float pore = wNoise(vec3(wp.x * 26.0, wp.y * 8.0, wp.z * 14.0));
          float scratch = smoothstep(0.965, 0.995, wNoise(vec3(wp.x * 1.5 + wp.z * 12.0, wp.y * 20.0, wp.z * 32.0)));
          vec3 woodCol = mix(uWoodDark, uWoodLight, ring * 0.75 + n2 * 0.25);
          woodCol *= mix(0.84, 1.08, pore);
          woodCol = mix(woodCol, uWoodLight * 1.28, scratch * uWoodWear);
          diffuseColor.rgb *= woodCol * 2.2;
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          #include <roughnessmap_fragment>
          float wR = wNoise(vWoodLocalPos * 4.2 + 11.4);
          roughnessFactor = clamp(roughnessFactor + (wR - 0.5) * 0.22, 0.14, 0.85);
          `
        );
    };
    material.needsUpdate = true;
    return material;
  },

  /**
   * Ultra-subtle atmospheric scattering halo inside the glass sphere.
   */
  createAtmosphereMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.55, 0.58, 0.60).normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.86, 0.66) },
        uSunIntensity: { value: 2.5 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunIntensity;
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;

        void main() {
          vec3 N = normalize(vNormalW);
          vec3 V = normalize(vViewDir);
          // Backside sphere: dot(-N, V)
          float edge = pow(clamp(1.0 - max(dot(-N, V), 0.0), 0.0, 1.0), 3.2);
          float mie = pow(max(dot(-V, normalize(uSunDir)), 0.0), 4.0);
          float vertical = smoothstep(-0.8, 0.9, vLocalPos.y / 2.86);
          vec3 skyMist = mix(vec3(0.32, 0.36, 0.42), uSunColor * 0.95, clamp(mie * 0.72 + vertical * 0.25, 0.0, 1.0));
          float alpha = clamp((edge * 0.14 + mie * 0.045) * clamp(uSunIntensity * 0.42, 0.1, 1.2), 0.0, 0.20);
          gl_FragColor = vec4(clamp(skyMist * (0.45 + uSunIntensity * 0.22), vec3(0.0), vec3(4.0)), alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
  },

  /**
   * Warm study window sky dome responding dynamically to sunlight azimuth, elevation, and warmth.
   */
  createWindowSkyMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.55, 0.58, 0.60).normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.86, 0.66) },
        uSunIntensity: { value: 2.5 },
        uElevationDeg: { value: 35.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunIntensity;
        uniform float uElevationDeg;
        varying vec3 vDir;

        ${GLSL_NOISE}

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y * 1.4 + 0.18, 0.0, 1.0);
          float dayT = clamp((uElevationDeg - 5.0) / 70.0, 0.0, 1.0);
          vec3 horizonCol = mix(vec3(0.95, 0.52, 0.22), uSunColor * 0.92, dayT * 0.65);
          vec3 zenithCol = mix(vec3(0.24, 0.30, 0.44), vec3(0.46, 0.58, 0.72), dayT);
          vec3 sky = mix(horizonCol, zenithCol, pow(max(h, 0.0), 0.75));
          // Soft backlit late-afternoon clouds
          vec2 cUv = d.xz / max(d.y + 0.25, 0.22);
          float clouds = smoothstep(0.45, 0.82, fbm2(cUv * 1.6 + 2.4)) * smoothstep(0.0, 0.22, d.y);
          sky = mix(sky, mix(vec3(0.92, 0.82, 0.70), uSunColor * 1.15, 0.4), clouds * 0.38);
          float sunDisc = pow(max(dot(d, normalize(uSunDir)), 0.0), 48.0);
          sky += uSunColor * sunDisc * 1.2;
          float gain = mix(0.22, 0.95, clamp(uSunIntensity / 3.2, 0.0, 1.15));
          gl_FragColor = vec4(sky * gain, 1.0);
        }
      `,
      side: THREE.BackSide,
    });
  },

  /**
   * Soft drifting study dust particles sparkling in sunlight.
   */
  createDustMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0.0 },
        uSunDir: { value: new THREE.Vector3(0.55, 0.58, 0.60).normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.86, 0.66) },
        uSunIntensity: { value: 2.5 },
        uPixelRatio: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        attribute float aSize;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vTwinkle;
        varying float vDepth;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.19 + aPhase * 6.2831) * 0.24;
          p.y += sin(uTime * 0.14 + aPhase * 12.1) * 0.18 + mod(uTime * 0.035 + aPhase, 1.0) * 0.35 - 0.17;
          p.z += cos(uTime * 0.16 + aPhase * 9.4) * 0.22;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uPixelRatio * (18.0 / max(-mv.z, 1.0)), 1.0, 9.0);
          vTwinkle = 0.5 + 0.5 * sin(uTime * 0.9 + aPhase * 21.0);
          vDepth = -mv.z;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunColor;
        uniform float uSunIntensity;
        varying float vTwinkle;
        varying float vDepth;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          if (r > 1.0) discard;
          float soft = pow(max(1.0 - r, 0.0), 2.2);
          float alpha = soft * (0.14 + 0.24 * vTwinkle) * clamp(uSunIntensity * 0.35, 0.15, 0.9);
          alpha *= smoothstep(1.5, 4.5, vDepth);
          gl_FragColor = vec4(mix(vec3(0.95, 0.90, 0.80), uSunColor, 0.65), alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  },

  /**
   * Combined fast depth-aware DoF (reusing SSAOPass's hardware DepthTexture — ZERO
   * extra scene render pass!) + linear-HDR warm grade, vignette, and film grain.
   */
  CinematicFinishShader: {
    uniforms: {
      tDiffuse: { value: null },
      tDepth: { value: null },
      uHasDepth: { value: 0.0 },
      uCameraNear: { value: 0.12 },
      uCameraFar: { value: 80.0 },
      uFocusDist: { value: 14.3 },
      uDofAmount: { value: 0.0022 },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uTime: { value: 0.0 },
      uVignette: { value: 0.30 },
      uGrain: { value: 0.016 },
      uWarmth: { value: 0.04 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform sampler2D tDepth;
      uniform float uHasDepth;
      uniform float uCameraNear;
      uniform float uCameraFar;
      uniform float uFocusDist;
      uniform float uDofAmount;
      uniform vec2 uResolution;
      uniform float uTime;
      uniform float uVignette;
      uniform float uGrain;
      uniform float uWarmth;
      varying vec2 vUv;

      float grainHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float linearizeDepth(float d) {
        float viewZ = (uCameraNear * uCameraFar) / ((uCameraFar - uCameraNear) * d - uCameraFar);
        return -viewZ;
      }

      void main() {
        vec4 tex = texture2D(tDiffuse, vUv);
        vec3 col = tex.rgb;

        // Lightweight 8-tap Vogel disc depth-of-field reusing SSAO's existing depth buffer
        if (uHasDepth > 0.5 && uDofAmount > 0.0001) {
          float sceneDist = linearizeDepth(texture2D(tDepth, vUv).r);
          float coc = clamp(abs(sceneDist - uFocusDist) / max(uFocusDist * 0.85, 4.0) - 0.18, 0.0, 1.0);
          float rad = coc * uDofAmount;
          if (rad > 0.0003) {
            vec2 aspect = vec2(uResolution.y / max(uResolution.x, 1.0), 1.0);
            vec3 acc = col;
            float wSum = 1.0;
            for (int i = 0; i < 8; i++) {
              float fi = float(i) + 0.5;
              float r = sqrt(fi / 8.0) * rad;
              float ang = fi * 2.3999632;
              vec2 uvS = clamp(vUv + vec2(cos(ang), sin(ang)) * r * aspect, 0.002, 0.998);
              float sDist = linearizeDepth(texture2D(tDepth, uvS).r);
              // Depth guard prevents foreground sharp silhouette bleeding into background blur
              float w = sDist >= uFocusDist * 0.72 ? 1.0 : 0.2;
              acc += clamp(texture2D(tDiffuse, uvS).rgb, vec3(0.0), vec3(12.0)) * w;
              wSum += w;
            }
            col = acc / wSum;
          }
        }

        col = clamp(col, vec3(0.0), vec3(12.0));
        if (!(col.r >= 0.0)) col.r = 0.0;
        if (!(col.g >= 0.0)) col.g = 0.0;
        if (!(col.b >= 0.0)) col.b = 0.0;

        // Subtle split-tone cinematic warmth (golden highlights, slightly cool deep shadows)
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 shadowTint = vec3(0.96, 0.98, 1.03);
        vec3 highTint = vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.35, 1.0 - uWarmth * 0.65);
        col *= mix(shadowTint, highTint, smoothstep(0.08, 0.85, lum));

        // Subtle radial vignette anchoring attention to the glass orb
        vec2 c = vUv - 0.5;
        float vig = 1.0 - smoothstep(0.38, 0.98, length(c * vec2(1.05, 1.18))) * uVignette;
        col *= vig;

        // Ultra-subtle animated film grain
        float g = (grainHash(vUv * 1024.0 + fract(uTime * 17.3) * 100.0) - 0.5) * uGrain;
        col = max(col + g, 0.0);

        gl_FragColor = vec4(col, tex.a);
      }
    `,
  },
};
